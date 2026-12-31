// Headless balance check: plays whole runs with scripted pilots and prints how far each one gets.
// Usage: npm run simulate -- [runs per pilot] [chassis]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGame, ARENA_WIDTH, ARENA_HEIGHT } from '../src/game.js';
import { createSeededRng } from '../src/director.js';
import { CHASSIS } from '../src/chassis.js';
import { distToSegment } from '../src/math.js';
import { PACTS } from '../src/pacts.js';

const DT = 1 / 60;
const MAX_SECONDS = 1200;

// Steers away from nearby threats and walls. `reach` is how close a threat may come before it matters.
function avoidance(state, reach) {
  const { ship } = state;
  let x = 0;
  let y = 0;
  const push = (ox, oy, radius, weight) => {
    const dx = ship.x - ox;
    const dy = ship.y - oy;
    const d = Math.max(1, Math.hypot(dx, dy) - radius);
    if (d < reach) {
      const w = (weight * (reach - d)) / reach / Math.hypot(dx, dy || 1);
      x += dx * w;
      y += dy * w;
    }
  };
  for (const e of state.enemies) push(e.x, e.y, e.radius, e.isBoss ? 2.2 : 1);
  for (const p of state.enemyProjectiles) {
    // Sidestep the line of flight instead of running along it
    const rx = ship.x - p.x;
    const ry = ship.y - p.y;
    const speed = Math.hypot(p.vx, p.vy) || 1;
    const along = (rx * p.vx + ry * p.vy) / speed;
    const side = (rx * -p.vy + ry * p.vx) / speed;
    if (along > 0 && along < 260 && Math.abs(side) < 42) {
      const s = side >= 0 ? 1.8 : -1.8;
      x += (-p.vy / speed) * s;
      y += (p.vx / speed) * s;
    }
  }
  const wall = 110;
  if (ship.x < wall) x += (wall - ship.x) / 45;
  if (ship.x > ARENA_WIDTH - wall) x -= (ship.x - ARENA_WIDTH + wall) / 45;
  if (ship.y < wall) y += (wall - ship.y) / 45;
  if (ship.y > ARENA_HEIGHT - wall) y -= (ship.y - ARENA_HEIGHT + wall) / 45;
  return { x, y };
}

function nearest(state) {
  let best = null;
  let bestDist = Infinity;
  for (const e of state.enemies) {
    const d = Math.hypot(e.x - state.ship.x, e.y - state.ship.y) - e.radius;
    if (d < bestDist) {
      best = e;
      bestDist = d;
    }
  }
  return { enemy: best, dist: bestDist };
}

// Walks to loose flux when nothing is close.
function towardFlux(state) {
  let best = null;
  let bestDist = Infinity;
  for (const p of state.pickups) {
    const d = Math.hypot(p.x - state.ship.x, p.y - state.ship.y);
    if (d < bestDist) {
      best = p;
      bestDist = d;
    }
  }
  if (!best) return { x: ARENA_WIDTH / 2 - state.ship.x, y: ARENA_HEIGHT / 2 - state.ship.y, scale: 0.002 };
  return { x: best.x - state.ship.x, y: best.y - state.ship.y, scale: 0.6 / Math.max(1, bestDist) };
}

// How many enemies a recalled Core would run through on its way back.
function countInSlamPath({ ship, core, enemies }) {
  return enemies.filter((e) => distToSegment(e.x, e.y, ship.x, ship.y, core.x, core.y).dist < core.radius + e.radius + 4).length;
}

const PILOTS = {
  // Stands still and holds fire: the floor.
  idle: () => ({ fire: true }),
  // Mashes everything with no plan. If this does well, skill does not matter.
  masher: (state, rng) => ({
    moveX: rng() * 2 - 1,
    moveY: rng() * 2 - 1,
    fire: true,
    dashPressed: rng() < 0.2,
    anchorPressed: rng() < 0.2,
    ventPressed: rng() < 0.2,
  }),
  // Runs away and shoots, never touches the tether verbs. The design says this must not be the best plan.
  kiter: (state) => {
    const a = avoidance(state, 230);
    const f = towardFlux(state);
    return {
      moveX: a.x + f.x * f.scale,
      moveY: a.y + f.y * f.scale,
      fire: state.reactor.heat < 90,
    };
  },
  // Touch controls: the thumb steers, the cannon fires itself, VENT is tapped when things get close.
  phone: (state) => {
    const { dist } = nearest(state);
    const { fire, ...move } = PILOTS.kiter(state);
    return { ...move, assistFire: true, ventPressed: state.reactor.heat >= state.reactor.minVentHeat && dist < 90 };
  },
  // The tether pilot below with the reactions of someone still learning.
  casual: (state) => PILOTS.tether(state),
  // Plays for the techniques: circles an anchored Core, shoots through it, banks charge, vents late.
  trickster: (state) => {
    const { ship, core, reactor } = state;
    const base = PILOTS.tether(state);
    const { dist } = nearest(state);
    const input = { ...base, fire: reactor.heat < 95, ventPressed: reactor.heat >= 90 || (reactor.heat >= 65 && dist < 55) };
    if (core.mode !== 'anchored') {
      input.anchorPressed = core.mode === 'orbit' && state.enemies.length >= 3;
      return input;
    }
    const dx = ship.x - core.x;
    const dy = ship.y - core.y;
    const span = Math.hypot(dx, dy) || 1;
    const side = core.loopAngle < 0 ? -1 : 1;
    const pull = (150 - span) / 60;
    const a = avoidance(state, 70);
    input.moveX = (-dy / span) * side + (dx / span) * pull + a.x;
    input.moveY = (dx / span) * side + (dy / span) * pull + a.y;
    const behindCore = state.enemies.some((e) => {
      const ex = e.x - core.x;
      const ey = e.y - core.y;
      return (-dx * ex - dy * ey) / (span * (Math.hypot(ex, ey) || 1)) > 0.85;
    });
    if (behindCore) Object.assign(input, { pointerActive: true, aimX: core.x, aimY: core.y });
    const near = state.enemies.filter((e) => Math.hypot(e.x - core.x, e.y - core.y) < 160).length;
    input.anchorPressed = core.charge >= state.stats.maxCharge || (core.charge >= 3 && near >= 2) || countInSlamPath(state) >= 2 || state.enemies.length === 0;
    return input;
  },
  // Uses everything: keeps the core between itself and the pack, dashes, anchors, slams and vents.
  tether: (state) => {
    const { ship, core, reactor } = state;
    const a = avoidance(state, 125);
    const f = towardFlux(state);
    const { enemy, dist } = nearest(state);
    let moveX = a.x + f.x * f.scale * 0.6;
    let moveY = a.y + f.y * f.scale * 0.6;
    if (enemy) {
      // Move to the far side of the core so the filament lies across the enemy's path
      const len = Math.hypot(core.x - enemy.x, core.y - enemy.y) || 1;
      const tx = core.x + ((core.x - enemy.x) / len) * state.stats.tetherLength;
      const ty = core.y + ((core.y - enemy.y) / len) * state.stats.tetherLength;
      moveX += (tx - ship.x) * 0.006;
      moveY += (ty - ship.y) * 0.006;
    }
    const span = Math.hypot(ship.x - core.x, ship.y - core.y);
    const nearCore = state.enemies.filter((e) => Math.hypot(e.x - core.x, e.y - core.y) < 170).length;
    let anchorPressed = false;
    if (core.mode === 'orbit') anchorPressed = nearCore >= 2;
    else if (core.mode === 'anchored') anchorPressed = span > 330 || nearCore === 0 || (span > 110 && countInSlamPath(state) >= 1);
    const incoming = state.enemyProjectiles.some((p) => Math.hypot(p.x - ship.x, p.y - ship.y) < 80);
    return {
      moveX,
      moveY,
      fire: reactor.heat < 90,
      dashPressed: ship.dashCooldownTimer <= 0 && (dist < 42 || incoming),
      anchorPressed,
      ventPressed: reactor.heat >= reactor.minVentHeat && (dist < 110 || reactor.heat >= 86),
    };
  },
};

const REACTION_FRAMES = { casual: 26, masher: 20 };

export function simulateRun(pilotName, seed, chassis = 'vanguard', { usePacts = true, onlyPact = '' } = {}) {
  const reactionFrames = REACTION_FRAMES[pilotName] || 8;
  const blocked = { getItem: () => null, setItem: () => {} };
  const hits = {};
  const game = createGame({
    storage: blocked,
    onEvent: (type, d) => {
      if (type === 'hull_hit') hits[d.sourceName] = (hits[d.sourceName] || 0) + d.damage;
    },
  });
  // Every pilot plays every chassis, locked or not
  if (!game.getSave().unlockedChassis.includes(chassis)) game.getSave().unlockedChassis.push(chassis);
  const rng = createSeededRng(`${seed}:pilot`);
  game.startRun(chassis, { seed });
  const { state } = game;
  let input = {};
  let frame = 0;
  while (state.mode !== 'gameover' && state.time < MAX_SECONDS) {
    if (state.mode === 'levelup') {
      const pick = state.upgradeChoices[Math.floor(rng() * state.upgradeChoices.length)];
      game.selectUpgrade(pick.id);
      continue;
    }
    if (state.mode === 'pact') {
      // Take a deal most of the time, but patch up when badly hurt
      const hurt = state.ship.hp < state.ship.maxHp * 0.4;
      if (onlyPact) {
        // Judge one pact alone: take it at the first boss, repair ever after
        state.pactChoices = [PACTS[onlyPact]];
        game.choosePact(state.pacts.includes(onlyPact) ? undefined : onlyPact);
        continue;
      }
      const take = usePacts && !hurt && rng() < 0.75;
      game.choosePact(take ? state.pactChoices[Math.floor(rng() * state.pactChoices.length)].id : undefined);
      continue;
    }
    // Decide only every few frames, like a human reaction time; one-shot presses last one frame
    if (frame % reactionFrames === 0) input = PILOTS[pilotName](state, rng);
    else input = { ...input, dashPressed: false, anchorPressed: false, ventPressed: false };
    game.step(DT, input);
    frame += 1;
  }
  return {
    wave: state.wave,
    seconds: state.time,
    score: state.score,
    level: state.level,
    tetherShare: state.kills ? state.tetherKills / state.kills : 0,
    killedBy: state.killedBy,
    techniques: { ...state.techniques },
    hits,
  };
}

const quantile = (values, q) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * q)];

function report(runs, chassisList) {
  for (const chassis of chassisList) {
    console.log(`\n${chassis} (${runs} runs per pilot)`);
    console.log('pilot    wave p25/p50/p75   minutes p50   score p50   level   tether kills   top hull damage');
    for (const pilot of Object.keys(PILOTS)) {
      const results = Array.from({ length: runs }, (_, i) => simulateRun(pilot, `SIM-${i}`, chassis));
      const col = (key, q) => quantile(results.map((r) => r[key]), q);
      const damage = {};
      for (const r of results) for (const [k, v] of Object.entries(r.hits)) damage[k] = (damage[k] || 0) + v;
      const total = Object.values(damage).reduce((s, v) => s + v, 0) || 1;
      const used = {};
      for (const r of results) for (const [k, v] of Object.entries(r.techniques)) used[k] = (used[k] || 0) + v / runs;
      const top = Object.entries(damage).sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([k, v]) => `${k} ${Math.round((v / total) * 100)}%`).join(', ');
      console.log(
        `${pilot.padEnd(8)} ${[0.25, 0.5, 0.75].map((q) => col('wave', q)).join(' / ').padEnd(18)} ` +
        `${(col('seconds', 0.5) / 60).toFixed(1).padEnd(13)} ${String(col('score', 0.5)).padEnd(11)} ` +
        `${String(col('level', 0.5)).padEnd(7)} ${`${Math.round(col('tetherShare', 0.5) * 100)}%`.padEnd(14)} ${top}`
      );
      const techniques = Object.entries(used).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`);
      if (techniques.length > 0) console.log(`         per run: ${techniques.join(', ')}`);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const runs = Math.max(1, Number.parseInt(process.argv[2], 10) || 40);
  report(runs, process.argv[3] ? [process.argv[3]] : Object.keys(CHASSIS));
}

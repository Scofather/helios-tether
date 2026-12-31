import { WORLD_H, WATCH_SECONDS, FOES, FOE_HINTS, LANDS, CHARMS, BURNS, layScenery } from './data.js';
import { createBoss, stepBoss, bossBodies } from './bosses.js';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const SWING_SPEED = 120; // slower than this, the lantern only shines
const LURE_SECONDS = 6; // how long a lantern left alone stays interesting
const EMBER_LIGHT = 0.12;
const DARK_PACE = 1.4; // ink runs in the dark and drags its feet in the light
const LIT_PACE = 0.85;
// The first watch of the first land introduces its three creatures by the clock
const FIRE_SECONDS = 7;
const CAMPFIRE_SECONDS = 22;
const CROSSING_SECONDS = 17; // for a boat nobody bothers and the light never leaves
const STERN_LAMP_SECONDS = 3; // how long a boat's own lamp keeps going once your light has touched it
const SNUFF_SECONDS = 1.3; // how long one of them needs at a window to put it out
const SEAL_SECONDS = 9; // of light it takes to burn a seal through
const DEEPER = [1, 0.86, 0.74]; // how much of your light is left on each level
const MOON_PACE = [0.4, 0.6, 0.85, 1.15]; // by how many campfires burn
const FREE_SECONDS = 1.5; // light a lost moth needs before it can fly
const OPENING = [[12, 'crow'], [25, 'mask']];

export function createRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rollCharms(owned, rng, count = 3) {
  const pool = Object.keys(CHARMS).filter((id) => !owned.includes(id));
  const out = [];
  while (out.length < count && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}

/**
 * One night. `land` is an index into LANDS; `endless` keeps going past the first boss.
 * `emit(type, detail)` reports what happened, for sound, hints and screens.
 */
export function createNight({ land = 0, charms = [], width = 1000, seed = 1, endless = false, emit = () => {}, from = null, practice = false, omen = '' } = {}) {
  const rng = createRng(seed);
  const charmRng = createRng(seed ^ 0x5bd1e995); // apart from play, so a daily offers everyone the same charms
  let W = width; // follows the screen: see resize
  const H = WORLD_H;
  const s = {
    W, H, land, endless, omen, charms: [...charms], rng, emit,
    seal: null, boat: null, boats: 0, plants: [], scorched: 0, lost: null, freed: 0, flock: [],
    mode: 'play', // 'play' | 'charm' | 'won' | 'lost'
    time: 0, watch: 0, watchTime: 0, kills: 0, bosses: 0, spawnT: 1.2,
    fuel: 0.85, lives: 3, inv: 1.5, breath: false, wind: { x: 0, y: 0, t: 6, on: 0 },
    down: false, pull: false, downTime: 0, introduced: 0,
    practice: practice ? { step: 0, flown: 0, t: 0 } : null, // a quiet minute to learn the moves
    moth: { x: W * 0.58, y: H * 0.45, vx: 0, vy: 0, a: 0 },
    lamp: { x: W * 0.46, y: H * 0.5, vx: 0, vy: 0 },
    aim: { x: W * 0.58, y: H * 0.45 },
    foes: [], embers: [], posts: [], boss: null, firefly: { a: 0, cd: 0, x: W * 0.58, y: H * 0.45 },
    charmChoices: [], hinted: new Set(), nextId: 1,
  };
  const has = (id) => s.charms.includes(id);
  const maxLives = () => 3 + (has('extraWing') ? 1 : 0);
  s.lives = maxLives();
  s.maxLives = maxLives;

  /** How far down the well: three levels, one a watch. The bottom, where the boss waits, gives the light back. */
  s.depth = () => (s.job === 'seals' ? s.watch % 3 : 0);
  const lightRadius = () => H * (0.16 + 0.32 * s.fuel) * (s.boss ? 1 : DEEPER[s.depth()]);
  s.lightRadius = lightRadius;
  s.lights = () => [
    { x: s.lamp.x, y: s.lamp.y, r: lightRadius() },
    ...s.posts.filter((p) => p.lit > 0).map((p) => ({ x: p.x, y: p.y, r: 120 * (p.camp ? 0.5 + p.lit * 0.5 : Math.min(1, p.lit)) })),
    ...s.plants.filter((p) => p.on && p.house).map((p) => ({ x: p.x, y: p.y - 14, r: 74 })),
    ...s.plants.filter((p) => p.fire > 0).map((p) => ({ x: p.x, y: p.y - 18, r: 132 * Math.min(1, p.fire, (FIRE_SECONDS - p.fire) * 2 + 0.3) })),
  ];

  /** 0 in the dark, 1 in full light. The Ink Moth's own lantern takes light away. */
  s.litAt = (x, y) => {
    let v = 0;
    for (const l of s.lights()) v = Math.max(v, clamp((l.r * 1.02 - Math.hypot(x - l.x, y - l.y)) / (l.r * 0.16), 0, 1));
    const hole = s.boss?.shade;
    return hole && Math.hypot(x - hole.x, y - hole.y) < hole.r ? 0 : v;
  };

  const hint = (key, text) => {
    if (s.hinted.has(key)) return;
    s.hinted.add(key);
    emit('hint', { key, text });
  };
  s.hint = hint;

  // A land's job drives the moon. The Long Night has no jobs: it is about lasting.
  s.job = (!endless && LANDS[land].job) || '';
  s.moonPace = () => {
    if (!s.job || s.boss) return 1;
    if (s.job === 'windows') {
      const lit = s.houses().filter((h) => h.on).length / s.houses().length;
      return 0.4 + lit * 0.65 + (lit === 1 ? 0.15 : 0);
    }
    if (s.job === 'seals') return s.seal?.hot ? 1.4 : 0.4;
    if (s.job === 'boat') return s.boat?.v > 0 ? 0.4 + s.boat.v : 0.4;
    return MOON_PACE[s.posts.filter((p) => p.lit > 0).length];
  };

  // Ink has sealed the way down. Light burns it through, and it does not go quietly.
  function layInk() {
    s.seal = s.job === 'seals' ? { x: W * [0.2, 0.78, 0.24][s.depth()], y: H * [0.3, 0.7, 0.72][s.depth()], burnt: 0, open: false, hot: false, t: 0 } : null;
  }
  function stepSeal(dt) {
    const o = s.seal;
    if (!o) return;
    const { moth, lamp } = s;
    if (o.open) {
      o.t += dt;
      if (o.t < 0.8) return; // long enough to see it give way
      const over = Math.hypot(moth.x - o.x, moth.y - o.y) < 40 || (s.down && Math.hypot(lamp.x - o.x, lamp.y - o.y) < 40);
      if (over) s.watchTime = WATCH_SECONDS; // down you go
      return;
    }
    o.hot = Math.hypot(lamp.x - o.x, lamp.y - o.y) < Math.min(150, lightRadius() * 0.95);
    if (!o.hot) return;
    const was = o.burnt;
    o.burnt = Math.min(1, o.burnt + dt / SEAL_SECONDS);
    if (Math.floor(o.burnt * 4) > Math.floor(was * 4) && o.burnt < 1) {
      emit('bubble', { x: o.x, y: o.y });
      s.addFoe('blotling', o.x, o.y).cd = 0.45;
    }
    if (o.burnt < 1) return;
    o.open = true;
    o.hot = false;
    emit('unsealed', { x: o.x, y: o.y });
    hint('hole', 'It is open. Fly in.');
  }

  // Every house counts, burned ones too: a burned house is a window that will never shine again
  s.houses = () => s.plants.filter((p) => p.house);
  function stepHouses(dt) {
    if (s.job !== 'windows') return;
    const { moth, lamp } = s;
    for (const h of s.plants) {
      if (!h.house || h.ash || h.fire > 0) continue;
      const y = h.y - 14;
      if (h.heat <= 0) h.warned = false;
      else if (h.heat > 0.2 && !h.warned) {
        h.warned = true;
        emit('scorching', { x: h.x, y });
      }
      if (h.on) {
        const near = s.foes.some((f) => (f.k === 'crawler' || f.k === 'blotling') && Math.hypot(f.x - h.x, f.y - y) < 48);
        h.snuff = near ? h.snuff + dt / SNUFF_SECONDS : 0;
        if (h.snuff < 1) continue;
        h.on = false;
        h.snuff = 0;
        emit('snuffed', { x: h.x, y });
        hint('snuffed', 'They put the windows out. Keep them off the houses.');
      } else if (!s.foes.some((f) => f.k !== 'angler' && Math.hypot(f.x - h.x, f.y - y) < 40) && (s.lampTouches(h.x, y, 40) || (!s.down && Math.hypot(moth.x - h.x, moth.y - y) < 46))) {
        h.on = true;
        const all = s.houses().filter((o) => !o.ash).every((o) => o.on);
        emit('window', { x: h.x, y, all, lit: s.houses().filter((o) => o.on).length });
        if (all && s.shone !== s.watch) {
          s.shone = s.watch; // once a watch, a whole street of light gives some back
          s.fuel = Math.min(1, s.fuel + 0.3);
        }
      }
    }
  }

  // One paper boat a watch, from one shore to the other. Even watches go right, odd ones go left.
  function launchBoat() {
    s.boat = s.job === 'boat' ? { p: 0, v: 0, held: 0, a: 0, dir: s.watch % 2 ? -1 : 1, lit: 0, glow: 0 } : null;
    if (s.boat) placeBoat();
  }
  s.boatAt = (p) => ({ x: W * (0.5 + s.boat.dir * (p - 0.5) * 0.82), y: H * (0.5 + 0.2 * Math.sin(p * TAU + s.watch * 1.3)) });
  function placeBoat() {
    const b = s.boat;
    Object.assign(b, s.boatAt(b.p));
    const next = s.boatAt(b.p + 0.02);
    b.a = Math.atan2(next.y - b.y, next.x - b.x);
  }
  function stepBoat(dt) {
    const b = s.boat;
    if (!b) return;
    const held = s.foes.filter((f) => (f.k === 'crawler' || f.k === 'blotling') && Math.hypot(f.x - b.x, f.y - b.y) < 52).length;
    if (held && !b.held) {
      emit('grab', { x: b.x, y: b.y });
      hint('grab', 'They are dragging the boat back. Sweep your light across it.');
    }
    b.held = held;
    // Your light sets its lamp going, and the lamp drives it on for a little while after
    b.lit = s.litAt(b.x, b.y);
    b.glow = b.lit > 0.3 ? 1 : Math.max(0, b.glow - dt / STERN_LAMP_SECONDS);
    // One of them slows it. In the dark, they take it back the way it came.
    b.v = b.glow > 0 ? Math.max(0.2, 1 - held * 0.4) : held ? -0.4 : 0;
    b.p = Math.max(0, b.p + (b.v * dt) / CROSSING_SECONDS);
    placeBoat();
    if (b.p < 1) return;
    s.fuel = Math.min(1, s.fuel + 0.3);
    s.boats += 1;
    s.boat = null;
    s.watchTime = WATCH_SECONDS; // safe on the far shore: this watch is over
    emit('landed', { x: b.x, y: b.y });
  }

  function placePosts() {
    s.posts = [];
    if (s.job === 'windows') return; // the windows are its street lamps
    if (s.job === 'fires') {
      s.posts = [[0.18, 0.34], [0.82, 0.3], [0.5, 0.68]].map(([u, v]) => ({ x: W * u, y: H * v, lit: from ? 1 : 0, camp: true }));
      return;
    }
    const n = omen === 'lamplight' ? 4 : LANDS[s.land].posts || 0;
    s.posts = Array.from({ length: n }, (_, i) => ({ x: W * (n === 2 ? [0.25, 0.75][i] : [0.2, 0.8, 0.24, 0.76][i]), y: H * (n === 2 ? 0.5 : [0.28, 0.28, 0.76, 0.76][i]), lit: 0 }));
  }
  function plantLand() {
    s.plants = layScenery(s.land, W, s.depth()).map((o) => ({ i: o.i, x: o.u * W, y: o.y, burns: BURNS.has(o.k), house: o.k === 'house', on: !!from && s.job === 'windows', snuff: 0, heat: 0, fire: 0, ash: false }));
  }
  plantLand();

  // One moth is lost in the dark each watch, as far from you as the land allows
  function loseMoth() {
    const spots = [[0.08, 0.16], [0.92, 0.16], [0.08, 0.86], [0.8, 0.84], [0.5, 0.1], [0.5, 0.92]].map(([u, v]) => ({ x: u * W, y: v * H }));
    spots.sort((a, b) => Math.hypot(b.x - s.lamp.x, b.y - s.lamp.y) - Math.hypot(a.x - s.lamp.x, a.y - s.lamp.y));
    s.lost = { ...spots[Math.floor(rng() * 3)], warm: 0 };
  }

  if (from) {
    // Picks up at the start of the watch the page was closed in
    for (const k of ['time', 'watch', 'kills', 'bosses', 'fuel', 'breath', 'freed']) s[k] = from[k];
    if (s.depth()) plantLand();
    for (const i of from.ash) if (s.plants[i]) {
      s.plants[i].ash = true;
      s.plants[i].on = false;
    }
    s.scorched = Math.max(from.scorched || 0, from.ash.length);
    s.lives = Math.min(from.lives, maxLives());
    s.inv = 2;
  }
  placePosts();
  if (!practice && !endless) loseMoth();
  launchBoat();
  layInk();

  /** What it takes to come back to this watch later. */
  s.snapshot = () => ({ land: s.land, endless, charms: [...s.charms], time: s.time, watch: s.watch, kills: s.kills, bosses: s.bosses, fuel: Math.max(0.5, s.fuel), lives: s.lives, breath: s.breath, freed: s.freed, scorched: s.scorched, omen, ash: s.plants.filter((p) => p.ash).map((p) => p.i) });

  /** The screen changed shape: stretch the whole night to fit it. */
  s.resize = (w) => {
    const k = w / W;
    W = w;
    s.W = w;
    const b = s.boss;
    for (const o of [s.moth, s.lamp, s.aim, s.firefly, ...s.foes, ...s.embers, ...s.posts, ...s.plants, ...s.flock, ...(s.lost ? [s.lost] : []), ...(s.seal ? [s.seal] : []), ...(b ? [b, ...(b.masks || []), ...(b.shade ? [b.shade] : [])] : [])]) o.x *= k;
    if (b?.pts) for (const p of b.pts) p[0] *= k;
    if (b?.tx) b.tx *= k;
    fromX = s.lamp.x;
  };

  s.addFoe = (k, x, y) => {
    if (x === undefined) {
      for (let t = 0; t < 24; t++) {
        const edge = Math.floor(rng() * 4);
        const u = rng();
        if (k === 'angler') [x, y] = [W * (0.1 + 0.8 * u), H * (0.12 + 0.76 * rng())];
        else [x, y] = [edge === 0 ? -30 : edge === 1 ? W + 30 : u * W, edge === 2 ? -30 : edge === 3 ? H + 30 : u * H];
        if (Math.hypot(x - s.moth.x, y - s.moth.y) > 240 && (k !== 'angler' || s.litAt(x, y) === 0)) break;
      }
    }
    const def = FOES[k];
    const f = { id: s.nextId++, k, x, y, a: 0, hp: def.hp, r: def.r, z: def.z, sp: 0.8 + rng() * 0.4, cd: 0, wait: 1 + rng() * 2, dive: 0, da: 0, hot: 0, latched: false, burn: 0, t: 0 };
    s.foes.push(f);
    return f;
  };

  function killFoe(f) {
    f.dead = true;
    s.kills += 1;
    emit('burn', { x: f.x, y: f.y, k: f.k });
    if (f.k === 'blot') {
      for (const q of [-1, 1]) s.addFoe('blotling', f.x + q * 26, f.y + 8).cd = 0.45;
    } else {
      s.embers.push({ x: clamp(f.x, 20, W - 20), y: clamp(f.y, 20, H - 20), t: 0 });
    }
  }
  s.hitFoe = (f, dx = 0, dy = 0) => {
    f.hp -= 1;
    f.cd = 0.35;
    f.x += dx * 40;
    f.y += dy * 40;
    if (f.hp <= 0) killFoe(f);
    else emit('strike', { x: f.x, y: f.y });
  };

  s.hurt = (by) => {
    if (s.inv > 0 || s.mode !== 'play') return;
    s.lives -= 1;
    s.inv = has('quickWings') ? 2.7 : 1.7;
    emit('hurt', { by, lives: s.lives });
    for (const f of s.foes) {
      const q = Math.hypot(f.x - s.moth.x, f.y - s.moth.y) || 1;
      if (q < 190 && f.k !== 'angler') {
        f.x += ((f.x - s.moth.x) / q) * 110;
        f.y += ((f.y - s.moth.y) / q) * 110;
      }
      f.dive = 0;
    }
    if (s.lives > 0) return;
    if (has('secondBreath') && !s.breath) {
      s.breath = true;
      s.lives = 1;
      s.fuel = 1;
      s.inv = 3;
      emit('breath', { x: s.moth.x, y: s.moth.y });
      for (const f of [...s.foes]) if (!f.dead && Math.hypot(f.x - s.moth.x, f.y - s.moth.y) < 260) killFoe(f);
      return;
    }
    s.mode = 'lost';
    emit('lost', { by });
  };

  s.toggle = () => {
    if (s.mode !== 'play') return;
    s.hinted.add('drop');
    if (!s.down) {
      s.down = true;
      s.downTime = 0;
      if (s.practice?.step === 1) practiced();
      s.pull = false;
      s.lamp.vx = s.lamp.vy = 0;
      emit('setdown', {});
    } else {
      s.down = false;
      s.pull = true;
      emit('pull', {});
      if (s.practice?.step === 2) practiced();
    }
  };

  // The lantern sweeps a line each step, so a fast pull cannot skip over anything
  let fromX = s.lamp.x;
  let fromY = s.lamp.y;
  s.lampSpeed = () => (s.down ? 0 : Math.hypot(s.lamp.vx, s.lamp.vy));
  s.lampTouches = (x, y, r) => {
    const ux = s.lamp.x - fromX;
    const uy = s.lamp.y - fromY;
    const m = clamp(((x - fromX) * ux + (y - fromY) * uy) / (ux * ux + uy * uy || 1), 0, 1);
    return Math.hypot(x - fromX - ux * m, y - fromY - uy * m) < r + (has('bigLantern') ? 33 : has('longString') ? 30 : 24);
  };
  s.lampStrikes = (x, y, r) => s.lampSpeed() > SWING_SPEED && s.lampTouches(x, y, r);

  s.bossBeaten = () => {
    emit('bossdown', { bodies: bossBodies(s.boss), k: s.boss.k });
    s.boss = null;
    s.bosses += 1;
    s.kills += 1;
    for (const f of s.foes) emit('burn', { x: f.x, y: f.y, k: f.k });
    s.foes = [];
    if (s.down) s.toggle();
    if (!s.endless) {
      s.mode = 'won';
      emit('won', { lives: s.lives, time: s.time, kills: s.kills });
      return;
    }
    s.lives = Math.min(maxLives(), s.lives + 1);
    s.land = (s.land + 1) % LANDS.length;
    placePosts();
    plantLand();
    s.scorched = 0;
    emit('newland', { land: s.land });
    nextWatch();
  };

  // Fly, set down, pull back: each step waits until it has been done
  function practiced() {
    s.practice.step += 1;
    s.practice.t = 0;
    if (s.practice.step > 2) s.practice = null;
    emit('practice', { step: s.practice?.step ?? 3 });
  }
  function stepPractice(dt) {
    const p = s.practice;
    p.t += dt;
    if (p.step === 0) p.flown += Math.hypot(s.moth.vx, s.moth.vy) * dt;
    // Nobody is ever stuck here: a step left alone passes by itself
    if ((p.step === 0 && p.flown > 420) || p.t > 14) practiced();
  }

  // Paper burns. A lantern left beside something dry sets it alight, and fire looks for more.
  function ignite(p) {
    p.fire = FIRE_SECONDS;
    p.heat = 0;
    p.bite = 0;
    p.spread = false;
    p.on = false;
    s.scorched += 1;
    emit('ignite', { x: p.x, y: p.y });
    if (p.house && s.job === 'windows') {
      s.inv = 0; // someone lived there: nothing shields you from this one
      s.hurt('house');
    }
  }
  function stepFire(dt) {
    const dry = omen === 'drought';
    const { moth, lamp } = s;
    for (const p of s.plants) {
      if (!p.burns || p.ash) continue;
      if (p.fire <= 0) {
        const near = s.down && Math.hypot(p.x - lamp.x, p.y - 16 - lamp.y) < 58;
        p.heat = clamp(p.heat + (near ? dt / (dry ? 0.9 : p.house && s.job ? 2.6 : 1.8) : -dt), 0, 1);
        if (near && p.heat > 0.25 && !(p.house && s.job)) hint('scorch', 'Paper burns. Leave the lantern there and it will catch.');
        if (p.heat >= 1) ignite(p);
        continue;
      }
      p.fire -= dt;
      p.bite -= dt;
      if (p.bite <= 0) {
        p.bite = 0.6;
        emit('crackle', {});
        for (const f of [...s.foes]) if (!f.dead && Math.hypot(f.x - p.x, f.y - p.y + 18) < 74) s.hitFoe(f);
      }
      if (Math.hypot(moth.x - p.x, moth.y - p.y + 18) < 30) s.hurt('fire');
      if (!p.spread && p.fire < FIRE_SECONDS - (dry ? 1.2 : 2.4)) {
        p.spread = true;
        const reach = (dry ? 175 : 115) + s.wind.on * 60;
        for (const o of s.plants) if (o.burns && !(o.house && s.job) && !o.ash && o.fire <= 0 && Math.hypot(o.x - p.x, o.y - p.y) < reach) ignite(o);
      }
      if (p.fire <= 0) {
        p.ash = true;
        emit('ash', { x: p.x, y: p.y, i: p.i });
      }
    }
  }

  function stepMoths(dt) {
    const { lost, moth } = s;
    if (lost) {
      lost.warm = clamp(lost.warm + (s.litAt(lost.x, lost.y) > 0.5 ? dt : -dt * 0.5) / FREE_SECONDS, 0, 1);
      if (lost.warm > 0.1) hint('lost', 'Someone is lost out there. Hold your light on them.');
      if (lost.warm >= 1) {
        s.freed += 1;
        s.fuel = Math.min(1, s.fuel + 0.25);
        s.flock.push({ x: lost.x, y: lost.y, a: 0 });
        s.lost = null;
        emit('freed', { x: lost.x, y: lost.y, freed: s.freed, who: s.watch % 3 });
      }
    }
    s.flock.forEach((f, i) => {
      const a = s.time * 1.7 + i * 2.1;
      const gx = moth.x + Math.cos(a) * (46 + i * 9);
      const gy = moth.y + Math.sin(a) * (34 + i * 7) - 8;
      f.a = Math.atan2(gy - f.y, gx - f.x);
      f.x += (gx - f.x) * Math.min(1, dt * 4);
      f.y += (gy - f.y) * Math.min(1, dt * 4);
    });
  }

  /** How much longer a lantern on the ground will fool them, from 1 to 0. */
  s.lure = () => (s.down ? clamp(1 - s.downTime / LURE_SECONDS, 0, 1) : 0);
  /** A good moment to pull: something worth hitting has gathered. */
  s.ripe = () => s.down && s.foes.filter((f) => Math.hypot(f.x - s.lamp.x, f.y - s.lamp.y) < 105).length >= 2;

  function nextWatch() {
    s.watch += 1;
    s.watchTime = 0;
    if (s.job === 'seals') {
      // Whatever was chasing you is still up there
      s.foes = [];
      s.embers = [];
      s.spawnT = 1.5;
      s.inv = Math.max(s.inv, 1.5);
      placePosts();
      plantLand();
      emit('fall', { x: s.moth.x, y: s.moth.y, depth: s.depth() });
    }
    if (!s.endless) loseMoth();
    launchBoat();
    layInk();
    if (s.endless) {
      s.charmChoices = rollCharms(s.charms, charmRng);
      if (s.charmChoices.length) {
        s.mode = 'charm';
        emit('charm', { choices: s.charmChoices });
      }
    }
  }

  s.chooseCharm = (id) => {
    if (s.mode !== 'charm' || !s.charmChoices.includes(id)) return false;
    const before = maxLives();
    s.charms.push(id);
    s.lives += maxLives() - before;
    s.charmChoices = [];
    s.mode = 'play';
    s.inv = Math.max(s.inv, 1);
    return true;
  };

  function direct(dt) {
    const land = LANDS[s.land];
    s.spawnT -= dt;
    if (s.boss) {
      if (s.spawnT <= 0 && s.foes.length < 2 && s.boss.k !== 'twins') {
        s.spawnT = 5;
        s.addFoe('crawler'); // keeps embers coming, so the light can be won back mid-fight
      }
      if (s.boss.k === 'twins' && s.spawnT <= 0 && s.foes.length < 2) {
        s.spawnT = 4;
        s.addFoe('crawler');
      }
      return;
    }
    s.watchTime += dt * s.moonPace();
    if (s.job === 'fires' && s.time > 3) hint('fires', 'Light the campfires. The more that burn, the faster the night goes.');
    if (s.job === 'boat' && s.time > 3) hint('boat', 'The paper boat moves only in your light. See it across.');
    if (s.job === 'windows' && s.time > 3) hint('windows', 'Light the windows. The brighter the street, the faster the night.');
    if (s.job === 'seals' && s.time > 3) hint('seals', 'Hold your light on the ink seal until it burns through.');
    const step = s.watch % 3;
    const depth = s.endless ? s.watch : s.land * 0.45 + step * 1.5;
    if (s.watchTime >= WATCH_SECONDS) {
      if (step === 2) {
        s.boat = null;
        if (s.seal) {
          s.seal = null;
          s.foes = [];
          s.inv = Math.max(s.inv, 1.5);
          emit('fall', { x: s.moth.x, y: s.moth.y, depth: 3 });
        }
        s.boss = createBoss(land.boss, s, s.endless ? 1 + s.bosses * 0.18 : 1);
        s.watchTime = 0;
        s.lives = Math.min(maxLives(), s.lives + 1);
        emit('boss', { k: land.boss, text: land.bossHint });
        return;
      }
      s.lives = Math.min(maxLives(), s.lives + 1);
      emit('watch', { watch: s.watch + 1 });
      nextWatch();
      return;
    }
    if (s.land === 0 && s.watch === 0 && s.watchTime > (OPENING[s.introduced]?.[0] ?? Infinity)) {
      s.addFoe(OPENING[s.introduced][1]);
      s.introduced += 1;
    }
    const cap = Math.min(12, 5 + depth * 0.8) + (omen === 'swarm' ? 4 : 0);
    if (s.spawnT > 0 || s.foes.length >= cap) return;
    s.spawnT = Math.max(0.6, 1.9 - depth * 0.13) * (omen === 'swarm' ? 0.6 : 1);
    const mix = land.mix[step];
    let pick = rng() * mix.reduce((n, m) => n + m[1], 0);
    let k = mix.find((m) => (pick -= m[1]) < 0)?.[0] || mix[0][0];
    if (k === 'angler' && s.foes.filter((f) => f.k === 'angler').length >= 2) k = 'crawler';
    if (s.watch === 0 && s.time < 6) k = 'crawler';
    s.addFoe(k);
  }

  function stepFoe(f, dt) {
    const { moth, lamp } = s;
    const def = FOES[f.k];
    f.t += dt;
    f.cd -= dt;
    const lit = s.litAt(f.x, f.y);
    const nerve = f.k === 'mask' || f.k === 'snuffer' ? 1 : lit > 0.4 || (has('moonEyes') && Math.hypot(f.x - moth.x, f.y - moth.y) < 170) ? LIT_PACE : DARK_PACE;
    const pace = nerve * def.speed * (s.endless ? Math.min(2, 0.92 + s.watch * 0.045) : 0.82 + s.land * 0.05);
    const lured = s.down && s.downTime < LURE_SECONDS && (f.k === 'crawler' || f.k === 'crow' || f.k === 'blotling');
    const boarding = s.boat && !lured && f.k === 'crawler' && f.id % 3 === 0;
    const home = s.job === 'windows' && !s.boss && !lured && f.k === 'crawler' && f.id % 3 === 0 && s.plants.reduce((a, h) => (h.house && h.on && (!a || Math.hypot(h.x - f.x, h.y - 14 - f.y) < Math.hypot(a.x - f.x, a.y - 14 - f.y)) ? h : a), null);
    const target = home ? { x: home.x, y: home.y - 14 } : boarding ? s.boat : lured || f.k === 'snuffer' ? lamp : moth;
    const ax = target.x - f.x;
    const ay = target.y - f.y;
    const d = Math.hypot(ax, ay) || 1;
    let vx = 0;
    let vy = 0;
    f.a = Math.atan2(moth.y - f.y, moth.x - f.x);
    f.hot = 0;
    if (lit > 0.4 && FOE_HINTS[f.k]) hint(f.k, FOE_HINTS[f.k]);

    if (f.k === 'crawler' || f.k === 'blotling') {
      const a = Math.atan2(ay, ax) + Math.sin(s.time * f.sp * 2 + f.id * 7) * 0.55;
      const v = pace * (lured ? 1.28 : 1);
      if (d > (boarding || home ? 32 : lured ? 54 : 0)) [vx, vy] = [Math.cos(a) * v, Math.sin(a) * v];
    } else if (f.k === 'crow') {
      if (f.dive > 0) {
        f.dive -= dt;
        [vx, vy] = [Math.cos(f.da) * 430, Math.sin(f.da) * 430];
        f.a = f.da;
      } else {
        f.wait -= dt;
        const a = Math.atan2(ay, ax);
        const k = d > (lured ? 120 : 205) ? 1 : -0.6;
        [vx, vy] = [(Math.cos(a) * k - Math.sin(a) * 0.8) * pace, (Math.sin(a) * k + Math.cos(a) * 0.8) * pace];
        if (lured) f.wait = Math.max(f.wait, 0.8);
        else if (f.wait < 0.6) {
          if (!f.warned) emit('warn', { k: 'crow' });
          f.warned = true;
          f.hot = 1;
          vx = vy = 0;
          if (f.wait <= 0) {
            f.warned = false;
            f.dive = 0.62;
            f.da = Math.atan2(moth.y - f.y, moth.x - f.x);
            f.wait = 2.4 + rng() * 1.6;
          }
        }
      }
    } else if (f.k === 'mask') {
      if (lit < 0.25) [vx, vy] = [(ax / d) * pace, (ay / d) * pace];
    } else if (f.k === 'blot') {
      let goal = moth;
      let best = 360;
      for (const e of s.embers) {
        const q = Math.hypot(e.x - f.x, e.y - f.y);
        if (q < best) [best, goal] = [q, e];
      }
      const q = Math.hypot(goal.x - f.x, goal.y - f.y) || 1;
      const v = goal === moth ? pace : pace * 1.7;
      [vx, vy] = [((goal.x - f.x) / q) * v, ((goal.y - f.y) / q) * v];
      if (goal !== moth && q < f.r) {
        goal.t = 99;
        emit('drink', { x: f.x, y: f.y });
      }
    } else if (f.k === 'snuffer') {
      if (f.latched) {
        s.fuel = Math.max(0, s.fuel - dt * 0.07);
        f.x = lamp.x + Math.cos(f.t * 5) * 20;
        f.y = lamp.y + Math.sin(f.t * 5) * 20;
        if (s.lampSpeed() > 330) s.hitFoe(f);
        return;
      }
      [vx, vy] = [(ax / d) * pace + Math.cos(f.t * 4) * 40, (ay / d) * pace + Math.sin(f.t * 4) * 40];
      if (d < 26) {
        f.latched = true;
        emit('latch', {});
      }
    } else if (f.k === 'angler') {
      const q = Math.hypot(moth.x - f.x, moth.y - f.y);
      if (f.dive > 0) {
        f.dive -= dt;
        [vx, vy] = [Math.cos(f.da) * 340, Math.sin(f.da) * 340];
        f.a = f.da;
      } else {
        f.wait -= dt;
        if (q < 130 && f.wait <= 0) {
          f.da = f.a;
          f.dive = 0.36;
          f.wait = 1.7;
          f.awake = true;
          emit('snap', { x: f.x, y: f.y });
        } else if (f.awake && q > 130) [vx, vy] = [((moth.x - f.x) / q) * 46, ((moth.y - f.y) / q) * 46];
      }
    }
    f.x += vx * dt;
    f.y += vy * dt;
    if (f.k === 'angler') [f.x, f.y] = [clamp(f.x, 30, W - 30), clamp(f.y, 30, H - 30)];
    for (const o of s.foes) {
      if (o === f) continue;
      const e = Math.hypot(f.x - o.x, f.y - o.y) || 1;
      if (e < 44) {
        f.x += ((f.x - o.x) / e) * 50 * dt;
        f.y += ((f.y - o.y) / e) * 50 * dt;
      }
    }
    const v = s.lampSpeed();
    // Busy with the boat, they are easy to hit: the string swings wide of whatever is close in
    const open = (boarding || home) && d < 60 ? 34 : 0;
    if (f.cd <= 0 && s.lampStrikes(f.x, f.y, f.r + open)) s.hitFoe(f, lamp.vx / v, lamp.vy / v);
    else if (s.down && has('hotGlass') && Math.hypot(f.x - lamp.x, f.y - lamp.y) < 84) {
      f.burn += dt;
      if (f.burn > 1.2) {
        f.burn = 0;
        s.hitFoe(f);
      }
    }
    // A mask held in the light is only paper
    const harmless = f.k === 'mask' && lit > 0.4;
    if (!f.dead && !harmless && Math.hypot(f.x - moth.x, f.y - moth.y) < f.r * 0.62 + 10) s.hurt(f.k);
  }

  s.step = (dt) => {
    if (s.mode !== 'play' && s.mode !== 'won') return;
    const { moth, lamp, aim } = s;
    s.time += s.mode === 'play' && !s.practice ? dt : 0;
    s.inv = Math.max(0, s.inv - dt);

    if (LANDS[s.land].wind || omen === 'gale') {
      const w = s.wind;
      w.t -= dt;
      if (w.t <= 0) {
        w.on = w.on ? 0 : 1;
        w.t = w.on ? 3 : (omen === 'gale' ? 2 : 6) + rng() * 3;
        if (w.on) {
          const a = rng() * TAU;
          [w.x, w.y] = [Math.cos(a), Math.sin(a) * 0.6];
          emit('wind', {});
          hint('wind', 'The wind takes your lantern first.');
        }
      }
    } else s.wind.on = 0;

    aim.x = clamp(aim.x, 14, W - 14);
    aim.y = clamp(aim.y, 14, H - 14);
    const dx = aim.x - moth.x;
    const dy = aim.y - moth.y;
    const l = Math.hypot(dx, dy) || 1;
    const v = Math.min(390 * (has('quickWings') ? 1.2 : 1), l * 7);
    const ease = Math.min(1, dt * 11);
    moth.vx += ((dx / l) * v + s.wind.on * s.wind.x * 60 - moth.vx) * ease;
    moth.vy += ((dy / l) * v + s.wind.on * s.wind.y * 60 - moth.vy) * ease;
    moth.x = clamp(moth.x + moth.vx * dt, 8, W - 8);
    moth.y = clamp(moth.y + moth.vy * dt, 8, H - 8);
    if (Math.hypot(moth.vx, moth.vy) > 14) moth.a += turnTo(moth.a, Math.atan2(moth.vy, moth.vx)) * Math.min(1, dt * 9);

    fromX = lamp.x;
    fromY = lamp.y;
    const x = moth.x - lamp.x;
    const y = moth.y - lamp.y;
    const q = Math.hypot(x, y) || 1;
    if (s.pull) {
      lamp.vx = (x / q) * 980;
      lamp.vy = (y / q) * 980;
      if (q < 90) {
        s.pull = false;
        lamp.vx *= 0.45;
        lamp.vy *= 0.45;
        if (has('flare')) {
          emit('flare', { x: moth.x, y: moth.y });
          for (const f of [...s.foes]) if (!f.dead && Math.hypot(f.x - moth.x, f.y - moth.y) < 150) s.hitFoe(f);
        }
      }
    } else if (!s.down) {
      const slack = Math.max(0, q - (has('longString') ? 136 : 112));
      lamp.vx += ((x / q) * slack * 30 - (y / q) * 50 + s.wind.on * s.wind.x * 420) * dt;
      lamp.vy += ((y / q) * slack * 30 + (x / q) * 50 + s.wind.on * s.wind.y * 420) * dt;
      const drag = Math.pow(has('longString') ? 0.36 : 0.24, dt);
      lamp.vx *= drag;
      lamp.vy *= drag;
    }
    if (!s.down) {
      lamp.x = clamp(lamp.x + lamp.vx * dt, 6, W - 6);
      lamp.y = clamp(lamp.y + lamp.vy * dt, 6, H - 6);
    }

    for (const p of s.posts) {
      const was = p.lit;
      p.lit = Math.max(0, p.lit - (p.camp ? (dt * (s.wind.on ? 3 : 1)) / CAMPFIRE_SECONDS : dt / 12));
      if (p.camp && was > 0 && p.lit <= 0) {
        emit('fireout', { x: p.x, y: p.y });
        hint('fireout', 'A fire has gone out. The wind eats them; keep going back.');
      }
      // A campfire is generous: flying over it is enough, wherever the string has swung the lantern
      const reached = p.camp ? s.lampTouches(p.x, p.y, 62) || (!s.down && Math.hypot(p.x - moth.x, p.y - moth.y) < 50) : Math.hypot(p.x - lamp.x, p.y - lamp.y) < 58;
      if (reached && p.lit < 0.9) {
        if (p.lit <= 0) emit('post', { x: p.x, y: p.y, all: p.camp && s.posts.every((o) => o === p || o.lit > 0) });
        p.lit = 1;
        if (!p.camp) hint('post', 'Your lantern lights the street lamps. They burn a while.');
      }
    }
    if (s.mode === 'won') return;
    if (s.practice) {
      stepPractice(dt);
      return;
    }

    if (s.down) {
      s.downTime += dt;
      if (s.downTime >= LURE_SECONDS && s.downTime - dt < LURE_SECONDS) {
        emit('bored', {});
        hint('bored', 'A lantern left alone stops fooling them. Pull it back.');
      }
    }
    // Left on the ground it burns faster, so the lure is a move and not a home
    s.fuel = Math.max(0, s.fuel - ((s.down && !has('hotGlass') ? 1.6 : 1) * (s.endless ? 1 + s.watch * 0.05 : 1) * dt) / (has('slowWick') ? 25 : 18));
    if (s.fuel < 0.35) hint('dim', 'Your light is dying. Gather the embers they leave.');
    if (s.kills >= 3 && s.time > 9) hint('drop', 'Set the lantern down. They gather round it. Then pull it back through them.');

    direct(dt);
    if (s.mode !== 'play') return;
    stepFire(dt);
    stepMoths(dt);
    stepBoat(dt);
    stepHouses(dt);
    stepSeal(dt);
    if (s.mode !== 'play') return;
    for (const f of [...s.foes]) if (!f.dead) stepFoe(f, dt);
    s.foes = s.foes.filter((f) => !f.dead);
    if (s.boss) stepBoss(s, dt);
    if (s.mode !== 'play') return;

    if (has('firefly')) {
      const b = s.firefly;
      b.a += dt * 2.4;
      b.cd -= dt;
      b.x = moth.x + Math.cos(b.a) * 56;
      b.y = moth.y + Math.sin(b.a) * 56;
      if (b.cd <= 0) {
        const f = s.foes.find((o) => Math.hypot(o.x - moth.x, o.y - moth.y) < 105);
        if (f) {
          b.cd = 7;
          emit('zap', { x: f.x, y: f.y });
          s.hitFoe(f);
          s.foes = s.foes.filter((o) => !o.dead);
        }
      }
    }

    for (const e of s.embers) {
      e.t += dt;
      const a = moth.x - e.x;
      const b = moth.y - e.y;
      const d = Math.hypot(a, b) || 1;
      if (d < (has('emberCall') ? 1e4 : 120)) {
        e.x += (a / d) * 330 * dt;
        e.y += (b / d) * 330 * dt;
      }
      if (d < 26 && e.t < 90) {
        s.fuel = Math.min(1, s.fuel + EMBER_LIGHT * (has('richEmbers') ? 1.8 : 1));
        e.t = 99;
        emit('ember', {});
      }
    }
    s.embers = s.embers.filter((e) => e.t < 14);
  };

  s.score = () => s.kills * 10 + Math.floor(s.time);
  return s;
}

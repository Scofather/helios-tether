import { normalize, angleDiff, clamp, distToSegment } from './math.js';

let nextEnemyId = 1;

export const ENEMY_TYPES = {
  swarmer: {
    type: 'swarmer',
    name: 'Swarmer Drone',
    hp: 26,
    speed: 178,
    radius: 13,
    contactDamage: 12,
    score: 30,
    flux: 10,
    color: '#ff5f7e',
  },
  lancer: {
    type: 'lancer',
    name: 'Aegis Lancer',
    hp: 68,
    speed: 115,
    radius: 18,
    contactDamage: 18,
    shieldHalfArc: (70 * Math.PI) / 180,
    shieldReduction: 0.75,
    score: 75,
    flux: 22,
    color: '#38bdf8',
  },
  sniper: {
    type: 'sniper',
    name: 'Sniper Prism',
    hp: 48,
    speed: 126,
    radius: 15,
    contactDamage: 10,
    telegraphDuration: 1.1,
    attackCooldown: 2.8,
    railSpeed: 790,
    railDamage: 22,
    score: 85,
    flux: 24,
    color: '#fb7185',
  },
  leech: {
    type: 'leech',
    name: 'Leech Weaver',
    hp: 52,
    speed: 158,
    radius: 15,
    contactDamage: 11,
    latchRadius: 36,
    drainPerSec: 10,
    score: 70,
    flux: 20,
    color: '#a3e635',
  },
  splitter: {
    type: 'splitter',
    name: 'Volatile Splitter',
    hp: 82,
    speed: 96,
    radius: 21,
    contactDamage: 19,
    score: 95,
    flux: 26,
    color: '#f59e0b',
  },
  shard: {
    type: 'shard',
    name: 'Splitter Micro-Shard',
    hp: 18,
    speed: 225,
    radius: 9,
    contactDamage: 9,
    score: 15,
    flux: 5,
    color: '#fbbf24',
  },
  boss_warden: {
    type: 'boss_warden',
    name: 'Eclipse Warden',
    isBoss: true,
    hp: 850,
    speed: 86,
    radius: 42,
    contactDamage: 26,
    score: 650,
    flux: 130,
    color: '#e879f9',
  },
  boss_leviathan: {
    type: 'boss_leviathan',
    name: 'Chrono Leviathan',
    isBoss: true,
    hp: 1550,
    speed: 74,
    radius: 50,
    contactDamage: 30,
    score: 1200,
    flux: 200,
    color: '#f97316',
    beamTelegraph: 0.95,
    beamDuration: 1.6,
    beamSweep: 1.0,
    beamCooldown: 6.5,
    beamDamage: 22,
  },
  boss_umbra: {
    type: 'boss_umbra',
    name: 'Umbra Weaver',
    isBoss: true,
    hp: 1700,
    speed: 82,
    radius: 46,
    contactDamage: 28,
    score: 1600,
    flux: 230,
    color: '#818cf8',
    veilReduction: 0.8, // cannon damage ignored until the tether or a slam tears the veil
    exposedFor: 2.5,
    ringGap: 0.42, // radians either side of the opening
    pullWindup: 0.7,
    pullDuration: 1.5,
    pullSpeed: 165,
  },
};

// Shown the first time a player ever meets each type. `bit` is its place in the save: never reorder.
export const FIRST_SIGHT = {
  lancer: { bit: 0, tip: 'Its shield stops bolts from the front. Use the tether.' },
  sniper: { bit: 1, tip: 'It locks its aim just before firing. Sidestep the line.' },
  leech: { bit: 2, tip: 'It drains your Core. Recall or vent to shake it off.' },
  splitter: { bit: 3, tip: 'Shot, it bursts into shards. The tether kills it cleanly.' },
  boss_warden: { bit: 4, tip: 'Hit between its turning shields, or use the tether.' },
  boss_leviathan: { bit: 5, tip: 'Later it sweeps a beam. Hide behind your Core.' },
  boss_umbra: { bit: 6, tip: 'Bolts barely scratch it until the tether tears its veil.' },
};

const WARDEN_LUNGE_WINDUP = 0.5;
const BEAM_LENGTH = 1500;
const BEAM_HALF_WIDTH = 9;

// Per-frame smoothing factors are tuned at 60 FPS; this makes them hold at any refresh rate.
const perFrame = (factor, dt) => Math.pow(factor, dt * 60);

/** The Leviathan's beam as a line segment. The Helios Core blocks it, so the Core doubles as cover. */
export function getBeamSegment(enemy, core) {
  const dx = Math.cos(enemy.beamAngle);
  const dy = Math.sin(enemy.beamAngle);
  const along = (core.x - enemy.x) * dx + (core.y - enemy.y) * dy;
  const side = Math.abs((core.x - enemy.x) * -dy + (core.y - enemy.y) * dx);
  const blocked = along > 0 && side <= core.radius + 4;
  const length = blocked ? along : BEAM_LENGTH;
  return { x1: enemy.x, y1: enemy.y, x2: enemy.x + dx * length, y2: enemy.y + dy * length, blocked };
}

/** True while the Core's shadow is what keeps a circle out of a live beam. */
export function coreShieldsFromBeam(enemy, core, x, y, radius) {
  if (enemy.beamTimer <= 0 || !getBeamSegment(enemy, core).blocked) return false;
  const nowhere = { x: -1e6, y: -1e6, radius: 0 };
  return beamHitsCircle(enemy, nowhere, x, y, radius) && !beamHitsCircle(enemy, core, x, y, radius);
}

export function beamHitsCircle(enemy, core, x, y, radius) {
  if (enemy.beamTimer <= 0) return false;
  const seg = getBeamSegment(enemy, core);
  return distToSegment(x, y, seg.x1, seg.y1, seg.x2, seg.y2).dist <= radius + BEAM_HALF_WIDTH;
}

export function createEnemy(type, x, y, waveScale = 1, eliteMod = null) {
  const def = ENEMY_TYPES[type] || ENEMY_TYPES.swarmer;
  let hpMult = waveScale;
  let speedMult = 1;
  if (eliteMod === 'armored') hpMult *= 1.45;
  if (eliteMod === 'haste') speedMult *= 1.3;
  if (eliteMod === 'volatile') hpMult *= 1.2;

  const maxHp = Math.round(def.hp * hpMult);
  return {
    id: nextEnemyId++,
    type: def.type,
    name: eliteMod ? `${eliteMod[0].toUpperCase() + eliteMod.slice(1)} ${def.name}` : def.name,
    isBoss: Boolean(def.isBoss),
    elite: eliteMod,
    x,
    y,
    vx: 0,
    vy: 0,
    facing: 0,
    hp: maxHp,
    maxHp,
    speed: def.speed * speedMult,
    radius: def.radius,
    contactDamage: def.contactDamage,
    score: Math.round(def.score * (eliteMod ? 1.4 : 1)),
    flux: Math.round(def.flux * (eliteMod ? 1.35 : 1)),
    color: def.color,
    // AI & combat timers
    attackTimer: def.isBoss ? 1.3 : (def.attackCooldown || 2.0) * 0.65,
    telegraphing: false,
    telegraphTimer: 0,
    aimAngle: 0,
    latched: false,
    phase: 1,
    volleyCount: 0,
    shieldRot: 0,
    lungeTimer: 0,
    lungeWindup: 0,
    lungeAngle: 0,
    beamCooldown: 1.2,
    beamTelegraph: 0,
    beamTimer: 0,
    beamAngle: 0,
    beamDir: 1,
    exposedTimer: 0,
    pullWindup: 0,
    pullTimer: 0,
    tetherHitCooldown: 0,
    auraHitCooldown: 0,
    slamHitCooldown: 0,
    freezeTimer: 0,
    stunTimer: 0,
    flingTimer: 0, // knocked loose by a slam: slides far and hurts what it hits
    burnTimer: 0,
    burnDps: 0,
    hitFlash: 0,
  };
}

/**
 * Applies damage to an enemy, respecting Lancer/Warden directional shields
 * and Splitter clean-sever vs messy cannon fragmentation.
 * @param {object} enemy
 * @param {number} rawDamage
 * @param {'cannon'|'tether'|'slam'|'vent'|'aura'|'arc'} sourceType
 * @param {number} hitDirectionFromEnemy Angle from enemy center toward the attacker/incoming bolt
 */
export function applyDamageToEnemy(enemy, rawDamage, sourceType, hitDirectionFromEnemy = 0) {
  if (enemy.hp <= 0) {
    return { dealt: 0, shielded: false, killed: false, cleanSever: false, spawned: [] };
  }

  let dealt = rawDamage;
  let shielded = false;

  if (sourceType === 'cannon') {
    if (enemy.type === 'lancer') {
      const halfArc = ENEMY_TYPES.lancer.shieldHalfArc;
      if (Math.abs(angleDiff(hitDirectionFromEnemy, enemy.facing)) <= halfArc) {
        shielded = true;
        dealt = Math.max(1, Math.round(rawDamage * (1 - ENEMY_TYPES.lancer.shieldReduction)));
      }
    } else if (enemy.type === 'boss_warden') {
      // Warden has two rotating 55-deg orbital shield arcs at shieldRot and shieldRot + PI
      const arc = (55 * Math.PI) / 180;
      const d1 = Math.abs(angleDiff(hitDirectionFromEnemy, enemy.shieldRot));
      const d2 = Math.abs(angleDiff(hitDirectionFromEnemy, enemy.shieldRot + Math.PI));
      if (d1 <= arc || d2 <= arc) {
        shielded = true;
        dealt = Math.max(1, Math.round(rawDamage * 0.35));
      }
    } else if (enemy.type === 'boss_umbra' && enemy.exposedTimer <= 0) {
      shielded = true;
      dealt = Math.max(1, Math.round(rawDamage * (1 - ENEMY_TYPES.boss_umbra.veilReduction)));
    }
  } else if (enemy.type === 'boss_umbra' && (sourceType === 'tether' || sourceType === 'slam')) {
    enemy.exposedTimer = ENEMY_TYPES.boss_umbra.exposedFor;
  }

  enemy.hp = Math.max(0, enemy.hp - dealt);
  enemy.hitFlash = 0.11;

  const killed = enemy.hp <= 0;
  const cleanSeverSources = new Set(['tether', 'slam', 'vent']);
  const cleanSever = killed && enemy.type === 'splitter' && cleanSeverSources.has(sourceType);
  const spawned = [];

  if (killed && enemy.type === 'splitter' && !cleanSever) {
    for (let i = 0; i < 3; i++) {
      const angle = (Math.PI * 2 * i) / 3 + 0.35;
      const shard = createEnemy('shard', enemy.x + Math.cos(angle) * 14, enemy.y + Math.sin(angle) * 14);
      shard.vx = Math.cos(angle) * 180;
      shard.vy = Math.sin(angle) * 180;
      spawned.push(shard);
    }
  }

  return { dealt, shielded, killed, cleanSever, spawned };
}

export function stepEnemyAI(enemy, context, dt) {
  const projectiles = [];
  const spawned = [];
  const cues = []; // attack warnings, for sound
  let leechDrain = 0;
  if (enemy.hp <= 0 || dt <= 0) {
    return { projectiles, leechDrain, spawned, cues };
  }

  const { ship, core, arenaWidth = 1280, arenaHeight = 720 } = context;

  enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
  enemy.tetherHitCooldown = Math.max(0, enemy.tetherHitCooldown - dt);
  enemy.auraHitCooldown = Math.max(0, enemy.auraHitCooldown - dt);
  enemy.slamHitCooldown = Math.max(0, enemy.slamHitCooldown - dt);

  if (enemy.type === 'leech' && (core.mode === 'recalling' || enemy.freezeTimer > 0 || enemy.stunTimer > 0)) {
    if (enemy.latched) {
      enemy.latched = false;
      enemy.stunTimer = Math.max(enemy.stunTimer, 0.7);
      const push = normalize(enemy.x - core.x, enemy.y - core.y);
      enemy.vx = (push.len > 0 ? push.x : 1) * 220;
      enemy.vy = (push.len > 0 ? push.y : 0) * 220;
    }
  }

  enemy.exposedTimer = Math.max(0, enemy.exposedTimer - dt);

  if (enemy.burnTimer > 0) {
    enemy.burnTimer = Math.max(0, enemy.burnTimer - dt);
    enemy.hp = Math.max(1, enemy.hp - enemy.burnDps * dt);
  }

  if (enemy.freezeTimer > 0) {
    enemy.freezeTimer = Math.max(0, enemy.freezeTimer - dt);
    return { projectiles, leechDrain: 0, spawned, cues };
  }

  if (enemy.stunTimer > 0) {
    enemy.stunTimer = Math.max(0, enemy.stunTimer - dt);
    enemy.x = clamp(enemy.x + enemy.vx * dt, enemy.radius, arenaWidth - enemy.radius);
    enemy.y = clamp(enemy.y + enemy.vy * dt, enemy.radius, arenaHeight - enemy.radius);
    enemy.flingTimer = Math.max(0, enemy.flingTimer - dt);
    const slide = perFrame(enemy.flingTimer > 0 ? 0.97 : 0.88, dt);
    enemy.vx *= slide;
    enemy.vy *= slide;
    return { projectiles, leechDrain: 0, spawned, cues };
  }

  const toShip = normalize(ship.x - enemy.x, ship.y - enemy.y);
  const targetAngle = Math.atan2(ship.y - enemy.y, ship.x - enemy.x);

  if (enemy.type === 'swarmer' || enemy.type === 'shard' || enemy.type === 'splitter') {
    enemy.facing = targetAngle;
    const keep = perFrame(0.82, dt);
    enemy.vx = enemy.vx * keep + toShip.x * enemy.speed * (1 - keep);
    enemy.vy = enemy.vy * keep + toShip.y * enemy.speed * (1 - keep);
    enemy.x += enemy.vx * dt;
    enemy.y += enemy.vy * dt;
  } else if (enemy.type === 'lancer') {
    // Turn facing gradually so flanking the shield feels earned and responsive
    const diff = angleDiff(targetAngle, enemy.facing);
    const maxTurn = 2.1 * dt;
    enemy.facing += clamp(diff, -maxTurn, maxTurn);
    enemy.vx = Math.cos(enemy.facing) * enemy.speed;
    enemy.vy = Math.sin(enemy.facing) * enemy.speed;
    enemy.x += enemy.vx * dt;
    enemy.y += enemy.vy * dt;
  } else if (enemy.type === 'sniper') {
    const def = ENEMY_TYPES.sniper;
    if (enemy.telegraphing) {
      enemy.vx *= perFrame(0.8, dt);
      enemy.vy *= perFrame(0.8, dt);
      enemy.telegraphTimer -= dt;
      // Track player slightly during first half of telegraph, lock angle for last 0.45s so dash dodges cleanly
      if (enemy.telegraphTimer > 0.45) {
        enemy.aimAngle = targetAngle;
      }
      enemy.facing = enemy.aimAngle;
      if (enemy.telegraphTimer <= 0) {
        enemy.telegraphing = false;
        enemy.attackTimer = def.attackCooldown;
        projectiles.push({
          x: enemy.x + Math.cos(enemy.aimAngle) * (enemy.radius + 6),
          y: enemy.y + Math.sin(enemy.aimAngle) * (enemy.radius + 6),
          vx: Math.cos(enemy.aimAngle) * def.railSpeed,
          vy: Math.sin(enemy.aimAngle) * def.railSpeed,
          radius: 5,
          damage: def.railDamage,
          color: '#fb7185',
          kind: 'rail',
          sourceName: 'Sniper Prism Rail',
          ttl: 2.2,
        });
      }
    } else {
      enemy.facing = targetAngle;
      // Maintain preferred standoff distance (360-450px)
      let moveX = -toShip.y * 0.55;
      let moveY = toShip.x * 0.55;
      if (toShip.len < 340) {
        moveX -= toShip.x * 0.85;
        moveY -= toShip.y * 0.85;
      } else if (toShip.len > 450) {
        moveX += toShip.x * 0.85;
        moveY += toShip.y * 0.85;
      }
      const m = normalize(moveX, moveY);
      enemy.vx = m.x * enemy.speed;
      enemy.vy = m.y * enemy.speed;
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;

      enemy.attackTimer -= dt;
      if (enemy.attackTimer <= 0) {
        enemy.telegraphing = true;
        enemy.telegraphTimer = def.telegraphDuration;
        enemy.aimAngle = targetAngle;
        cues.push('sniper_charge');
      }
    }
  } else if (enemy.type === 'leech') {
    const def = ENEMY_TYPES.leech;
    if (core.mode === 'recalling') {
      if (enemy.latched) {
        enemy.latched = false;
        enemy.stunTimer = 0.7;
        const push = normalize(enemy.x - core.x, enemy.y - core.y);
        enemy.vx = (push.len > 0 ? push.x : 1) * 220;
        enemy.vy = (push.len > 0 ? push.y : 0) * 220;
      }
    } else {
      const toCore = normalize(core.x - enemy.x, core.y - enemy.y);
      enemy.facing = Math.atan2(core.y - enemy.y, core.x - enemy.x);
      if (toCore.len <= def.latchRadius) {
        enemy.latched = true;
        // Orbit tightly around core while draining
        const orbitAngle = Math.atan2(enemy.y - core.y, enemy.x - core.x) + 3.2 * dt;
        enemy.x = core.x + Math.cos(orbitAngle) * 24;
        enemy.y = core.y + Math.sin(orbitAngle) * 24;
        leechDrain = def.drainPerSec * dt;
      } else {
        enemy.latched = false;
        enemy.vx = toCore.x * enemy.speed;
        enemy.vy = toCore.y * enemy.speed;
        enemy.x += enemy.vx * dt;
        enemy.y += enemy.vy * dt;
      }
    }
  } else if (enemy.type === 'boss_warden') {
    if (enemy.hp < enemy.maxHp * 0.5) enemy.phase = 2;
    enemy.shieldRot += (enemy.phase === 2 ? 1.85 : 1.2) * dt;
    enemy.facing = targetAngle;

    if (enemy.lungeWindup > 0) {
      // Hold still and show the line of attack before charging down it
      enemy.lungeWindup -= dt;
      enemy.vx = 0;
      enemy.vy = 0;
      if (enemy.lungeWindup <= 0) {
        enemy.lungeTimer = 0.38;
        enemy.vx = Math.cos(enemy.lungeAngle) * 520;
        enemy.vy = Math.sin(enemy.lungeAngle) * 520;
      }
    } else if (enemy.lungeTimer > 0) {
      enemy.lungeTimer -= dt;
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
    } else {
      // Strafe smoothly toward ideal mid-range
      const desired = toShip.len > 260 ? 1 : -0.4;
      enemy.vx = (toShip.x * desired - toShip.y * 0.65) * enemy.speed;
      enemy.vy = (toShip.y * desired + toShip.x * 0.65) * enemy.speed;
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
    }

    enemy.attackTimer -= dt;
    if (enemy.attackTimer <= 0) {
      enemy.attackTimer = enemy.phase === 2 ? 1.45 : 1.95;
      const count = enemy.phase === 2 ? 10 : 8;
      for (let i = 0; i < count; i++) {
        const a = targetAngle + (Math.PI * 2 * i) / count;
        projectiles.push({
          x: enemy.x + Math.cos(a) * (enemy.radius + 6),
          y: enemy.y + Math.sin(a) * (enemy.radius + 6),
          vx: Math.cos(a) * 320,
          vy: Math.sin(a) * 320,
          radius: 7,
          damage: 16,
          color: '#e879f9',
          kind: 'orb',
          sourceName: 'Eclipse Warden Plasma Volley',
          ttl: 3.5,
        });
      }
      // Every second volley in phase 2 is followed by a telegraphed lunge
      enemy.volleyCount += 1;
      if (enemy.phase === 2 && enemy.volleyCount % 2 === 0) {
        enemy.lungeWindup = WARDEN_LUNGE_WINDUP;
        enemy.lungeAngle = targetAngle;
        cues.push('lunge_windup');
      }
    }
  } else if (enemy.type === 'boss_leviathan') {
    if (enemy.hp < enemy.maxHp * 0.45) enemy.phase = 2;
    enemy.shieldRot -= (enemy.phase === 2 ? 1.4 : 0.9) * dt;
    enemy.facing = targetAngle;

    // Overdrive: hold position and sweep a beam through where the player was standing.
    // Dash through it, outrun it, or keep the Helios Core in between.
    const def = ENEMY_TYPES.boss_leviathan;
    if (enemy.beamTelegraph > 0 || enemy.beamTimer > 0) {
      if (enemy.beamTelegraph > 0) {
        enemy.beamTelegraph -= dt;
        if (enemy.beamTelegraph <= 0) {
          enemy.beamTelegraph = 0;
          enemy.beamTimer = def.beamDuration;
          cues.push('beam_fire');
        }
      } else {
        enemy.beamTimer = Math.max(0, enemy.beamTimer - dt);
        enemy.beamAngle += (enemy.beamDir * def.beamSweep * dt) / def.beamDuration;
      }
      enemy.facing = enemy.beamAngle;
      return { projectiles, leechDrain, spawned, cues };
    }
    if (enemy.phase === 2) {
      enemy.beamCooldown -= dt;
      if (enemy.beamCooldown <= 0) {
        enemy.beamCooldown = def.beamCooldown;
        enemy.beamTelegraph = def.beamTelegraph;
        enemy.beamDir = -enemy.beamDir;
        enemy.beamAngle = targetAngle - (enemy.beamDir * def.beamSweep) / 2;
        cues.push('beam_charge');
        return { projectiles, leechDrain, spawned, cues };
      }
    }

    enemy.vx = (toShip.x * 0.7 + Math.cos(enemy.shieldRot) * 0.6) * enemy.speed;
    enemy.vy = (toShip.y * 0.7 + Math.sin(enemy.shieldRot) * 0.6) * enemy.speed;
    enemy.x += enemy.vx * dt;
    enemy.y += enemy.vy * dt;

    enemy.attackTimer -= dt;
    if (enemy.attackTimer <= 0) {
      enemy.attackTimer = enemy.phase === 2 ? 1.15 : 1.65;
      enemy.volleyCount = (enemy.volleyCount || 0) + 1;
      // Aimed 5-fan spear volley
      const spread = 0.18;
      for (let k = -2; k <= 2; k++) {
        const a = targetAngle + k * spread;
        projectiles.push({
          x: enemy.x + Math.cos(a) * (enemy.radius + 8),
          y: enemy.y + Math.sin(a) * (enemy.radius + 8),
          vx: Math.cos(a) * (enemy.phase === 2 ? 430 : 370),
          vy: Math.sin(a) * (enemy.phase === 2 ? 430 : 370),
          radius: 7,
          damage: 18,
          color: '#fb923c',
          kind: 'spear',
          sourceName: 'Chrono Leviathan Nova Spear',
          ttl: 3.4,
        });
      }
      // Spiral flank orbs rotating with shieldRot
      for (let s = 0; s < 4; s++) {
        const sa = enemy.shieldRot + (Math.PI * 0.5) * s;
        projectiles.push({
          x: enemy.x + Math.cos(sa) * (enemy.radius + 6),
          y: enemy.y + Math.sin(sa) * (enemy.radius + 6),
          vx: Math.cos(sa) * 265,
          vy: Math.sin(sa) * 265,
          radius: 6,
          damage: 15,
          color: '#facc15',
          kind: 'orb',
          sourceName: 'Chrono Leviathan Spiral Pulse',
          ttl: 3.6,
        });
      }
      // Every 2nd cycle deploy twin swarmer drone pods
      if (enemy.volleyCount % 2 === 0) {
        for (const side of [-1, 1]) {
          const px = clamp(enemy.x + side * 56, 30, arenaWidth - 30);
          const py = clamp(enemy.y + 24, 30, arenaHeight - 30);
          spawned.push(createEnemy('swarmer', px, py));
        }
      }
    }
  }

  if (enemy.type === 'boss_umbra') {
    const def = ENEMY_TYPES.boss_umbra;
    if (enemy.hp < enemy.maxHp * 0.5) enemy.phase = 2;
    enemy.facing = targetAngle;
    enemy.shieldRot += 0.8 * dt;

    // A closing ring of orbs with one opening: line up with it, or dash the tether through the wall
    const fireRing = (gapAngle, speed) => {
      const count = 26;
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count;
        if (Math.abs(angleDiff(a, gapAngle)) < def.ringGap) continue;
        projectiles.push({
          x: enemy.x + Math.cos(a) * (enemy.radius + 6),
          y: enemy.y + Math.sin(a) * (enemy.radius + 6),
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          radius: 7,
          damage: 16,
          color: '#a5b4fc',
          kind: 'orb',
          sourceName: 'Umbra Weaver Ring',
          ttl: 5,
        });
      }
      cues.push('ring_fire');
    };

    if (enemy.pullWindup > 0) {
      enemy.pullWindup = Math.max(0, enemy.pullWindup - dt);
      if (enemy.pullWindup === 0) enemy.pullTimer = def.pullDuration;
    } else if (enemy.pullTimer > 0) {
      enemy.pullTimer = Math.max(0, enemy.pullTimer - dt);
      if (enemy.pullTimer === 0) fireRing(targetAngle + (enemy.volleyCount % 2 ? 0.7 : -0.7), 230);
    } else {
      const desired = toShip.len > 300 ? 1 : -0.3;
      enemy.vx = (toShip.x * desired + toShip.y * 0.7) * enemy.speed;
      enemy.vy = (toShip.y * desired - toShip.x * 0.7) * enemy.speed;
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
      enemy.attackTimer -= dt;
      if (enemy.attackTimer <= 0) {
        enemy.volleyCount += 1;
        enemy.attackTimer = enemy.phase === 2 ? 1.7 : 2.3;
        if (enemy.volleyCount % 3 === 0) {
          enemy.pullWindup = def.pullWindup;
          cues.push('pull_windup');
        } else {
          fireRing(targetAngle + (enemy.volleyCount % 2 ? 0.5 : -0.5), enemy.phase === 2 ? 270 : 225);
        }
      }
    }
  }

  enemy.x = clamp(enemy.x, enemy.radius, arenaWidth - enemy.radius);
  enemy.y = clamp(enemy.y, enemy.radius, arenaHeight - enemy.radius);

  return { projectiles, leechDrain, spawned, cues };
}

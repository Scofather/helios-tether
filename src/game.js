import {
  clamp,
  vecLen,
  normalize,
  distToSegment,
  angleDiff,
  stepTetherCore,
} from './math.js';
import {
  createReactor,
  getHeatZone,
  getReactorMultipliers,
  addReactorHeat,
  canAssistFire,
  tryControlledVent,
  stepReactor,
} from './reactor.js';
import {
  createEnemy,
  applyDamageToEnemy,
  stepEnemyAI,
  beamHitsCircle,
  coreShieldsFromBeam,
  ENEMY_TYPES,
  FIRST_SIGHT,
} from './enemies.js';
import {
  UPGRADES,
  rollUpgradeChoices,
  computePlayerStats,
} from './upgrades.js';
import {
  createSeededRng,
  generateRandomSeedLabel,
  getDailySeedString,
  getThreatLevel,
  buildWavePlan,
  pickSafePerimeterSpawn,
} from './director.js';
import {
  loadSave,
  writeSave,
  purchaseWorkshopUpgrade,
  recordRunResult,
  writeCheckpoint,
  loadCheckpoint,
  MAX_WAVE_RETRIES,
} from './storage.js';
import { findCompletedContracts } from './contracts.js';
import { createTraining, getTrainingStep, advanceTraining, cannonAllowed, TRAINING_DONE_SECONDS } from './training.js';
import { REPAIR_HULL, rollPacts, applyPacts } from './pacts.js';

export const ARENA_WIDTH = 1280;
export const ARENA_HEIGHT = 720;

export const CHAIN_WINDOW = 2.6;
export const SUPERNOVA_HEAT = 90;
const PRESS_KEYS = ['dashPressed', 'anchorPressed', 'ventPressed', 'toggleAutoFire'];
const FLING_SPEED = 640;
const FLING_TIME = 0.5;

export function getChainMultiplier(chain) {
  return 1 + Math.min(10, Math.max(0, chain - 1)) * 0.1;
}

export function createGame(options = {}) {
  const {
    storage,
    onRoundEnd = () => {},
    onEvent = () => {},
    getTuning = () => null,
  } = options;

  let save = loadSave(storage);
  const maxRanks = Object.fromEntries(Object.values(UPGRADES).map((u) => [u.id, u.maxRanks]));
  let checkpoint = loadCheckpoint(maxRanks, storage);
  let roundEndSent = false;
  let lootRng = Math.random;
  let lastHeatZone = 'cold';
  let lastTuningKey = '';
  const heldPresses = new Set();

  const state = {
    mode: 'title', // 'title' | 'playing' | 'levelup' | 'pact' | 'paused' | 'gameover'
    chassisId: 'vanguard',
    seed: 'SOLAR-1000',
    time: 0,
    wave: 1,
    waveBannerTimer: 0,
    waveClearTimer: 0,
    isBossWave: false,
    score: 0,
    kills: 0,
    tetherKills: 0,
    cleanSevers: 0,
    // Tether kills in quick succession; each link adds 10% score, up to double
    chain: 0,
    chainTimer: 0,
    bestChain: 0,
    techniques: {}, // uses this run, by name
    theme: null,
    wind: null,
    rerolls: 0,
    draftRolls: 0,
    // Tracked for contracts
    lockouts: 0,
    waveHullDamage: 0,
    waveShots: 0,
    contractsDone: [],
    training: null, // set while the lesson runs instead of waves
    level: 1,
    flux: 0,
    nextLevelFlux: 60,
    acquiredUpgrades: {},
    upgradeChoices: [],
    pacts: [], // ids taken this run
    pactChoices: [],
    stats: applyPacts(computePlayerStats('vanguard', {}, save.workshop), []),
    reactor: createReactor(),
    ship: {
      x: ARENA_WIDTH * 0.5,
      y: ARENA_HEIGHT * 0.5,
      vx: 0,
      vy: 0,
      angle: -Math.PI * 0.5,
      radius: 15,
      hp: 100,
      maxHp: 100,
      shield: 0,
      maxShield: 25,
      invulnTimer: 0,
      dashTimer: 0,
      dashCooldownTimer: 0,
      dashDirX: 1,
      dashDirY: 0,
      fireTimer: 0,
      reactiveCooldown: 0,
      autoFire: false,
    },
    core: {
      x: ARENA_WIDTH * 0.5 - 150,
      y: ARENA_HEIGHT * 0.5,
      vx: 0,
      vy: 0,
      radius: 20,
      mode: 'orbit', // 'orbit' | 'anchored' | 'recalling'
      binaryAngle: 0,
      arcTimer: 0.3,
      charge: 0, // enemy shots soaked up while anchored
      loopAngle: 0, // signed turn flown around the anchored Core so far
      loopRadius: 0,
      loopFrom: null,
    },
    pendingSpawns: [],
    waveElapsed: 0,
    enemies: [],
    playerBolts: [],
    enemyProjectiles: [],
    pickups: [],
    particles: [],
    rings: [],
    arcs: [],
    floatingTexts: [],
    // Game-feel camera trauma & hitstop (tracked in unscaled time)
    trauma: 0,
    shakeTime: 0,
    hitStopTimer: 0,
    killedBy: '',
    lastRunSummary: null,
  };

  function emit(type, detail = {}) {
    onEvent(type, detail);
  }

  function addTrauma(amount) {
    if (save.settings?.reduceShake) return;
    state.trauma = Math.min(1, state.trauma + Math.max(0, amount));
  }

  function triggerHitStop(duration) {
    // Do not stack/extend during active hit-stop (per game-feel skill)
    if (state.hitStopTimer > 0) return;
    state.hitStopTimer = Math.min(0.11, duration);
  }

  function addFloatingText(x, y, text, color = '#f8fafc', scale = 1) {
    if (state.floatingTexts.length > 36) state.floatingTexts.shift();
    state.floatingTexts.push({
      x,
      y,
      vy: -42,
      text,
      color,
      scale,
      ttl: 0.8,
      maxTtl: 0.8,
    });
  }

  function spawnBurst(x, y, color, count = 10, speed = 170) {
    const cap = 220;
    for (let i = 0; i < count; i++) {
      if (state.particles.length >= cap) state.particles.shift();
      const a = (Math.PI * 2 * i) / count + (i % 3) * 0.21;
      const spd = speed * (0.45 + ((i * 37) % 100) / 110);
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color,
        size: 2 + (i % 3),
        ttl: 0.38 + (i % 4) * 0.08,
        maxTtl: 0.62,
      });
    }
  }

  function addRing(x, y, maxRadius, color, duration = 0.35) {
    state.rings.push({ x, y, radius: 12, maxRadius, color, ttl: duration, maxTtl: duration });
  }

  function recomputeStats() {
    const prevMaxHp = state.stats.maxHp;
    const prevMaxShield = state.stats.maxShield;
    const next = applyPacts(computePlayerStats(state.chassisId, state.acquiredUpgrades, save.workshop), state.pacts);

    // Apply live Mable debug tuning multipliers if present
    const tuning = getTuning();
    if (tuning) {
      if (Number.isFinite(tuning.shipSpeedMult)) next.moveSpeed *= tuning.shipSpeedMult;
      if (Number.isFinite(tuning.cannonDamageMult)) next.cannonDamage = Math.round(next.cannonDamage * tuning.cannonDamageMult);
      if (Number.isFinite(tuning.tetherDpsMult)) next.tetherDps *= tuning.tetherDpsMult;
      if (Number.isFinite(tuning.coolRateMult)) next.coolRate *= tuning.coolRateMult;
    }

    state.stats = next;
    state.ship.maxHp = next.maxHp;
    state.ship.hp = Math.min(state.ship.hp, next.maxHp);
    state.ship.shield = Math.min(state.ship.shield, next.maxShield);
    state.ship.maxShield = next.maxShield;
    if (next.maxHp > prevMaxHp) {
      state.ship.hp = Math.min(next.maxHp, state.ship.hp + (next.maxHp - prevMaxHp));
    }
    if (next.maxShield > prevMaxShield) {
      state.ship.shield = Math.min(next.maxShield, state.ship.shield + (next.maxShield - prevMaxShield));
    }

    state.reactor.coolRate = next.coolRate;
    state.reactor.overclockMin = next.overclockMin;
    state.reactor.overclockMax = next.overclockMax;
    state.reactor.overclockBonus = next.overclockBonus;
    state.reactor.minVentHeat = next.minVentHeat;
  }

  // Every enemy joins the fight through here so splitter shards and boss pods scale like the rest
  function addEnemies(list) {
    const threat = getThreatLevel(state.wave);
    const damageMult = threat.damageMult * state.stats.enemyDamageMult;
    for (const e of list) {
      e.damageMult = damageMult;
      e.contactDamage = Math.round(e.contactDamage * damageMult);
      if (!e.isBoss) e.speed *= threat.speedMult * (state.theme === 'storm' ? 1.12 : 1);
      state.enemies.push(e);
      const intro = FIRST_SIGHT[e.type];
      if (intro && !state.training && !(save.seenEnemies & (1 << intro.bit))) {
        save.seenEnemies |= 1 << intro.bit;
        writeSave(save, storage);
        emit('first_sight', { name: ENEMY_TYPES[e.type].name, tip: intro.tip });
      }
    }
  }

  function checkContracts(moment = {}) {
    if (state.training) return;
    const done = findCompletedContracts(save.contracts, {
      wave: state.wave,
      bestChain: state.bestChain,
      cleanSevers: state.cleanSevers,
      lockouts: state.lockouts,
      waveHullDamage: state.waveHullDamage,
      waveShots: state.waveShots,
      isDaily: state.seed === getDailySeedString(),
      ...moment,
    });
    if (done.length === 0) return;
    for (const contract of done) {
      save.contracts |= 1 << contract.bit;
      save.solarCores += contract.cores;
      state.contractsDone.push(contract.name);
      emit('contract', { name: contract.name, cores: contract.cores, technique: Boolean(contract.technique) });
    }
    writeSave(save, storage);
  }

  function saveCheckpoint(next) {
    checkpoint = next;
    writeCheckpoint(checkpoint, storage);
  }

  function snapshotRun(tries) {
    return {
      seed: state.seed,
      chassisId: state.chassisId,
      wave: state.wave,
      score: state.score,
      kills: state.kills,
      tetherKills: state.tetherKills,
      cleanSevers: state.cleanSevers,
      bestChain: state.bestChain,
      level: state.level,
      flux: state.flux,
      nextLevelFlux: state.nextLevelFlux,
      hp: Math.ceil(state.ship.hp),
      shield: Math.floor(state.ship.shield),
      time: Math.round(state.time),
      lockouts: state.lockouts,
      rerolls: state.rerolls,
      upgrades: { ...state.acquiredUpgrades },
      pacts: [...state.pacts],
      tries,
    };
  }

  /** The interrupted run on offer, if any. Reloading to replay one wave is capped. */
  function getResumable() {
    return checkpoint && checkpoint.tries < MAX_WAVE_RETRIES ? checkpoint : null;
  }

  function resumeRun() {
    const from = getResumable();
    if (!from) return false;
    checkpoint = null; // it continues, so startRun must not bank it
    startRun(from.chassisId, { seed: from.seed });
    for (const key of ['score', 'kills', 'tetherKills', 'cleanSevers', 'bestChain', 'level', 'flux', 'nextLevelFlux', 'time', 'lockouts', 'rerolls']) {
      state[key] = from[key];
    }
    state.acquiredUpgrades = { ...from.upgrades };
    state.pacts = [...from.pacts];
    recomputeStats();
    state.ship.hp = Math.min(from.hp, state.ship.maxHp);
    state.ship.shield = Math.min(from.shield, state.ship.maxShield);
    loadWave(from.wave, from.tries + 1);
    return true;
  }

  // Starting fresh over an interrupted run still pays out what that run earned
  function bankCheckpoint() {
    if (!checkpoint) return;
    save = recordRunResult(save, { ...checkpoint, today: getDailySeedString(), aborted: true }).save;
    writeSave(save, storage);
    saveCheckpoint(null);
  }

  function loadWave(waveNum, tries = 0) {
    state.wave = waveNum;
    state.waveElapsed = 0;
    state.waveBannerTimer = 2.4;
    const waveRng = createSeededRng(`${state.seed}:wave:${waveNum}`);
    const plan = buildWavePlan(waveNum, waveRng, state.stats.enemyCountMult);
    state.isBossWave = plan.isBossWave;
    state.theme = plan.theme;
    state.wind = plan.wind;
    state.waveHullDamage = 0;
    state.waveShots = 0;
    state.pendingSpawns = plan.spawns.map((s) => ({ ...s }));
    if (waveNum >= 2) saveCheckpoint(snapshotRun(tries));
    checkContracts();
    emit('wave_start', { wave: waveNum, isBossWave: plan.isBossWave, bossType: plan.bossType });
  }

  function startRun(chassisId = state.chassisId, opts = {}) {
    // The lesson leaves an interrupted run waiting
    if (!opts.training) bankCheckpoint();
    const chosenId = save.unlockedChassis.includes(chassisId) ? chassisId : 'vanguard';
    state.chassisId = chosenId;
    state.seed = opts.seed || generateRandomSeedLabel();
    lootRng = createSeededRng(`${state.seed}:loot`);
    lastHeatZone = 'cold';
    roundEndSent = false;

    state.mode = 'playing';
    state.time = 0;
    state.score = 0;
    state.kills = 0;
    state.tetherKills = 0;
    state.cleanSevers = 0;
    state.chain = 0;
    state.chainTimer = 0;
    state.bestChain = 0;
    state.level = 1;
    state.lockouts = 0;
    state.contractsDone = [];
    state.draftRolls = 0;
    state.flux = 0;
    state.nextLevelFlux = 55;
    state.acquiredUpgrades = {};
    state.upgradeChoices = [];
    state.pacts = [];
    state.pactChoices = [];
    state.killedBy = '';
    state.lastRunSummary = null;

    state.stats = applyPacts(computePlayerStats(chosenId, {}, save.workshop), []);
    state.rerolls = state.stats.rerolls;
    state.reactor = createReactor({
      coolRate: state.stats.coolRate,
      overclockMin: state.stats.overclockMin,
      overclockMax: state.stats.overclockMax,
      overclockBonus: state.stats.overclockBonus,
      minVentHeat: state.stats.minVentHeat,
    });

    state.ship.x = ARENA_WIDTH * 0.5;
    state.ship.y = ARENA_HEIGHT * 0.54;
    state.ship.vx = 0;
    state.ship.vy = 0;
    state.ship.angle = -Math.PI * 0.5;
    state.ship.hp = state.stats.maxHp;
    state.ship.maxHp = state.stats.maxHp;
    state.ship.shield = state.stats.startShield;
    state.ship.maxShield = state.stats.maxShield;
    state.ship.invulnTimer = 0;
    state.ship.dashTimer = 0;
    state.ship.dashCooldownTimer = 0;
    state.ship.fireTimer = 0;
    state.ship.reactiveCooldown = 0;

    state.core.x = state.ship.x - state.stats.tetherLength * 0.85;
    state.core.y = state.ship.y;
    state.core.vx = 0;
    state.core.vy = 0;
    state.core.mode = 'orbit';
    state.core.binaryAngle = 0;
    state.core.arcTimer = 0.35;
    state.core.charge = 0;
    resetLoop();
    state.techniques = {};

    state.enemies = [];
    state.playerBolts = [];
    state.enemyProjectiles = [];
    state.pickups = [];
    state.particles = [];
    state.rings = [];
    state.arcs = [];
    state.floatingTexts = [];
    state.trauma = 0;
    state.hitStopTimer = 0;
    heldPresses.clear();
    state.waveClearTimer = 0;

    recomputeStats();
    if (opts.training) {
      Object.assign(state, {
        training: createTraining(), wave: 1, theme: null, wind: null, isBossWave: false, pendingSpawns: [], waveBannerTimer: 0,
      });
      emit('training_start', {});
      return;
    }
    state.training = null;
    loadWave(1);
    emit('run_start', { chassisId: chosenId, seed: state.seed });
  }

  function endTraining(finished) {
    state.training = null;
    state.enemies = [];
    state.mode = 'title';
    emit('training_end', { finished });
  }

  function stepTraining(dt, moved) {
    const { training, ship } = state;
    training.travelled += moved;
    if (!getTrainingStep(training)) {
      training.doneTimer += dt;
      if (training.doneTimer >= TRAINING_DONE_SECONDS) endTraining(true);
      return;
    }
    if (advanceTraining(training)) {
      for (const e of state.enemies) spawnBurst(e.x, e.y, e.color, 6, 120);
      state.enemies = [];
      emit('training_step', { step: training.step });
    }
    // Keep the lesson's targets on the field: still, harmless, and never on top of the ship
    const foes = getTrainingStep(training)?.foes || [];
    const spots = [[330, 350], [950, 350], [640, 590], [330, 560], [950, 560]];
    while (state.enemies.length < foes.length) {
      const [x, y] = spots.find(([sx, sy]) =>
        vecLen(sx - ship.x, sy - ship.y) > 170 && state.enemies.every((e) => vecLen(sx - e.x, sy - e.y) > 60)
      ) || spots[state.enemies.length];
      const e = createEnemy(foes[state.enemies.length], x, y);
      e.contactDamage = 0;
      e.isTarget = true;
      if (getTrainingStep(training).slamOnly) e.tetherHitCooldown = 1;
      e.facing = Math.atan2(ship.y - y, ship.x - x);
      addEnemies([e]);
      addRing(x, y, 40, e.color, 0.35);
    }
  }

  function findNearestEnemy(x, y, maxDist = Infinity, exclude = -1) {
    let best = null;
    let bestDist = maxDist;
    const isSet = exclude && typeof exclude.has === 'function';
    for (const e of state.enemies) {
      if (e.hp <= 0) continue;
      if (isSet ? exclude.has(e.id) : e.id === exclude) continue;
      const d = vecLen(e.x - x, e.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  function handleEnemyDamaged(enemy, rawDamage, sourceType, hitAngle) {
    let scaled = rawDamage;
    if (state.stats.executionerBonus > 0 && (enemy.isBoss || enemy.hp <= enemy.maxHp * 0.4)) {
      scaled = Math.round(scaled * (1 + state.stats.executionerBonus));
    }

    const res = applyDamageToEnemy(enemy, scaled, sourceType, hitAngle);
    if (res.shielded && sourceType === 'cannon') {
      emit('shield_deflect', { x: enemy.x, y: enemy.y });
    }

    if (res.killed) {
      state.kills += 1;
      const isTetherSource = sourceType === 'tether' || sourceType === 'slam' || sourceType === 'arc';
      let chainMult = 1;
      if (isTetherSource) {
        state.tetherKills += 1;
        if (state.training) state.training.tetherKills += 1;
        state.chain += 1;
        state.chainTimer = CHAIN_WINDOW;
        state.bestChain = Math.max(state.bestChain, state.chain);
        chainMult = getChainMultiplier(state.chain);
        if (state.chain % 5 === 0) {
          addFloatingText(state.ship.x, state.ship.y - 40, `${state.chain} CHAIN! ×${chainMult.toFixed(1)}`, '#facc15', 1.4);
          emit('chain', { chain: state.chain });
        }
        if (state.chain === 10) checkContracts();
      }
      if (res.cleanSever) {
        state.cleanSevers += 1;
        checkContracts();
      }

      const mults = getReactorMultipliers(state.reactor);
      const severMult = res.cleanSever ? 1.5 : 1.0;
      const gainedScore = Math.round(enemy.score * severMult * chainMult * state.stats.scoreMult * (mults.zone === 'overclock' || mults.zone === 'critical' ? 1.25 : 1.0));
      state.score += gainedScore;

      const fluxValue = Math.max(
        2,
        Math.round(enemy.flux * mults.fluxMult * state.stats.fluxGainMult * severMult * (state.theme === 'storm' ? 1.6 : 1))
      );
      state.pickups.push({
        x: enemy.x,
        y: enemy.y,
        vx: (lootRng() - 0.5) * 50,
        vy: (lootRng() - 0.5) * 50,
        value: fluxValue,
      });

      if (res.spawned.length > 0) {
        addEnemies(res.spawned);
      }

      // Volatile elite explodes outward into a 95px chain-blast damaging nearby enemies
      if (enemy.elite === 'volatile') {
        addRing(enemy.x, enemy.y, 95, '#fb923c', 0.28);
        for (const other of state.enemies) {
          if (other.id === enemy.id || other.hp <= 0) continue;
          const blastDir = normalize(other.x - enemy.x, other.y - enemy.y);
          if (blastDir.len <= 95 + other.radius) {
            other.vx += (blastDir.len > 0 ? blastDir.x : 1) * 210;
            other.vy += (blastDir.len > 0 ? blastDir.y : 0) * 210;
            handleEnemyDamaged(other, 28, 'vent', Math.atan2(enemy.y - other.y, enemy.x - other.x));
          }
        }
      }

      if (res.cleanSever) {
        addFloatingText(enemy.x, enemy.y - 14, 'CLEAN SEVER! +50%', '#38bdf8', 1.15);
      } else if (enemy.isBoss) {
        addFloatingText(enemy.x, enemy.y - 24, `${enemy.name.toUpperCase()} DESTROYED!`, '#facc15', 1.35);
      }

      // Tiered game-feel feedback
      if (enemy.isBoss) {
        addTrauma(0.8);
        triggerHitStop(0.1);
        spawnBurst(enemy.x, enemy.y, enemy.color, 30, 260);
        addRing(enemy.x, enemy.y, 200, enemy.color, 0.5);
        emit('boss_kill', { x: enemy.x, y: enemy.y });
        checkContracts({ killedBoss: enemy.type });
      } else if (sourceType === 'slam' || res.cleanSever) {
        addTrauma(0.35);
        triggerHitStop(0.045);
        spawnBurst(enemy.x, enemy.y, '#38bdf8', 14, 190);
        emit('tether_kill', { x: enemy.x, y: enemy.y });
      } else {
        addTrauma(0.14);
        spawnBurst(enemy.x, enemy.y, enemy.color, 9, 150);
        emit('enemy_kill', { x: enemy.x, y: enemy.y });
      }
    }

    return res;
  }

  function damagePlayer(amount, sourceName) {
    if (state.training || state.mode !== 'playing' || state.ship.invulnTimer > 0 || state.ship.dashTimer > 0) {
      return;
    }

    let remaining = amount;
    if (state.ship.shield > 0) {
      const absorbed = Math.min(state.ship.shield, remaining);
      state.ship.shield -= absorbed;
      remaining -= absorbed;
      if (remaining <= 0) {
        state.ship.invulnTimer = 0.28;
        addTrauma(0.22);
        addRing(state.ship.x, state.ship.y, 44, '#38bdf8', 0.2);
        emit('shield_hit', {});
        return;
      }
    }

    state.ship.hp = Math.max(0, state.ship.hp - remaining);
    state.waveHullDamage += remaining;
    state.ship.invulnTimer = 0.52;
    addTrauma(0.5);
    spawnBurst(state.ship.x, state.ship.y, '#f43f5e', 14, 190);
    emit('hull_hit', { damage: remaining, sourceName });

    // Reactive Plating defensive pulse
    if (state.ship.hp > 0 && state.stats.reactivePlatingRank > 0 && state.ship.reactiveCooldown <= 0) {
      state.ship.reactiveCooldown = 5.0;
      const pulseRadius = 155 + state.stats.reactivePlatingRank * 20;
      addRing(state.ship.x, state.ship.y, pulseRadius, '#f59e0b', 0.3);
      for (const e of state.enemies) {
        const d = normalize(e.x - state.ship.x, e.y - state.ship.y);
        if (d.len <= pulseRadius) {
          e.stunTimer = Math.max(e.stunTimer, 0.75);
          e.vx = (d.len > 0 ? d.x : 1) * 320;
          e.vy = (d.len > 0 ? d.y : 0) * 320;
          handleEnemyDamaged(e, 18 * state.stats.reactivePlatingRank, 'vent', Math.atan2(state.ship.y - e.y, state.ship.x - e.x));
        }
      }
    }

    if (state.ship.hp <= 0) {
      state.killedBy = sourceName || 'Hostile Contact';
      enterGameOver();
    }
  }

  function enterGameOver({ aborted = false } = {}) {
    if (state.mode === 'gameover') return;
    state.mode = 'gameover';

    const recorded = recordRunResult(save, {
      score: state.score,
      wave: state.wave,
      tetherKills: state.tetherKills,
      seed: state.seed,
      today: getDailySeedString(),
      aborted,
    });
    const isNewBest = Math.floor(state.score) > save.bestScore;
    save = recorded.save;
    writeSave(save, storage);
    saveCheckpoint(null);

    state.lastRunSummary = {
      score: state.score,
      wave: state.wave,
      kills: state.kills,
      tetherKills: state.tetherKills,
      cleanSevers: state.cleanSevers,
      bestChain: state.bestChain,
      seed: state.seed,
      chassisId: state.chassisId,
      seconds: state.time,
      aborted,
      isNewBest,
      killedBy: state.killedBy,
      earnedCores: recorded.earnedCores,
      unlockedNow: recorded.unlockedNow,
      contractsDone: [...state.contractsDone],
      pacts: [...state.pacts],
      bestScore: save.bestScore,
    };

    if (!roundEndSent) {
      roundEndSent = true;
      onRoundEnd(state.score);
    }
    emit('game_over', state.lastRunSummary);
  }

  function useTechnique(name, x, y, label, color) {
    state.techniques[name] = (state.techniques[name] || 0) + 1;
    if (label) addFloatingText(x, y - 22, label, color, 1.2);
    emit('technique', { name });
    checkContracts({ technique: name });
  }

  // Hurts every enemy whose body reaches into the circle, except `skipId`. `onHit` runs on the survivors too.
  function blastArea(x, y, radius, damage, source, { skipId = -1, onHit = null } = {}) {
    for (const e of [...state.enemies]) {
      if (e.hp <= 0 || e.id === skipId || vecLen(e.x - x, e.y - y) > radius + e.radius) continue;
      if (onHit) onHit(e);
      handleEnemyDamaged(e, Math.round(damage), source, Math.atan2(y - e.y, x - e.x));
    }
  }

  function resetLoop() {
    state.core.loopAngle = 0;
    state.core.loopRadius = 0;
    state.core.loopFrom = null;
  }

  // Everything that happens the moment an anchored Core lets go, by button or by overstretching
  function onCoreRecall() {
    const { core } = state;
    for (const e of state.enemies) {
      if (e.type === 'leech' && e.latched) {
        e.latched = false;
        e.stunTimer = Math.max(e.stunTimer, 0.7);
      }
    }
    resetLoop();
    if (core.charge > 0) {
      const radius = 95 + core.charge * 14;
      addRing(core.x, core.y, radius, '#a78bfa', 0.35);
      spawnBurst(core.x, core.y, '#c4b5fd', 6 + core.charge * 2, 230);
      addTrauma(0.15 + core.charge * 0.03);
      useTechnique('discharge', core.x, core.y, `DISCHARGE ×${core.charge}`, '#c4b5fd');
      blastArea(core.x, core.y, radius, 20 * core.charge * state.stats.dischargeMult, 'slam');
      core.charge = 0;
    }
    emit('core_recall', {});
  }

  // Flying a full turn around the anchored Core ignites the ground inside it
  function stepSolarLoop(tetherDamageMult) {
    const { ship, core } = state;
    const dist = vecLen(ship.x - core.x, ship.y - core.y);
    if (core.mode !== 'anchored' || dist < 55) {
      if (core.loopFrom !== null) resetLoop();
      return;
    }
    const angle = Math.atan2(ship.y - core.y, ship.x - core.x);
    if (core.loopFrom !== null) {
      const turn = angleDiff(angle, core.loopFrom);
      // Turning back starts a new loop instead of unwinding the old one
      if (turn * core.loopAngle < 0 && Math.abs(turn) > 1e-3) {
        core.loopAngle = 0;
        core.loopRadius = 0;
      }
      core.loopAngle += turn;
    }
    core.loopFrom = angle;
    core.loopRadius = Math.max(core.loopRadius, dist);
    if (Math.abs(core.loopAngle) < state.stats.loopTurn) return;

    const radius = Math.min(330, core.loopRadius);
    addRing(core.x, core.y, radius, '#facc15', 0.45);
    addRing(core.x, core.y, radius * 0.6, '#fb923c', 0.35);
    addTrauma(0.35);
    useTechnique('loop', core.x, core.y, 'SOLAR LOOP!', '#facc15');
    blastArea(core.x, core.y, radius, 75 * tetherDamageMult, 'tether');
    resetLoop();
  }

  // A flung enemy hits the first thing in its path, and what it hits is flung in turn
  function stepFling(e) {
    if (e.flingTimer <= 0 || vecLen(e.vx, e.vy) < 150) return;
    for (const other of state.enemies) {
      if (other === e || other.hp <= 0 || other.flingTimer > 0) continue;
      const dir = normalize(other.x - e.x, other.y - e.y);
      if (dir.len > e.radius + other.radius + 2) continue;
      const damage = Math.round(38 * state.stats.flingMult);
      const speed = vecLen(e.vx, e.vy) * 0.75;
      e.flingTimer = 0;
      if (!other.isBoss) {
        other.vx = dir.x * speed;
        other.vy = dir.y * speed;
        other.flingTimer = FLING_TIME * 0.7;
        other.stunTimer = Math.max(other.stunTimer, 0.45);
      }
      addRing(other.x, other.y, 46, '#fde047', 0.2);
      useTechnique('billiards', other.x, other.y, 'BILLIARDS!', '#fde047');
      handleEnemyDamaged(other, damage, 'slam', 0);
      handleEnemyDamaged(e, damage, 'slam', 0);
      return;
    }
  }

  // Most slams kill outright, so the wreck flies on and does the hitting
  function launchWreck(e, dirX, dirY) {
    state.playerBolts.push({
      x: e.x,
      y: e.y,
      vx: dirX * FLING_SPEED,
      vy: dirY * FLING_SPEED,
      radius: e.radius * 0.8,
      damage: Math.round(38 * state.stats.flingMult),
      pierce: 1,
      ricochet: 0,
      burnDps: 0,
      hitIds: new Set([e.id]),
      color: e.color,
      ttl: 0.55,
      isWreck: true,
    });
  }

  // Sniper rails do not care whose side they hit
  function stepCrossfire(p) {
    for (const e of [...state.enemies]) {
      if (e.hp <= 0 || e.id === p.ownerId || p.hitIds.has(e.id)) continue;
      if (vecLen(p.x - e.x, p.y - e.y) > p.radius + e.radius + 4) continue;
      p.hitIds.add(e.id);
      useTechnique('crossfire', e.x, e.y, 'FRIENDLY FIRE', '#fb7185');
      handleEnemyDamaged(e, 55, 'crossfire', 0);
    }
  }

  function refractBolt(b) {
    const { refractBolts, refractDamageMult } = state.stats;
    const speed = vecLen(b.vx, b.vy);
    const heading = Math.atan2(b.vy, b.vx);
    b.refracted = true;
    b.damage = Math.round(b.damage * refractDamageMult);
    b.color = '#fde047';
    for (let i = 0; i < refractBolts; i++) {
      const offset = i - (refractBolts - 1) / 2;
      if (offset === 0) continue; // the original bolt carries on down the middle
      const a = heading + offset * 0.24;
      state.playerBolts.push({ ...b, hitIds: new Set(b.hitIds), vx: Math.cos(a) * speed, vy: Math.sin(a) * speed });
    }
    useTechnique('refraction', b.x, b.y);
  }

  function firePulseCannon() {
    if (state.reactor.overheated) {
      emit('weapon_jammed', {});
      return;
    }

    const count = state.stats.projectilesPerShot;
    const spread = 0.11;
    const zoneBefore = getHeatZone(state.reactor);
    state.waveShots += 1;

    // The Meridian Relay shoots from its Core, so the Core does its own aiming
    let muzzle = state.ship;
    let aimAngle = state.ship.angle;
    if (state.stats.firesFromCore) {
      muzzle = state.core;
      const target = state.aimPoint || findNearestEnemy(muzzle.x, muzzle.y);
      if (target) aimAngle = Math.atan2(target.y - muzzle.y, target.x - muzzle.x);
    }

    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) * 0.5) * spread;
      const a = aimAngle + offset;
      const isSlag = state.stats.slagRank > 0 && state.reactor.heat >= 65;
      state.playerBolts.push({
        x: muzzle.x + Math.cos(a) * (muzzle.radius + 6),
        y: muzzle.y + Math.sin(a) * (muzzle.radius + 6),
        vx: Math.cos(a) * state.stats.projectileSpeed,
        vy: Math.sin(a) * state.stats.projectileSpeed,
        radius: isSlag ? 6 : 4.5,
        damage: state.stats.cannonDamage,
        pierce: isSlag ? state.stats.slagRank : 0,
        ricochet: state.stats.ricochetCount,
        burnDps: isSlag ? 14 * state.stats.slagRank : 0,
        hitIds: new Set(),
        color: isSlag ? '#fb923c' : zoneBefore === 'overclock' || zoneBefore === 'critical' ? '#38bdf8' : '#e2e8f0',
        ttl: 1.55,
      });
    }

    const lockedOut = addReactorHeat(state.reactor, state.stats.heatPerShot);
    const zoneAfter = getHeatZone(state.reactor);
    if (zoneBefore === 'cold' && zoneAfter === 'overclock') {
      addFloatingText(state.ship.x, state.ship.y - 24, 'OVERCLOCK ⚡', '#facc15', 1.1);
      emit('overclock_enter', {});
    }
    if (lockedOut) {
      state.lockouts += 1;
      addFloatingText(state.ship.x, state.ship.y - 26, 'OVERHEAT LOCKOUT!', '#f43f5e', 1.25);
      addTrauma(0.45);
      emit('overheat_lockout', {});
    } else {
      emit('cannon_fire', { zone: zoneAfter });
    }
  }

  function triggerControlledVent() {
    const supernova = state.reactor.heat >= SUPERNOVA_HEAT;
    const vent = tryControlledVent(state.reactor);
    if (!vent.ok) return false;

    const shieldGain = Math.round((vent.shieldGrant + state.stats.waveShieldBonus) * state.stats.ventShieldMult);
    state.ship.shield = Math.min(state.ship.maxShield, state.ship.shield + shieldGain);

    const blastRadius = supernova ? 330 : 220;
    const blastDamage = Math.round(vent.blastDamage * (supernova ? 1.6 : 1) * state.stats.ventDamageMult);
    addRing(state.ship.x, state.ship.y, blastRadius, state.stats.hasCryoVent ? '#38bdf8' : '#f97316', 0.42);
    spawnBurst(state.ship.x, state.ship.y, state.stats.hasCryoVent ? '#7dd3fc' : '#fb923c', 22, 240);
    addTrauma(0.48);
    triggerHitStop(0.05);
    addFloatingText(
      state.ship.x,
      state.ship.y - 28,
      supernova ? `SUPERNOVA! +${shieldGain} SHD` : state.stats.hasCryoVent ? `CRYO VENT! +${shieldGain} SHD` : `NOVA VENT! +${shieldGain} SHD`,
      supernova ? '#facc15' : '#38bdf8',
      supernova ? 1.6 : 1.2
    );
    if (supernova) {
      addRing(state.ship.x, state.ship.y, blastRadius * 0.7, '#facc15', 0.5);
      addTrauma(0.3);
      useTechnique('supernova', state.ship.x, state.ship.y);
    }

    // Clear nearby enemy projectiles inside inner 135px safety ring & blast enemies in 220px
    state.enemyProjectiles = state.enemyProjectiles.filter(
      (p) => vecLen(p.x - state.ship.x, p.y - state.ship.y) > 135
    );

    for (const e of [...state.enemies]) {
      if (e.hp <= 0) continue;
      const d = normalize(e.x - state.ship.x, e.y - state.ship.y);
      if (d.len <= blastRadius + e.radius) {
        e.latched = false;
        if (state.stats.hasCryoVent) {
          e.freezeTimer = Math.max(e.freezeTimer, 1.8);
        } else {
          e.stunTimer = Math.max(e.stunTimer, 0.55);
          e.vx = (d.len > 0 ? d.x : 1) * 340;
          e.vy = (d.len > 0 ? d.y : 0) * 340;
        }
        if (e.burnTimer > 0) {
          e.burnTimer = 0;
          addRing(e.x, e.y, 105, '#f97316', 0.3);
          useTechnique('flashover', e.x, e.y, 'FLASHOVER!', '#fb923c');
          blastArea(e.x, e.y, 105, 38, 'vent', { skipId: e.id });
        }
        handleEnemyDamaged(e, blastDamage, 'vent', Math.atan2(state.ship.y - e.y, state.ship.x - e.x));
      }
    }

    if (state.training) state.training.vents += 1;
    emit('nova_vent', { cryo: state.stats.hasCryoVent });
    return true;
  }

  function selectUpgrade(upgradeId) {
    if (state.mode !== 'levelup') return false;
    const valid = state.upgradeChoices.find((u) => u.id === upgradeId) || state.upgradeChoices[0];
    if (!valid) {
      state.mode = 'playing';
      return false;
    }

    state.acquiredUpgrades[valid.id] = (state.acquiredUpgrades[valid.id] || 0) + 1;
    recomputeStats();

    if (valid.id === 'nanite_repair') {
      state.ship.hp = Math.min(state.ship.maxHp, state.ship.hp + 25);
    }
    if (valid.id === 'aegis_charger') {
      state.ship.shield = Math.min(state.ship.maxShield, state.ship.shield + 12);
    }

    state.upgradeChoices = [];
    state.mode = 'playing';
    state.ship.invulnTimer = Math.max(state.ship.invulnTimer, 0.45);
    emit('upgrade_selected', { id: valid.id });
    return true;
  }

  /** Ends a run early but banks its score and Solar Cores. */
  function abandonRun() {
    if (state.mode !== 'paused' && state.mode !== 'playing') return false;
    if (state.training) {
      endTraining(false);
      return true;
    }
    state.killedBy = 'Recalled to hangar';
    enterGameOver({ aborted: true });
    return true;
  }

  // Seeded per level and roll, so a resumed run drafts the same cards it would have
  function rollDraft(without = []) {
    const draftRng = createSeededRng(`${state.seed}:draft:${state.level}:${state.draftRolls}`);
    const fresh = rollUpgradeChoices(state.acquiredUpgrades, draftRng, 3, without);
    return fresh.length >= Math.min(3, without.length) ? fresh : rollUpgradeChoices(state.acquiredUpgrades, draftRng, 3);
  }

  /** Swaps the three offered modules for others. */
  function rerollDraft() {
    if (state.mode !== 'levelup' || state.rerolls <= 0) return false;
    state.rerolls -= 1;
    state.draftRolls += 1;
    state.upgradeChoices = rollDraft(state.upgradeChoices.map((u) => u.id));
    emit('reroll', {});
    return true;
  }

  /** Accepts one of the offered pacts, or with no id takes the repair. Then the next wave begins. */
  function choosePact(id) {
    if (state.mode !== 'pact') return false;
    if (id) {
      if (!state.pactChoices.some((p) => p.id === id)) return false;
      state.pacts.push(id);
      recomputeStats();
    } else {
      state.ship.hp = Math.min(state.ship.maxHp, state.ship.hp + REPAIR_HULL);
    }
    state.pactChoices = [];
    state.mode = 'playing';
    emit('pact_chosen', { id: id || null });
    loadWave(state.wave + 1);
    return true;
  }

  function togglePause() {
    if (state.mode === 'playing') {
      state.mode = 'paused';
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
    }
  }

  function buyWorkshop(key) {
    const res = purchaseWorkshopUpgrade(save, key);
    if (res.ok) {
      save = res.save;
      writeSave(save, storage);
      recomputeStats();
      emit('workshop_purchase', { key });
    }
    return res.ok;
  }

  function updateSettings(patch) {
    save.settings = { ...save.settings, ...patch };
    writeSave(save, storage);
    return save.settings;
  }

  function step(rawDt, input = {}) {
    const unscaledDt = clamp(rawDt || 1 / 60, 0, 0.05);

    // Camera trauma & visual timers decay on unscaled real time (per game-feel skill)
    if (state.trauma > 0) {
      state.trauma = Math.max(0, state.trauma - 1.35 * unscaledDt);
      state.shakeTime += unscaledDt * 32;
    }

    const particleDrag = Math.pow(0.94, unscaledDt * 60);
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.ttl -= unscaledDt;
      p.x += p.vx * unscaledDt;
      p.y += p.vy * unscaledDt;
      p.vx *= particleDrag;
      p.vy *= particleDrag;
      if (p.ttl <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.rings.length - 1; i >= 0; i--) {
      const r = state.rings[i];
      r.ttl -= unscaledDt;
      const prog = 1 - Math.max(0, r.ttl) / r.maxTtl;
      r.radius = 12 + (r.maxRadius - 12) * (1 - Math.pow(1 - prog, 3));
      if (r.ttl <= 0) state.rings.splice(i, 1);
    }
    for (let i = state.arcs.length - 1; i >= 0; i--) {
      state.arcs[i].ttl -= unscaledDt;
      if (state.arcs[i].ttl <= 0) state.arcs.splice(i, 1);
    }
    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = state.floatingTexts[i];
      ft.ttl -= unscaledDt;
      ft.y += ft.vy * unscaledDt;
      if (ft.ttl <= 0) state.floatingTexts.splice(i, 1);
    }

    if (state.mode !== 'playing') {
      return;
    }

    // Hit-stop freezes combat physics briefly while keeping shake/particles alive
    if (state.hitStopTimer > 0) {
      state.hitStopTimer = Math.max(0, state.hitStopTimer - unscaledDt);
      for (const key of PRESS_KEYS) if (input[key]) heldPresses.add(key);
      return;
    }
    if (heldPresses.size > 0) {
      // Buttons pressed during the freeze take effect as it ends
      input = { ...input };
      for (const key of heldPresses) input[key] = true;
      heldPresses.clear();
    }

    const dt = unscaledDt;
    state.time += dt;
    state.waveBannerTimer = Math.max(0, state.waveBannerTimer - dt);

    // Sync live Mable debug tuning sliders if modified mid-wave
    const liveTuning = getTuning();
    if (liveTuning) {
      const tKey = `${liveTuning.shipSpeedMult}|${liveTuning.cannonDamageMult}|${liveTuning.tetherDpsMult}|${liveTuning.coolRateMult}`;
      if (tKey !== lastTuningKey) {
        lastTuningKey = tKey;
        recomputeStats();
      }
    }

    const ship = state.ship;
    const core = state.core;
    const mults = getReactorMultipliers(state.reactor);

    state.chainTimer = Math.max(0, state.chainTimer - dt);
    if (state.chainTimer === 0) state.chain = 0;
    ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);
    ship.dashCooldownTimer = Math.max(0, ship.dashCooldownTimer - dt);
    ship.fireTimer = Math.max(0, ship.fireTimer - dt);
    ship.reactiveCooldown = Math.max(0, ship.reactiveCooldown - dt);

    if (input.toggleAutoFire) {
      ship.autoFire = !ship.autoFire;
    }

    // 1. Aiming: Pointer when active, otherwise smart Auto-Target Assist toward nearest enemy
    const nearestThreat = findNearestEnemy(ship.x, ship.y);
    state.aimPoint = null;
    if (input.pointerActive && Number.isFinite(input.aimX) && Number.isFinite(input.aimY)) {
      const dx = input.aimX - ship.x;
      const dy = input.aimY - ship.y;
      state.aimPoint = { x: input.aimX, y: input.aimY };
      if (dx * dx + dy * dy > 4) {
        ship.angle = Math.atan2(dy, dx);
      }
    } else if (nearestThreat) {
      ship.angle = Math.atan2(nearestThreat.y - ship.y, nearestThreat.x - ship.x);
    } else if ((input.moveX || 0) !== 0 || (input.moveY || 0) !== 0) {
      ship.angle = Math.atan2(input.moveY || 0, input.moveX || 0);
    }

    // 2. Phase Dash
    const moveDir = normalize(input.moveX || 0, input.moveY || 0);
    if (input.dashPressed && ship.dashCooldownTimer <= 0 && ship.dashTimer <= 0) {
      const dashVec =
        moveDir.len > 0
          ? moveDir
          : { x: Math.cos(ship.angle), y: Math.sin(ship.angle) };
      ship.dashDirX = dashVec.x;
      ship.dashDirY = dashVec.y;
      ship.dashTimer = 0.2;
      ship.dashCooldownTimer = state.stats.dashCooldown;
      // Impart perpendicular whip impulse to orbiting core so tether sweeps dramatically!
      if (core.mode === 'orbit') {
        core.vx += -dashVec.y * 290 - dashVec.x * 110;
        core.vy += dashVec.x * 290 - dashVec.y * 110;
      }
      spawnBurst(ship.x, ship.y, '#38bdf8', 10, 180);
      if (state.training) state.training.dashes += 1;
      emit('dash', {});
    }

    // 3. Ship movement
    if (ship.dashTimer > 0) {
      ship.dashTimer = Math.max(0, ship.dashTimer - dt);
      const dashSpeed = state.stats.dashDistance / 0.2;
      ship.vx = ship.dashDirX * dashSpeed;
      ship.vy = ship.dashDirY * dashSpeed;
    } else {
      const targetSpeed = state.stats.moveSpeed * mults.moveSpeedMult;
      const desiredVx = moveDir.x * targetSpeed;
      const desiredVy = moveDir.y * targetSpeed;
      const accel = Math.min(1, dt * 16);
      ship.vx += (desiredVx - ship.vx) * accel;
      ship.vy += (desiredVy - ship.vy) * accel;
    }

    // Solar wind pushes the ship, except mid-dash
    const windX = state.wind && ship.dashTimer <= 0 ? state.wind.x : 0;
    const windY = state.wind && ship.dashTimer <= 0 ? state.wind.y : 0;
    const fromX = ship.x;
    const fromY = ship.y;
    ship.x = clamp(ship.x + (ship.vx + windX) * dt, ship.radius, ARENA_WIDTH - ship.radius);
    ship.y = clamp(ship.y + (ship.vy + windY) * dt, ship.radius, ARENA_HEIGHT - ship.radius);

    // 4. Anchor / Recall toggle
    if (input.anchorPressed) {
      if (core.mode === 'orbit') {
        core.mode = 'anchored';
        core.vx = 0;
        core.vy = 0;
        addRing(core.x, core.y, 70, '#f59e0b', 0.25);
        emit('core_anchor', {});
      } else if (core.mode === 'anchored') {
        core.mode = 'recalling';
        onCoreRecall();
      }
    }

    // 5. Controlled Nova Vent
    if (input.ventPressed) {
      triggerControlledVent();
    }

    // 6. Step Tether & Core physics
    const prevCoreX = core.x;
    const prevCoreY = core.y;
    const wasAnchored = core.mode === 'anchored';
    const wasRecalling = core.mode === 'recalling';
    stepTetherCore(
      core,
      ship,
      {
        restLength: state.stats.tetherLength,
        stiffness: 14,
        damping: 0.9,
        maxAnchorSpan: 465,
        recallSpeed: state.stats.recallSpeed,
        arenaWidth: ARENA_WIDTH,
        arenaHeight: ARENA_HEIGHT,
        coreRadius: core.radius,
      },
      dt
    );
    if (wasAnchored && core.mode !== 'anchored') onCoreRecall();
    stepSolarLoop(mults.tetherDamageMult);
    const isSlamActive = wasRecalling || core.mode === 'recalling';

    // 7. Firing Pulse Cannon + Reactor step
    const assistFire =
      Boolean(input.assistFire || ship.autoFire) &&
      state.enemies.length > 0 &&
      canAssistFire(state.reactor, state.stats.heatPerShot);
    const wantsFire = cannonAllowed(state.training) && (Boolean(input.fire) || assistFire);
    if (wantsFire && ship.fireTimer <= 0 && !state.reactor.overheated) {
      const interval = state.stats.fireInterval / Math.max(0.5, mults.fireRateMult);
      ship.fireTimer = interval;
      firePulseCannon();
    }
    stepReactor(state.reactor, dt);
    const heatZone = getHeatZone(state.reactor);
    if (heatZone === 'critical' && lastHeatZone !== 'critical') emit('heat_critical', {});
    lastHeatZone = heatZone;

    // 8. Wave Director spawns
    state.waveElapsed += dt;
    for (let i = state.pendingSpawns.length - 1; i >= 0; i--) {
      if (state.waveElapsed >= state.pendingSpawns[i].delay) {
        const sp = state.pendingSpawns[i];
        state.pendingSpawns.splice(i, 1);
        // Seeded per spawn, not per moment, so every frame rate gets the same entry points
        const spawnRng = createSeededRng(`${state.seed}:spawn:${state.wave}:${state.pendingSpawns.length}`);
        const pos = sp.type.startsWith('boss_')
          ? { x: ARENA_WIDTH * 0.5, y: ship.y < ARENA_HEIGHT * 0.45 ? ARENA_HEIGHT - 150 : 180 } // clear of the HUD and the player
          : pickSafePerimeterSpawn(ship, ARENA_WIDTH, ARENA_HEIGHT, spawnRng);
        const enemy = createEnemy(sp.type, pos.x, pos.y, sp.scale || 1, sp.elite);
        addEnemies([enemy]);
        addRing(pos.x, pos.y, enemy.isBoss ? 110 : 38, enemy.color, 0.3);
      }
    }

    // 9. Dash-Tether Projectile Vaporization
    const tetherRadius = mults.tetherRadius + state.stats.tetherExtraWidth;
    if (ship.dashTimer > 0) {
      for (let i = state.enemyProjectiles.length - 1; i >= 0; i--) {
        const p = state.enemyProjectiles[i];
        const seg = distToSegment(p.x, p.y, ship.x, ship.y, core.x, core.y);
        if (seg.dist <= tetherRadius + p.radius + 12) {
          state.enemyProjectiles.splice(i, 1);
          spawnBurst(p.x, p.y, '#22d3ee', 6, 120);
          state.score += 10;
          if (state.stats.kineticHarvesterRank > 0) {
            const r = state.stats.kineticHarvesterRank;
            ship.shield = Math.min(ship.maxShield, ship.shield + 6 * r);
            ship.dashCooldownTimer = Math.max(0, ship.dashCooldownTimer - 0.35 * r);
          }
          emit('projectile_vaporized', { x: p.x, y: p.y });
        }
      }
    }

    // 10. Keystone: Plasma Arc while Overclocked/Critical
    if (state.stats.hasPlasmaArc && (mults.zone === 'overclock' || mults.zone === 'critical')) {
      core.arcTimer -= dt;
      if (core.arcTimer <= 0) {
        core.arcTimer = 0.45;
        const midX = (ship.x + core.x) * 0.5;
        const midY = (ship.y + core.y) * 0.5;
        const first = findNearestEnemy(midX, midY, 180);
        if (first) {
          const arcDmg = Math.round(28 * mults.tetherDamageMult);
          state.arcs.push({ x1: midX, y1: midY, x2: first.x, y2: first.y, color: '#38bdf8', ttl: 0.16 });
          handleEnemyDamaged(first, arcDmg, 'arc', 0);
          const second = findNearestEnemy(first.x, first.y, 150, first.id);
          if (second) {
            state.arcs.push({ x1: first.x, y1: first.y, x2: second.x, y2: second.y, color: '#7dd3fc', ttl: 0.16 });
            handleEnemyDamaged(second, Math.round(arcDmg * 0.75), 'arc', 0);
          }
          emit('plasma_arc', {});
        }
      }
    }

    // 11. Binary Star sub-core coordinates
    let binaryX = core.x;
    let binaryY = core.y;
    if (state.stats.hasBinaryStar) {
      core.binaryAngle += 4.3 * dt;
      binaryX = core.x + Math.cos(core.binaryAngle) * 62;
      binaryY = core.y + Math.sin(core.binaryAngle) * 62;
    }

    // 12. Step Player Bolts vs Enemies
    for (let i = state.playerBolts.length - 1; i >= 0; i--) {
      const b = state.playerBolts[i];
      b.ttl -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.ttl <= 0 || b.x < -20 || b.x > ARENA_WIDTH + 20 || b.y < -20 || b.y > ARENA_HEIGHT + 20) {
        state.playerBolts.splice(i, 1);
        continue;
      }

      // The Meridian Relay's bolts start inside the Core, so only ship-fired bolts can refract
      if (
        !b.refracted &&
        !b.isWreck &&
        core.mode === 'anchored' &&
        !state.stats.firesFromCore &&
        vecLen(b.x - core.x, b.y - core.y) <= core.radius + b.radius + 4
      ) {
        refractBolt(b);
      }

      let removed = false;
      for (const e of [...state.enemies]) {
        if (e.hp <= 0 || b.hitIds.has(e.id)) continue;
        if (vecLen(b.x - e.x, b.y - e.y) <= b.radius + e.radius) {
          b.hitIds.add(e.id);
          const hitAngle = Math.atan2(-b.vy, -b.vx);
          if (b.burnDps > 0) {
            e.burnTimer = 2.5;
            e.burnDps = b.burnDps;
          }
          if (b.isWreck) useTechnique('billiards', e.x, e.y, 'BILLIARDS!', '#fde047');
          handleEnemyDamaged(e, b.damage, b.isWreck ? 'slam' : 'cannon', hitAngle);

          if (b.ricochet > 0) {
            const bounceTarget = findNearestEnemy(e.x, e.y, 210, b.hitIds);
            if (bounceTarget) {
              b.ricochet -= 1;
              const dir = normalize(bounceTarget.x - b.x, bounceTarget.y - b.y);
              const spd = vecLen(b.vx, b.vy);
              b.vx = dir.x * spd;
              b.vy = dir.y * spd;
              break;
            }
          }

          if (b.pierce > 0) {
            b.pierce -= 1;
          } else {
            state.playerBolts.splice(i, 1);
            removed = true;
            break;
          }
        }
      }
      if (removed) continue;
    }

    // 13. Step Enemies + Tether Sever + Core Slam + Anchored Gravity/Solar Aura + Ship Contact
    const tetherTickInterval = 0.12;
    const tetherTickDamage = Math.max(
      2,
      Math.round(state.stats.tetherDps * mults.tetherDamageMult * tetherTickInterval)
    );

    for (const e of [...state.enemies]) {
      if (e.hp <= 0) continue;

      // Anchored Gravity Well pull
      if (core.mode === 'anchored' && state.stats.gravityWellRank > 0) {
        const pull = normalize(core.x - e.x, core.y - e.y);
        if (pull.len > 22 && pull.len <= 175) {
          const pullForce = (70 + state.stats.gravityWellRank * 45) * (e.isBoss ? 0.25 : 1);
          e.x += pull.x * pullForce * dt;
          e.y += pull.y * pullForce * dt;
        }
      }

      // Anchored Bastion Solar Burn Aura (uses independent auraHitCooldown so Tether DPS is never blocked)
      if (core.mode === 'anchored' && state.stats.anchorAuraRadius > 0) {
        if (vecLen(e.x - core.x, e.y - core.y) <= state.stats.anchorAuraRadius + e.radius) {
          if (e.auraHitCooldown <= 0) {
            e.auraHitCooldown = 0.2;
            handleEnemyDamaged(e, Math.round(state.stats.anchorAuraDps * 0.2), 'aura', 0);
            if (e.hp <= 0) continue;
          }
        }
      }

      // Core Slam during recall!
      if (isSlamActive && e.slamHitCooldown <= 0) {
        const slamSeg = distToSegment(e.x, e.y, prevCoreX, prevCoreY, core.x, core.y);
        if (slamSeg.dist <= core.radius + e.radius + 8) {
          e.slamHitCooldown = 0.45;
          if (state.training) state.training.slams += 1;
          e.latched = false;
          const frozen = e.freezeTimer > 0;
          const slamDmg = Math.round(state.stats.slamDamage * mults.tetherDamageMult * (frozen ? 2 : 1));
          e.stunTimer = Math.max(e.stunTimer, 0.45);
          if (frozen) {
            e.freezeTimer = 0;
            addRing(e.x, e.y, 120, '#7dd3fc', 0.3);
            spawnBurst(e.x, e.y, '#e0f2fe', 14, 240);
            useTechnique('shatter', e.x, e.y - 16, 'SHATTER!', '#7dd3fc');
            blastArea(e.x, e.y, 120, 40, 'slam', {
              skipId: e.id,
              onHit: (o) => { o.freezeTimer = Math.max(o.freezeTimer, 0.9); },
            });
          }
          const push = normalize(core.x - prevCoreX, core.y - prevCoreY);
          if (!e.isBoss) {
            e.vx = push.x * FLING_SPEED;
            e.vy = push.y * FLING_SPEED;
            e.flingTimer = FLING_TIME;
            e.stunTimer = Math.max(e.stunTimer, FLING_TIME + 0.1);
          }
          addFloatingText(e.x, e.y - 16, `SLAM ${slamDmg}!`, '#facc15', 1.15);
          handleEnemyDamaged(e, slamDmg, 'slam', 0);
          if (e.hp <= 0) {
            if (!e.isBoss) launchWreck(e, push.x, push.y);
            continue;
          }
        }
      }

      // Tether Beam & Core contact sever
      if (e.tetherHitCooldown <= 0) {
        const seg = distToSegment(e.x, e.y, ship.x, ship.y, core.x, core.y);
        const coreDist = vecLen(e.x - core.x, e.y - core.y);
        const insulatedLeech = e.type === 'leech' && (e.latched || coreDist <= 36);
        const hitsTether = !insulatedLeech && seg.dist <= tetherRadius + e.radius;
        const hitsCore = !insulatedLeech && coreDist <= core.radius + e.radius;
        const hitsBinary =
          state.stats.hasBinaryStar && vecLen(e.x - binaryX, e.y - binaryY) <= 13 + e.radius;

        if (hitsTether || hitsCore || hitsBinary) {
          e.tetherHitCooldown = tetherTickInterval;
          handleEnemyDamaged(e, tetherTickDamage, 'tether', 0);
          if (e.hp <= 0) continue;
        }
      }

      if (e.isTarget) {
        e.stunTimer = Math.max(e.stunTimer, 0.2); // training targets never act
        if (getTrainingStep(state.training)?.slamOnly) e.tetherHitCooldown = 1;
      }

      // Enemy AI step
      const aiOut = stepEnemyAI(
        e,
        { ship, core, arenaWidth: ARENA_WIDTH, arenaHeight: ARENA_HEIGHT },
        dt
      );
      stepFling(e);
      if (e.hp <= 0) continue;
      if (aiOut.projectiles.length > 0) {
        for (const p of aiOut.projectiles) {
          p.damage = Math.round(p.damage * (e.damageMult || 1));
          if (p.kind === 'rail') Object.assign(p, { ownerId: e.id, hitIds: new Set() });
        }
        state.enemyProjectiles.push(...aiOut.projectiles);
      }
      addEnemies(aiOut.spawned);
      for (const cue of aiOut.cues) emit(cue, {});
      if (e.pullTimer > 0 && ship.dashTimer <= 0) {
        const pull = normalize(e.x - ship.x, e.y - ship.y);
        ship.x = clamp(ship.x + pull.x * ENEMY_TYPES.boss_umbra.pullSpeed * dt, ship.radius, ARENA_WIDTH - ship.radius);
        ship.y = clamp(ship.y + pull.y * ENEMY_TYPES.boss_umbra.pullSpeed * dt, ship.radius, ARENA_HEIGHT - ship.radius);
      }
      if (coreShieldsFromBeam(e, core, ship.x, ship.y, ship.radius)) checkContracts({ beamBlocked: true });
      if (beamHitsCircle(e, core, ship.x, ship.y, ship.radius)) {
        damagePlayer(Math.round(ENEMY_TYPES.boss_leviathan.beamDamage * (e.damageMult || 1)), 'Chrono Leviathan Beam');
        if (state.mode === 'gameover') return;
      }
      if (aiOut.leechDrain > 0) {
        if (ship.shield > 0) {
          ship.shield = Math.max(0, ship.shield - aiOut.leechDrain);
        } else {
          const leechLocked = addReactorHeat(state.reactor, aiOut.leechDrain * 1.2);
          if (leechLocked) {
            state.lockouts += 1;
            addFloatingText(ship.x, ship.y - 26, 'OVERHEAT LOCKOUT!', '#f43f5e', 1.25);
            addTrauma(0.45);
            emit('overheat_lockout', {});
          }
        }
      }

      // Enemy -> Ship collision
      if (vecLen(e.x - ship.x, e.y - ship.y) <= e.radius + ship.radius - 2) {
        damagePlayer(e.contactDamage, e.name);
        if (state.mode === 'gameover') return;
      }
    }

    // Prune dead enemies
    state.enemies = state.enemies.filter((e) => e.hp > 0);

    // 14. Step Enemy Projectiles vs Ship (FIFO spawn order)
    const survivingEnemyProjectiles = [];
    for (let i = 0; i < state.enemyProjectiles.length; i++) {
      const p = state.enemyProjectiles[i];
      p.ttl -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.ttl <= 0 || p.x < -30 || p.x > ARENA_WIDTH + 30 || p.y < -30 || p.y > ARENA_HEIGHT + 30) {
        continue;
      }
      if (core.mode === 'anchored' && vecLen(p.x - core.x, p.y - core.y) <= core.radius + p.radius + 4) {
        core.charge = Math.min(state.stats.maxCharge, core.charge + 1);
        spawnBurst(p.x, p.y, '#a78bfa', 5, 120);
        emit('core_absorb', { charge: core.charge });
        continue;
      }
      if (p.hitIds) stepCrossfire(p);
      if (state.mode === 'playing' && vecLen(p.x - ship.x, p.y - ship.y) <= p.radius + ship.radius - 2) {
        damagePlayer(p.damage, p.sourceName);
        continue;
      }
      survivingEnemyProjectiles.push(p);
    }
    state.enemyProjectiles = survivingEnemyProjectiles;
    if (state.mode === 'gameover') return;

    if (state.training) {
      state.pickups = [];
      stepTraining(dt, vecLen(ship.x - fromX, ship.y - fromY));
      return;
    }

    // 15. Flux Pickups & Level-Up Draft trigger
    for (let i = state.pickups.length - 1; i >= 0; i--) {
      const pk = state.pickups[i];
      const toShip = normalize(ship.x - pk.x, ship.y - pk.y);
      if (toShip.len <= state.stats.pickupRadius) {
        pk.vx = toShip.x * 460;
        pk.vy = toShip.y * 460;
      } else if (core.mode === 'anchored' && state.stats.gravityWellRank > 0) {
        const toCore = normalize(core.x - pk.x, core.y - pk.y);
        if (toCore.len <= 260) {
          pk.vx = toCore.x * 210;
          pk.vy = toCore.y * 210;
        }
      } else {
        const drag = Math.pow(0.92, dt * 60);
        pk.vx = (pk.vx || 0) * drag;
        pk.vy = (pk.vy || 0) * drag;
      }
      pk.x = clamp(pk.x + (pk.vx || 0) * dt, 16, ARENA_WIDTH - 16);
      pk.y = clamp(pk.y + (pk.vy || 0) * dt, 16, ARENA_HEIGHT - 16);

      if (toShip.len <= ship.radius + 16) {
        state.flux += pk.value;
        state.score += Math.max(1, Math.round(pk.value * 0.4));
        state.pickups.splice(i, 1);
        emit('pickup_flux', { value: pk.value });
      }
    }

    if (state.flux >= state.nextLevelFlux) {
      state.flux -= state.nextLevelFlux;
      state.level += 1;
      state.nextLevelFlux = Math.round(state.nextLevelFlux * 1.28 + 20);
      state.draftRolls = 0;
      const choices = rollDraft();
      if (choices.length > 0) {
        state.upgradeChoices = choices;
        state.mode = 'levelup';
        emit('level_up', { level: state.level });
        return;
      }
    }

    // 16. Wave Clear Check
    if (state.pendingSpawns.length === 0 && state.enemies.length === 0) {
      state.waveClearTimer += dt;
      if (state.waveClearTimer >= 0.9) {
        state.waveClearTimer = 0;
        state.score += 100 + state.wave * 35;
        if (state.stats.waveShieldBonus > 0) {
          ship.shield = Math.min(ship.maxShield, ship.shield + state.stats.waveShieldBonus);
        }
        if (state.stats.waveHealBonus > 0) {
          ship.hp = Math.min(ship.maxHp, ship.hp + state.stats.waveHealBonus);
        }
        emit('wave_clear', { wave: state.wave });
        checkContracts({ clearedWave: state.wave });
        if (state.isBossWave) {
          state.pactChoices = rollPacts(state.pacts, createSeededRng(`${state.seed}:pact:${state.wave}`));
          if (state.pactChoices.length > 0) {
            state.mode = 'pact';
            emit('pact_offer', { wave: state.wave });
            return;
          }
        }
        loadWave(state.wave + 1);
      }
    }
  }

  return {
    state,
    getSave: () => save,
    startRun,
    resumeRun,
    getResumable,
    step,
    selectUpgrade,
    rerollDraft,
    choosePact,
    togglePause,
    abandonRun,
    buyWorkshop,
    updateSettings,
    recomputeStats,
    UPGRADES,
  };
}

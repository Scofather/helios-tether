import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, getChainMultiplier } from '../src/game.js';
import { createEnemy, stepEnemyAI, applyDamageToEnemy, getBeamSegment, beamHitsCircle } from '../src/enemies.js';
import { buildWavePlan, getThreatLevel, getDailySeedString } from '../src/director.js';
import { createDefaultSave, loadSave, writeSave, recordRunResult, SAVE_KEY, RUN_KEY, MAX_WAVE_RETRIES } from '../src/storage.js';
import { readGamepad } from '../src/gamepad.js';
import { splitFrame, parseSeedParam, formatDuration, buildShareText, getDeathTip } from '../src/session.js';
import { simulateRun } from '../scripts/simulate.js';

function makeMemoryStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
}

function startGame(options = {}) {
  const game = createGame({ storage: makeMemoryStorage(), ...options });
  game.startRun('vanguard', { seed: 'DEPTH' });
  game.state.pendingSpawns = [];
  return game;
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

test('threat is flat through wave 6, then damage keeps climbing and speed caps', () => {
  assert.deepEqual(getThreatLevel(1), { damageMult: 1, speedMult: 1 });
  assert.deepEqual(getThreatLevel(6), { damageMult: 1, speedMult: 1 });
  assert.ok(getThreatLevel(12).damageMult > getThreatLevel(9).damageMult);
  assert.equal(getThreatLevel(500).speedMult, 1.5);
});

test('late-wave threat also reaches splitter shards', () => {
  const game = startGame();
  game.state.wave = 16;
  const splitter = createEnemy('splitter', game.state.ship.x, game.state.ship.y - 150);
  splitter.hp = 1;
  game.state.enemies = [splitter];
  for (let i = 0; i < 40 && !game.state.enemies.some((e) => e.type === 'shard'); i++) {
    game.step(1 / 60, { fire: true });
  }
  const shard = game.state.enemies.find((e) => e.type === 'shard');
  assert.ok(shard, 'cannon kill should leave shards');
  assert.equal(shard.contactDamage, Math.round(9 * getThreatLevel(16).damageMult));
});

test('balance: tether play beats passive kiting, and skilled runs still end', () => {
  const seeds = Array.from({ length: 9 }, (_, i) => `BAL-${i}`);
  const kiter = seeds.map((s) => simulateRun('kiter', s));
  const tether = seeds.map((s) => simulateRun('tether', s));
  assert.ok(median(tether.map((r) => r.wave)) > median(kiter.map((r) => r.wave)) + 3);
  const minutes = median(tether.map((r) => r.seconds)) / 60;
  assert.ok(minutes >= 4 && minutes <= 11, `skilled run should land near 5-10 minutes, got ${minutes.toFixed(1)}`);
});

test('enemy movement does not depend on frame rate', () => {
  const travel = (fps) => {
    const e = createEnemy('swarmer', 100, 100);
    const context = { ship: { x: 900, y: 500 }, core: { x: 800, y: 500, radius: 20, mode: 'orbit' } };
    for (let i = 0; i < fps; i++) stepEnemyAI(e, context, 1 / fps);
    return Math.hypot(e.x - 100, e.y - 100);
  };
  assert.ok(Math.abs(travel(30) - travel(144)) < 6, `${travel(30)} vs ${travel(144)}`);
});

test('warden announces its lunge and holds still before charging', () => {
  const warden = createEnemy('boss_warden', 640, 100);
  warden.hp = warden.maxHp * 0.4;
  warden.volleyCount = 1;
  warden.attackTimer = 0.01;
  const context = { ship: { x: 640, y: 600 }, core: { x: 500, y: 600, radius: 20, mode: 'orbit' } };
  assert.ok(stepEnemyAI(warden, context, 1 / 60).cues.includes('lunge_windup'));
  const y = warden.y;
  for (let i = 0; i < 20; i++) stepEnemyAI(warden, context, 1 / 60);
  assert.equal(warden.y, y, 'no movement during the warning');
  for (let i = 0; i < 25; i++) stepEnemyAI(warden, context, 1 / 60);
  assert.ok(warden.y > y + 60, 'then it charges down the marked line');
});

test('leviathan telegraphs its beam, sweeps it across the player, and the Core blocks it', () => {
  const boss = createEnemy('boss_leviathan', 640, 100);
  boss.hp = boss.maxHp * 0.3;
  boss.beamCooldown = 0;
  const ship = { x: 640, y: 500 };
  const core = { x: 100, y: 650, radius: 20, mode: 'orbit' };
  assert.ok(stepEnemyAI(boss, { ship, core }, 1 / 60).cues.includes('beam_charge'));
  assert.equal(beamHitsCircle(boss, core, ship.x, ship.y, 15), false, 'the warning itself is harmless');

  let warning = 0;
  while (boss.beamTimer <= 0) {
    stepEnemyAI(boss, { ship, core }, 1 / 60);
    warning += 1 / 60;
  }
  assert.ok(warning >= 0.9);

  let touched = false;
  let touchedBehindCore = false;
  const shield = { ...core, x: 640, y: 440 };
  while (boss.beamTimer > 0) {
    touched ||= beamHitsCircle(boss, core, ship.x, ship.y, 15);
    // Only the part of the sweep that passes through the Core is covered
    if (getBeamSegment(boss, shield).blocked) touchedBehindCore ||= beamHitsCircle(boss, shield, ship.x, ship.y, 15);
    stepEnemyAI(boss, { ship, core }, 1 / 60);
  }
  assert.ok(touched, 'standing still in the open gets hit');
  assert.equal(touchedBehindCore, false, 'the Core casts a safe shadow');
});

test('bosses never spawn on top of the player', () => {
  for (const y of [40, 180, 360, 680]) {
    const game = startGame();
    game.state.ship.x = 640;
    game.state.ship.y = y;
    game.state.pendingSpawns = [{ type: 'boss_warden', delay: 0, elite: null, scale: 1 }];
    game.step(1 / 60, {});
    const boss = game.state.enemies[0];
    assert.ok(Math.hypot(boss.x - 640, boss.y - y) > 140, `player at y=${y}, boss at y=${boss.y}`);
  }
});

test('assisted fire holds Overclock without ever locking the reactor', () => {
  const game = startGame();
  const dummy = createEnemy('boss_warden', 640, 60);
  dummy.hp = 1e9;
  dummy.stunTimer = 1e9;
  game.state.enemies = [dummy];
  let peak = 0;
  for (let i = 0; i < 60 * 12; i++) {
    game.step(1 / 60, { assistFire: true });
    peak = Math.max(peak, game.state.reactor.heat);
    assert.equal(game.state.reactor.overheated, false);
  }
  assert.ok(peak > 75 && peak <= 84);

  game.state.enemies = [];
  game.state.reactor.heat = 0;
  game.state.playerBolts = [];
  game.step(1 / 60, { assistFire: true });
  assert.equal(game.state.playerBolts.length, 0, 'it does not waste heat on an empty arena');
});

test('ending a run early banks score and cores once, without the consolation minimum', () => {
  const ends = [];
  const game = startGame({ onRoundEnd: (score) => ends.push(score) });
  game.state.score = 1700;
  game.togglePause();
  assert.equal(game.abandonRun(), true);
  assert.equal(game.state.mode, 'gameover');
  assert.equal(game.state.lastRunSummary.aborted, true);
  assert.equal(game.getSave().solarCores, 20);
  assert.equal(game.getSave().bestScore, 1700);
  assert.equal(game.abandonRun(), false);
  assert.deepEqual(ends, [1700]);

  game.startRun('vanguard');
  game.abandonRun();
  assert.equal(game.getSave().solarCores, 20, 'starting and quitting pays nothing');
});

test('daily best tracks only the current daily seed and survives a reload', () => {
  const today = getDailySeedString();
  const run = (save, score, seed) => recordRunResult(save, { score, wave: 2, tetherKills: 0, seed, today }).save;
  let save = { ...createDefaultSave(), dailySeed: 'DAILY-2020-01-01', dailyBest: 99999 };
  save = run(save, 500, today);
  assert.equal(save.dailyBest, 500, 'a new day replaces the old best');
  save = run(save, 300, today);
  save = run(save, 9000, 'SOLAR-1234');
  assert.equal(save.dailyBest, 500);

  const storage = makeMemoryStorage();
  save.settings.musicOff = true;
  assert.ok(writeSave(save, storage));
  assert.ok(storage.getItem(SAVE_KEY).length < 512);
  const loaded = loadSave(storage);
  assert.equal(loaded.dailySeed, today);
  assert.equal(loaded.dailyBest, 500);
  assert.equal(loaded.settings.musicOff, true);
});

test('gamepad: deadzone, twin-stick fire, and presses that fire once per push', () => {
  const pad = (axes, down = []) => ({
    axes,
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i) })),
  });
  const rest = readGamepad(pad([0.1, -0.1, 0.1, 0]));
  assert.equal(rest.active, false);
  assert.equal(rest.moveX, 0);

  const aiming = readGamepad(pad([1, 0, 0, -1]));
  assert.equal(aiming.moveX, 1);
  assert.equal(aiming.fire, true);
  assert.equal(aiming.aimY, -1);

  const first = readGamepad(pad([0, 0, 0, 0], [5]));
  assert.equal(first.pressed.anchor, true);
  assert.equal(readGamepad(pad([0, 0, 0, 0], [5]), first.held).pressed.anchor, false);
  assert.equal(readGamepad({ axes: [], buttons: [] }).active, false, 'odd controllers do not crash');
});

test('session helpers: frame splitting, challenge links, share text and tips', () => {
  assert.equal(splitFrame(1 / 60).steps, 1);
  assert.equal(splitFrame(1 / 144).steps, 1);
  assert.equal(splitFrame(0.05).steps, 3);

  assert.equal(parseSeedParam('?seed=solar-1234'), 'SOLAR-1234');
  assert.equal(parseSeedParam('?seed=<img onerror=x>'), '');
  assert.equal(parseSeedParam(`?seed=${'A'.repeat(25)}`), '');
  assert.equal(parseSeedParam(''), '');

  assert.equal(formatDuration(65.9), '1:05');
  const summary = { seed: 'SOLAR-1234', score: 12345, wave: 9, seconds: 301 };
  const text = buildShareText(summary, 'Scythe Frame', 'https://example.test/');
  assert.match(text, /12,345 pts • Wave 9 • 5:01 • Scythe Frame/);
  assert.match(text, /\?seed=SOLAR-1234$/);
  assert.doesNotMatch(buildShareText(summary, 'Scythe Frame'), /http/);

  assert.match(getDeathTip('Chrono Leviathan Beam'), /Core blocks/);
  assert.match(getDeathTip('Haste Aegis Lancer'), /Lancer/);
  assert.match(getDeathTip('Splitter Micro-Shard'), /no shards/);
  assert.ok(getDeathTip('').length > 0);
});

function clearWave(game) {
  game.state.pendingSpawns = [];
  game.state.enemies = [];
  const wave = game.state.wave;
  for (let i = 0; i < 80 && game.state.wave === wave; i++) game.step(1 / 60, {});
}

test('an interrupted run resumes at its wave with its build, a limited number of times', () => {
  const storage = makeMemoryStorage();
  const first = createGame({ storage });
  first.startRun('scythe', { seed: 'RESUME-1' });
  assert.equal(first.getResumable(), null, 'nothing to resume on wave 1');
  first.state.acquiredUpgrades = { nanite_repair: 2 };
  first.recomputeStats();
  first.state.score = 4000;
  first.state.ship.hp = 55;
  clearWave(first);
  assert.ok(storage.getItem(RUN_KEY).length < 1024);

  for (let i = 0; i < MAX_WAVE_RETRIES; i++) {
    const reloaded = createGame({ storage });
    assert.equal(reloaded.getResumable().wave, 2);
    assert.equal(reloaded.resumeRun(), true);
    const { state } = reloaded;
    assert.equal(state.seed, 'RESUME-1');
    assert.equal(state.chassisId, 'scythe');
    assert.equal(state.wave, 2);
    assert.equal(state.ship.maxHp, 120);
    assert.equal(state.ship.hp, first.state.ship.hp);
    assert.ok(state.score >= 4000);
    assert.equal(reloaded.getSave().solarCores, 0, 'continuing pays nothing yet');
  }

  const last = createGame({ storage });
  assert.equal(last.getResumable(), null, 'the same wave cannot be reloaded forever');
  last.startRun('vanguard');
  assert.ok(last.getSave().solarCores > 40, 'the old run is paid out');
  assert.equal(last.getSave().runs, 1);
  last.abandonRun();
  assert.equal(createGame({ storage }).getResumable(), null);
});

test('damaged or tampered run snapshots are ignored', () => {
  const good = {
    v: 1, seed: 'A-1', chassisId: 'vanguard', wave: 4, score: 1, kills: 1, tetherKills: 0, cleanSevers: 0, bestChain: 0,
    level: 2, flux: 0, nextLevelFlux: 90, hp: 50, shield: 0, time: 60, tries: 0, upgrades: { razor_filament: 99, bogus: 1 },
  };
  const load = (raw) => {
    const storage = makeMemoryStorage();
    storage.setItem(RUN_KEY, raw);
    return createGame({ storage }).getResumable();
  };
  assert.deepEqual(load(JSON.stringify(good)).upgrades, { razor_filament: 3 });
  for (const bad of ['', 'nope', 'null', JSON.stringify({ ...good, hp: 0 }), JSON.stringify({ ...good, wave: 'x' }), JSON.stringify({ ...good, seed: '<b>' })]) {
    assert.equal(load(bad), null);
  }
  assert.doesNotThrow(() => createGame({ storage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } } }).startRun());
});

test('tether kills chain for score, up to double, and the chain lapses', () => {
  assert.equal(getChainMultiplier(1), 1);
  assert.equal(getChainMultiplier(99), 2);
  const game = startGame();
  const { ship, core } = game.state;
  const victims = [0.35, 0.5, 0.65].map((t) => {
    const e = createEnemy('swarmer', ship.x + (core.x - ship.x) * t, ship.y);
    e.hp = 1;
    return e;
  });
  game.state.enemies = victims;
  game.state.pendingSpawns = [{ type: 'swarmer', delay: 999, scale: 1 }];
  game.step(1 / 60, {});
  assert.equal(game.state.chain, 3);
  assert.equal(game.state.score, 30 + 33 + 36);
  for (let i = 0; i < 60 * 3; i++) game.step(1 / 60, {});
  assert.equal(game.state.chain, 0);
  assert.equal(game.state.bestChain, 3);
});

test('umbra weaver: wave 9 boss, veiled against bolts until the tether tears it, rings leave a gap', () => {
  assert.deepEqual([3, 6, 9, 12, 18].map((w) => buildWavePlan(w).bossType),
    ['boss_warden', 'boss_leviathan', 'boss_umbra', 'boss_leviathan', 'boss_umbra']);
  const boss = createEnemy('boss_umbra', 640, 200);
  assert.equal(applyDamageToEnemy(boss, 100, 'cannon').dealt, 20);
  applyDamageToEnemy(boss, 10, 'tether');
  assert.equal(applyDamageToEnemy(boss, 100, 'cannon').dealt, 100);

  boss.attackTimer = 0.01;
  const context = { ship: { x: 640, y: 600 }, core: { x: 500, y: 600, radius: 20, mode: 'orbit' } };
  const ring = stepEnemyAI(boss, context, 1 / 60).projectiles;
  assert.ok(ring.length >= 20 && ring.length < 26, `ring should have an opening, got ${ring.length} of 26`);

  const game = startGame();
  const puller = createEnemy('boss_umbra', 640, 100);
  puller.pullTimer = 1;
  game.state.enemies = [puller];
  const y = game.state.ship.y;
  for (let i = 0; i < 30; i++) game.step(1 / 60, {});
  assert.ok(game.state.ship.y < y - 50, 'the pull drags an idle ship in');
});

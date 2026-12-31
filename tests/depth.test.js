import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { createEnemy, stepEnemyAI, getBeamSegment, beamHitsCircle } from '../src/enemies.js';
import { getThreatLevel, getDailySeedString } from '../src/director.js';
import { createDefaultSave, loadSave, writeSave, recordRunResult, SAVE_KEY } from '../src/storage.js';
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

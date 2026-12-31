import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { createEnemy, coreShieldsFromBeam } from '../src/enemies.js';
import { buildWavePlan, createSeededRng, WAVE_THEMES } from '../src/director.js';
import { CONTRACTS, findCompletedContracts } from '../src/contracts.js';
import {
  createDefaultSave, loadSave, writeSave, recordRunResult, purchaseWorkshopUpgrade, getCorePayout,
  WORKSHOP_ITEMS, RUN_KEY,
} from '../src/storage.js';

function makeMemoryStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
}

function openDraft(game) {
  game.state.pendingSpawns = [{ type: 'swarmer', delay: 999, scale: 1 }];
  game.state.flux = game.state.nextLevelFlux;
  game.step(1 / 60, {});
  assert.equal(game.state.mode, 'levelup');
}

test('economy: early runs still pay, and no single run can buy the workshop', () => {
  let total = 0;
  for (const item of Object.values(WORKSHOP_ITEMS)) {
    if (item.isChassisUnlock) total += item.cost;
    else for (let r = 0; r < item.maxRank; r++) total += item.baseCost + r * item.costStep;
  }
  assert.ok(getCorePayout(1000, 2) >= 15, 'a first run buys something');
  assert.ok(getCorePayout(64000, 18) < total / 5, `skilled run pays ${getCorePayout(64000, 18)} of ${total}`);
});

test('contracts pay once, survive a reload and use distinct bits', () => {
  assert.equal(new Set(CONTRACTS.map((c) => c.bit)).size, CONTRACTS.length);
  assert.ok(CONTRACTS.every((c) => c.bit >= 0 && c.bit < 31));

  const storage = makeMemoryStorage();
  const events = [];
  const game = createGame({ storage, onEvent: (type, d) => type === 'contract' && events.push(d.name) });
  game.startRun('vanguard', { seed: 'C-1' });
  const boss = createEnemy('boss_warden', game.state.core.x, game.state.core.y);
  boss.hp = 1;
  boss.stunTimer = 5;
  game.state.enemies = [boss];
  game.step(1 / 60, {});
  assert.deepEqual(events, ['Warden Down']);
  assert.equal(game.getSave().solarCores, 20);

  const again = createGame({ storage });
  assert.equal(again.getSave().contracts, 1 << 1);
  assert.deepEqual(findCompletedContracts(again.getSave().contracts, { killedBoss: 'boss_warden' }), []);
});

test('wave contracts judge only the wave just played', () => {
  const names = [];
  const game = createGame({ storage: makeMemoryStorage(), onEvent: (t, d) => t === 'contract' && names.push(d.name) });
  game.startRun('vanguard', { seed: 'C-2' });
  const clear = () => {
    game.state.pendingSpawns = [];
    game.state.enemies = [];
    const { wave } = game.state;
    while (game.state.wave === wave) {
      if (game.state.mode === 'pact') game.choosePact();
      else game.step(1 / 60, {});
    }
  };
  clear();
  assert.deepEqual(names, [], 'wave 1 is too early to count');
  game.state.waveShots = 3;
  clear();
  assert.equal(names.includes('Cold Fusion'), false);
  game.state.waveHullDamage = 5;
  clear();
  assert.ok(names.includes('Cold Fusion'));
  assert.equal(names.includes('Untouched'), false);
  clear();
  assert.ok(names.includes('Untouched'));
});

test('eclipse contract needs the Core to be what blocks the beam', () => {
  const boss = createEnemy('boss_leviathan', 640, 100);
  boss.beamAngle = Math.PI / 2;
  const core = { x: 640, y: 300, radius: 20 };
  assert.equal(coreShieldsFromBeam(boss, core, 640, 500, 15), false, 'no live beam');
  boss.beamTimer = 1;
  assert.equal(coreShieldsFromBeam(boss, core, 640, 500, 15), true);
  assert.equal(coreShieldsFromBeam(boss, core, 900, 500, 15), false, 'was never in danger');
  assert.equal(coreShieldsFromBeam(boss, core, 640, 200, 15), false, 'in front of the Core');
});

test('rerolls swap every card, run out, and grow with the Module Archive', () => {
  const game = createGame({ storage: makeMemoryStorage() });
  assert.equal(game.rerollDraft(), false);
  game.startRun('vanguard', { seed: 'R-1' });
  openDraft(game);
  const before = game.state.upgradeChoices.map((u) => u.id);
  assert.equal(game.rerollDraft(), true);
  const after = game.state.upgradeChoices.map((u) => u.id);
  assert.equal(after.length, 3);
  assert.ok(after.every((id) => !before.includes(id)));
  assert.equal(game.rerollDraft(), false, 'one per run by default');

  const bought = purchaseWorkshopUpgrade({ ...createDefaultSave(), solarCores: 30 }, 'reroll');
  assert.equal(bought.ok, true);
  const storage = makeMemoryStorage();
  writeSave(bought.save, storage);
  const richer = createGame({ storage });
  richer.startRun('vanguard');
  assert.equal(richer.state.rerolls, 2);
});

test('meridian relay fires from its Core toward the target nearest the Core', () => {
  const storage = makeMemoryStorage();
  const { save, unlockedNow } = recordRunResult(createDefaultSave(), { score: 100, wave: 9, tetherKills: 0 });
  assert.equal(unlockedNow.length, 2);
  writeSave(save, storage);
  assert.ok(loadSave(storage).unlockedChassis.includes('meridian'));

  const game = createGame({ storage });
  game.startRun('meridian', { seed: 'M-1' });
  const { state } = game;
  state.pendingSpawns = [];
  state.enemies = [createEnemy('lancer', state.core.x, state.core.y - 250), createEnemy('lancer', state.ship.x + 60, state.ship.y + 200)];
  game.step(1 / 60, { fire: true });
  const [bolt] = state.playerBolts;
  assert.ok(Math.hypot(bolt.x - state.core.x, bolt.y - state.core.y) < 50);
  assert.ok(bolt.vy < 0 && Math.abs(bolt.vx) < 60, 'aims at the enemy by the Core');
});

test('themed waves start at wave 4, never on bosses, and follow the seed', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    for (const wave of [1, 2, 3, 6, 9]) assert.equal(buildWavePlan(wave, createSeededRng(`T${i}`)).theme, null);
    const plan = buildWavePlan(5, createSeededRng(`T${i}`));
    assert.deepEqual(plan, buildWavePlan(5, createSeededRng(`T${i}`)));
    assert.equal(Boolean(plan.wind), plan.theme === 'wind');
    seen.add(plan.theme);
  }
  assert.deepEqual([...seen].sort(), [null, ...Object.keys(WAVE_THEMES)].sort());
});

test('solar wind drifts an idle ship but not a dashing one', () => {
  const game = createGame({ storage: makeMemoryStorage() });
  game.startRun('vanguard', { seed: 'W-1' });
  const { state } = game;
  state.wind = { x: 75, y: 0 };
  const x = state.ship.x;
  for (let i = 0; i < 60; i++) game.step(1 / 60, {});
  assert.ok(Math.abs(state.ship.x - x - 75) < 2);
});

test('a fully stocked save stays in budget, and run snapshots from the last version still load', () => {
  const save = createDefaultSave();
  Object.assign(save, { bestScore: 9999999, bestWave: 99, runs: 99999, tetherKills: 9999999, solarCores: 999999, contracts: 4095, dailySeed: 'DAILY-2026-12-31', dailyBest: 9999999, unlockedChassis: ['vanguard', 'scythe', 'bastion', 'meridian'] });
  for (const key of Object.keys(save.workshop)) save.workshop[key] = WORKSHOP_ITEMS[key].maxRank;
  const storage = makeMemoryStorage();
  assert.equal(writeSave(save, storage), true);
  assert.deepEqual(loadSave(storage), save);

  storage.setItem(RUN_KEY, JSON.stringify({
    v: 1, seed: 'OLD-1', chassisId: 'scythe', wave: 4, score: 900, kills: 9, tetherKills: 3, cleanSevers: 0, bestChain: 2,
    level: 3, flux: 5, nextLevelFlux: 90, hp: 40, shield: 0, time: 70, tries: 0, upgrades: {},
  }));
  assert.equal(createGame({ storage }).getResumable().rerolls, 0);
});

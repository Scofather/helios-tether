import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UPGRADES,
  rollUpgradeChoices,
  computePlayerStats,
} from '../src/upgrades.js';
import {
  createSeededRng,
  getDailySeedString,
  buildWavePlan,
  pickSafePerimeterSpawn,
} from '../src/director.js';
import {
  SAVE_KEY,
  loadSave,
  writeSave,
  purchaseWorkshopUpgrade,
} from '../src/storage.js';

test('UPGRADES defines 18 distinct modules across 4 trees including keystones', () => {
  const list = Object.values(UPGRADES);
  assert.equal(list.length, 18);
  const keystones = list.filter((u) => u.isKeystone);
  assert.ok(keystones.length >= 3);
});

test('rollUpgradeChoices returns 3 unique upgrades and omits maxed-out upgrades', () => {
  const rng = createSeededRng('HELIOS-TEST-SEED');
  const acquired = {};
  // Max out 15 upgrades, leaving exactly 3 eligible
  const ids = Object.keys(UPGRADES);
  for (let i = 0; i < 15; i++) {
    acquired[ids[i]] = UPGRADES[ids[i]].maxRanks;
  }
  const choices = rollUpgradeChoices(acquired, rng, 3);
  assert.equal(choices.length, 3);
  const choiceIds = new Set(choices.map((c) => c.id));
  assert.equal(choiceIds.size, 3);
  for (const c of choices) {
    assert.ok((acquired[c.id] || 0) < c.maxRanks);
  }
});

test('computePlayerStats combines chassis, workshop ranks, and in-run upgrades cleanly', () => {
  const base = computePlayerStats('vanguard', {}, {});
  const boosted = computePlayerStats(
    'vanguard',
    { razor_filament: 2, twin_emitter: 1, binary_star: 1, overclock_stabilizer: 1 },
    { hull: 2, shield: 1 }
  );
  assert.ok(boosted.maxHp > base.maxHp);
  assert.ok(boosted.maxShield > base.maxShield);
  assert.ok(boosted.tetherDps > base.tetherDps);
  assert.equal(boosted.projectilesPerShot, base.projectilesPerShot + 1);
  assert.equal(boosted.hasBinaryStar, true);
  assert.equal(boosted.overclockMin, 30);
  assert.equal(boosted.overclockMax, 90);
});

test('seeded RNG is deterministic across runs and daily seed formats UTC YYYY-MM-DD', () => {
  const r1 = createSeededRng('SOLAR-77');
  const r2 = createSeededRng('SOLAR-77');
  const seq1 = [r1(), r1(), r1(), r1()];
  const seq2 = [r2(), r2(), r2(), r2()];
  assert.deepEqual(seq1, seq2);

  const daily = getDailySeedString(new Date('2026-12-27T15:00:00Z'));
  assert.equal(daily, 'DAILY-2026-12-27');
});

test('buildWavePlan schedules sector bosses on waves 3 and 6 and elites on wave 7+', () => {
  const w1 = buildWavePlan(1, createSeededRng('W1'));
  assert.equal(w1.isBossWave, false);
  assert.ok(w1.spawns.length >= 6);

  const w3 = buildWavePlan(3, createSeededRng('W3'));
  assert.equal(w3.isBossWave, true);
  assert.equal(w3.bossType, 'boss_warden');

  const w6 = buildWavePlan(6, createSeededRng('W6'));
  assert.equal(w6.isBossWave, true);
  assert.equal(w6.bossType, 'boss_leviathan');

  const w8 = buildWavePlan(8, createSeededRng('W8'));
  assert.ok(w8.spawns.some((s) => s.elite !== null));
});

test('pickSafePerimeterSpawn guarantees >= 260px safe distance from player ship', () => {
  const rng = createSeededRng('SAFE-SPAWN');
  const ship = { x: 60, y: 360 }; // hugging left wall!
  for (let i = 0; i < 40; i++) {
    const pos = pickSafePerimeterSpawn(ship, 1280, 720, rng);
    const dist = Math.hypot(pos.x - ship.x, pos.y - ship.y);
    assert.ok(dist >= 260, `spawned too close to ship: ${dist}px`);
  }
});

test('storage saves under 512 bytes, survives corrupt/blocked localStorage, and handles workshop purchases', () => {
  assert.equal(SAVE_KEY, 'mable:helios-tether');

  // Throwing storage fallback
  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  const fallback = loadSave(brokenStorage);
  assert.equal(fallback.bestScore, 0);
  assert.equal(writeSave(fallback, brokenStorage), false);

  // Corrupt JSON fallback
  const mem = new Map([[SAVE_KEY, '{not-valid-json']]);
  const memStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, String(v)),
  };
  const loaded = loadSave(memStorage);
  assert.equal(loaded.bestScore, 0);

  // Purchase workshop upgrade & bastion unlock
  loaded.solarCores = 100;
  const buyHull = purchaseWorkshopUpgrade(loaded, 'hull');
  assert.equal(buyHull.ok, true);
  assert.equal(buyHull.save.workshop.hull, 1);
  assert.ok(buyHull.save.solarCores < 100);

  const buyBastion = purchaseWorkshopUpgrade(buyHull.save, 'bastion');
  assert.equal(buyBastion.ok, true);
  assert.ok(buyBastion.save.unlockedChassis.includes('bastion'));

  assert.equal(writeSave(buyBastion.save, memStorage), true);
  const raw = mem.get(SAVE_KEY);
  assert.ok(raw.length < 512, `expected compact save < 512 bytes, got ${raw.length}`);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { PACTS, REPAIR_HULL, rollPacts, applyPacts } from '../src/pacts.js';
import { computePlayerStats } from '../src/upgrades.js';
import { buildWavePlan, createSeededRng } from '../src/director.js';

function makeMemoryStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
}

// A run whose wave-3 boss has just been cleared
function atOffer(storage = makeMemoryStorage(), seed = 'PACT-1') {
  const game = createGame({ storage });
  game.startRun('vanguard', { seed });
  for (let i = 0; i < 600 && game.state.mode === 'playing'; i++) {
    game.state.pendingSpawns = [];
    game.state.enemies = [];
    game.step(1 / 60, {});
  }
  assert.equal(game.state.mode, 'pact');
  assert.equal(game.state.wave, 3);
  return game;
}

test('a boss clear offers two seeded pacts and holds the next wave until one is chosen', () => {
  const game = atOffer();
  const { state } = game;
  const ids = state.pactChoices.map((p) => p.id);
  assert.equal(new Set(ids).size, 2);
  assert.deepEqual(atOffer().state.pactChoices.map((p) => p.id), ids);
  game.step(1 / 60, {});
  assert.equal(state.wave, 3);

  assert.equal(game.choosePact('nonsense'), false);
  assert.equal(game.choosePact(ids[1]), true);
  assert.equal(state.wave, 4);
  assert.deepEqual(state.pacts, [ids[1]]);
  assert.equal(game.choosePact(), false, 'only once');
});

test('declining repairs the hull instead, never past full', () => {
  const game = atOffer();
  game.state.ship.hp = 30;
  game.choosePact();
  assert.equal(game.state.ship.hp, 30 + REPAIR_HULL);
  assert.deepEqual(game.state.pacts, []);
  const healthy = atOffer();
  healthy.choosePact();
  assert.equal(healthy.state.ship.hp, 100);
});

test('every pact has a real gain and a real cost', () => {
  const base = applyPacts(computePlayerStats('vanguard'), []);
  // [stat that must improve, stat that must worsen]; lower is better for the ones marked '-'
  const expected = {
    glass_reactor: ['tetherDps', '+maxHp'],
    short_leash: ['tetherDps', '+tetherLength'],
    redline: ['-fireInterval', '+ventShieldMult'],
    dense_core: ['slamDamage', '+recallSpeed'],
    open_wound: ['-dashCooldown', '+maxShield'],
    crowded_sky: ['fluxGainMult', '-enemyCountMult'],
    blood_price: ['scoreMult', '-enemyDamageMult'],
  };
  assert.deepEqual(Object.keys(expected).sort(), Object.keys(PACTS).sort());
  for (const [id, [gain, cost]] of Object.entries(expected)) {
    const s = applyPacts(computePlayerStats('vanguard'), [id]);
    const better = gain.startsWith('-') ? s[gain.slice(1)] < base[gain.slice(1)] : s[gain] > base[gain];
    const worse = cost.startsWith('-') ? s[cost.slice(1)] > base[cost.slice(1)] : s[cost.slice(1)] < base[cost.slice(1)];
    assert.ok(better, `${id} gain`);
    assert.ok(worse, `${id} cost`);
  }
});

test('pacts reach the fight: hull is trimmed at once, waves grow, and a resumed run keeps them', () => {
  const plain = buildWavePlan(5, createSeededRng('X')).spawns.length;
  assert.ok(buildWavePlan(5, createSeededRng('X'), 1.33).spawns.length > plain);

  const storage = makeMemoryStorage();
  const game = atOffer(storage);
  game.state.pactChoices = [PACTS.glass_reactor];
  game.choosePact('glass_reactor');
  assert.equal(game.state.ship.maxHp, 70);
  assert.equal(game.state.ship.hp, 70);

  const reloaded = createGame({ storage });
  assert.equal(reloaded.resumeRun(), true);
  assert.deepEqual(reloaded.state.pacts, ['glass_reactor']);
  assert.equal(reloaded.state.ship.maxHp, 70);
  reloaded.abandonRun();
  reloaded.startRun('vanguard');
  assert.equal(reloaded.state.ship.maxHp, 100, 'a new run starts clean');
});

test('taken pacts are not offered again, and the offers run out cleanly', () => {
  const all = Object.keys(PACTS);
  assert.deepEqual(rollPacts(all, Math.random), []);
  assert.equal(rollPacts(all.slice(1), Math.random).length, 1);
  const game = atOffer();
  game.state.pacts = all;
  game.choosePact();
  for (let i = 0; i < 900 && game.state.wave < 7; i++) {
    game.state.pendingSpawns = [];
    game.state.enemies = [];
    game.step(1 / 60, {});
  }
  assert.equal(game.state.wave, 7, 'wave 6 boss passes without an empty offer');
});

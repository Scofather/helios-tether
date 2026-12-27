import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { createEnemy } from '../src/enemies.js';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test('startRun initializes playing state with selected chassis and deterministic seed', () => {
  const game = createGame({ storage: makeMemoryStorage() });
  assert.equal(game.state.mode, 'title');

  game.startRun('scythe', { seed: 'SEED-ALPHA' });
  assert.equal(game.state.mode, 'playing');
  assert.equal(game.state.chassisId, 'scythe');
  assert.equal(game.state.seed, 'SEED-ALPHA');
  assert.equal(game.state.wave, 1);
  assert.ok(game.state.ship.hp === 80);
});

test('keyboard-only play auto-aims cannon at nearest enemy and builds reactor heat', () => {
  const game = createGame({ storage: makeMemoryStorage() });
  game.startRun('vanguard', { seed: 'AUTO-AIM' });
  // Place a target enemy directly above the ship
  game.state.enemies = [createEnemy('swarmer', game.state.ship.x, game.state.ship.y - 140)];
  game.state.pendingSpawns = [];

  for (let i = 0; i < 20; i++) {
    game.step(1 / 60, { moveX: 0, moveY: 0, fire: true, pointerActive: false });
  }

  assert.ok(game.state.reactor.heat > 0, 'firing cannon should build reactor heat');
  assert.ok(
    game.state.enemies.length === 0 || game.state.enemies[0].hp < 26,
    'auto-aimed cannon bolts should hit nearest enemy'
  );
});

test('tether severs enemies along ship-core line and phase dash vaporizes enemy projectiles', () => {
  const game = createGame({ storage: makeMemoryStorage() });
  game.startRun('vanguard', { seed: 'TETHER-DASH' });
  game.state.pendingSpawns = [];
  game.state.acquiredUpgrades.kinetic_harvester = 1;
  game.recomputeStats();

  // Position ship and core horizontally 200px apart
  game.state.ship.x = 700;
  game.state.ship.y = 360;
  game.state.core.x = 500;
  game.state.core.y = 360;

  // Put enemy & hostile projectile right on the tether midpoint (600, 360)
  const victim = createEnemy('swarmer', 600, 360);
  game.state.enemies = [victim];
  game.state.enemyProjectiles = [
    {
      x: 600,
      y: 360,
      vx: 0,
      vy: 100,
      radius: 8,
      damage: 15,
      color: '#f43f5e',
      sourceName: 'Test Orb',
      ttl: 2,
    },
  ];

  // Trigger phase dash -> activates dash window so tether vaporizes enemy projectile & triggers Kinetic Harvester
  game.step(1 / 60, { moveX: 1, moveY: 0, dashPressed: true });
  assert.equal(game.state.enemyProjectiles.length, 0, 'dash-tether should vaporize projectile');
  assert.ok(game.state.ship.shield >= 6, 'Kinetic Harvester should grant shield on vaporization');
  assert.ok(victim.hp < victim.maxHp, 'tether beam should damage enemy touching filament');
});

test('anchor and recall core slam bowls through enemies along return path', () => {
  const game = createGame({ storage: makeMemoryStorage() });
  game.startRun('vanguard', { seed: 'SLAM-TEST' });
  game.state.pendingSpawns = [];
  game.state.ship.x = 740;
  game.state.ship.y = 360;
  game.state.core.x = 440;
  game.state.core.y = 360;

  // Anchor core
  game.step(1 / 60, { anchorPressed: true });
  assert.equal(game.state.core.mode, 'anchored');

  // Place armored lancer between core and ship (frontal shield facing ship, back exposed to core!)
  const lancer = createEnemy('lancer', 580, 360);
  lancer.facing = 0;
  game.state.enemies = [lancer];

  // Recall core -> slams right through lancer
  game.step(1 / 60, { anchorPressed: true });
  assert.equal(game.state.core.mode, 'recalling');

  for (let i = 0; i < 25; i++) {
    game.step(1 / 60, {});
  }
  assert.equal(game.state.enemies.length, 0, 'Core Slam should obliterate 68 HP lancer');
});

test('collecting flux triggers levelup draft and selectUpgrade resumes play with upgraded stats', () => {
  const game = createGame({ storage: makeMemoryStorage() });
  game.startRun('vanguard', { seed: 'DRAFT-TEST' });
  game.state.pendingSpawns = [];

  // Drop enough flux right on the ship to level up
  game.state.pickups.push({ x: game.state.ship.x, y: game.state.ship.y, value: game.state.nextLevelFlux + 5 });
  game.step(1 / 60, {});

  assert.equal(game.state.mode, 'levelup');
  assert.equal(game.state.upgradeChoices.length, 3);

  const chosen = game.state.upgradeChoices[0].id;
  game.selectUpgrade(chosen);
  assert.equal(game.state.mode, 'playing');
  assert.equal(game.state.acquiredUpgrades[chosen], 1);
});

test('fatal damage transitions to gameover, records cause of death, and fires onRoundEnd exactly once', () => {
  const roundEnds = [];
  const storage = makeMemoryStorage();
  const game = createGame({
    storage,
    onRoundEnd: (score) => roundEnds.push(score),
  });

  game.startRun('vanguard', { seed: 'DEATH-TEST' });
  game.state.pendingSpawns = [];
  game.state.score = 420;
  game.state.ship.hp = 8;
  game.state.ship.shield = 0;

  // Hit ship with two lethal projectiles in the same frame
  game.state.enemyProjectiles = [
    { x: game.state.ship.x, y: game.state.ship.y, vx: 0, vy: 0, radius: 10, damage: 22, sourceName: 'Sniper Prism Rail', ttl: 1 },
    { x: game.state.ship.x, y: game.state.ship.y, vx: 0, vy: 0, radius: 10, damage: 22, sourceName: 'Eclipse Warden Volley', ttl: 1 },
  ];

  game.step(1 / 60, {});
  assert.equal(game.state.mode, 'gameover');
  assert.equal(game.state.killedBy, 'Sniper Prism Rail');
  assert.equal(roundEnds.length, 1);
  assert.equal(roundEnds[0], 420);

  // Stepping repeatedly while in gameover never emits duplicate round_end
  game.step(1 / 60, {});
  game.step(1 / 60, {});
  assert.equal(roundEnds.length, 1);

  // Starting a fresh run resets the round_end guard
  game.startRun('vanguard', { seed: 'DEATH-TEST-2' });
  game.state.score = 150;
  game.state.ship.hp = 5;
  game.state.enemyProjectiles = [
    { x: game.state.ship.x, y: game.state.ship.y, vx: 0, vy: 0, radius: 10, damage: 20, sourceName: 'Swarmer Drone', ttl: 1 },
  ];
  game.step(1 / 60, {});
  assert.equal(roundEnds.length, 2);
  assert.equal(roundEnds[1], 150);
});

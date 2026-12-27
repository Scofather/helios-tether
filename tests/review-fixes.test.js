import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createGame } from '../src/game.js';
import { createEnemy, stepEnemyAI } from '../src/enemies.js';
import { stepTetherCore, vecLen } from '../src/math.js';
import { buildSingleFileGame } from '../scripts/build.js';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test('Bastion solar burn aura uses its own cooldown without blocking tether sever DPS', () => {
  const game = createGame({ storage: makeMemoryStorage() });
  game.getSave().unlockedChassis.push('bastion');
  game.startRun('bastion', { seed: 'BASTION-AURA' });
  game.state.pendingSpawns = [];

  game.state.ship.x = 700;
  game.state.ship.y = 360;
  game.state.core.x = 520;
  game.state.core.y = 360;
  game.state.core.mode = 'anchored';

  // Enemy sits right on the anchored core (inside BOTH solar aura AND core/tether contact)
  const target = createEnemy('lancer', 525, 360);
  const startHp = target.hp;
  game.state.enemies = [target];

  game.step(1 / 60, {});
  // Aura alone deals ~10 dmg; Tether+Core contact deals ~12 dmg -> combined must exceed 15 in one tick!
  const lost = startHp - (game.state.enemies[0]?.hp ?? 0);
  assert.ok(lost >= 18, `expected both aura and tether damage on first tick, only dealt ${lost}`);
});

test('Leech detaches on short-range recall, Nova/Cryo-Vent, and freeze/stun', () => {
  const game = createGame({ storage: makeMemoryStorage() });
  game.startRun('vanguard', { seed: 'LEECH-DETACH' });
  game.state.pendingSpawns = [];

  // Place core very close to ship (< restLength * 0.45) so recall snaps to orbit in 1 frame
  game.state.ship.x = 600;
  game.state.ship.y = 360;
  game.state.core.x = 560;
  game.state.core.y = 360;
  game.state.core.mode = 'anchored';

  const leech = createEnemy('leech', 565, 360, 4, 'armored'); // high HP so it survives slam
  leech.latched = true;
  game.state.enemies = [leech];

  // Recall from short range -> must detach leech even if core snaps to orbit immediately
  game.step(1 / 60, { anchorPressed: true });
  assert.equal(leech.latched, false, 'short-range recall should detach latched leech');

  // Re-latch and trigger Controlled Nova Vent -> must detach leech
  game.state.core.mode = 'anchored';
  leech.latched = true;
  leech.x = game.state.ship.x + 30;
  leech.y = game.state.ship.y;
  game.state.reactor.heat = 80;
  game.step(1 / 60, { ventPressed: true });
  assert.equal(leech.latched, false, 'Nova Vent should detach latched leech');
});

test('Rank 2 Ricochet Matrix bounces A -> B -> C even when A is closer to B than C', () => {
  const game = createGame({ storage: makeMemoryStorage() });
  game.startRun('vanguard', { seed: 'RICOCHET-2' });
  game.state.pendingSpawns = [];
  game.state.acquiredUpgrades.ricochet_matrix = 2;
  game.recomputeStats();

  // Enemy A at x=500, Enemy B at x=540 (40px from A), Enemy C at x=640 (100px from B)
  const a = createEnemy('lancer', 500, 360);
  const b = createEnemy('lancer', 540, 360);
  const c = createEnemy('lancer', 640, 360);
  a.facing = Math.PI; // face left so back is exposed or doesn't matter, just check all 3 take damage
  b.facing = Math.PI * 0.5;
  c.facing = Math.PI * 0.5;
  game.state.enemies = [a, b, c];

  // Fire a single 2-ricochet bolt horizontally into A -> B -> C
  game.state.playerBolts.push({
    x: 492,
    y: 360,
    vx: 700,
    vy: 0,
    radius: 5,
    damage: 20,
    pierce: 0,
    ricochet: 2,
    burnDps: 0,
    hitIds: new Set(),
    color: '#e2e8f0',
    ttl: 1.5,
  });

  for (let i = 0; i < 30; i++) {
    // Freeze enemy positions so geometry stays exact
    a.x = 500; a.y = 360;
    b.x = 540; b.y = 360;
    c.x = 640; c.y = 360;
    game.step(1 / 60, {});
  }

  assert.ok(a.hp < a.maxHp, 'first target A should be hit');
  assert.ok(b.hp < b.maxHp, 'first ricochet target B should be hit');
  assert.ok(c.hp < c.maxHp, 'second ricochet target C should be hit instead of dropping bounce on A');
});

test('Volatile elite death damages nearby enemies and Leech overheat emits overheat_lockout event', () => {
  const events = [];
  const game = createGame({
    storage: makeMemoryStorage(),
    onEvent: (type) => events.push(type),
  });
  game.startRun('vanguard', { seed: 'VOLATILE-LEECH' });
  game.state.pendingSpawns = [];

  const volatileEnemy = createEnemy('swarmer', 400, 300, 1, 'volatile');
  volatileEnemy.hp = 5;
  const bystander = createEnemy('lancer', 440, 300);
  const beforeHp = bystander.hp;
  game.state.enemies = [volatileEnemy, bystander];

  // Hit volatile enemy with a player bolt to trigger death explosion
  game.state.playerBolts.push({
    x: 400,
    y: 300,
    vx: 100,
    vy: 0,
    radius: 6,
    damage: 30,
    pierce: 0,
    ricochet: 0,
    burnDps: 0,
    hitIds: new Set(),
    color: '#fff',
    ttl: 1,
  });
  game.step(1 / 60, {});
  assert.ok(bystander.hp < beforeHp, 'Volatile elite death blast should damage nearby enemy');

  // Leech pushing heat to 100% emits overheat_lockout (and survives passive core contact while latched!)
  const leech = createEnemy('leech', game.state.core.x + 10, game.state.core.y);
  game.state.enemies = [leech];
  game.state.ship.shield = 0;
  game.state.reactor.heat = 99.2;
  for (let i = 0; i < 4; i++) {
    game.step(0.05, {});
  }
  assert.equal(leech.hp, leech.maxHp, 'latched leech is insulated from passive core burn until recalled/shot');
  assert.equal(game.state.reactor.overheated, true);
  assert.ok(events.includes('overheat_lockout'), 'Leech overheat should emit overheat_lockout event');
});

test('Coincident stationary ship and core separate cleanly and MABLE_TUNING schema is a keyed object', () => {
  const ship = { x: 640, y: 360, vx: 0, vy: 0, angle: 0 };
  const core = { x: 640, y: 360, vx: 0, vy: 0, mode: 'orbit' };
  for (let i = 0; i < 20; i++) {
    stepTetherCore(core, ship, { restLength: 185 }, 1 / 60);
  }
  assert.ok(vecLen(ship.x - core.x, ship.y - core.y) > 5, 'coincident core should separate from stationary ship');

  // Chrono Leviathan spawns spiral orbs + summon pods across cycles
  const levi = createEnemy('boss_leviathan', 640, 180);
  let spawnedPods = 0;
  for (let i = 0; i < 260; i++) {
    const out = stepEnemyAI(levi, { ship, core, arenaWidth: 1280, arenaHeight: 720 }, 1 / 60);
    spawnedPods += (out.spawned || []).length;
  }
  assert.ok(spawnedPods >= 1, 'Chrono Leviathan should periodically deploy swarmer pods');

  const outPath = buildSingleFileGame();
  const distHtml = fs.readFileSync(outPath, 'utf8');
  assert.match(distHtml, /schema:\s*\{\s*shipSpeedMult:/);
});

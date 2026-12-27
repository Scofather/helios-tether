import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ENEMY_TYPES,
  createEnemy,
  applyDamageToEnemy,
  stepEnemyAI,
} from '../src/enemies.js';

test('lancer frontal shield blocks 75% of frontal cannon shots but takes 100% from flank or tether', () => {
  const lancer = createEnemy('lancer', 400, 300);
  lancer.facing = 0; // facing right (+X), so front threats come from angle 0 relative to lancer

  // Shot coming from directly in front (hitDirectionFromEnemy = 0)
  const frontHit = applyDamageToEnemy(lancer, 20, 'cannon', 0);
  assert.equal(frontHit.shielded, true);
  assert.equal(frontHit.dealt, 5);

  // Shot coming from behind (hitDirectionFromEnemy = Math.PI)
  const backHit = applyDamageToEnemy(lancer, 20, 'cannon', Math.PI);
  assert.equal(backHit.shielded, false);
  assert.equal(backHit.dealt, 20);

  // Tether sever bypasses shield even from the front
  const tetherHit = applyDamageToEnemy(lancer, 20, 'tether', 0);
  assert.equal(tetherHit.shielded, false);
  assert.equal(tetherHit.dealt, 20);
});

test('splitter spawns 3 micro-shards on cannon kill, but 0 shards on clean tether/slam/vent sever', () => {
  const s1 = createEnemy('splitter', 500, 300);
  const messyKill = applyDamageToEnemy(s1, 999, 'cannon', 0);
  assert.equal(messyKill.killed, true);
  assert.equal(messyKill.cleanSever, false);
  assert.equal(messyKill.spawned.length, 3);
  assert.equal(messyKill.spawned[0].type, 'shard');

  const s2 = createEnemy('splitter', 500, 300);
  const cleanKill = applyDamageToEnemy(s2, 999, 'tether', 0);
  assert.equal(cleanKill.killed, true);
  assert.equal(cleanKill.cleanSever, true);
  assert.equal(cleanKill.spawned.length, 0);
});

test('sniper prism telegraphs sightline for 1.1s before firing high-speed rail bolt', () => {
  const sniper = createEnemy('sniper', 200, 360);
  const ctx = {
    ship: { x: 600, y: 360 },
    core: { x: 500, y: 360, mode: 'orbit' },
    arenaWidth: 1280,
    arenaHeight: 720,
  };

  // Bring cooldown ready
  sniper.attackTimer = 0.05;
  let fired = [];
  // Trigger telegraph start
  stepEnemyAI(sniper, ctx, 0.1);
  assert.equal(sniper.telegraphing, true);

  // Halfway through 1.1s telegraph -> still telegraphing, no shot yet
  let out = stepEnemyAI(sniper, ctx, 0.5);
  assert.equal(out.projectiles.length, 0);
  assert.equal(sniper.telegraphing, true);

  // Finish telegraph -> fires rail projectile
  out = stepEnemyAI(sniper, ctx, 0.7);
  fired.push(...out.projectiles);
  assert.equal(fired.length, 1);
  assert.ok(Math.hypot(fired[0].vx, fired[0].vy) >= 750);
  assert.equal(sniper.telegraphing, false);
});

test('leech weaver seeks core, latches within 36px to drain, and detaches on core recall', () => {
  const leech = createEnemy('leech', 320, 360);
  const ctx = {
    ship: { x: 700, y: 360 },
    core: { x: 300, y: 360, mode: 'anchored' },
    arenaWidth: 1280,
    arenaHeight: 720,
  };

  const out = stepEnemyAI(leech, ctx, 0.25);
  assert.equal(leech.latched, true);
  assert.ok(out.leechDrain > 0);

  // Recalling core shakes leech off and stuns it briefly
  ctx.core.mode = 'recalling';
  const afterRecall = stepEnemyAI(leech, ctx, 0.1);
  assert.equal(leech.latched, false);
  assert.equal(afterRecall.leechDrain, 0);
});

test('boss_warden and boss_leviathan execute attack patterns and phase escalation', () => {
  assert.ok(ENEMY_TYPES.boss_warden && ENEMY_TYPES.boss_leviathan);
  const warden = createEnemy('boss_warden', 640, 180);
  const ctx = {
    ship: { x: 640, y: 520 },
    core: { x: 560, y: 520, mode: 'orbit' },
    arenaWidth: 1280,
    arenaHeight: 720,
  };

  let totalProjectiles = 0;
  for (let i = 0; i < 180; i++) {
    const res = stepEnemyAI(warden, ctx, 1 / 60);
    totalProjectiles += res.projectiles.length;
  }
  assert.ok(totalProjectiles >= 6, `expected boss volley projectiles, got ${totalProjectiles}`);

  const levi = createEnemy('boss_leviathan', 640, 180);
  levi.hp = levi.maxHp * 0.35; // trigger overdrive phase (< 45% HP)
  stepEnemyAI(levi, ctx, 0.1);
  assert.equal(levi.phase, 2);
});

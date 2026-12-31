import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, SUPERNOVA_HEAT } from '../src/game.js';
import { createEnemy } from '../src/enemies.js';
import { CONTRACTS } from '../src/contracts.js';

// Ship at (800, 360) with the Core anchored 200px to its left
function arena(chassis = 'vanguard', upgrades = {}) {
  const found = [];
  const game = createGame({ storage: null, onEvent: (t, d) => t === 'technique' && found.push(d.name) });
  game.getSave().unlockedChassis.push('meridian');
  game.startRun(chassis, { seed: 'TECH' });
  const { state } = game;
  state.acquiredUpgrades = upgrades;
  game.recomputeStats();
  Object.assign(state.ship, { x: 800, y: 360 });
  Object.assign(state.core, { x: 600, y: 360, mode: 'anchored' });
  state.pendingSpawns = [{ type: 'swarmer', delay: 999, scale: 1 }];
  const add = (type, x, y, extra = {}) => {
    const e = Object.assign(createEnemy(type, x, y), { stunTimer: 99 }, extra);
    state.enemies.push(e);
    return e;
  };
  const run = (frames, input = {}) => {
    for (let i = 0; i < frames; i++) game.step(1 / 60, typeof input === 'function' ? input(i) : input);
  };
  return { game, state, add, run, found };
}

const shot = (x, y, extra = {}) => ({ x, y, vx: 1, vy: 0, radius: 6, damage: 10, color: '#fff', kind: 'orb', ttl: 3, ...extra });

test('refraction: a bolt through the anchored Core splits once, but not from the Meridian', () => {
  const { state, run, found } = arena();
  const aim = { fire: true, pointerActive: true, aimX: 600, aimY: 360 };
  run(1, aim);
  run(20);
  assert.equal(state.playerBolts.length, 3);
  assert.ok(state.playerBolts.every((b) => b.refracted && b.damage > state.stats.cannonDamage));
  assert.deepEqual(found, ['refraction']);

  const lens = arena('vanguard', { prism_lens: 2 });
  lens.run(1, aim);
  lens.run(20);
  assert.equal(lens.state.playerBolts.length, 7);

  const relay = arena('meridian');
  relay.run(1, { ...aim, aimX: 300 });
  relay.run(10);
  assert.deepEqual(relay.found, []);

  const loose = arena();
  loose.state.core.mode = 'orbit';
  loose.run(1, aim);
  loose.run(20);
  assert.deepEqual(loose.found, [], 'an orbiting Core is no lens');
});

test('discharge: the anchored Core eats shots up to its cap, then releases them on recall', () => {
  const { state, add, run, found } = arena();
  const foe = add('boss_leviathan', 600, 250);
  for (let i = 0; i < 9; i++) state.enemyProjectiles.push(shot(600, 360));
  run(1);
  assert.equal(state.enemyProjectiles.length, 0, 'all blocked');
  assert.equal(state.core.charge, 6, 'charge is capped');
  run(1, { anchorPressed: true });
  assert.deepEqual(found, ['discharge']);
  assert.ok(foe.maxHp - foe.hp >= 120);
  assert.equal(state.core.charge, 0);

  const loose = arena();
  loose.state.core.mode = 'orbit';
  loose.state.enemyProjectiles.push(shot(600, 360));
  loose.run(1);
  assert.equal(loose.state.enemyProjectiles.length, 1, 'an orbiting Core blocks nothing');
});

test('solar loop: one full circle pays, wobbling back and forth does not', () => {
  const orbit = (game, angleAt, frames) => {
    for (let i = 0; i < frames; i++) {
      const a = angleAt(i);
      Object.assign(game.state.ship, { x: 600 + Math.cos(a) * 150, y: 360 + Math.sin(a) * 150, vx: 0, vy: 0 });
      game.game.step(1 / 60, {});
    }
  };
  const full = arena();
  const inside = full.add('lancer', 600, 280, { hp: 60 });
  orbit(full, (i) => i * 0.1, 58);
  assert.deepEqual(full.found, [], 'not closed yet');
  orbit(full, (i) => (58 + i) * 0.1, 8);
  assert.deepEqual(full.found, ['loop']);
  assert.ok(inside.hp <= 0);

  const wobble = arena();
  orbit(wobble, (i) => Math.sin(i * 0.1) * 1.5, 400);
  assert.deepEqual(wobble.found, []);
});

test('billiards: survivors and wreckage of a slam both hit the next enemy', () => {
  for (const [type, hp] of [['splitter', 600], ['swarmer', 5]]) {
    const { add, run, found } = arena();
    add(type, 690, 360, { hp, maxHp: 600, tetherHitCooldown: 9 });
    const next = add('boss_warden', 880, 360, { tetherHitCooldown: 9 });
    run(1, { anchorPressed: true });
    run(30);
    assert.ok(found.includes('billiards'), `${type} should carry on into the next enemy`);
    assert.ok(next.hp < next.maxHp);
  }
});

test('supernova: venting at 90% or more reaches further and hits harder than venting just below', () => {
  const vent = (heat) => {
    const { state, add, run, found } = arena();
    state.reactor.heat = heat;
    const near = add('boss_leviathan', 800, 200);
    const far = add('boss_leviathan', 800, 700);
    run(1, { ventPressed: true });
    return { near: near.maxHp - near.hp, far: far.maxHp - far.hp, found };
  };
  const nova = vent(SUPERNOVA_HEAT - 1);
  const supernova = vent(SUPERNOVA_HEAT + 1);
  assert.equal(nova.far, 0);
  assert.deepEqual(nova.found, []);
  assert.ok(supernova.far > 0 && supernova.near > nova.near * 1.4);
  assert.deepEqual(supernova.found, ['supernova']);
});

test('friendly fire: a rail hurts others once each, never its shooter', () => {
  const { state, add, run, found } = arena();
  const shooter = add('sniper', 300, 100, { hp: 500 });
  const bystander = add('lancer', 400, 100, { hp: 500 });
  state.enemyProjectiles.push(shot(300, 100, { vx: 790, kind: 'rail', ownerId: shooter.id, hitIds: new Set() }));
  run(30);
  assert.equal(shooter.hp, 500);
  assert.equal(bystander.hp, 445);
  assert.deepEqual(found, ['crossfire']);
});

test('shatter and flashover: ice breaks under a slam, fire bursts in a vent', () => {
  const ice = arena();
  const frozen = ice.add('boss_warden', 700, 360, { freezeTimer: 5, tetherHitCooldown: 9 });
  const beside = ice.add('lancer', 700, 470, { hp: 500 });
  ice.run(1, { anchorPressed: true });
  ice.run(12);
  assert.ok(ice.found.includes('shatter'));
  assert.ok(frozen.maxHp - frozen.hp >= 180);
  assert.ok(beside.hp <= 460 && beside.freezeTimer > 0);

  const fire = arena();
  fire.state.reactor.heat = 70;
  fire.add('boss_warden', 800, 180, { burnTimer: 2, burnDps: 1 });
  const bystander = fire.add('lancer', 840, 70, { hp: 500 });
  fire.run(1, { ventPressed: true });
  assert.deepEqual(fire.found, ['flashover']);
  assert.equal(bystander.hp, 462, 'outside the vent, inside the flashover');
});

test('every technique is a goal with a hint, and pays only the first time', () => {
  const names = CONTRACTS.filter((c) => c.technique).map((c) => c.technique);
  assert.deepEqual(names.sort(), ['billiards', 'crossfire', 'discharge', 'flashover', 'loop', 'refraction', 'shatter', 'supernova']);
  assert.ok(CONTRACTS.filter((c) => c.technique).every((c) => c.hint && c.cores > 0));
  const { game, state, run } = arena();
  for (let i = 0; i < 3; i++) {
    state.reactor.heat = 95;
    run(1, { ventPressed: true });
    run(6);
  }
  assert.equal(state.techniques.supernova, 3);
  assert.equal(game.getSave().solarCores, 15);
});

test('a dash pressed during the hit-stop freeze still happens', () => {
  const { state, run } = arena();
  state.hitStopTimer = 0.05;
  run(1, { dashPressed: true, moveX: 1 });
  assert.equal(state.ship.dashTimer, 0, 'frozen');
  run(4, { moveX: 1 });
  assert.ok(state.ship.dashTimer > 0, 'dash fires as the freeze ends');
});

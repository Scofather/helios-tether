import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp,
  vecLen,
  normalize,
  distToSegment,
  segmentHitsCircle,
  angleDiff,
  stepTetherCore,
} from '../src/math.js';

test('clamp constrains numbers within bounds', () => {
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(6.5, 0, 10), 6.5);
});

test('normalize handles non-zero and zero-length vectors without NaN', () => {
  const zero = normalize(0, 0);
  assert.deepEqual(zero, { x: 0, y: 0, len: 0 });
  assert.ok(!Number.isNaN(zero.x));

  const unit = normalize(3, 4);
  assert.equal(vecLen(3, 4), 5);
  assert.ok(Math.abs(unit.x - 0.6) < 1e-9);
  assert.ok(Math.abs(unit.y - 0.8) < 1e-9);
  assert.equal(unit.len, 5);
});

test('distToSegment handles normal segments and degenerate zero-length segments', () => {
  const mid = distToSegment(50, 30, 0, 0, 100, 0);
  assert.ok(Math.abs(mid.dist - 30) < 1e-9);
  assert.ok(Math.abs(mid.t - 0.5) < 1e-9);
  assert.equal(mid.closestX, 50);
  assert.equal(mid.closestY, 0);

  const pastEnd = distToSegment(130, 40, 0, 0, 100, 0);
  assert.ok(Math.abs(pastEnd.dist - 50) < 1e-9);
  assert.equal(pastEnd.t, 1);

  // Coincident ship & core (degenerate segment)
  const degen = distToSegment(13, 14, 10, 10, 10, 10);
  assert.ok(Math.abs(degen.dist - 5) < 1e-9);
  assert.equal(degen.t, 0);
});

test('segmentHitsCircle detects tether intersection accurately', () => {
  assert.equal(segmentHitsCircle(0, 0, 200, 0, 100, 18, 20), true);
  assert.equal(segmentHitsCircle(0, 0, 200, 0, 100, 25, 20), false);
});

test('angleDiff computes shortest signed angle across +/-PI boundary', () => {
  const a = Math.PI - 0.15;
  const b = -Math.PI + 0.15;
  const diff = angleDiff(b, a);
  assert.ok(Math.abs(diff - 0.3) < 1e-9);
  assert.ok(Math.abs(angleDiff(a, b) + 0.3) < 1e-9);
});

test('stepTetherCore pulls stretched orbiting core smoothly toward restLength', () => {
  const ship = { x: 500, y: 360, vx: 0, vy: 0 };
  const core = { x: 200, y: 360, vx: 0, vy: 0, mode: 'orbit' };
  const opts = { restLength: 180, stiffness: 14, damping: 0.9, maxAnchorSpan: 460, recallSpeed: 920 };

  for (let i = 0; i < 30; i++) {
    stepTetherCore(core, ship, opts, 1 / 60);
  }
  const distAfter = vecLen(ship.x - core.x, ship.y - core.y);
  assert.ok(distAfter < 300, `expected core to pull closer, got ${distAfter}`);
  assert.ok(core.vx > 0);
});

test('stepTetherCore keeps anchored core fixed until maxAnchorSpan exceeded, then recalls to orbit', () => {
  const ship = { x: 300, y: 360, vx: 0, vy: 0 };
  const core = { x: 200, y: 360, vx: 50, vy: -30, mode: 'anchored' };
  const opts = { restLength: 180, stiffness: 14, damping: 0.9, maxAnchorSpan: 460, recallSpeed: 920 };

  stepTetherCore(core, ship, opts, 1 / 60);
  assert.equal(core.x, 200);
  assert.equal(core.y, 360);
  assert.equal(core.mode, 'anchored');

  // Move ship past maxAnchorSpan -> auto-triggers recalling
  ship.x = 700;
  stepTetherCore(core, ship, opts, 1 / 60);
  assert.equal(core.mode, 'recalling');

  // Advance until recall completes into orbit without infinite oscillation
  for (let i = 0; i < 60; i++) {
    stepTetherCore(core, ship, opts, 1 / 60);
  }
  assert.equal(core.mode, 'orbit');
  assert.ok(vecLen(ship.x - core.x, ship.y - core.y) <= opts.restLength);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { CHASSIS, getChassis } from '../src/chassis.js';
import {
  createReactor,
  getHeatZone,
  getReactorMultipliers,
  addReactorHeat,
  tryControlledVent,
  stepReactor,
} from '../src/reactor.js';

test('getChassis exposes vanguard, scythe, and bastion with distinct playstyles', () => {
  assert.ok(CHASSIS.vanguard && CHASSIS.scythe && CHASSIS.bastion);
  assert.ok(getChassis('scythe').moveSpeed > getChassis('vanguard').moveSpeed);
  assert.ok(getChassis('bastion').maxHp > getChassis('vanguard').maxHp);
  assert.equal(getChassis('unknown_id').id, 'vanguard');
});

test('reactor heat zones scale fireRate, tetherDamage, tetherRadius, and flux multipliers', () => {
  const r = createReactor();
  assert.equal(getHeatZone(r), 'cold');
  assert.equal(getReactorMultipliers(r).fluxMult, 1.0);

  r.heat = 55;
  assert.equal(getHeatZone(r), 'overclock');
  const oc = getReactorMultipliers(r);
  assert.ok(oc.fireRateMult >= 1.35);
  assert.ok(oc.tetherDamageMult >= 1.6);
  assert.ok(oc.tetherRadius > 6);
  assert.equal(oc.fluxMult, 1.5);

  r.heat = 90;
  assert.equal(getHeatZone(r), 'critical');
  const crit = getReactorMultipliers(r);
  assert.ok(crit.tetherDamageMult >= 2.0);
});

test('overclock stabilizer widens overclock zone to 30-90%', () => {
  const r = createReactor({ overclockMin: 30, overclockMax: 90, overclockBonus: 0.25 });
  r.heat = 32;
  assert.equal(getHeatZone(r), 'overclock');
  r.heat = 88;
  assert.equal(getHeatZone(r), 'overclock');
});

test('hitting 100% heat triggers 2.0s overheat lockout and force-cools to 25%', () => {
  const r = createReactor();
  r.heat = 97;
  const locked = addReactorHeat(r, 5);
  assert.equal(locked, true);
  assert.equal(r.overheated, true);
  assert.equal(getHeatZone(r), 'overheated');
  assert.equal(getReactorMultipliers(r).moveSpeedMult, 0.8);

  // Cannot vent during lockout
  assert.equal(tryControlledVent(r).ok, false);

  // Step 2.05 seconds -> recovers at 25% heat
  stepReactor(r, 1.0);
  assert.equal(r.overheated, true);
  stepReactor(r, 1.05);
  assert.equal(r.overheated, false);
  assert.ok(Math.abs(r.heat - 25) < 2);
});

test('controlled nova vent requires >= 65% heat, resets to 15%, and computes blast + shield', () => {
  const r = createReactor();
  r.heat = 50;
  assert.equal(tryControlledVent(r).ok, false);

  r.heat = 82;
  const res = tryControlledVent(r);
  assert.equal(res.ok, true);
  assert.equal(res.ventedHeat, 67);
  assert.ok(res.blastDamage >= 70);
  assert.ok(res.shieldGrant >= 18);
  assert.equal(r.heat, 15);
});

test('passive cooling waits 0.45s after last heat addition before cooling', () => {
  const r = createReactor();
  addReactorHeat(r, 50);
  stepReactor(r, 0.3);
  assert.equal(r.heat, 50);

  stepReactor(r, 1.2); // 0.15s delay remaining + 1.05s cooling at 14%/s
  assert.ok(r.heat < 40 && r.heat > 30);
});

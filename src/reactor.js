import { clamp } from './math.js';

export function createReactor(overrides = {}) {
  return {
    heat: 0,
    overheated: false,
    lockoutTimer: 0,
    lockoutDuration: 2.0,
    coolDelay: 0.45,
    coolDelayTimer: 0,
    coolRate: 14,
    overclockMin: 40,
    overclockMax: 84,
    overclockBonus: 0,
    minVentHeat: 65,
    ...overrides,
  };
}

export function getHeatZone(reactor) {
  if (reactor.overheated) return 'overheated';
  if (reactor.heat >= reactor.overclockMax + 1) return 'critical';
  if (reactor.heat >= reactor.overclockMin) return 'overclock';
  return 'cold';
}

export function getReactorMultipliers(reactor) {
  const zone = getHeatZone(reactor);
  const bonus = reactor.overclockBonus || 0;

  if (zone === 'overheated') {
    return {
      zone,
      fireRateMult: 0,
      tetherDamageMult: 0.55,
      tetherRadius: 4,
      fluxMult: 1.0,
      moveSpeedMult: 0.8,
    };
  }

  if (zone === 'critical') {
    return {
      zone,
      fireRateMult: 1.5 + bonus * 0.4,
      tetherDamageMult: 2.05 + bonus,
      tetherRadius: 14,
      fluxMult: 1.65,
      moveSpeedMult: 1.08,
    };
  }

  if (zone === 'overclock') {
    return {
      zone,
      fireRateMult: 1.35 + bonus * 0.4,
      tetherDamageMult: 1.65 + bonus,
      tetherRadius: 11,
      fluxMult: 1.5,
      moveSpeedMult: 1.06,
    };
  }

  return {
    zone: 'cold',
    fireRateMult: 1.0,
    tetherDamageMult: 1.0,
    tetherRadius: 6,
    fluxMult: 1.0,
    moveSpeedMult: 1.0,
  };
}

export function addReactorHeat(reactor, amount) {
  if (reactor.overheated) return false;
  if (amount <= 0) return false;
  reactor.heat = clamp(reactor.heat + amount, 0, 100);
  reactor.coolDelayTimer = reactor.coolDelay;

  if (reactor.heat >= 100) {
    reactor.heat = 100;
    reactor.overheated = true;
    reactor.lockoutTimer = reactor.lockoutDuration;
    return true;
  }
  return false;
}

/** Assisted fire eases off here: hot enough to stay Overclocked, never into Critical or lockout. */
export function canAssistFire(reactor, heatPerShot) {
  return !reactor.overheated && reactor.heat + heatPerShot <= reactor.overclockMax;
}

export function tryControlledVent(reactor) {
  if (reactor.overheated || reactor.heat < reactor.minVentHeat) {
    return { ok: false, ventedHeat: 0, blastDamage: 0, shieldGrant: 0 };
  }
  const ventedHeat = reactor.heat - 15;
  reactor.heat = 15;
  reactor.coolDelayTimer = 0.25;
  return {
    ok: true,
    ventedHeat,
    blastDamage: Math.round(35 + ventedHeat * 1.15),
    shieldGrant: Math.round(12 + ventedHeat * 0.16),
  };
}

export function stepReactor(reactor, dt) {
  if (dt <= 0) return;

  if (reactor.overheated) {
    reactor.lockoutTimer -= dt;
    const progress = clamp(1 - reactor.lockoutTimer / reactor.lockoutDuration, 0, 1);
    reactor.heat = 100 - progress * 75; // cools smoothly from 100% -> 25%
    if (reactor.lockoutTimer <= 0) {
      reactor.overheated = false;
      reactor.lockoutTimer = 0;
      reactor.heat = 25;
    }
    return;
  }

  if (reactor.coolDelayTimer > 0) {
    const remaining = dt - reactor.coolDelayTimer;
    reactor.coolDelayTimer = Math.max(0, reactor.coolDelayTimer - dt);
    if (remaining > 0) {
      reactor.heat = Math.max(0, reactor.heat - reactor.coolRate * remaining);
    }
    return;
  }

  if (reactor.heat > 0) {
    reactor.heat = Math.max(0, reactor.heat - reactor.coolRate * dt);
  }
}

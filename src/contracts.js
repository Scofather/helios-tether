// One-time goals that pay Solar Cores. `bit` is the position in the save's bitmask: never reuse or reorder.
export const CONTRACTS = [
  { bit: 0, name: 'First Light', desc: 'Reach Wave 4.', cores: 15, met: (c) => c.wave >= 4 },
  { bit: 1, name: 'Warden Down', desc: 'Destroy the Eclipse Warden.', cores: 20, met: (c) => c.killedBoss === 'boss_warden' },
  { bit: 2, name: 'Serpent Slayer', desc: 'Destroy the Chrono Leviathan.', cores: 35, met: (c) => c.killedBoss === 'boss_leviathan' },
  { bit: 3, name: 'Veil Breaker', desc: 'Destroy the Umbra Weaver.', cores: 60, met: (c) => c.killedBoss === 'boss_umbra' },
  { bit: 4, name: 'Chain Reaction', desc: 'Reach a 10 kill tether chain.', cores: 25, met: (c) => c.bestChain >= 10 },
  { bit: 5, name: 'Clean Cuts', desc: 'Clean-sever 5 Splitters in one run.', cores: 25, met: (c) => c.cleanSevers >= 5 },
  { bit: 6, name: 'Untouched', desc: 'Clear Wave 3 or later without hull damage.', cores: 30, met: (c) => c.clearedWave >= 3 && c.waveHullDamage === 0 },
  { bit: 7, name: 'Eclipse', desc: 'Use your Core to block a Leviathan beam.', cores: 40, met: (c) => c.beamBlocked },
  { bit: 8, name: 'Daily Duty', desc: 'Reach Wave 5 on the daily seed.', cores: 25, met: (c) => c.isDaily && c.wave >= 5 },
  { bit: 9, name: 'Cold Fusion', desc: 'Clear Wave 2 or later without firing.', cores: 35, met: (c) => c.clearedWave >= 2 && c.waveShots === 0 },
  { bit: 10, name: 'Cool Head', desc: 'Reach Wave 9 without an overheat lockout.', cores: 40, met: (c) => c.wave >= 9 && c.lockouts === 0 },
  { bit: 11, name: 'Deep Orbit', desc: 'Reach Wave 15.', cores: 100, met: (c) => c.wave >= 15 },

  // Techniques: ways the ship, Core and enemies affect each other. `hint` shows until one is found.
  ...[
    [12, 'refraction', 'Refraction', 'Shoot through your anchored Core: the bolt splits.', 'What if your own Core were a lens?'],
    [13, 'discharge', 'Discharge', 'An anchored Core soaks up enemy fire. Recall it to release the charge.', 'Let the Core take the hits for once.'],
    [14, 'loop', 'Solar Loop', 'Fly a full circle around the anchored Core to scorch everything inside.', 'Draw a circle. Finish it.'],
    [15, 'billiards', 'Billiards', 'A slammed enemy flies off and wrecks whatever it hits.', 'Slam one into its friends.'],
    [16, 'supernova', 'Supernova', 'Vent at 90% heat or more for a far bigger blast.', 'Hold your nerve before you vent.'],
    [17, 'crossfire', 'Friendly Fire', 'Sniper rails hurt anything in their way, including each other.', 'Snipers do not check their line of fire.'],
    [18, 'shatter', 'Shatter', 'Slam a frozen enemy: double damage, and the ice spreads.', 'Ice is brittle.'],
    [19, 'flashover', 'Flashover', 'Nova Vent sets off every burning enemy it touches.', 'Fire, then pressure.'],
  ].map(([bit, technique, name, desc, hint]) => ({
    bit, technique, name, desc, hint, cores: 15, met: (c) => c.technique === technique,
  })),
];

export const ALL_CONTRACTS_MASK = CONTRACTS.reduce((mask, c) => mask | (1 << c.bit), 0);

export function isContractDone(mask, contract) {
  return (mask & (1 << contract.bit)) !== 0;
}

/** Contracts that `context` completes and `mask` does not hold yet. */
export function findCompletedContracts(mask, context) {
  return CONTRACTS.filter((c) => !isContractDone(mask, c) && c.met(context));
}

import { getChassis } from './chassis.js';

export const UPGRADES = {
  // --- TETHER MASTERY (7) ---
  razor_filament: {
    id: 'razor_filament',
    name: 'Razor Filament',
    tree: 'tether',
    maxRanks: 3,
    isKeystone: false,
    icon: '⚡',
    desc: '+30% Tether DPS and +3px beam width per rank.',
  },
  hypersonic_recall: {
    id: 'hypersonic_recall',
    name: 'Hypersonic Recall',
    tree: 'tether',
    maxRanks: 2,
    isKeystone: false,
    icon: '☄',
    desc: '+45% Core Slam damage and +30% recall speed per rank.',
  },
  kinetic_harvester: {
    id: 'kinetic_harvester',
    name: 'Kinetic Harvester',
    tree: 'tether',
    maxRanks: 2,
    isKeystone: false,
    icon: '🛡',
    desc: 'Vaporizing projectiles with Dash-Tether grants +6 Shield and -0.35s Dash CD per rank.',
  },
  gravity_well: {
    id: 'gravity_well',
    name: 'Gravity Well',
    tree: 'tether',
    maxRanks: 2,
    isKeystone: false,
    icon: '🌀',
    desc: 'Anchored Core pulls nearby enemies and Flux Shards inward (175px radius).',
  },
  binary_star: {
    id: 'binary_star',
    name: 'Binary Star',
    tree: 'tether',
    maxRanks: 1,
    isKeystone: true,
    icon: '✦',
    desc: '[KEYSTONE] Spawns a secondary mini-core orbiting your Helios Core that sears enemies on contact.',
  },

  storm_capacitor: {
    id: 'storm_capacitor',
    name: 'Storm Capacitor',
    tree: 'tether',
    maxRanks: 2,
    isKeystone: false,
    icon: '🔋',
    desc: 'Anchored Core stores +3 more charge from enemy fire and Discharge hits 40% harder per rank.',
  },
  orbital_momentum: {
    id: 'orbital_momentum',
    name: 'Orbital Momentum',
    tree: 'tether',
    maxRanks: 2,
    isKeystone: false,
    icon: '🪐',
    desc: 'Flung enemies hit 60% harder, and a Solar Loop closes 15% sooner per rank.',
  },

  // --- THERMAL REACTOR (4) ---
  overclock_stabilizer: {
    id: 'overclock_stabilizer',
    name: 'Overclock Stabilizer',
    tree: 'thermal',
    maxRanks: 1,
    isKeystone: false,
    icon: '🔥',
    desc: 'Widens Overclock sweet spot to 30–90% Heat and adds +25% Overclock tether damage.',
  },
  plasma_arc: {
    id: 'plasma_arc',
    name: 'Plasma Arc',
    tree: 'thermal',
    maxRanks: 1,
    isKeystone: true,
    icon: '🌩',
    desc: '[KEYSTONE] While Overclocked, the Tether discharges chain lightning bolts every 0.45s.',
  },
  cryo_vent: {
    id: 'cryo_vent',
    name: 'Cryo-Vent',
    tree: 'thermal',
    maxRanks: 1,
    isKeystone: true,
    icon: '❄',
    desc: '[KEYSTONE] Controlled Nova Vent freezes struck enemies solid for 1.8s and lowers min Vent to 55%.',
  },
  slag_rounds: {
    id: 'slag_rounds',
    name: 'Slag Rounds',
    tree: 'thermal',
    maxRanks: 2,
    isKeystone: false,
    icon: '🌋',
    desc: 'Cannon shots fired above 65% Heat pierce +1 target and inflict Thermal Burn.',
  },

  // --- BALLISTICS (5) ---
  twin_emitter: {
    id: 'twin_emitter',
    name: 'Twin Emitter',
    tree: 'ballistics',
    maxRanks: 2,
    isKeystone: false,
    icon: '⫶',
    desc: '+1 angled Pulse Cannon bolt per shot (-10% per-bolt heat).',
  },
  high_velocity_bolts: {
    id: 'high_velocity_bolts',
    name: 'High-Velocity Bolts',
    tree: 'ballistics',
    maxRanks: 3,
    isKeystone: false,
    icon: '➤',
    desc: '+22% Pulse Cannon damage and +25% bolt speed per rank.',
  },
  ricochet_matrix: {
    id: 'ricochet_matrix',
    name: 'Ricochet Matrix',
    tree: 'ballistics',
    maxRanks: 2,
    isKeystone: false,
    icon: '⤴',
    desc: 'Pulse bolts bounce to +1 more enemy within 210px per rank.',
  },
  executioner_optics: {
    id: 'executioner_optics',
    name: 'Executioner Optics',
    tree: 'ballistics',
    maxRanks: 2,
    isKeystone: false,
    icon: '🎯',
    desc: '+35% damage from all sources against Bosses and enemies below 40% HP per rank.',
  },

  prism_lens: {
    id: 'prism_lens',
    name: 'Prism Lens',
    tree: 'ballistics',
    maxRanks: 2,
    isKeystone: false,
    icon: '🔺',
    desc: 'Bolts refracted through your anchored Core split into 2 more, +15% damage per rank.',
  },

  // --- HULL & MOBILITY (5) ---
  phase_capacitors: {
    id: 'phase_capacitors',
    name: 'Phase Capacitors',
    tree: 'hull',
    maxRanks: 2,
    isKeystone: false,
    icon: '💨',
    desc: '-22% Phase Dash cooldown and +35px dash burst distance per rank.',
  },
  aegis_charger: {
    id: 'aegis_charger',
    name: 'Aegis Charger',
    tree: 'hull',
    maxRanks: 3,
    isKeystone: false,
    icon: '🔷',
    desc: '+15 Max Shield and restores +12 Shield on every Wave Clear & Nova Vent per rank.',
  },
  nanite_repair: {
    id: 'nanite_repair',
    name: 'Nanite Repair',
    tree: 'hull',
    maxRanks: 3,
    isKeystone: false,
    icon: '✚',
    desc: '+20 Max HP, heals 25 HP immediately, and repairs +8 HP each wave per rank.',
  },
  flux_magnet: {
    id: 'flux_magnet',
    name: 'Flux Magnet',
    tree: 'hull',
    maxRanks: 2,
    isKeystone: false,
    icon: '🧲',
    desc: '+65% Flux pickup attraction radius and +20% Flux XP value per rank.',
  },
  reactive_plating: {
    id: 'reactive_plating',
    name: 'Reactive Plating',
    tree: 'hull',
    maxRanks: 2,
    isKeystone: false,
    icon: '✴',
    desc: 'Taking hull damage triggers a defensive shockwave that pushes and stuns nearby threats (5s CD).',
  },
};

export function rollUpgradeChoices(acquiredMap = {}, rng = Math.random, count = 3, without = []) {
  // Deterministic sorted iteration (never rely on unordered sets, per roguelike skill)
  const eligible = Object.keys(UPGRADES)
    .sort()
    .map((id) => UPGRADES[id])
    .filter((u) => (acquiredMap[u.id] || 0) < u.maxRanks && !without.includes(u.id));

  const pool = [...eligible];
  const picked = [];
  while (picked.length < count && pool.length > 0) {
    const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
    picked.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return picked;
}

export function computePlayerStats(chassisId, acquiredMap = {}, workshopRanks = {}) {
  const base = getChassis(chassisId);
  const rank = (id) => acquiredMap[id] || 0;
  const ws = (key) => workshopRanks[key] || 0;

  const hasOverclockStab = rank('overclock_stabilizer') > 0;
  const hasCryoVent = rank('cryo_vent') > 0;

  return {
    chassisId: base.id,
    maxHp: base.maxHp + ws('hull') * 12 + rank('nanite_repair') * 20,
    maxShield: base.maxShield + ws('shield') * 10 + rank('aegis_charger') * 15,
    startShield: base.startShield + ws('shield') * 6,
    moveSpeed: base.moveSpeed,
    tetherLength: base.tetherLength,
    dashCooldown: Math.max(0.65, base.dashCooldown * Math.pow(0.78, rank('phase_capacitors'))),
    dashDistance: base.dashDistance + rank('phase_capacitors') * 35,
    cannonDamage: Math.round(base.cannonDamage * (1 + rank('high_velocity_bolts') * 0.22)),
    fireInterval: base.fireInterval,
    projectileSpeed: base.projectileSpeed * (1 + rank('high_velocity_bolts') * 0.25),
    projectilesPerShot: 1 + rank('twin_emitter'),
    heatPerShot: Math.max(
      1.6,
      base.heatPerShot * (1 - ws('heatsink') * 0.07) * Math.pow(0.9, rank('twin_emitter'))
    ),
    coolRate: 14 + ws('heatsink') * 1.8,
    firesFromCore: Boolean(base.firesFromCore),
    rerolls: 1 + ws('reroll'),
    tetherDps: base.tetherDps * (1 + rank('razor_filament') * 0.3) * (1 + ws('forge') * 0.05),
    tetherExtraWidth: rank('razor_filament') * 3,
    slamDamage: Math.round(base.slamDamage * (1 + rank('hypersonic_recall') * 0.45) * (1 + ws('forge') * 0.05)),
    recallSpeed: 920 * (1 + rank('hypersonic_recall') * 0.3),
    anchorAuraRadius: base.anchorAuraRadius,
    anchorAuraDps: base.anchorAuraDps,
    gravityWellRank: rank('gravity_well'),
    maxCharge: 6 + rank('storm_capacitor') * 3,
    dischargeMult: 1 + rank('storm_capacitor') * 0.4,
    flingMult: 1 + rank('orbital_momentum') * 0.6,
    loopTurn: Math.PI * 2 * (1 - rank('orbital_momentum') * 0.15),
    refractBolts: 3 + rank('prism_lens') * 2,
    refractDamageMult: 1.2 + rank('prism_lens') * 0.15,
    kineticHarvesterRank: rank('kinetic_harvester'),
    hasBinaryStar: rank('binary_star') > 0,
    hasPlasmaArc: rank('plasma_arc') > 0,
    hasCryoVent,
    overclockMin: hasOverclockStab ? 30 : 40,
    overclockMax: hasOverclockStab ? 90 : 84,
    overclockBonus: hasOverclockStab ? 0.25 : 0,
    minVentHeat: hasCryoVent ? 55 : 65,
    slagRank: rank('slag_rounds'),
    ricochetCount: rank('ricochet_matrix'),
    executionerBonus: rank('executioner_optics') * 0.35,
    waveShieldBonus: rank('aegis_charger') * 12,
    waveHealBonus: rank('nanite_repair') * 8,
    pickupRadius: 88 * (1 + rank('flux_magnet') * 0.65),
    fluxGainMult: 1 + ws('flux') * 0.1 + rank('flux_magnet') * 0.2,
    reactivePlatingRank: rank('reactive_plating'),
  };
}

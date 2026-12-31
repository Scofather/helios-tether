// Offered after every boss: lasting power with a lasting cost, or a safe repair.
export const PACTS = {
  glass_reactor: { id: 'glass_reactor', name: 'Glass Reactor', icon: '💎', gain: '+35% damage from everything', cost: '30% less max hull' },
  short_leash: { id: 'short_leash', name: 'Short Leash', icon: '⛓', gain: '+60% tether damage', cost: 'Tether is a third shorter' },
  redline: { id: 'redline', name: 'Redline', icon: '🏎', gain: '+20% fire rate', cost: 'Nova Vent gives 70% less shield' },
  dense_core: { id: 'dense_core', name: 'Dense Core', icon: '🪨', gain: '+80% slam and discharge damage', cost: 'Recall is 35% slower' },
  open_wound: { id: 'open_wound', name: 'Open Wound', icon: '💨', gain: 'Dash recharges 45% faster', cost: '35% less max shield' },
  crowded_sky: { id: 'crowded_sky', name: 'Crowded Sky', icon: '🌌', gain: '+60% flux', cost: 'A third more enemies in every wave' },
  blood_price: { id: 'blood_price', name: 'Blood Price', icon: '🩸', gain: '+50% score', cost: 'Enemies hit 25% harder' },
};

export const REPAIR_HULL = 45;

export function rollPacts(taken, rng, count = 2) {
  const pool = Object.keys(PACTS).filter((id) => !taken.includes(id));
  const picked = [];
  while (picked.length < count && pool.length > 0) {
    picked.push(PACTS[pool.splice(Math.min(pool.length - 1, Math.floor(rng() * pool.length)), 1)[0]]);
  }
  return picked;
}

/** Applies pacts to freshly computed stats, after chassis, workshop and modules. */
export function applyPacts(stats, taken) {
  const has = (id) => taken.includes(id);
  const s = { ...stats, ventShieldMult: 1, ventDamageMult: 1, scoreMult: 1, enemyDamageMult: 1, enemyCountMult: 1 };
  if (has('glass_reactor')) {
    s.maxHp = Math.round(s.maxHp * 0.7);
    s.cannonDamage = Math.round(s.cannonDamage * 1.35);
    s.tetherDps *= 1.35;
    s.slamDamage = Math.round(s.slamDamage * 1.35);
    s.dischargeMult *= 1.35;
    s.ventDamageMult = 1.35;
  }
  if (has('short_leash')) {
    s.tetherLength *= 0.67;
    s.tetherDps *= 1.6;
  }
  if (has('redline')) {
    s.fireInterval /= 1.2;
    s.ventShieldMult = 0.3;
  }
  if (has('dense_core')) {
    s.slamDamage = Math.round(s.slamDamage * 1.8);
    s.dischargeMult *= 1.8;
    s.recallSpeed *= 0.65;
  }
  if (has('open_wound')) {
    s.dashCooldown *= 0.55;
    s.maxShield = Math.round(s.maxShield * 0.65);
  }
  if (has('crowded_sky')) {
    s.fluxGainMult *= 1.6;
    s.enemyCountMult = 1.33;
  }
  if (has('blood_price')) {
    s.scoreMult = 1.5;
    s.enemyDamageMult = 1.25;
  }
  return s;
}

// Deterministic FNV-1a 32-bit string hash + Mulberry32 PRNG
export function hashSeedString(seedInput) {
  const str = String(seedInput ?? 'HELIOS-DEFAULT');
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function createSeededRng(seedInput) {
  let state = typeof seedInput === 'number' ? seedInput >>> 0 : hashSeedString(seedInput);
  if (state === 0) state = 0x6d2b79f5;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDailySeedString(date = new Date()) {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `DAILY-${yyyy}-${mm}-${dd}`;
}

export function generateRandomSeedLabel() {
  const prefixes = ['SOLAR', 'HELIOS', 'CORONA', 'APEX', 'FLARE', 'ZENITH'];
  const p = prefixes[Math.floor(Math.random() * prefixes.length)];
  const code = Math.floor(1000 + Math.random() * 9000);
  return `${p}-${code}`;
}

// Waves 1-6 are the authored difficulty curve. From wave 7 enemies also hit harder and move faster,
// so a run always ends: without this, HP scaling alone lets a skilled pilot survive forever.
export function getThreatLevel(waveNumber) {
  const over = Math.max(0, Math.floor(waveNumber) - 6);
  return {
    damageMult: 1 + over * 0.14,
    speedMult: Math.min(1.5, 1 + over * 0.03),
  };
}

const ELITE_MODS = ['haste', 'armored', 'volatile'];

export function buildWavePlan(waveNumber, rng = Math.random) {
  const wave = Math.max(1, Math.floor(waveNumber));
  const isBossWave = wave % 3 === 0;
  let bossType = null;
  if (isBossWave) {
    if (wave % 9 === 0) bossType = 'boss_umbra';
    else bossType = wave % 6 === 0 ? 'boss_leviathan' : 'boss_warden';
  }

  const spawns = [];
  const waveScale = 1 + (wave - 1) * 0.16;

  if (isBossWave) {
    spawns.push({ type: bossType, delay: 0.4, elite: null, scale: waveScale });
    const escortCount = 4 + Math.min(8, wave);
    for (let i = 0; i < escortCount; i++) {
      const pool = ['swarmer', 'leech', 'lancer'];
      const type = pool[Math.floor(rng() * pool.length)];
      const elite = wave >= 7 && rng() < 0.3 ? ELITE_MODS[Math.floor(rng() * ELITE_MODS.length)] : null;
      spawns.push({
        type,
        delay: 1.8 + i * 1.45,
        elite,
        scale: waveScale,
      });
    }
  } else {
    const count = 6 + wave * 3;
    const pool = ['swarmer', 'swarmer'];
    if (wave >= 1) pool.push('lancer');
    if (wave >= 2) pool.push('sniper', 'leech');
    if (wave >= 4) pool.push('splitter', 'lancer');

    for (let i = 0; i < count; i++) {
      let type = pool[Math.floor(rng() * pool.length)];
      // 5% rare out-of-depth challenge spawn on early waves (roguelike design rule)
      if (wave < 4 && rng() < 0.05) {
        type = 'splitter';
      }
      let elite = null;
      if (wave >= 7 && rng() < Math.min(0.55, 0.18 + (wave - 7) * 0.06)) {
        elite = ELITE_MODS[Math.floor(rng() * ELITE_MODS.length)];
      }
      spawns.push({
        type,
        delay: i * Math.max(0.32, 0.85 - wave * 0.04),
        elite,
        scale: waveScale,
      });
    }
  }

  return {
    wave,
    isBossWave,
    bossType,
    waveScale,
    spawns,
  };
}

export function pickSafePerimeterSpawn(ship, arenaWidth = 1280, arenaHeight = 720, rng = Math.random) {
  const margin = 34;
  let best = { x: arenaWidth - margin, y: arenaHeight - margin };
  let bestDist = -1;

  for (let attempt = 0; attempt < 16; attempt++) {
    const edge = Math.floor(rng() * 4);
    let x = margin;
    let y = margin;
    if (edge === 0) {
      x = margin + rng() * (arenaWidth - margin * 2);
      y = margin;
    } else if (edge === 1) {
      x = arenaWidth - margin;
      y = margin + rng() * (arenaHeight - margin * 2);
    } else if (edge === 2) {
      x = margin + rng() * (arenaWidth - margin * 2);
      y = arenaHeight - margin;
    } else {
      x = margin;
      y = margin + rng() * (arenaHeight - margin * 2);
    }

    const d = Math.hypot(x - ship.x, y - ship.y);
    if (d >= 260) {
      return { x, y };
    }
    if (d > bestDist) {
      bestDist = d;
      best = { x, y };
    }
  }

  // Fallback: opposite corner of arena is guaranteed > 640px away in 1280x720
  return {
    x: ship.x < arenaWidth * 0.5 ? arenaWidth - margin : margin,
    y: ship.y < arenaHeight * 0.5 ? arenaHeight - margin : margin,
  };
}

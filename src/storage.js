import { CHASSIS } from './chassis.js';
import { ALL_CONTRACTS_MASK } from './contracts.js';
import { PACTS } from './pacts.js';

export const SAVE_KEY = 'mable:helios-tether';
export const RUN_KEY = 'mable:helios-tether:run';
export const MAX_WAVE_RETRIES = 3;

export const WORKSHOP_ITEMS = {
  hull: {
    key: 'hull',
    name: 'Reinforced Hull',
    desc: '+12 Max HP per rank.',
    maxRank: 4,
    baseCost: 15,
    costStep: 12,
  },
  heatsink: {
    key: 'heatsink',
    name: 'Thermal Heatsink',
    desc: '-7% weapon heat & faster passive cooling per rank.',
    maxRank: 4,
    baseCost: 15,
    costStep: 12,
  },
  shield: {
    key: 'shield',
    name: 'Aegis Capacitor',
    desc: '+10 Max Shield & +6 starting Shield per rank.',
    maxRank: 4,
    baseCost: 18,
    costStep: 14,
  },
  flux: {
    key: 'flux',
    name: 'Flux Extractor',
    desc: '+10% Flux XP earned per rank.',
    maxRank: 4,
    baseCost: 16,
    costStep: 12,
  },
  forge: {
    key: 'forge',
    name: 'Core Forge',
    desc: '+5% Tether and Core Slam damage per rank.',
    maxRank: 5,
    baseCost: 25,
    costStep: 20,
  },
  reroll: {
    key: 'reroll',
    name: 'Module Archive',
    desc: '+1 draft reroll per run, per rank.',
    maxRank: 3,
    baseCost: 30,
    costStep: 30,
  },
  bastion: {
    key: 'bastion',
    name: 'Bastion Rig License',
    desc: 'Unlocks the heavy Bastion Rig now (or reach Wave 3).',
    isChassisUnlock: true,
    cost: CHASSIS.bastion.workshopCost,
  },
  meridian: {
    key: 'meridian',
    name: 'Meridian Relay License',
    desc: 'Unlocks the Meridian Relay now (or reach Wave 9).',
    isChassisUnlock: true,
    cost: CHASSIS.meridian.workshopCost,
  },
};

export function createDefaultSave() {
  return {
    bestScore: 0,
    bestWave: 0,
    runs: 0,
    tetherKills: 0,
    solarCores: 0,
    contracts: 0,
    seenEnemies: 0,
    dailySeed: '',
    dailyBest: 0,
    unlockedChassis: ['vanguard', 'scythe'],
    workshop: {
      hull: 0,
      heatsink: 0,
      shield: 0,
      flux: 0,
      forge: 0,
      reroll: 0,
    },
    settings: {
      reduceShake: false,
      reduceFlash: false,
      muted: false,
      musicOff: false,
      hapticsOff: false,
    },
  };
}

export function loadSave(storageLike = undefined) {
  const defaults = createDefaultSave();

  try {
    let raw = null;
    if (storageLike !== undefined) {
      if (!storageLike) return defaults;
      raw = storageLike.getItem(SAVE_KEY);
    } else if (typeof window !== 'undefined' && window.localStorage) {
      raw = window.localStorage.getItem(SAVE_KEY);
    } else {
      return defaults;
    }

    if (!raw || typeof raw !== 'string' || raw.length > 1024) {
      return defaults;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;

    const validChassis = new Set(Object.keys(CHASSIS));
    const unlocked = new Set(['vanguard', 'scythe']);
    if (Array.isArray(parsed.u)) {
      for (const id of parsed.u) {
        if (typeof id === 'string' && validChassis.has(id)) unlocked.add(id);
      }
    }

    const w = parsed.w && typeof parsed.w === 'object' ? parsed.w : {};
    const s = parsed.s && typeof parsed.s === 'object' ? parsed.s : {};

    return {
      bestScore: Number.isFinite(parsed.bs) ? Math.max(0, Math.floor(parsed.bs)) : 0,
      bestWave: Number.isFinite(parsed.bw) ? Math.max(0, Math.floor(parsed.bw)) : 0,
      runs: Number.isFinite(parsed.r) ? Math.max(0, Math.floor(parsed.r)) : 0,
      tetherKills: Number.isFinite(parsed.tk) ? Math.max(0, Math.floor(parsed.tk)) : 0,
      solarCores: Number.isFinite(parsed.sc) ? Math.max(0, Math.floor(parsed.sc)) : 0,
      contracts: Number.isInteger(parsed.a) ? parsed.a & ALL_CONTRACTS_MASK : 0,
      seenEnemies: Number.isInteger(parsed.e) ? parsed.e & 127 : 0,
      dailySeed: typeof parsed.d === 'string' && /^DAILY-\d{4}-\d\d-\d\d$/.test(parsed.d) ? parsed.d : '',
      dailyBest: Number.isFinite(parsed.db) ? Math.max(0, Math.floor(parsed.db)) : 0,
      unlockedChassis: [...unlocked],
      workshop: {
        hull: Math.min(4, Math.max(0, Math.floor(w.h || 0))),
        heatsink: Math.min(4, Math.max(0, Math.floor(w.hs || 0))),
        shield: Math.min(4, Math.max(0, Math.floor(w.sh || 0))),
        flux: Math.min(4, Math.max(0, Math.floor(w.f || 0))),
        forge: Math.min(5, Math.max(0, Math.floor(w.fo || 0))),
        reroll: Math.min(3, Math.max(0, Math.floor(w.rr || 0))),
      },
      settings: {
        reduceShake: Boolean(s.rs),
        reduceFlash: Boolean(s.rf),
        muted: Boolean(s.m),
        musicOff: Boolean(s.mo),
        hapticsOff: Boolean(s.ho),
      },
    };
  } catch (_) {
    return defaults;
  }
}

export function writeSave(saveData, storageLike = undefined) {
  if (!saveData) return false;
  try {
    // Compact representation guarantees < 250 bytes (well under Mable's 1 KiB per-key limit)
    const compact = {
      v: 1,
      bs: Math.floor(saveData.bestScore || 0),
      bw: Math.floor(saveData.bestWave || 0),
      r: Math.floor(saveData.runs || 0),
      tk: Math.floor(saveData.tetherKills || 0),
      sc: Math.floor(saveData.solarCores || 0),
      a: saveData.contracts || 0,
      e: saveData.seenEnemies || 0,
      d: saveData.dailySeed || '',
      db: Math.floor(saveData.dailyBest || 0),
      u: Array.isArray(saveData.unlockedChassis) ? saveData.unlockedChassis : ['vanguard', 'scythe'],
      w: {
        h: saveData.workshop?.hull || 0,
        hs: saveData.workshop?.heatsink || 0,
        sh: saveData.workshop?.shield || 0,
        f: saveData.workshop?.flux || 0,
        fo: saveData.workshop?.forge || 0,
        rr: saveData.workshop?.reroll || 0,
      },
      s: {
        rs: saveData.settings?.reduceShake ? 1 : 0,
        rf: saveData.settings?.reduceFlash ? 1 : 0,
        m: saveData.settings?.muted ? 1 : 0,
        mo: saveData.settings?.musicOff ? 1 : 0,
        ho: saveData.settings?.hapticsOff ? 1 : 0,
      },
    };
    const serialized = JSON.stringify(compact);
    if (serialized.length > 512) return false;

    if (storageLike !== undefined) {
      if (!storageLike) return false;
      storageLike.setItem(SAVE_KEY, serialized);
      return true;
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SAVE_KEY, serialized);
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
}

export function getWorkshopCost(saveData, key) {
  const item = WORKSHOP_ITEMS[key];
  if (!item) return Infinity;
  if (item.isChassisUnlock) {
    return saveData.unlockedChassis.includes(key) ? Infinity : item.cost;
  }
  const rank = saveData.workshop?.[key] || 0;
  if (rank >= item.maxRank) return Infinity;
  return item.baseCost + rank * item.costStep;
}

export function purchaseWorkshopUpgrade(saveData, key) {
  const cost = getWorkshopCost(saveData, key);
  if (!Number.isFinite(cost) || saveData.solarCores < cost) {
    return { ok: false, save: saveData };
  }
  const next = structuredClone(saveData);
  next.solarCores -= cost;
  if (WORKSHOP_ITEMS[key].isChassisUnlock) {
    if (!next.unlockedChassis.includes(key)) {
      next.unlockedChassis.push(key);
    }
  } else {
    next.workshop[key] = (next.workshop[key] || 0) + 1;
  }
  return { ok: true, save: next };
}

/** Grows with the square root of score, so early runs pay about as before and one huge run can't buy the shop. */
export function getCorePayout(score, wave) {
  return Math.floor(Math.sqrt(Math.max(0, score)) / 2.2) + Math.max(0, wave - 1) * 4;
}

/**
 * Banks a finished run. `aborted` runs keep what they earned but get no consolation minimum, so
 * starting and quitting in a loop pays nothing. `today` is the current daily seed: only runs on
 * that seed count toward the daily best.
 */
export function recordRunResult(saveData, { score, wave, tetherKills, seed = '', today = '', aborted = false }) {
  const next = structuredClone(saveData);
  const earnedCores = Math.max(aborted ? 0 : 4, getCorePayout(score, wave));
  const unlockedNow = [];

  next.runs += 1;
  next.bestScore = Math.max(next.bestScore, Math.floor(score));
  next.bestWave = Math.max(next.bestWave, Math.floor(wave));
  next.tetherKills += Math.floor(tetherKills || 0);
  next.solarCores += earnedCores;

  if (seed && seed === today) {
    next.dailyBest = next.dailySeed === today ? Math.max(next.dailyBest, Math.floor(score)) : Math.floor(score);
    next.dailySeed = today;
  }

  for (const ch of Object.values(CHASSIS)) {
    if (ch.unlockWave && wave >= ch.unlockWave && !next.unlockedChassis.includes(ch.id)) {
      next.unlockedChassis.push(ch.id);
      unlockedNow.push(`${ch.name} Chassis`);
    }
  }

  return { save: next, earnedCores, unlockedNow };
}

// --- INTERRUPTED RUN --- one small snapshot per wave start, so a closed tab costs a wave, not the run

function resolveStorage(storageLike) {
  if (storageLike !== undefined) return storageLike;
  return typeof window !== 'undefined' ? window.localStorage : null;
}

export function writeCheckpoint(checkpoint, storageLike = undefined) {
  try {
    const target = resolveStorage(storageLike);
    if (!target) return false;
    // Emptied rather than removed: hosts only have to support getItem/setItem
    target.setItem(RUN_KEY, checkpoint ? JSON.stringify({ v: 1, ...checkpoint }) : '');
    return true;
  } catch (_) {
    return false;
  }
}

/** Returns a checkpoint with every field checked, or null. `maxRanks` maps upgrade id -> rank cap. */
export function loadCheckpoint(maxRanks, storageLike = undefined) {
  try {
    const raw = resolveStorage(storageLike)?.getItem(RUN_KEY);
    if (!raw || raw.length > 1024) return null;
    const p = JSON.parse(raw);
    const numbers = ['wave', 'score', 'kills', 'tetherKills', 'cleanSevers', 'bestChain', 'level', 'flux', 'nextLevelFlux', 'hp', 'shield', 'time', 'tries'];
    if (p?.v !== 1 || !numbers.every((k) => Number.isFinite(p[k]) && p[k] >= 0)) return null;
    if (p.wave < 2 || p.wave > 999 || p.hp <= 0 || p.nextLevelFlux < 1) return null;
    if (typeof p.seed !== 'string' || !/^[A-Z0-9-]{1,24}$/.test(p.seed)) return null;
    if (typeof p.chassisId !== 'string' || !Object.hasOwn(CHASSIS, p.chassisId)) return null;
    const upgrades = {};
    for (const [id, rank] of Object.entries(p.upgrades || {})) {
      if (Object.hasOwn(maxRanks, id) && Number.isInteger(rank) && rank > 0) upgrades[id] = Math.min(rank, maxRanks[id]);
    }
    const pacts = Array.isArray(p.pacts) ? [...new Set(p.pacts)].filter((id) => typeof id === 'string' && Object.hasOwn(PACTS, id)) : [];
    const clean = { seed: p.seed, chassisId: p.chassisId, upgrades, pacts };
    for (const k of numbers) clean[k] = p[k];
    // Added later: runs saved by an older version simply lack them
    for (const k of ['lockouts', 'rerolls']) clean[k] = Number.isInteger(p[k]) && p[k] >= 0 ? Math.min(99, p[k]) : 0;
    return clean;
  } catch (_) {
    return null;
  }
}

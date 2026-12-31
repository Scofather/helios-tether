import { LANDS, CHARMS } from './data.js';

export const SAVE_KEY = 'lantern:save';

export const defaultSave = () => ({
  wings: LANDS.map(() => 0), // most wings left at dawn, per land; 0 means not saved yet
  charms: [], best: 0, bestTime: 0, hints: [],
  night: null, // the watch a closed page was in, see readNight
  settings: { sound: true, buzz: true, calm: false, day: false, stick: true, lefty: false },
});

export const MAX_RETURNS = 3; // per watch, so reloading is a safety net and not a strategy

function readNight(n) {
  if (!n || typeof n !== 'object') return null;
  const whole = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
  if (!whole(n.land, LANDS.length - 1) || !whole(n.watch, 999) || !whole(n.kills, 1e6) || !whole(n.bosses, 999)) return null;
  if (!whole(n.lives, 4) || n.lives < 1 || !(n.time >= 0 && n.time < 1e6) || !(n.fuel > 0 && n.fuel <= 1)) return null;
  if (!whole(n.returns, MAX_RETURNS - 1) || !Array.isArray(n.charms)) return null;
  return {
    land: n.land, endless: n.endless === true, watch: n.watch, kills: n.kills, bosses: n.bosses, lives: n.lives, time: n.time,
    fuel: n.fuel, breath: n.breath === true, returns: n.returns, charms: [...new Set(n.charms)].filter((c) => Object.hasOwn(CHARMS, c)),
  };
}

export function loadSave(storage) {
  const d = defaultSave();
  try {
    const p = JSON.parse(storage.getItem(SAVE_KEY));
    if (!p || typeof p !== 'object') return d;
    const num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    d.wings = d.wings.map((_, i) => Math.min(4, num(p.wings?.[i])));
    // A land counts only if every one before it is saved
    for (let i = 1; i < d.wings.length; i++) if (!d.wings[i - 1]) d.wings[i] = 0;
    d.charms = Array.isArray(p.charms) ? [...new Set(p.charms)].filter((c) => Object.hasOwn(CHARMS, c)).slice(0, LANDS.length) : [];
    d.hints = Array.isArray(p.hints) ? p.hints.filter((h) => typeof h === 'string' && h.length < 20).slice(0, 30) : [];
    d.night = readNight(p.night);
    d.best = num(p.best);
    d.bestTime = num(p.bestTime);
    for (const k of Object.keys(d.settings)) if (typeof p.settings?.[k] === 'boolean') d.settings[k] = p.settings[k];
  } catch (_) {
    return defaultSave();
  }
  return d;
}

export function writeSave(save, storage) {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch (_) {
    return false;
  }
}

export const isOpen = (save, land) => land === 0 || save.wings[land - 1] > 0;
export const allSaved = (save) => save.wings.every((w) => w > 0);

/** Every land but the last pays one charm. Counted from what is saved, so closing the page cannot lose one. */
export const charmsOwed = (save) => Math.max(0, Math.min(LANDS.length - 1, save.wings.filter(Boolean).length) - save.charms.length);

/** Records a dawn. Returns whether this land is newly saved, which earns a charm. */
export function recordDawn(save, land, wings) {
  const first = save.wings[land] === 0;
  save.wings[land] = Math.max(save.wings[land], Math.max(1, wings));
  return first;
}

export function recordLongNight(save, score, time) {
  const better = score > save.best;
  if (better) save.best = score;
  save.bestTime = Math.max(save.bestTime, Math.floor(time));
  return better;
}

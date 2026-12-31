import { LANDS, CHARMS, MOTHS_PER_NIGHT, OMENS } from './data.js';
import { FOLK } from './folk.js';

export const SAVE_KEY = 'lantern:save';

const countBits = (n) => n.toString(2).split('1').length - 1;

export const defaultSave = () => ({
  wings: LANDS.map(() => 0), // most wings left at dawn, per land; 0 means not saved yet
  moths: LANDS.map(() => 0), // how many lost moths have come home from each land
  folk: LANDS.map(() => 0), // which ones, a bit for each
  met: LANDS.map(() => 0), // which have told you their story
  lantern: '', // the village lantern you carry, or your own
  green: LANDS.map(() => false), // saved at least once without burning any of it
  daily: { day: 0, best: 0 },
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
  if (!whole(n.freed ?? 0, MOTHS_PER_NIGHT) || (n.ash !== undefined && !(Array.isArray(n.ash) && n.ash.every((i) => whole(i, 99))))) return null;
  if (!whole(n.returns, MAX_RETURNS - 1) || !Array.isArray(n.charms)) return null;
  return {
    land: n.land, endless: n.endless === true, watch: n.watch, kills: n.kills, bosses: n.bosses, lives: n.lives, time: n.time,
    fuel: n.fuel, breath: n.breath === true, freed: n.freed ?? 0, ash: n.ash ?? [], scorched: whole(n.scorched, 999) ? n.scorched : 0, omen: Object.hasOwn(OMENS, n.omen) ? n.omen : '', day: whole(n.day, 1e6) ? n.day : 0, returns: n.returns, charms: [...new Set(n.charms)].filter((c) => Object.hasOwn(CHARMS, c)),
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
    const everyone = (1 << MOTHS_PER_NIGHT) - 1;
    // Saves from before the village only counted: the first ones lost are the ones who came home
    d.folk = d.folk.map((_, i) => (num(p.folk?.[i]) & everyone) || (1 << Math.min(MOTHS_PER_NIGHT, num(p.moths?.[i]))) - 1);
    d.moths = d.folk.map(countBits);
    d.met = d.met.map((_, i) => num(p.met?.[i]) & d.folk[i]);
    d.lantern = LANDS.some(({ id }, i) => FOLK[id]?.lantern.id === p.lantern && d.moths[i] === MOTHS_PER_NIGHT) ? p.lantern : '';
    d.green = d.green.map((_, i) => p.green?.[i] === true && d.wings[i] > 0);
    d.daily = { day: num(p.daily?.day), best: num(p.daily?.best) };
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

/** A freed moth is home at once, whatever becomes of the night. Returns whether they are new to the village. */
export function bringHome(save, land, who) {
  if (save.folk[land] & (1 << who)) return false;
  save.folk[land] |= 1 << who;
  save.moths[land] = countBits(save.folk[land]);
  return true;
}

/** Records a dawn. Returns whether this land is newly saved, which earns a charm. */
export function recordDawn(save, land, wings, { scorched = 1 } = {}) {
  if (!scorched) save.green[land] = true;
  const first = save.wings[land] === 0;
  save.wings[land] = Math.max(save.wings[land], Math.max(1, wings));
  return first;
}

export const mothsHome = (save) => save.moths.reduce((a, b) => a + b, 0);

/** Keeps the best score for one day only. */
export function recordDaily(save, day, score) {
  const better = save.daily.day !== day || score > save.daily.best;
  if (better) save.daily = { day, best: score };
  return better;
}

export function recordLongNight(save, score, time) {
  const better = score > save.best;
  if (better) save.best = score;
  save.bestTime = Math.max(save.bestTime, Math.floor(time));
  return better;
}

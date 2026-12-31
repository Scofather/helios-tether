// Scripted players for Lantern. Usage: node scripts/simulate-lantern.js [nights per land]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNight, createRng } from '../lantern/src/sim.js';
import { LANDS } from '../lantern/src/data.js';
import { rollCharms } from '../lantern/src/sim.js';

export const PLAYERS = {
  still: () => {},
  // Sets the lantern down and hides in the far corner
  hider: (s) => {
    if (!s.down) s.toggle();
    s.aim.x = s.lamp.x > s.W / 2 ? 30 : s.W - 30;
    s.aim.y = s.H - 30;
  },
  // Circles with its eyes shut
  circler: (s) => {
    s.aim.x = s.W / 2 + Math.cos(s.time * 2.6) * 150;
    s.aim.y = s.H / 2 + Math.sin(s.time * 2.6) * 130;
  },
  // Keeps its distance, sweeps the lantern past things, gathers embers, uses the lure
  keen: (s, rng) => {
    const m = s.moth;
    let ax = ((s.W / 2 - m.x) / s.W) * 2.2;
    let ay = ((s.H / 2 - m.y) / s.H) * 2.2;
    const shy = (x, y, reach, w) => {
      const d = Math.hypot(m.x - x, m.y - y) || 1;
      if (d < reach) {
        ax += ((m.x - x) / d) * (1 - d / reach) * w;
        ay += ((m.y - y) / d) * (1 - d / reach) * w;
      }
    };
    let near = null;
    let best = Infinity;
    for (const f of s.foes) {
      shy(f.x, f.y, 135, 2.4);
      const d = Math.hypot(m.x - f.x, m.y - f.y);
      if (d < best && f.k !== 'angler') [best, near] = [d, f];
    }
    const b = s.boss;
    if (b) {
      if (b.pts) b.pts.slice(0, 11).forEach((p) => shy(p[0], p[1], 140, 3));
      else if (b.masks) b.masks.forEach((k) => k.hp > 0 && shy(k.x, k.y, k.lit > 0.4 ? 80 : 150, 3.2));
      else shy(b.x, b.y, 130, 2.6);
      if (b.shade) shy(b.shade.x, b.shade.y, 120, 3);
      if (b.state === 'aim') shy(b.tx + 1, b.ty, 170, 9);
      if (b.state === 'paw' || b.state === 'charge') {
        const side = (m.x - b.x) * -Math.sin(b.a) + (m.y - b.y) * Math.cos(b.a) >= 0 ? 1 : -1;
        ax += -Math.sin(b.a) * side * 3;
        ay += Math.cos(b.a) * side * 3;
      }
      near = b.state === 'stuck' ? { x: b.tx, y: b.ty }
        : b.masks ? b.masks.filter((k) => k.hp > 0).sort((p, q) => q.lit - p.lit || Math.hypot(p.x - m.x, p.y - m.y) - Math.hypot(q.x - m.x, q.y - m.y))[0] : b;
    }
    const e = s.embers[0];
    if (e && s.fuel < 0.8) {
      const d = Math.hypot(e.x - m.x, e.y - m.y) || 1;
      ax += ((e.x - m.x) / d) * 0.9;
      ay += ((e.y - m.y) / d) * 0.9;
    }
    if (near) {
      const d = Math.hypot(m.x - near.x, m.y - near.y) || 1;
      const pull = d > 150 ? 0.9 : 0.35;
      ax += (-(m.y - near.y) / d) * 1.1 - ((m.x - near.x) / d) * pull;
      ay += ((m.x - near.x) / d) * 1.1 - ((m.y - near.y) / d) * pull;
    }
    const l = Math.hypot(ax, ay) || 1;
    s.aim.x = m.x + (ax / l) * 120;
    s.aim.y = m.y + (ay / l) * 120;
    const round = s.foes.filter((f) => Math.hypot(f.x - s.lamp.x, f.y - s.lamp.y) < 90).length;
    if (!s.down && !b && s.foes.length > 5 && rng() < (s.charms.includes('hotGlass') ? 0.2 : 0.05)) s.toggle();
    else if (s.down && (round >= 3 || best < 90 || b)) s.toggle();
  },
  // The same player, who also does the land's job
  keeper: (s, rng) => {
    PLAYERS.keen(s, rng);
    if (!s.job || s.boss) return;
    const m = s.moth;
    if (s.job === 'windows') {
      if (s.down && s.houses().some((h) => h.heat > 0.35)) s.toggle();
      if (s.foes.some((f) => Math.hypot(f.x - m.x, f.y - m.y) < 105)) return;
      const dark = s.houses().filter((h) => !h.on && !h.ash && h.fire <= 0).sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0];
      if (!dark) return;
      const d = Math.hypot(dark.x - m.x, dark.y - 14 - m.y) || 1;
      s.aim.x = m.x + ((dark.x - m.x) / d) * 110 + (s.aim.x - m.x) * 0.35;
      s.aim.y = m.y + ((dark.y - 14 - m.y) / d) * 110 + (s.aim.y - m.y) * 0.35;
      return;
    }
    if (s.job === 'seals') {
      const o = s.seal;
      const d = Math.hypot(o.x - m.x, o.y - m.y) || 1;
      if (s.foes.some((f) => Math.hypot(f.x - m.x, f.y - m.y) < 105)) return;
      if (o.open && s.down) s.toggle();
      const want = o.open || d > 150 ? 1.2 : d < 80 ? -0.4 : 0.35;
      s.aim.x += ((o.x - m.x) / d) * 120 * want;
      s.aim.y += ((o.y - m.y) / d) * 120 * want;
      return;
    }
    if (s.job === 'boat') {
      const b = s.boat;
      if (!b || s.foes.some((f) => Math.hypot(f.x - m.x, f.y - m.y) < 105)) return;
      const d = Math.hypot(b.x - m.x, b.y - m.y) || 1;
      const want = d < 90 ? -0.5 : b.glow < 0.6 ? 1.1 : b.held ? 0.5 : 0;
      s.aim.x += ((b.x - m.x) / d) * 120 * want;
      s.aim.y += ((b.y - m.y) / d) * 120 * want;
      return;
    }
    const p = s.posts.reduce((a, b) => (b.lit < a.lit ? b : a));
    if (p.lit > 0.4 || s.foes.some((f) => Math.hypot(f.x - m.x, f.y - m.y) < 110)) return;
    if (s.down) s.toggle();
    // Aim past it, so that the lantern trailing behind goes over it
    const d = Math.hypot(p.x - m.x, p.y - m.y) || 1;
    const [ux, uy] = [(p.x - m.x) / d, (p.y - m.y) / d];
    const reach = d < 60 ? 170 : 130;
    s.aim.x = m.x + ux * reach * 0.8 + (s.aim.x - m.x) * 0.35;
    s.aim.y = m.y + uy * reach * 0.8 + (s.aim.y - m.y) * 0.35;
  },
};

export function playNight(player, { land = 0, charms = [], seed = 1, width = 1240, endless = false, limit = 420, pinFuel, omen = '' } = {}) {
  const s = createNight({ land, charms, seed, width, endless, omen });
  const rng = createRng(seed * 77 + 5);
  for (let i = 0; i < limit * 60 && s.mode !== 'won' && s.mode !== 'lost'; i++) {
    if (s.mode === 'charm') s.chooseCharm(s.charmChoices[0]);
    if (i % 9 === 0) PLAYERS[player](s, rng);
    if (pinFuel !== undefined) s.fuel = pinFuel;
    s.step(1 / 60);
  }
  return s;
}

/** Charms a player would hold on reaching `land`. */
export const charmsFor = (land, seed) => {
  const rng = createRng(seed * 31 + 7);
  const owned = [];
  while (owned.length < land) owned.push(rollCharms(owned, rng)[0]);
  return owned;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const n = Number(process.argv[2]) || 20;
  const only = process.argv[3];
  for (const [land, { name }] of LANDS.entries()) {
    if (only !== undefined && Number(only) !== land) continue;
    const row = Object.keys(PLAYERS).map((p) => {
      const runs = Array.from({ length: n }, (_, i) => playNight(p, { land, seed: i + 1, charms: charmsFor(land, i + 1) }));
      const mean = runs.reduce((t, r) => t + r.time, 0) / n;
      return `${p} ${Math.round((100 * runs.filter((r) => r.mode === 'won').length) / n)}% won, ${mean.toFixed(0)}s, boss seen ${Math.round((100 * runs.filter((r) => r.boss || r.mode === 'won').length) / n)}%`;
    });
    console.log(`${name.padEnd(18)} ${row.join('   ')}`);
  }
}

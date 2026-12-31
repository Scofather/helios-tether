import { WORLD_H, LANDS, layScenery } from './data.js';

// Two hands draw this world. Ink is wet and ragged; paper is cut clean.
const TAU = Math.PI * 2;
const { sin, cos } = Math;
export const INK = '#120c12';
const MARK = '#e8433f';
const WING = '#fff6e2';
const GLOW = '255,196,120';
const SHADOW = '#2a102a80';
let rough = 0;

const seeded = (s) => {
  let a = s * 9301 + 49297;
  return () => ((a = (a * 16807 + 11) % 2147483647) & 65535) / 65536;
};

export function curve(p, n = 6) {
  const out = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[i - 1] || p[i], p[i], p[i + 1], p[i + 2] || p[i + 1]];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

/** One stroke of a loaded brush: fat in the middle, dry at the ends. */
export function brush(x, p, w, col, seed = 1) {
  const c = curve(p);
  const r = seeded(seed);
  const left = [];
  const right = [];
  c.forEach((q, i) => {
    const [a, b] = [c[Math.max(0, i - 1)], c[Math.min(c.length - 1, i + 1)]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(dx, dy) || 1;
    const t = i / (c.length - 1);
    const h = w * 0.5 * (Math.pow(sin(Math.PI * Math.min(1, t * 0.86 + 0.14)), 0.7) + 0.06);
    const n = 1 + (r() - 0.5) * rough * 2.6;
    const m = 1 + (r() - 0.5) * rough * 2.6;
    left.push([q[0] - (dy / l) * h * n, q[1] + (dx / l) * h * n]);
    right.unshift([q[0] + (dy / l) * h * m, q[1] - (dx / l) * h * m]);
  });
  shape(x, [...left, ...right], col);
}

export function shape(x, pts, col) {
  x.fillStyle = col;
  x.beginPath();
  pts.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])));
  x.closePath();
  x.fill();
}

export function blob(x, cx, cy, rx, ry, col, seed = 1, ragged = rough || 0.02) {
  const r = seeded(seed);
  const pts = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    const k = 1 + (r() - 0.5) * ragged * 2;
    pts.push([cx + cos(a) * rx * k, cy + sin(a) * ry * k]);
  }
  shape(x, pts, col);
}

// ---- scenery. `flat` paints everything one colour, for shadows and lit edges ----
const SCENERY = {
  grass(x, p, r, flat, seed) {
    for (let i = 0; i < 9; i++) {
      const b = (i - 4) * 7 + r() * 5;
      const h = 34 + r() * 44;
      const l = (r() - 0.5) * 46;
      brush(x, [[b, 0], [b + l * 0.3, -h * 0.55], [b + l, -h]], 6, flat || (i % 3 ? p.soft : p.trunk), seed + i);
    }
  },
  reed(x, p, r, flat, seed) {
    for (let i = 0; i < 8; i++) {
      const b = (i - 4) * 9 + r() * 5;
      const h = 70 + r() * 60;
      const l = (r() - 0.5) * 30;
      brush(x, [[b, 0], [b + l * 0.3, -h * 0.5], [b + l, -h]], 5, flat || p.soft, seed + i);
      if (i % 2) brush(x, [[b + l * 0.8, -h + 14], [b + l, -h - 4], [b + l * 1.1, -h - 20]], 10, flat || p.trunk, seed + i + 9);
    }
  },
  stone(x, p, r, flat, seed) {
    blob(x, 0, 0, 40, 25, flat || p.trunk, seed);
    blob(x, -5, -6, 29, 15, flat || p.top, seed + 3);
  },
  pool(x, p, r, flat, seed) {
    blob(x, 0, 0, 74, 30, flat || p.soft, seed);
    if (!flat) for (let i = 0; i < 3; i++) brush(x, [[-46 + i * 12, -8 + i * 9], [0, -2 + i * 9], [42 - i * 9, -9 + i * 9]], 3.4, p.top, seed + i);
  },
  lily(x, p, r, flat, seed) {
    blob(x, 0, 0, 62, 28, flat || p.soft, seed);
    for (const [a, b, z] of [[-26, -2, 1], [22, 6, 0.8], [6, -14, 0.7]]) {
      blob(x, a, b, 20 * z, 10 * z, flat || p.trunk, seed + 2);
      for (let i = 0; i < 5; i++) blob(x, a + cos(i * 1.26) * 7 * z, b - 7 + sin(i * 1.26) * 4 * z, 7 * z, 6 * z, flat || p.bloom, seed + i);
      if (!flat) blob(x, a, b - 7, 3 * z, 3 * z, p.top, 1);
    }
  },
  tree(x, p, r, flat, seed) {
    brush(x, [[0, 70], [8, 18], [-12, -38], [10, -104]], 30, flat || p.trunk, seed);
    [[-6, -30, -78, -74], [4, -56, 72, -112], [-4, -8, 60, -34], [2, -82, -46, -136]].forEach((b, i) => {
      brush(x, [[b[0], b[1]], [(b[0] + b[2]) / 2, b[3] + 18], [b[2], b[3]]], 12, flat || p.trunk, seed + i);
      for (let k = 0; k < 5; k++) blob(x, b[2] + (r() - 0.5) * 46, b[3] + (r() - 0.5) * 34, 11, 8, flat || (k % 2 ? p.bloom : '#f58a5f'), seed + k);
    });
  },
  pine(x, p, r, flat, seed) {
    brush(x, [[0, 40], [2, 0], [0, -50]], 16, flat || p.trunk, seed);
    for (let i = 0; i < 4; i++) {
      const [w, y] = [66 - i * 14, 8 - i * 32];
      shape(x, [[-w, y], [-w * 0.45, y - 12], [0, y - 50], [w * 0.45, y - 12], [w, y], [w * 0.4, y + 9], [0, y + 4], [-w * 0.4, y + 9]], flat || p.soft);
      if (!flat) shape(x, [[-w * 0.62, y - 11], [0, y - 50], [w * 0.36, y - 21], [0, y - 27]], p.top);
    }
    if (!flat && seed % 2) for (let i = 0; i < 4; i++) blob(x, -20 + i * 13, -6 - (i % 2) * 34, 4, 4, p.bloom, i);
  },
  house(x, p, r, flat) {
    shape(x, [[-44, 40], [-44, -26], [44, -26], [44, 40]], flat || p.soft);
    shape(x, [[-66, -20], [-42, -38], [-30, -74], [30, -74], [42, -38], [66, -20], [50, -24], [-50, -24]], flat || p.trunk);
    if (flat) return;
    shape(x, [[-46, -36], [-30, -72], [30, -72], [46, -36], [0, -44]], '#5f4488');
    for (const a of [-24, 24]) {
      shape(x, [[a - 13, 18], [a - 13, -12], [a + 13, -12], [a + 13, 18]], p.bloom);
      x.fillStyle = p.trunk;
      x.fillRect(a - 1.5, -12, 3, 30);
      x.fillRect(a - 13, 1, 26, 3);
    }
  },
  spire(x, p, r, flat, seed) {
    const lean = (r() - 0.5) * 40;
    shape(x, [[-36, 44], [-20, -10], [lean - 8, -70], [lean, -128], [lean + 14, -64], [22, -6], [40, 44], [0, 52]], flat || p.trunk);
    if (!flat) {
      shape(x, [[-20, 40], [-8, -8], [lean - 2, -108], [-2, -10], [-4, 42]], p.soft);
      blob(x, 4, 30, 9, 12, p.bloom, seed);
    }
  },
};

const canvasOf = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

/** The paper itself: torn strips laid over one another. */
function paintPaper(x, land, W, H) {
  const p = LANDS[land];
  const r = seeded(9 + land);
  x.fillStyle = p.bands[0];
  x.fillRect(0, 0, W, H);
  for (let i = 0; i < 11; i++) {
    const y = (H * i) / 10 - 10;
    const strip = (off, col) => {
      const pts = [[0, H + 30], [0, y + off]];
      for (let a = 0; a <= W + 30; a += 26) pts.push([a, y + off + sin(a * 0.009 + i * 1.9 + land) * 24 + sin(a * 0.023 + i) * 7]);
      pts.push([W + 30, H + 30]);
      shape(x, pts, col);
    };
    strip(-5, `${p.shade}55`);
    strip(-1.6, p.edge);
    strip(0, p.bands[i % 4]);
  }
  x.globalAlpha = 0.1;
  for (let i = 0; i < 500; i++) {
    x.fillStyle = i % 2 ? '#ffffff' : p.shade;
    x.fillRect(r() * W, r() * H, 2 + r() * 12, 1);
  }
  x.globalAlpha = 1;
}

const SPRITE = 340; // world units a piece of scenery may cover

/** The smallest box holding everything painted on a canvas, in canvas pixels. */
function inkBounds(c) {
  const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  let [x0, y0, x1, y1] = [c.width, c.height, 0, 0];
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (data[(y * c.width + x) * 4 + 3]) {
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
  }
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

/**
 * Brushwork is far too slow to redo each frame. Scenery stands still, so all of it is painted once
 * onto one clear sheet; only the shadows move, and those are small trimmed cut-outs.
 */
export function buildLand(land, W, scale, depth = 0) {
  const H = WORLD_H;
  const p = LANDS[land];
  const sheet = () => {
    const c = canvasOf(W * scale, H * scale);
    c.getContext('2d').scale(scale, scale);
    return c;
  };
  const paper = sheet();
  paintPaper(paper.getContext('2d'), land, W, H);
  if (depth) {
    const x = paper.getContext('2d');
    x.fillStyle = `rgba(28,4,30,${depth * 0.24})`;
    x.fillRect(0, 0, W, H);
  }
  const front = sheet();
  const f = front.getContext('2d');
  const cuts = new Map();
  const soft = 0.4 * scale; // shadows need little detail
  const items = layScenery(land, W, depth).map((o) => ({ ...o, x: o.u * W })).sort((a, b) => a.y - b.y);
  const paint = (x, o, dx, dy, flat) => {
    x.save();
    x.translate(dx, dy);
    x.scale(o.size, o.size);
    rough = 0;
    SCENERY[o.k](x, p, seeded(o.seed), flat, o.seed);
    x.restore();
  };
  /** Paints everything still standing. Done again only when something has burned down. */
  const stand = (ash) => {
    f.clearRect(0, 0, W, H);
    for (const o of items) {
      if (ash.has(o.i)) {
        rough = 0.13;
        blob(f, o.x, o.y, 46 * o.size, 15 * o.size, '#1c1016b0', o.seed, 0.3);
        blob(f, o.x + 4, o.y - 3, 24 * o.size, 8 * o.size, '#6b5a60a0', o.seed + 1, 0.3);
        rough = 0;
        continue;
      }
      paint(f, o, o.x - 2, o.y - 2, p.edge);
      paint(f, o, o.x, o.y, '');
    }
  };
  stand(new Set());
  for (const o of items) {
    if (!cuts.has(o.n)) {
      const whole = canvasOf(SPRITE * soft, SPRITE * soft);
      const x = whole.getContext('2d', { willReadFrequently: true });
      x.scale(soft, soft);
      paint(x, o, SPRITE / 2, SPRITE * 0.62, SHADOW);
      const b = inkBounds(whole);
      const c = canvasOf(b.w, b.h);
      c.getContext('2d').drawImage(whole, -b.x, -b.y);
      cuts.set(o.n, { c, dx: b.x / soft - SPRITE / 2, dy: b.y / soft - SPRITE * 0.62, w: b.w / soft, h: b.h / soft });
    }
    o.cut = cuts.get(o.n);
  }
  return { land, depth, W, H, p, paper, front, items, stand, burnt: 0 };
}

const stampShadow = (g, o, x, y) => g.drawImage(o.cut.c, x + o.cut.dx, y + o.cut.dy, o.cut.w, o.cut.h);

/** A whole land in daylight, for the map. */
export function paintVista(g, scene) {
  g.drawImage(scene.paper, 0, 0, scene.W, scene.H);
  for (const o of scene.items) stampShadow(g, o, o.x + 8, o.y + 8);
  g.drawImage(scene.front, 0, 0, scene.W, scene.H);
}

// ---- creatures, facing +x where it matters ----
const CREATURE = {
  crow(x, t, k, ink, live, f) {
    const u = sin(t * 9) * 24;
    x.rotate(f.a);
    brush(x, [[4, 0], [-10, -30 - u * 0.3], [-34, -54 - u]], 25, ink, k);
    brush(x, [[4, 0], [-10, 30 + u * 0.3], [-34, 54 + u]], 25, ink, k + 1);
    blob(x, 0, 0, 25, 13, ink, k + 2);
    brush(x, [[-14, 0], [-34, 4], [-52, -3]], 17, ink, k + 3);
    brush(x, [[18, 0], [32, 2], [43, 0]], 10, live ? MARK : ink, k + 4);
    if (live) blob(x, 15, -4, 4, 4, WING, 3);
  },
  crawler(x, t, k, ink, live) {
    for (let i = 0; i < 8; i++) {
      const q = i < 4 ? 1 : -1;
      const b = ((i % 4) - 1.5) * 0.5;
      brush(x, [[0, 0], [cos(b) * 30 * q, sin(b) * 30 - 14], [cos(b) * 52 * q, sin(b) * 52 + sin(t * 8 + i * 1.7) * 7]], 7, ink, k + i);
    }
    blob(x, 0, 0, 25, 22, ink, k);
    if (live) for (const q of [-9, 9]) {
      blob(x, q, -5, 6, 7, WING, 1);
      blob(x, q + 1, -4, 2.6, 3, INK, 1);
    }
  },
  mask(x, t, k, ink, live) {
    for (let i = 0; i < 7; i++) {
      const b = (i - 3) * 8;
      brush(x, [[b, 14], [b * 1.4 + sin(t * 3 + i) * 7, 48], [b * 1.7 + sin(t * 3 + i + 1) * 13, 86]], 13, ink, k + i);
    }
    for (const q of [-1, 1]) brush(x, [[18 * q, -20], [34 * q, -40], [28 * q, -64]], 14, ink, k + 8);
    blob(x, 0, 0, 37, 42, ink, k);
    if (!live) return;
    blob(x, 0, 1, 30, 35, WING, k + 2);
    for (const q of [-1, 1]) {
      brush(x, [[22 * q, -12], [12 * q, -15], [3 * q, -4]], 8, INK, 3);
      blob(x, 12 * q, -1, 5, 4, MARK, 1);
    }
    brush(x, [[-15, 18], [0, 12], [15, 18]], 8, MARK, 5);
  },
  blot(x, t, k, ink, live) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + k;
      blob(x, cos(a) * (38 + sin(t * 2 + i) * 8), sin(a) * (28 + cos(t * 2 + i) * 6) + 8, 9, 12, ink, k + i);
    }
    blob(x, 0, 0, 42 + sin(t * 3) * 3, 34 - sin(t * 3) * 3, ink, k, 0.16);
    if (!live) return;
    brush(x, [[-20, 10], [0, 18], [20, 10]], 11, MARK, 2);
    for (const q of [-13, 13]) {
      blob(x, q, -8, 7, 6, WING, 1);
      blob(x, q, -7, 3, 3, INK, 1);
    }
  },
  snuffer(x, t, k, ink, live) {
    for (let i = 0; i < 5; i++) brush(x, [[(i - 2) * 6, 4], [(i - 2) * 9 + sin(t * 6 + i) * 7, 30], [(i - 2) * 7 + sin(t * 6 + i + 1) * 12, 56]], 10, ink, k + i);
    for (const q of [-1, 1]) brush(x, [[12 * q, 2], [30 * q, -10], [34 * q, -28 + sin(t * 7) * 5]], 9, ink, k + 7);
    blob(x, 0, -4, 21, 24, ink, k);
    if (!live) return;
    blob(x, 0, -3, 9, 11, '#7a4fc0', 1);
    for (const q of [-8, 8]) blob(x, q, -14, 3.5, 4.5, WING, 1);
  },
  angler(x, t, k, ink, live, f) {
    x.rotate(f.a);
    const jaw = f.dive > 0 ? 0.2 : 0.55 + sin(t * 3) * 0.08;
    brush(x, [[-20, 0], [-46, -14], [-64, -26]], 20, ink, k);
    brush(x, [[-20, 0], [-46, 14], [-64, 26]], 20, ink, k + 1);
    blob(x, -8, 0, 34, 28, ink, k);
    for (const q of [-1, 1]) {
      brush(x, [[0, 16 * q], [26, (18 + 20 * jaw) * q], [50, 12 * jaw * q]], 15, ink, k + 2);
      if (live) for (let i = 0; i < 4; i++) shape(x, [[14 + i * 9, (18 + 12 * jaw) * q], [20 + i * 9, (18 + 12 * jaw) * q], [17 + i * 9, (6 + 8 * jaw) * q]], WING);
    }
    brush(x, [[-4, -10], [22, -44], [44, 0]], 4, ink, k + 5);
    if (live) blob(x, 4, -12, 5, 5, MARK, 1);
  },
};
CREATURE.blotling = CREATURE.blot;

const BOSS = {
  centipede(x, b, t, ink, live) {
    for (let i = b.pts.length - 1; i > 0; i--) {
      const [a, c] = [b.pts[i], b.pts[i - 1]];
      const an = Math.atan2(c[1] - a[1], c[0] - a[0]);
      const r = 27 - i * 0.95;
      const w = sin(t * 7 + i * 0.9) * 0.35;
      for (const q of [1, -1]) {
        const d = an + q * (1.75 + w);
        brush(x, [[a[0], a[1]], [a[0] + cos(d) * r * 1.3, a[1] + sin(d) * r * 1.3], [a[0] + cos(d + q * 0.5) * r * 2.1, a[1] + sin(d + q * 0.5) * r * 2.1]], 7, live && i % 4 === 0 ? MARK : ink, i);
      }
      blob(x, a[0], a[1], r, r, ink, i + 9);
      if (live && i % 2) blob(x, a[0], a[1], r * 0.45, r * 0.45, MARK, i + 20);
    }
    x.translate(b.pts[0][0], b.pts[0][1]);
    x.rotate(b.a);
    for (const q of [-1, 1]) {
      brush(x, [[14, 14 * q], [52, 32 * q], [88, 20 * q]], 9, ink, 2);
      brush(x, [[20, 12 * q], [46, 16 * q], [52, 2 * q]], 13, live ? MARK : ink, 4);
    }
    blob(x, 0, 0, 35, 31, ink, 6);
    if (live) for (const q of [-13, 13]) {
      blob(x, 13, q, 7, 7, WING, 1);
      blob(x, 15, q, 3, 3, INK, 1);
    }
  },
  heron(x, b, t, ink, live) {
    const out = b.state === 'stuck';
    const [hx, hy] = out ? [b.tx, b.ty] : [b.x + cos(b.a) * 62, b.y - 74 + sin(b.a) * 26];
    for (const q of [-1, 1]) brush(x, [[b.x + q * 12, b.y + 20], [b.x + q * 20 + sin(t * 5 + q) * 7, b.y + 62], [b.x + q * 14, b.y + 104]], 7, ink, 3 + q);
    brush(x, [[b.x - cos(b.a) * 20, b.y], [b.x - cos(b.a) * 70, b.y + 14], [b.x - cos(b.a) * 108, b.y + 34]], 34, ink, 8);
    blob(x, b.x, b.y, 50, 34, ink, 5);
    brush(x, [[b.x, b.y - 8], [(b.x + hx) / 2 - sin(b.a) * 30, Math.min(b.y, hy) - 40], [hx, hy]], 19, ink, 6);
    const aim = out ? Math.atan2(hy - b.y, hx - b.x) : Math.atan2((b.ty || hy) - hy, (b.tx || hx) - hx) * (b.state === 'aim' ? 1 : 0) + (b.state === 'aim' ? 0 : b.a);
    x.translate(hx, hy);
    x.rotate(aim);
    blob(x, 0, 0, 21, 15, ink, 7);
    brush(x, [[-10, -8], [-34, -20], [-58, -16]], 9, live ? MARK : ink, 9);
    shape(x, out ? [[6, -9], [26, 0], [6, 9]] : [[10, -8], [66, 0], [10, 8]], live ? '#f2a24a' : ink);
    if (live) {
      blob(x, 4, -5, 5, 5, WING, 1);
      blob(x, 5, -5, 2.4, 2.4, INK, 1);
    }
  },
  stag(x, b, t, ink, live) {
    x.translate(b.x, b.y);
    x.rotate(b.a);
    const run = b.state === 'charge' ? sin(t * 26) * 14 : b.state === 'paw' ? sin(t * 20) * 8 : 0;
    for (const [lx, q] of [[-34, -1], [-34, 1], [26, -1], [26, 1]]) brush(x, [[lx, 14 * q], [lx + 6 + run * q, 30 * q], [lx - 6 + run * q * 1.6, 46 * q]], 12, ink, lx + q * 3 + 50);
    blob(x, -6, 0, 58, 29, ink, 4);
    brush(x, [[30, 0], [56, 0], [80, 0]], 34, ink, 5);
    for (const q of [-1, 1]) {
      brush(x, [[62, 8 * q], [74, 40 * q], [104, 62 * q]], 11, live ? '#8b3a4c' : ink, 6);
      for (const [a, c, d, e] of [[70, 28, 98, 24], [78, 44, 108, 40], [66, 22, 50, 48]]) brush(x, [[a, c * q], [(a + d) / 2, ((c + e) / 2 + 4) * q], [d, e * q]], 7, live ? '#8b3a4c' : ink, a);
      if (live) blob(x, 70, 8 * q, 4.5, 4.5, b.state === 'dazed' ? '#8f97b5' : MARK, 1);
    }
    if (b.state === 'dazed' && live) for (let i = 0; i < 4; i++) blob(x, 60 + cos(t * 5 + i * 1.57) * 46, sin(t * 5 + i * 1.57) * 46, 5, 5, '#ffd98c', i);
  },
  twins(x, b, t, ink, live) {
    b.masks.forEach((m, i) => {
      if (m.hp <= 0) return;
      x.save();
      x.translate(m.x, m.y);
      x.scale(1.45, 1.45);
      CREATURE.mask(x, t + i * 2, 5 + i * 6, ink, live);
      if (live && i) brush(x, [[-20, 22], [0, 30], [20, 22]], 9, MARK, 5);
      x.restore();
    });
  },
  inkmoth(x, b, t, ink, live) {
    x.strokeStyle = ink;
    x.lineWidth = 4;
    x.beginPath();
    x.moveTo(b.x, b.y);
    x.quadraticCurveTo((b.x + b.shade.x) / 2, (b.y + b.shade.y) / 2 + 16, b.shade.x, b.shade.y - 26);
    x.stroke();
    x.save();
    x.translate(b.x, b.y);
    x.rotate(b.a);
    x.scale(1.5, 1.5);
    wings(x, t, ink, live ? '#4b2450' : ink, live ? MARK : ink);
    x.restore();
    blob(x, b.shade.x, b.shade.y, 27, 31, ink, 3, 0.1);
    if (live) {
      x.strokeStyle = '#7a4fc0';
      x.lineWidth = 2;
      for (const y of [-14, 0, 14]) {
        x.beginPath();
        x.ellipse(b.shade.x, b.shade.y + y, 24 * Math.sqrt(1 - (y / 31) ** 2), 4, 0, 0, Math.PI);
        x.stroke();
      }
    }
  },
};

const FLOCK = ['#8fb6b0', '#d98a9a', '#b79be0', '#e0b46a'];

export function wings(x, t, wing, under, spot) {
  const u = 0.55 + 0.45 * sin(t * 17);
  for (const q of [1, -1]) {
    brush(x, [[-3, 0], [-16, q * 19 * u], [-32, q * 24 * u]], 20, under, 4);
    brush(x, [[5, 0], [4, q * 24 * u], [-13, q * 46 * u]], 29, wing, 5);
    blob(x, -3, q * 27 * u, 5, 5 * u + 1, spot, 6);
    brush(x, [[13, q * 2], [23, q * 9], [33, q * 10]], 3, wing, 7);
  }
  blob(x, 13, 0, 6.5, 6, wing, 9);
}

// Lanterns from the village. They look different, and light the dark exactly alike.
const SKINS = {
  '': { glow: GLOW },
  orchard: { glow: '255,150,112', body: '#e2483d', heart: '#ffb08a', ribs: '#8f1f2c', cap: '#4a2a1c' },
  snow: { glow: '170,210,255', ribs: '#7fa3c4', cap: '#4a587c' },
  marsh: { glow: '255,170,190', ribs: '#c05a78', cap: '#24505a' },
  city: { glow: '255,205,110', ribs: '#4a3270', cap: '#4a3270' },
  well: { glow: '205,150,255', ribs: '#8a5a9c', cap: '#4d1838' },
};

export function lantern(x, lamp, big, skin = '') {
  const look = SKINS[skin] || SKINS[''];
  x.save();
  x.translate(lamp.x, lamp.y);
  x.rotate(Math.max(-0.7, Math.min(0.7, lamp.vx * 0.0016)));
  if (big) x.scale(1.28, 1.28);
  if (skin === 'orchard') {
    shape(x, curve([[0, -21], [13, -29], [28, -18], [28, 4], [15, 25], [0, 22], [-15, 25], [-28, 4], [-28, -18], [-13, -29], [0, -21]], 5), look.body);
    blob(x, 0, 2, 15, 17, look.heart, 3, 0.02);
    blob(x, 0, 4, 8, 10, '#fff3c4', 3, 0.02);
  } else if (skin === 'snow') {
    blob(x, 0, 0, 27, 27, '#eaf4ff', 2, 0.05);
    blob(x, 0, 3, 15, 16, '#ffd98c', 3, 0.02);
    blob(x, 0, 5, 8, 9, '#fff6dc', 3, 0.02);
  } else if (skin === 'marsh') {
    for (const [a, w, col] of [[-22, 13, '#d9708c'], [22, 13, '#d9708c'], [-12, 14, '#f28ba0'], [12, 14, '#f28ba0'], [0, 15, '#ffc3d0']]) shape(x, curve([[a * 0.3 - w * 0.6, 24], [a - w * 0.5, -2], [a * 1.25, -30], [a + w * 0.5, -2], [a * 0.3 + w * 0.6, 24], [a * 0.3 - w * 0.6, 24]], 5), col);
    blob(x, 0, 8, 10, 13, '#fff3c4', 3, 0.02);
  } else if (skin === 'city') {
    shape(x, [[-23, -24], [23, -24], [20, 25], [-20, 25]], '#6f5196');
    for (const [a, b] of [[-17, -18], [2, -18], [-16, 3], [2, 3]]) shape(x, [[a, b], [a + 15, b], [a + 14.5, b + 17], [a + 0.5, b + 17]], '#ffe48f');
  } else if (skin === 'well') {
    shape(x, curve([[-14, -24], [14, -24], [28, -4], [24, 22], [0, 26], [-24, 22], [-28, -4], [-14, -24]], 5), '#8a4a86');
    blob(x, 0, 4, 16, 15, '#d9a8ff', 3, 0.03);
    blob(x, 0, 6, 9, 9, '#fff3d0', 3, 0.02);
  } else {
    blob(x, 0, 0, 24, 28, '#ffcf6e', 2, 0.02);
    blob(x, 0, 2, 15, 20, '#fff3c4', 3, 0.02);
  }
  x.strokeStyle = look.ribs || '#b5641e';
  x.lineWidth = 1.6;
  if (skin !== 'marsh' && skin !== 'city') for (const y of skin === 'well' ? [-10, 14] : [-15, -5, 5, 15]) {
    x.beginPath();
    x.ellipse(0, y, 24 * Math.sqrt(1 - (y / 28) ** 2), 4, 0, 0, Math.PI);
    x.stroke();
  }
  if (skin === 'orchard') {
    brush(x, [[0, -22], [1, -32], [5, -40]], 6, look.cap, 5);
    shape(x, curve([[4, -34], [16, -46], [32, -41], [20, -31], [4, -34]], 5), '#4fb089');
  } else {
    x.fillStyle = look.cap || '#64294f';
    x.fillRect(-11, -32, 22, 7);
  }
  x.fillStyle = look.cap || '#64294f';
  x.fillRect(-10, 25, 20, 6);
  brush(x, [[0, 30], [2, 42], [-2, 56]], 8, MARK, 4);
  x.restore();
}

/** Draws a night. Keeps only what is decoration: splashes, sparks and the light's edge. */
export function createPainter(canvas) {
  const g = canvas.getContext('2d');
  const dark = canvasOf(1, 1);
  const d = dark.getContext('2d');
  let scene = null;
  let scale = 1;
  let shake = 0;
  let fall = 0; // 1 as you drop down the well, 0 once you have landed
  let dawn = 0;
  let t = 0;
  const blots = [];
  const sparks = [];
  const rings = [];
  const trail = [];
  const words = [];

  const fx = {
    splash(x, y, n) {
      for (let j = 0; j < n; j++) {
        const [a, e] = [Math.random() * TAU, Math.random()];
        blots.push({ x: x + cos(a) * e * 58, y: y + sin(a) * e * 58, r: 3 + 16 * (1 - e), t: 0, seed: j });
        sparks.push({ x, y, vx: (Math.random() - 0.5) * 460, vy: (Math.random() - 0.5) * 460, t: 0 });
      }
      if (blots.length > 240) blots.splice(0, blots.length - 240);
    },
    ring: (x, y, r = 100, col = '#ffe0a0') => rings.push({ x, y, r, col, t: 0 }),
    fall: () => { fall = 1; blots.length = 0; },
    shake: (v) => { shake = Math.max(shake, v); },
    clear() {
      blots.length = sparks.length = rings.length = trail.length = words.length = 0;
      dawn = shake = fall = 0;
    },
  };

  function resize(W, pixelsPerUnit) {
    scale = pixelsPerUnit;
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(WORLD_H * scale);
    dark.width = Math.round(W / 2);
    dark.height = WORLD_H / 2;
    scene = null;
  }

  function step(dt, s) {
    t += dt;
    shake = Math.max(0, shake - dt * 2.6);
    fall = Math.max(0, fall - dt / 0.9);
    if (s.mode === 'won') dawn = Math.min(1, dawn + dt / 2.6);
    for (const b of blots) b.t += dt;
    for (const p of sparks) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.95;
      p.vy *= 0.95;
    }
    for (const r of rings) r.t += dt;
    for (const [list, life] of [[blots, 9], [sparks, 0.8], [rings, 0.55]]) for (let i = list.length - 1; i >= 0; i--) if (list[i].t > life) list.splice(i, 1);
    trail.push([s.lamp.x, s.lamp.y]);
    if (trail.length > 12) trail.shift();
  }

  function paintDark(s, opts) {
    const p = scene.p;
    d.setTransform(0.5, 0, 0, 0.5, 0, 0);
    d.globalCompositeOperation = 'source-over';
    d.globalAlpha = 1;
    d.clearRect(0, 0, s.W, s.H);
    d.fillStyle = p.night;
    d.globalAlpha = opts.day ? 0.86 : 1; // daylight setting: the dark lets shapes through
    d.fillRect(0, 0, s.W, s.H);
    d.globalCompositeOperation = 'destination-out';
    const ring = (l, r, al) => {
      d.globalAlpha = al;
      d.fillStyle = '#000';
      d.beginPath();
      for (let i = 0; i <= 84; i++) {
        const a = (i / 84) * TAU;
        const n = 1 + 0.03 * (sin(a * 5 + t * 0.6) + sin(a * 11 - t * 0.9) * 0.6 + sin(a * 23 + t * 0.4) * 0.5 + sin(a * 41) * 0.3);
        d.lineTo(l.x + cos(a) * r * n, l.y + sin(a) * r * n);
      }
      d.fill();
    };
    const hole = (x, y, r, al) => {
      const q = d.createRadialGradient(x, y, 0, x, y, r);
      q.addColorStop(0, `rgba(0,0,0,${al})`);
      q.addColorStop(1, 'rgba(0,0,0,0)');
      d.globalAlpha = 1;
      d.fillStyle = q;
      d.fillRect(x - r, y - r, r * 2, r * 2);
    };
    const flicker = opts.calm ? 1 : 1 + 0.012 * sin(t * 11) + 0.01 * sin(t * 17) + (s.fuel < 0.2 ? 0.05 * sin(t * 31) : 0);
    s.lights().forEach((l, i) => {
      const r = l.r * flicker + (i ? 0 : dawn * dawn * Math.hypot(s.W, s.H) * 1.3);
      for (let k = 0; k < 5; k++) ring(l, r * (1.15 - k * 0.05), 0.26);
      ring(l, r * 0.93, 1);
    });
    hole(s.moth.x, s.moth.y, s.charms.includes('moonEyes') ? 170 : 88, 0.75);
    if (s.charms.includes('firefly')) hole(s.firefly.x, s.firefly.y, 66, 0.8);
    for (const e of s.embers) hole(e.x, e.y, 34, 0.6);
    for (const f of s.flock) hole(f.x, f.y, 40, 0.6);
    for (const f of s.foes) if (f.k === 'angler' && s.litAt(f.x, f.y) < 0.4) hole(f.x, f.y, 34, f.dive > 0 ? 0.85 : 0.35);
    if (s.boss?.shade) {
      // The other lantern puts the night back
      d.globalCompositeOperation = 'source-over';
      const h = s.boss.shade;
      const q = d.createRadialGradient(h.x, h.y, h.r * 0.35, h.x, h.y, h.r * 1.15);
      q.addColorStop(0, p.night);
      q.addColorStop(1, `${p.night}00`);
      d.globalAlpha = 0.94;
      d.fillStyle = q;
      d.fillRect(h.x - h.r * 1.2, h.y - h.r * 1.2, h.r * 2.4, h.r * 2.4);
    }
    g.drawImage(dark, 0, 0, s.W, s.H);
  }

  function eyes(s, x, y, a, z, col = '#ffe0a0') {
    if (s.omen === 'hush') return;
    const v = (1 - s.litAt(x, y)) * (1 - dawn);
    if (v <= 0.02) return;
    g.globalAlpha = v;
    for (const q of [1, -1]) blob(g, x + cos(a + q * 0.55) * 13 * z, y + sin(a + q * 0.55) * 13 * z, 4 * z, 3.3 * z, col, 2, 0.05);
    g.globalAlpha = 1;
  }

  function ember(x, y, z) {
    g.fillStyle = '#ff9b3d';
    g.beginPath();
    g.arc(x, y, z, 0, TAU);
    g.fill();
    g.fillStyle = '#fff3c4';
    g.beginPath();
    g.arc(x, y, z * 0.5, 0, TAU);
    g.fill();
  }

  // Everything outside this box is solid dark, so nothing under it needs painting
  function visibleBox(s) {
    let [x0, y0, x1, y1] = [s.W, s.H, 0, 0];
    const add = (x, y, r) => { [x0, y0, x1, y1] = [Math.min(x0, x - r), Math.min(y0, y - r), Math.max(x1, x + r), Math.max(y1, y + r)]; };
    for (const l of s.lights()) add(l.x, l.y, l.r * 1.3);
    add(s.moth.x, s.moth.y, s.charms.includes('moonEyes') ? 175 : 92);
    if (s.charms.includes('firefly')) add(s.firefly.x, s.firefly.y, 70);
    for (const e of s.embers) add(e.x, e.y, 36);
    for (const f of s.flock) add(f.x, f.y, 42);
    for (const f of s.foes) if (f.k === 'angler') add(f.x, f.y, 36);
    x0 = Math.max(0, Math.floor(x0));
    y0 = Math.max(0, Math.floor(y0));
    return { x: x0, y: y0, w: Math.min(s.W, Math.ceil(x1)) - x0, h: Math.min(s.H, Math.ceil(y1)) - y0 };
  }
  function drawPart(image, b, s) {
    const k = image.width / s.W;
    g.drawImage(image, b.x * k, b.y * k, b.w * k, b.h * k, b.x, b.y, b.w, b.h);
  }

  function draw(s, opts = {}) {
    const { glow } = SKINS[opts.lantern] || SKINS[''];
    if (!scene || scene.land !== s.land || scene.W !== s.W || scene.depth !== s.depth()) scene = buildLand(s.land, s.W, Math.min(1.6, scale), s.depth());
    const { p } = scene;
    const { lamp, moth, boss } = s;
    const ash = s.plants.filter((o) => o.ash);
    if (ash.length !== scene.burnt) {
      scene.burnt = ash.length;
      scene.stand(new Set(ash.map((o) => o.i)));
    }
    const reach = s.lightRadius() * 1.5 + dawn * Math.hypot(s.W, s.H);
    const lit = (x, y, pad = 0) => dawn > 0 || opts.day || s.lights().some((l, i) => Math.hypot(x - l.x, y - l.y) < (i ? l.r * 1.4 : reach) + pad) || Math.hypot(x - moth.x, y - moth.y) < 240;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    const k = opts.calm ? 0 : shake * shake * 9;
    g.translate(sin(t * 61) * k, cos(t * 47) * k);
    const box = dawn > 0 || opts.day ? { x: 0, y: 0, w: s.W, h: s.H } : visibleBox(s);
    if (box.w < s.W || box.h < s.H) {
      g.fillStyle = p.night;
      g.fillRect(-20, -20, s.W + 40, s.H + 40);
    }
    drawPart(scene.paper, box, s);

    rough = 0.13;
    for (const b of blots) {
      g.globalAlpha = Math.min(1, (9 - b.t) / 3) * (1 - dawn);
      blob(g, b.x, b.y, b.r, b.r * 0.8, INK, b.seed, 0.3);
    }
    g.globalAlpha = 1;
    const cast = (x, y, h, fn) => {
      const [a, b] = [x - lamp.x, y - lamp.y];
      const q = Math.hypot(a, b) || 1;
      const m = Math.min(30, 7 + q * 0.06) * h;
      g.save();
      g.translate((a / q) * m, (b / q) * m);
      fn();
      g.restore();
    };
    for (const o of scene.items) if (!s.plants[o.i]?.ash && lit(o.x, o.y, 60)) cast(o.x, o.y, 0.8, () => stampShadow(g, o, o.x, o.y));
    drawPart(scene.front, box, s);
    for (const o of s.posts) post(o);

    const creature = (f, ink, live) => {
      g.save();
      g.translate(f.x, f.y);
      g.scale(f.z, f.z);
      CREATURE[f.k](g, t * f.sp + f.id, f.id * 7 + 3, ink, live, f);
      g.restore();
    };
    const seen = s.foes.filter((f) => lit(f.x, f.y));
    for (const f of seen) cast(f.x, f.y, 1, () => creature(f, SHADOW, false));
    if (boss) {
      const at = boss.masks ? boss.masks[0] : boss;
      cast(at.x, at.y, 1.2, () => { g.save(); BOSS[boss.k](g, boss, t, SHADOW, false); g.restore(); });
      g.save();
      BOSS[boss.k](g, boss, t, INK, true);
      g.restore();
    }
    for (const f of seen) creature(f, INK, true);
    rough = 0;

    if (dawn < 1) {
      const r = s.lightRadius();
      const q = g.createRadialGradient(lamp.x, lamp.y, r * 0.08, lamp.x, lamp.y, r * 1.1 + dawn * s.W * 2);
      q.addColorStop(0, '#ffffff');
      q.addColorStop(0.5, '#ffe7bd');
      q.addColorStop(1, dawn > 0.3 ? '#ffe7bd' : p.tint);
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = q;
      g.fillRect(box.x - 20, box.y - 20, box.w + 40, box.h + 40);
      g.globalCompositeOperation = 'source-over';
      // Firelight lifts the colours the lantern is too far away to reach
      for (const l of s.lights().slice(1)) {
        const w = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
        w.addColorStop(0, 'rgba(255,176,84,.62)');
        w.addColorStop(1, 'rgba(255,120,60,0)');
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = w;
        g.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
        g.globalCompositeOperation = 'source-over';
      }
      if (s.wind.on) gusts(s);
      paintDark(s, opts);
    }

    // Everything from here on glows, so the dark does not hide it
    for (const o of s.plants) if (o.fire > 0) flames(o);
      else if (o.heat > 0.05) smoulder(o);
    for (const o of s.posts) if (o.camp && dawn === 0) campGlow(o);
    if (s.job === 'windows' && dawn === 0) for (const o of scene.items) if (o.k === 'house') windows(o, s.plants[o.i]);
    if (s.seal && dawn === 0) seal(s, s.seal);
    if (s.boat && dawn === 0) boatRoute(s, s.boat);
    if (s.lost && dawn === 0) lostMoth(s, s.lost);
    for (const f of s.foes) {
      if (f.k === 'angler' && f.dive <= 0 && s.litAt(f.x, f.y) < 0.4) ember(f.x + cos(f.a) * 34, f.y + sin(f.a) * 34, 6 + sin(t * 7 + f.id) * 1.5);
      else if (f.k !== 'angler' || f.dive > 0) eyes(s, f.x, f.y, f.a, f.z * 1.2, f.hot ? '#ff5b45' : undefined);
    }
    if (boss) bossGlow(s, boss);
    g.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      g.globalAlpha = (i / trail.length) * 0.4 * (1 - dawn);
      g.strokeStyle = `rgb(${glow})`;
      g.lineWidth = i * 2.4;
      g.beginPath();
      g.moveTo(...trail[i - 1]);
      g.lineTo(...trail[i]);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.strokeStyle = '#ffd58a';
    g.lineWidth = s.down ? 1.6 : 3;
    g.setLineDash(s.down ? [5, 8] : []);
    g.beginPath();
    g.moveTo(moth.x, moth.y);
    g.quadraticCurveTo((moth.x + lamp.x) / 2, (moth.y + lamp.y) / 2 + (s.down ? 0 : 16), lamp.x, lamp.y - 30);
    g.stroke();
    g.setLineDash([]);
    const q = g.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, 130);
    q.addColorStop(0, `rgba(${glow},.8)`);
    q.addColorStop(1, `rgba(${glow},0)`);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.25 + 0.35 * s.fuel;
    g.fillStyle = q;
    g.fillRect(lamp.x - 130, lamp.y - 130, 260, 260);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    for (const e of s.embers) ember(e.x, e.y, (6 + sin(t * 7 + e.x) * 1.5) * (e.t > 11 ? 0.7 : 1));
    if (s.charms.includes('firefly')) ember(s.firefly.x, s.firefly.y, s.firefly.cd > 0 ? 3 : 5);
    for (const r of rings) {
      g.globalAlpha = 1 - r.t / 0.55;
      g.strokeStyle = r.col;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(r.x, r.y, 20 + (r.t / 0.55) * r.r, 0, TAU);
      g.stroke();
    }
    g.globalAlpha = 1;
    if (s.down && s.lure() > 0) {
      // How long it will go on fooling them
      g.strokeStyle = s.ripe() ? '#ffffff' : '#ffe0a0';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(lamp.x, lamp.y, 48, -Math.PI / 2, -Math.PI / 2 + TAU * s.lure());
      g.stroke();
    }
    lantern(g, lamp, s.charms.includes('bigLantern'), opts.lantern);
    for (const [i, f] of s.flock.entries()) {
      g.save();
      g.translate(f.x, f.y);
      g.rotate(f.a);
      g.scale(0.5, 0.5);
      wings(g, t + i * 0.7, WING, FLOCK[i % FLOCK.length], MARK);
      g.restore();
    }
    const blink = s.inv > 0 && s.time > 1.6 && s.mode === 'play' && (opts.calm ? sin(t * 8) > 0.6 : sin(t * 28) > 0.35);
    if (s.mode !== 'lost' && !blink) {
      g.save();
      g.translate(moth.x, moth.y);
      g.rotate(moth.a);
      wings(g, t, WING, '#2f7f78', MARK);
      blob(g, 0, 0, 16, 6.5, '#ffdc96', 8);
      g.restore();
    }
    for (const o of sparks) {
      g.globalAlpha = 1 - o.t / 0.8;
      g.fillStyle = '#ffd27a';
      g.fillRect(o.x, o.y, 4, 4);
    }
    g.globalAlpha = 1;
    if (fall > 0) {
      // Black, then the new floor opens out around you
      g.fillStyle = '#050206';
      g.beginPath();
      g.rect(-20, -20, s.W + 40, s.H + 40);
      g.arc(moth.x, moth.y, (1 - fall) ** 2 * Math.hypot(s.W, s.H), 0, TAU, true);
      g.fill();
    }
  }

  function seal(s, o) {
    const r = 58;
    if (o.open) {
      // A torn hole, with a little light coming up from below
      rough = 0.12;
      blob(g, o.x, o.y, r + 7, (r + 7) * 0.8, '#ffc79a', 71, 0.3);
      blob(g, o.x, o.y + 3, r, r * 0.78, '#12050f', 72, 0.3);
      rough = 0;
      const q = g.createRadialGradient(o.x, o.y + 8, 0, o.x, o.y + 8, r * 0.8);
      q.addColorStop(0, `rgba(255,150,80,${0.45 + sin(t * 3) * 0.15})`);
      q.addColorStop(1, 'rgba(255,120,60,0)');
      g.fillStyle = q;
      g.fillRect(o.x - r, o.y - r, r * 2, r * 2);
    } else {
      const boil = o.hot ? 1 + sin(t * 19) * 0.03 : 1 + sin(t * 1.8) * 0.02;
      rough = 0.14;
      blob(g, o.x, o.y, r * boil, r * 0.8 * boil, '#5a2145', 73, 0.3);
      blob(g, o.x, o.y, r * 0.9 * boil, r * 0.7 * boil, INK, 74, 0.35);
      rough = 0;
      brush(g, [[o.x - 26, o.y - 14], [o.x, o.y + 4], [o.x + 28, o.y - 10]], 5, '#a8455f', 6);
      brush(g, [[o.x - 20, o.y + 16], [o.x + 2, o.y + 2], [o.x + 20, o.y + 20]], 5, '#a8455f', 7);
      if (o.burnt > 0) blob(g, o.x, o.y, r * 0.8 * o.burnt, r * 0.62 * o.burnt, o.hot ? '#ff9b3d' : '#a8523a', 75, 0.35);
      if (o.hot) for (let i = 0; i < 5; i++) {
        const u = (t * 0.9 + i / 5) % 1;
        g.globalAlpha = 1 - u;
        blob(g, o.x + sin(i * 2.4 + t) * 34, o.y - u * 66, 4 + u * 8, 4 + u * 7, i % 2 ? '#ff9b3d' : '#c9a58c', i, 0.1);
      }
      g.globalAlpha = 1;
    }
    g.strokeStyle = '#ffb347';
    g.lineWidth = 3;
    g.globalAlpha = 0.4 + sin(t * 2.6) * 0.18;
    g.setLineDash([5, 9]);
    g.beginPath();
    g.arc(o.x, o.y, r + 18, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;
    if (o.open || !o.burnt) return;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(o.x, o.y, r + 18, -Math.PI / 2, -Math.PI / 2 + TAU * o.burnt);
    g.stroke();
  }

  function flames(o) {
    const size = Math.min(1, o.fire, (7 - o.fire) * 2 + 0.3);
    for (const [w, h, col, k] of [[34, 86, '#e8532f', 0], [25, 64, '#ff9b3d', 1], [14, 40, '#fff0b0', 2]]) {
      for (const q of [-1, 0, 1]) {
        const x = o.x + q * w * 0.62;
        const lean = sin(t * 9 + q * 2 + k + o.i) * 9;
        const top = (h * (q ? 0.72 : 1) + sin(t * 13 + q + o.i) * 8) * size;
        shape(g, curve([[x - w * 0.42 * size, o.y + 6], [x - w * 0.36 * size, o.y - top * 0.4], [x + lean, o.y + 4 - top], [x + w * 0.36 * size, o.y - top * 0.4], [x + w * 0.42 * size, o.y + 6]], 4), col);
      }
    }
  }

  // Lit, it stands taller the longer it has left. Out, its coals still show you the way back.
  function campGlow(o) {
    if (o.lit > 0) {
      flames({ x: o.x, y: o.y + 6, i: o.x, fire: 0.42 + o.lit * 0.58 });
      return;
    }
    const beat = 0.55 + sin(t * 2.4 + o.x) * 0.25;
    g.globalAlpha = beat;
    for (const q of [-13, 0, 12]) blob(g, o.x + q, o.y + 7 - (q ? 0 : 5), 8, 5, '#ff7a3d', q + 20, 0.2);
    g.strokeStyle = '#ffb347';
    g.lineWidth = 2;
    g.setLineDash([5, 9]);
    g.beginPath();
    g.arc(o.x, o.y, 54, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;
  }

  // A folded paper boat. In the dark only its little stern light shows.
  function boatRoute(s, b) {
    const far = s.boatAt(1);
    g.fillStyle = '#ffd98c';
    for (let q = Math.ceil(b.p * 26 + 1); q < 26; q++) {
      const o = s.boatAt(q / 26);
      g.globalAlpha = 0.16 + 0.3 * Math.max(0, 1 - (q / 26 - b.p) * 4);
      g.beginPath();
      g.arc(o.x, o.y, 3, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 0.5 + sin(t * 2.4) * 0.2;
    g.strokeStyle = '#ffb347';
    g.lineWidth = 2;
    g.setLineDash([5, 9]);
    g.beginPath();
    g.arc(far.x, far.y, 40, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;

    const shake = b.held ? sin(t * 34) * 2.5 : 0;
    g.save();
    g.translate(b.x + shake, b.y + sin(t * 2) * 2.5);
    g.scale(b.dir * 1.15, 1.15);
    g.rotate(sin(t * 1.6) * 0.05 + (b.held ? sin(t * 17) * 0.07 : 0));
    g.globalAlpha = 0.3 + 0.7 * Math.min(1, Math.max(b.lit * 1.6, b.glow));
    shape(g, [[-2, -40], [22, -2], [-22, -2]], '#fff6e0');
    shape(g, [[-2, -40], [-2, -2], [-22, -2]], '#e2cda8');
    shape(g, [[-40, -10], [-22, 14], [22, 14], [42, -12], [20, -1], [-20, -1]], '#fffaf0');
    shape(g, [[-40, -10], [-22, 14], [0, 14], [-20, -1]], '#e8d6b4');
    shape(g, [[-22, 14], [22, 14], [29, 5], [-29, 5]], '#d9564e');
    g.globalAlpha = 1;
    shape(g, curve([[-34, -26], [-28, -19], [-34, -12], [-40, -19], [-34, -26]], 4), b.glow > 0 ? '#fff0b0' : '#ffb347');
    g.restore();
  }

  // Lit, two warm windows. Out, a faint roofline, so the street can always be found.
  function windows(o, h) {
    if (!h || h.ash || h.fire > 0) return;
    g.save();
    g.translate(o.x, o.y);
    g.scale(o.size, o.size);
    for (const a of [-24, 24]) {
      const flicker = h.snuff > 0 ? 0.55 + sin(t * 40) * 0.4 : 1;
      g.globalAlpha = 1;
      g.fillStyle = h.on ? '#8a4a20' : '#1d1430';
      g.fillRect(a - 13, -12, 26, 30);
      g.globalAlpha = h.on ? flicker : 0.32 + sin(t * 2.2 + o.i) * 0.1;
      g.fillStyle = h.on ? '#ffe48f' : '#c98a4a';
      for (const [q, r] of [[-11, -10], [2, -10], [-11, 5], [2, 5]]) g.fillRect(a + q, r, 9, 11);
    }
    if (!h.on) {
      g.globalAlpha = 0.38;
      g.strokeStyle = '#ffb347';
      g.lineWidth = 2.5;
      g.setLineDash([5, 8]);
      g.beginPath();
      for (const [x, y] of [[-66, -20], [-42, -38], [-30, -74], [30, -74], [42, -38], [66, -20]]) g.lineTo(x, y);
      g.stroke();
      g.setLineDash([]);
    }
    g.restore();
    g.globalAlpha = 1;
  }

  function smoulder(o) {
    g.globalAlpha = o.heat * 0.7;
    for (let i = 0; i < 4; i++) {
      const u = (t * 0.7 + i / 4) % 1;
      blob(g, o.x + sin(u * 6 + i) * 9, o.y - 24 - u * 58, 5 + u * 9, 5 + u * 8, i % 2 ? '#ff9b3d' : '#c9a58c', i, 0.1);
    }
    g.globalAlpha = 1;
  }

  // In the dark, a pale flutter every couple of seconds. In the light, a moth bound in ink.
  function lostMoth(s, m) {
    const near = s.litAt(m.x, m.y);
    const flutter = Math.max(0, sin(t * 2.6)) ** 6;
    g.save();
    g.translate(m.x, m.y);
    g.rotate(sin(t * 3) * 0.2 - 1.2);
    g.scale(0.62, 0.62);
    g.globalAlpha = Math.max(near, flutter * 0.75);
    wings(g, near > 0.5 ? t * 0.6 : t, WING, '#8fb6b0', '#c79bff');
    g.globalAlpha = near * (1 - m.warm);
    for (const q of [-1, 1]) brush(g, [[-26, -30 * q], [4, 0], [22, 26 * q]], 8, INK, 5 + q);
    g.restore();
    g.globalAlpha = 1;
    if (m.warm <= 0) return;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(m.x, m.y, 36, -Math.PI / 2, -Math.PI / 2 + TAU * m.warm);
    g.stroke();
  }

  function post(o) {
    const p = scene.p;
    if (o.camp) {
      for (const [a, b] of [[-26, 16], [26, 16]]) brush(g, [[o.x + a, o.y + b], [o.x, o.y + 8], [o.x - a * 0.7, o.y - 2]], 9, p.trunk, 3);
      for (const q of [-30, -11, 10, 29]) blob(g, o.x + q, o.y + 18 + (Math.abs(q) < 15 ? 5 : 0), 10, 7, p.shade, q + 40, 0.2);
      return;
    }
    shape(g, [[o.x - 9, o.y + 30], [o.x - 5, o.y - 6], [o.x + 5, o.y - 6], [o.x + 9, o.y + 30]], p.trunk);
    shape(g, [[o.x - 24, o.y - 30], [o.x, o.y - 48], [o.x + 24, o.y - 30]], p.trunk);
    shape(g, [[o.x - 15, o.y - 5], [o.x - 17, o.y - 30], [o.x + 17, o.y - 30], [o.x + 15, o.y - 5]], o.lit > 0 ? '#fff0b8' : p.shade);
  }

  function gusts(s) {
    g.strokeStyle = '#ffffffb0';
    g.lineWidth = 3;
    g.beginPath();
    for (let i = 0; i < 26; i++) {
      const v = 420 + (i % 5) * 90;
      const x = (((i * 197 + s.wind.x * t * v) % s.W) + s.W) % s.W;
      const y = (((i * 131 + s.wind.y * t * v) % s.H) + s.H) % s.H;
      g.moveTo(x, y);
      g.lineTo(x - s.wind.x * 54, y - s.wind.y * 54);
    }
    g.stroke();
  }

  function bossGlow(s, b) {
    const hot = '#ff8a5b';
    if (b.masks) {
      for (const m of b.masks) if (m.hp > 0) eyes(s, m.x, m.y, m.a, 2, hot);
      return;
    }
    if (b.k === 'heron') {
      if (b.state === 'aim') {
        // Where it will strike, shrinking as the moment comes
        g.strokeStyle = '#ff5b45';
        g.lineWidth = 4;
        g.beginPath();
        g.arc(b.tx, b.ty, 34 + b.t * 70, 0, TAU);
        g.stroke();
      }
      const out = b.state === 'stuck';
      eyes(s, out ? b.tx : b.x + cos(b.a) * 62, out ? b.ty : b.y - 74 + sin(b.a) * 26, b.a, 1.4, b.state === 'aim' ? '#ff5b45' : hot);
      return;
    }
    if (b.k === 'stag' && b.state === 'paw') {
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.a);
      g.globalAlpha = 0.28;
      g.fillStyle = '#ff5b45';
      g.fillRect(60, -40, 1500, 80);
      g.restore();
    }
    if (b.shade) {
      // Its lantern hurts, so its outline always shows
      const h = b.shade;
      g.strokeStyle = '#a77bff';
      g.globalAlpha = 0.65 + 0.25 * sin(t * 6);
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(h.x, h.y, 28, 32, 0, 0, TAU);
      g.stroke();
      g.globalAlpha = 1;
    }
    eyes(s, b.x + (b.k === 'stag' ? cos(b.a) * 62 : 0), b.y + (b.k === 'stag' ? sin(b.a) * 62 : 0), b.a, 1.7, b.k === 'inkmoth' ? '#c79bff' : hot);
  }

  return { resize, step, draw, fx, setDawn: (v) => { dawn = v; } };
}

/** Icons for the wings you have left. */
export function drawWing(x, cx, cy, full) {
  x.globalAlpha = full ? 1 : 0.2;
  x.fillStyle = WING;
  for (const q of [-1, 1]) {
    x.beginPath();
    x.ellipse(cx + q * 7, cy - 3, 8, 6, q * 0.6, 0, TAU);
    x.fill();
    x.beginPath();
    x.ellipse(cx + q * 5, cy + 6, 5, 4, -q * 0.5, 0, TAU);
    x.fill();
  }
  x.globalAlpha = 1;
}

/** What a land remembers of you, along the top of its panel. */
export function drawKeepsakes(x, w, moths, of, green) {
  x.fillStyle = '#1c0f1fb8';
  x.fillRect(0, 22, w, 60);
  for (let i = 0; i < of; i++) {
    x.save();
    x.translate(w / 2 + (i - (of - 1) / 2) * 52 - (green ? 24 : 0), 52);
    x.scale(1.5, 1.5);
    drawWing(x, 0, 0, i < moths);
    x.restore();
  }
  if (!green) return;
  const cx = w / 2 + ((of - 1) / 2) * 52 + 30;
  shape(x, curve([[cx - 13, 64], [cx - 12, 42], [cx + 8, 32], [cx + 12, 52], [cx - 13, 64]], 5), '#4fb089');
  brush(x, [[cx - 17, 70], [cx - 3, 52], [cx + 7, 39]], 3, '#e6fff2', 1);
}

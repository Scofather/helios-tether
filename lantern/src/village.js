import { WORLD_H, LANDS } from './data.js';
import { FOLK } from './folk.js';
import { shape, blob, brush, curve, wings, lantern } from './art.js';

const NEST = [[-94, -172], [14, -232], [100, -152]]; // where each of a house's moths likes to hover
const frontY = (x) => 432 + 9 * Math.sin(x / 170 + 1);
const slopeY = (x) => 292 + 8 * Math.sin(x / 140 + 2);
const BEHIND = [1, 3]; // the snow and city houses stand up the slope

/** Where a land's house stands, and how large it is drawn. */
function plot(land, W) {
  const back = BEHIND.includes(land);
  const x = W * [0.155, 0.325, 0.5, 0.675, 0.845][land];
  return { x, y: back ? slopeY(x) : frontY(x), k: Math.max(0.78, Math.min(1, W / 1040)) * (back ? 0.86 : 1) };
}

/** Everything in the village that can be touched, in world units. */
export function villageSpots(save, W) {
  // Settled with everyone present, so nobody has to move over when a neighbour arrives
  return settle(everySpot(W), W).filter((o) => (o.kind === 'moth' ? save.folk[o.land] & (1 << o.who) : save.moths[o.land] === FOLK[LANDS[o.land].id].moths.length));
}

export const ELBOW_ROOM = 66; // world units between any two things to touch
/** Moths drift apart until each has room. Lanterns hang where they hang. */
function settle(spots, W) {
  for (let pass = 0; pass < 120; pass++) {
    for (const a of spots) for (const b of spots) {
      const [dx, dy] = [a.x - b.x, a.y - b.y];
      const d = Math.hypot(dx, dy) || 1;
      if (a === b || a.kind !== 'moth' || d >= ELBOW_ROOM + 2) continue;
      const push = (ELBOW_ROOM + 3 - d) * (b.kind === 'moth' ? 0.5 : 1);
      a.x += (dx / d) * push;
      a.y += (dy / d) * push;
      a.x = Math.max(40, Math.min(W - 40, a.x));
      a.y = Math.max(84, a.y);
    }
  }
  return spots;
}

function everySpot(W) {
  const spots = [];
  LANDS.forEach(({ id }, land) => {
    const { moths, lantern: gift } = FOLK[id];
    const { x, y, k } = plot(land, W);
    moths.forEach((moth, who) => {
      spots.push({ kind: 'moth', land, who, moth, k, x: x + NEST[who][0] * k, y: y + NEST[who][1] * k });
    });
    spots.push({ kind: 'lantern', land, lantern: gift, k, x: Math.min(W - 36, x + 134 * k), y: y - 30 * k });
  });
  return spots;
}

export function createVillage() {
  let still = null; // everything that never moves, painted once
  let key = '';
  let t = 0;

  /** Cut paper: a shadow, a lit edge, then the sheet itself. */
  function cut(g, pts, col, edge = '#ffe9b8') {
    shape(g, pts.map(([x, y]) => [x + 6, y + 7]), '#1a0c2c70');
    shape(g, pts.map(([x, y]) => [x - 2, y - 2]), edge);
    shape(g, pts, col);
  }

  function hill(g, W, base, high, wave, shift, col, edge) {
    const top = [];
    for (let x = -20; x <= W + 20; x += 20) top.push([x, base + high * Math.sin(x / wave + shift) + high * 0.4 * Math.sin(x / (wave * 0.37) + shift * 2)]);
    cut(g, [...top, [W + 20, WORLD_H + 20], [-20, WORLD_H + 20]], col, edge);
  }

  function backdrop(g, W) {
    g.fillStyle = '#241640';
    g.fillRect(0, 0, W, WORLD_H);
    for (let i = 0; i < 46; i++) {
      g.globalAlpha = 0.25 + ((i * 37) % 10) / 16;
      blob(g, (i * 0.618 * W) % W, 12 + ((i * 89) % 260), 1.8, 1.8, '#ffe9bd', i);
    }
    g.globalAlpha = 1;
    const m = W * 0.5;
    blob(g, m + 5, 106, 45, 45, '#1a0c2c70', 3);
    blob(g, m, 100, 44, 44, '#fff3d0', 3);
    blob(g, m + 12, 92, 9, 8, '#e9d6a8', 5);
    blob(g, m - 15, 112, 13, 11, '#e9d6a8', 6);
    hill(g, W, 212, 26, 210, 0.6, '#35205270', '#6b4a8670');
    hill(g, W, 256, 18, 260, 2.4, '#4a3265', '#8a6a9c');
    ground(g, W, (x) => slopeY(x) - 8, '#3b5a6e', '#8fb8c0');
    hill(g, W, 366, 8, 190, 0.4, '#365468', '#6f98a6');
  }

  function ground(g, W, top, col, edge) {
    const pts = [];
    for (let x = -20; x <= W + 20; x += 16) pts.push([x, top(x)]);
    cut(g, [...pts, [W + 20, WORLD_H + 20], [-20, WORLD_H + 20]], col, edge);
  }

  /** A plot with nobody home yet: the shape of a house, waiting to be folded. */
  function outline(g) {
    g.strokeStyle = '#ffe9bd66';
    g.lineWidth = 2.5;
    g.setLineDash([7, 9]);
    g.beginPath();
    for (const [a, b] of [[-52, 0], [-52, -62], [-70, -62], [0, -128], [70, -62], [52, -62], [52, 0], [-52, 0]]) g.lineTo(a, b);
    g.stroke();
    g.setLineDash([]);
  }

  /** What grows beside a house whose land was saved with nothing burned. */
  function tree(g, x, look) {
    if (look.pine) {
      cut(g, [[x - 6, 8], [x - 6, -20], [x + 6, -20], [x + 6, 8]], '#4a587c', '#8a93b8');
      for (const [y, w] of [[-14, 44], [-52, 36], [-88, 26]]) cut(g, [[x - w, y], [x, y - 58], [x + w, y], [x + w * 0.4, y - 7], [x - w * 0.4, y - 5]], '#5d86a6', '#ffffff');
      return;
    }
    brush(g, [[x, 6], [x + 5, -46], [x - 3, -96]], 20, look.trunk, 3);
    brush(g, [[x + 3, -50], [x + 26, -74], [x + 34, -96]], 10, look.trunk, 4);
    for (const [a, b, q, n] of [[-24, -104, 34, 1], [22, -118, 38, 2], [2, -146, 32, 3]]) {
      blob(g, x + a + 5, b + 6, q, q * 0.8, '#1a0c2c60', n, 0.08);
      blob(g, x + a - 2, b - 2, q, q * 0.8, look.leafEdge, n, 0.08);
      blob(g, x + a, b, q, q * 0.8, look.leaf, n, 0.08);
    }
    for (const [a, b] of [[-36, -96], [-10, -112], [14, -136], [36, -108], [18, -100], [-4, -152]]) blob(g, x + a, b, 7, 7, look.fruit, a + 60);
  }

  // ---- the houses. Each draws only what is its own: chimney, walls and roof ----
  const box = (g, w, h, col, edge) => cut(g, [[-w + 4, 4], [-w, -h], [w, -h], [w - 4, 4]], col, edge);
  const chimney = (g, x, top, col) => cut(g, [[x, -90], [x, top], [x + 22, top], [x + 22, -90]], col, '#ffd9b0');
  const HOUSES = {
    orchard: {
      smoke: [45, -172], door: '#7c3b5e', frame: '#64294f', petals: ['#e8433f', '#ffd98c', '#f28ba0'], flags: ['#ffe9bd', '#4fb089', '#ffd98c'],
      tree: { trunk: '#64294f', leaf: '#3f8f78', leafEdge: '#a6dcb4', fruit: '#e8433f' },
      build(g, done) {
        if (done) chimney(g, 34, -166, '#b7604f');
        box(g, 60, 74, '#f4b272');
        shape(g, [[-60, -74], [60, -74], [59, -60], [-59, -60]], '#c9774e');
        cut(g, curve([[0, -134], [34, -152], [76, -130], [84, -92], [62, -66], [0, -60], [-62, -66], [-84, -92], [-76, -130], [-34, -152], [0, -134]], 6), '#d9443f', '#ffb49a');
        shape(g, curve([[-66, -118], [-46, -138], [-26, -138], [-46, -120], [-58, -96], [-66, -118]], 5), '#f0786a');
        brush(g, [[0, -134], [3, -152], [12, -168]], 9, '#64294f', 5);
        cut(g, curve([[12, -160], [32, -178], [56, -172], [38, -154], [12, -160]], 5), '#4fb089', '#c8f0c8');
      },
    },
    // A pine cone with snow on its shoulders
    snow: {
      smoke: [41, -162], door: '#4a587c', frame: '#4a587c', petals: ['#ffffff', '#cfe0ff', '#dc4a5c'], flags: ['#ffffff', '#dc4a5c', '#8fb8d8'],
      tree: { pine: true },
      build(g, done) {
        if (done) chimney(g, 30, -156, '#7a86a8');
        box(g, 58, 74, '#dbe7ef', '#ffffff');
        for (let row = 0; row < 5; row++) {
          const w = 82 - row * 15;
          const y = -58 - row * 24;
          const n = 6 - row;
          const pts = [[-w * 0.72, y - 34], [w * 0.72, y - 34], [w, y - 6]];
          for (let i = 0; i < n; i++) {
            const at = w - ((i + 0.5) * 2 * w) / n;
            pts.push([at, y + 9], [w - ((i + 1) * 2 * w) / n, y - 6]);
          }
          cut(g, pts, row % 2 ? '#a06a50' : '#8a5644', '#e0b08c');
          for (let i = 0; i < n; i++) blob(g, w - ((i + 0.5) * 2 * w) / n, y - 13, w / n / 1.7, 4, '#ffffff', i + row * 7, 0.12);
        }
        cut(g, curve([[-22, -174], [-10, -190], [8, -192], [23, -176], [10, -168], [-8, -170], [-22, -174]], 5), '#ffffff', '#ffffff');
      },
    },
    // A lotus, folded shut over its walls
    marsh: {
      smoke: [0, -172], door: '#2c7363', frame: '#24505a', petals: ['#f28ba0', '#f7e6b4', '#ffd3df'], flags: ['#f7e6b4', '#f28ba0', '#86a98a'],
      tree: { trunk: '#2b5560', leaf: '#6f988c', leafEdge: '#d5e8b0', fruit: '#f28ba0' },
      build(g) {
        cut(g, curve([[-104, 10], [-60, -4], [60, -4], [104, 10], [60, 24], [-60, 24], [-104, 10]], 6), '#2c7363', '#a3d0a0');
        box(g, 58, 72, '#d8e0a8');
        shape(g, [[-58, -72], [58, -72], [57, -58], [-57, -58]], '#a3b880');
        const petal = (lean, h, w, col) => cut(g, curve([[lean * 0.25 - w, -66], [lean * 0.8 - w, -66 - h * 0.55], [lean, -66 - h], [lean * 0.8 + w, -66 - h * 0.55], [lean * 0.25 + w, -66], [lean * 0.25, -58], [lean * 0.25 - w, -66]], 6), col, '#ffe3ea');
        for (const q of [-1, 1]) petal(q * 88, 52, 26, '#d9708c');
        for (const q of [-1, 1]) petal(q * 58, 86, 28, '#e88aa2');
        petal(0, 104, 32, '#f6a9ba');
      },
    },
    // Two floors and two roofs, like everything else in the city
    city: {
      smoke: [37, -176], door: '#4a3270', frame: '#4a3270', petals: ['#ffb84d', '#f3e3ff', '#94668f'], flags: ['#ffe2a4', '#94668f', '#ffb84d'],
      tree: { trunk: '#4a3270', leaf: '#c98a3c', leafEdge: '#ffe2a4', fruit: '#ffe2a4' },
      more: [[-16, -112, 8], [16, -112, 8]],
      build(g, done) {
        if (done) chimney(g, 26, -170, '#7d5a94');
        box(g, 60, 74, '#e0ae78');
        cut(g, [[-38, -80], [-40, -132], [40, -132], [38, -80]], '#cf9670');
        cut(g, [[-92, -66], [-62, -80], [-44, -98], [44, -98], [62, -80], [92, -66], [68, -70], [-68, -70]], '#6f5196', '#c9b0e8');
        cut(g, [[-70, -126], [-44, -140], [-20, -168], [20, -168], [44, -140], [70, -126], [48, -130], [-48, -130]], '#5a4182', '#c9b0e8');
        brush(g, [[-3, -166], [0, -178], [-2, -188]], 8, '#ffb84d', 3);
      },
    },
    // An inkpot, cork off, with the pen still in it
    well: {
      smoke: [-6, -168], door: '#4d1838', frame: '#4d1838', petals: ['#ffb04a', '#de7a62', '#ffd2a0'], flags: ['#ffd2a0', '#80374c', '#ffb04a'],
      tree: { trunk: '#4d1838', leaf: '#a24452', leafEdge: '#ffc79a', fruit: '#ffb04a' },
      build(g, done) {
        if (done) {
          brush(g, [[14, -120], [44, -164], [58, -204]], 5, '#ffe9bd', 4);
          cut(g, curve([[30, -146], [34, -182], [66, -214], [72, -184], [50, -152], [30, -146]], 6), '#fff6e2', '#ffffff');
          brush(g, [[32, -148], [50, -178], [64, -208]], 2.5, '#c98a6a', 5);
        }
        cut(g, curve([[-62, 4], [-78, -34], [-70, -76], [-34, -100], [34, -100], [70, -76], [78, -34], [62, 4], [0, 8], [-62, 4]], 6), '#de7a62', '#ffc79a');
        cut(g, [[-32, -96], [-32, -134], [32, -134], [32, -96]], '#c4585a', '#ffc79a');
        cut(g, [[-42, -130], [-42, -148], [42, -148], [42, -130]], '#a24452', '#ffc79a');
        // Ink, dried where it ran over
        shape(g, curve([[-40, -147], [40, -147], [41, -120], [32, -104], [26, -122], [14, -122], [9, -88], [1, -78], [-6, -92], [-10, -122], [-24, -122], [-30, -110], [-38, -124], [-40, -147]], 5), '#2a0d22');
        shape(g, curve([[-24, -142], [-6, -143], [-8, -138], [-22, -136], [-24, -142]], 4), '#6b3a5c');
      },
    },
  };

  // One moth folds the walls and roof, two plant the garden, three finish it
  function house(g, look, stage) {
    look.build(g, stage > 2);
    cut(g, curve([[-15, 4], [-15, -34], [0, -48], [15, -34], [15, 4]], 5), look.door, '#ffd9b0');
    blob(g, 8, -18, 2.6, 2.6, '#ffd98c', 2);
    for (const [x, y, q] of panes(look)) {
      blob(g, x, y, q * 1.33, q * 1.33, look.frame, 4);
      if (stage < 2) blob(g, x, y, q, q, '#3a2340', 4);
    }
    if (stage > 1) {
      for (let i = 0; i < 7; i++) {
        const a = -92 + i * 11 + (i > 3 ? 106 : 0);
        cut(g, [[a, 14], [a, -8], [a + 3.5, -13], [a + 7, -8], [a + 7, 14]], '#ffe9bd', '#ffffff');
      }
      [[-84, 26], [-62, 32], [-38, 25], [34, 28], [58, 33], [80, 25]].forEach(([a, b], i) => {
        brush(g, [[a, b + 12], [a + 1, b + 5], [a, b]], 3, '#a6dcb4', a);
        blob(g, a, b, 6, 6, look.petals[i % 3], a + 100, 0.2);
        blob(g, a, b, 2, 2, '#fffaf0', a);
      });
    }
    if (stage < 3) return;
    // Bunting, and a pole for the lantern
    g.strokeStyle = '#ffe9bd';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-60, -72);
    g.quadraticCurveTo(0, -44, 60, -72);
    g.stroke();
    for (let i = 1; i < 8; i++) {
      const u = i / 8;
      const [a, b] = [-60 + 120 * u, -72 + 56 * u * (1 - u)];
      shape(g, [[a - 6, b], [a + 6, b], [a, b + 12]], look.flags[i % 3]);
    }
    brush(g, [[112, 12], [113, -50], [111, -92]], 9, look.frame, 7);
    brush(g, [[110, -88], [124, -94], [138, -88]], 7, look.frame, 8);
  }
  const panes = (look) => [[-37, -32, 10.5], [37, -32, 10.5], ...(look.more || [])];

  function paintStill(save, W, scale) {
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale);
    c.height = Math.round(WORLD_H * scale);
    const g = c.getContext('2d');
    g.scale(scale, scale);
    const raise = (land) => {
      const { x, y, k } = plot(land, W);
      const look = HOUSES[LANDS[land].id];
      g.save();
      g.translate(x, y);
      g.scale(k, k);
      if (save.moths[land] && save.green[land]) {
        g.save();
        g.translate(-116, 8);
        g.scale(0.6, 0.6);
        tree(g, 0, look.tree);
        g.restore();
      }
      if (save.moths[land]) house(g, look, save.moths[land]);
      else outline(g);
      g.restore();
    };
    backdrop(g, W);
    BEHIND.forEach(raise);
    ground(g, W, (x) => frontY(x) - 10, '#3d6b64', '#a9d3b0');
    hill(g, W, 506, 8, 150, 1.4, '#2f5557', '#7fae98');
    LANDS.forEach((_, land) => BEHIND.includes(land) || raise(land));
    return c;
  }

  function draw(g, save, { W, scale, dt, calm }) {
    t += calm ? dt * 0.4 : dt;
    const now = [W, scale, save.moths, save.green].join();
    if (now !== key) [still, key] = [paintStill(save, W, scale), now];
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.drawImage(still, 0, 0);
    g.setTransform(scale, 0, 0, scale, 0, 0);

    LANDS.forEach(({ id }, land) => {
      const look = HOUSES[id];
      const { x, y, k } = plot(land, W);
      g.save();
      g.translate(x, y);
      g.scale(k, k);
      if (save.moths[land] > 1) for (const [a, b, q] of panes(look)) {
        glow(g, a, b, q * 5, 0.5 + 0.06 * Math.sin(t * 5 + a + land));
        blob(g, a, b, q, q, '#ffe48f', 4);
        g.fillStyle = look.frame;
        g.fillRect(a - 1.2, b - q, 2.4, q * 2);
        g.fillRect(a - q, b - 1.2, q * 2, 2.4);
      }
      if (save.moths[land] > 2) for (let i = 0; i < 4; i++) {
        const u = (t * 0.16 + i / 4) % 1;
        g.globalAlpha = 0.5 * (1 - u);
        blob(g, look.smoke[0] + Math.sin(u * 5 + i) * 9 + u * 16, look.smoke[1] - u * 70, 7 + u * 13, 6 + u * 11, '#fff6e2', i, 0.12);
        g.globalAlpha = 1;
      }
      g.restore();
    });
    for (const o of villageSpots(save, W)) {
      if (o.kind === 'lantern') {
        const carried = save.lantern === o.lantern.id;
        glow(g, o.x, o.y, 78 * o.k, carried ? 0.75 : 0.4);
        g.save();
        g.globalAlpha = 1;
        g.translate(o.x, o.y);
        g.scale(0.92 * o.k, 0.92 * o.k);
        lantern(g, { x: 0, y: 0, vx: Math.sin(t * 1.3) * 70 }, false, o.lantern.id);
        g.restore();
        if (carried) ring(g, o.x, o.y + 4, 50 * o.k, '#ffffff');
        continue;
      }
      if (!(save.met[o.land] & (1 << o.who))) ring(g, o.x, o.y, (42 + Math.sin(t * 3) * 3) * o.k, '#ffd98c');
      moth(g, o.moth, o.x, o.y, o.land * 3 + o.who, o.k);
    }
  }

  function moth(g, look, x, y, n, k) {
    g.save();
    g.translate(x + Math.sin(t * 0.9 + n * 2) * 9, y + Math.sin(t * 1.7 + n) * 7);
    g.rotate(-Math.PI / 2 + Math.sin(t * 0.8 + n) * 0.22);
    g.scale(look.size * k, look.size * k);
    wings(g, t * 0.42 + n, look.wing, look.under, look.spot);
    blob(g, 0, 0, 16, 6.5, '#ffdc96', 8);
    g.restore();
  }

  function glow(g, x, y, r, a) {
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(255,190,100,${a})`);
    q.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = q;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function ring(g, x, y, r, col) {
    g.strokeStyle = col;
    g.lineWidth = 2.5;
    g.setLineDash([5, 8]);
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }

  return { draw };
}

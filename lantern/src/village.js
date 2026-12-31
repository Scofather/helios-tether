import { WORLD_H, LANDS } from './data.js';
import { FOLK } from './folk.js';
import { shape, blob, brush, curve, wings, lantern } from './art.js';

const PLOTS = LANDS.length;
const NEST = [[-92, -172], [14, -230], [98, -140]]; // where each of a house's moths likes to hover

const plotX = (land, W) => W * (0.155 + (land * 0.7) / (PLOTS - 1));
const groundY = (x) => 428 + 12 * Math.sin(x / 170 + 1);

/** Everything in the village that can be touched, in world units. */
export function villageSpots(save, W) {
  const spots = [];
  LANDS.forEach(({ id }, land) => {
    const folk = FOLK[id];
    if (!folk) return;
    const [x, y] = [plotX(land, W), groundY(plotX(land, W))];
    folk.moths.forEach((moth, who) => {
      if (save.folk[land] & (1 << who)) spots.push({ kind: 'moth', land, who, moth, x: x + NEST[who][0], y: y + NEST[who][1] });
    });
    if (save.moths[land] === folk.moths.length) spots.push({ kind: 'lantern', land, lantern: folk.lantern, x: x + 134, y: y - 30 });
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
    blob(g, W * 0.72, 118, 47, 47, '#1a0c2c70', 3);
    blob(g, W * 0.72 - 5, 112, 46, 46, '#fff3d0', 3);
    blob(g, W * 0.72 + 8, 104, 9, 8, '#e9d6a8', 5);
    blob(g, W * 0.72 - 20, 124, 13, 11, '#e9d6a8', 6);
    hill(g, W, 300, 34, 210, 0.6, '#3b2459', '#6b4a86');
    hill(g, W, 356, 24, 260, 2.4, '#4d3768', '#8a6a9c');
    const top = [];
    for (let x = -20; x <= W + 20; x += 16) top.push([x, groundY(x) - 10]);
    cut(g, [...top, [W + 20, WORLD_H + 20], [-20, WORLD_H + 20]], '#3d6b64', '#a9d3b0');
    hill(g, W, 500, 9, 150, 1.4, '#2f5557', '#7fae98');
  }

  /** A plot with nobody home yet: the shape of a house, waiting to be folded. */
  function outline(g, x, y) {
    g.strokeStyle = '#ffe9bd66';
    g.lineWidth = 2.5;
    g.setLineDash([7, 9]);
    g.beginPath();
    for (const [a, b] of [[-52, 0], [-52, -62], [-70, -62], [0, -128], [70, -62], [52, -62], [52, 0], [-52, 0]]) g.lineTo(x + a, y + b);
    g.stroke();
    g.setLineDash([]);
  }

  function appleTree(g, x, y) {
    brush(g, [[x, y + 6], [x + 5, y - 46], [x - 3, y - 96]], 20, '#64294f', 3);
    brush(g, [[x + 3, y - 50], [x + 26, y - 74], [x + 34, y - 96]], 10, '#64294f', 4);
    for (const [a, b, r, s] of [[-24, -104, 34, 1], [22, -118, 38, 2], [2, -146, 32, 3]]) {
      blob(g, x + a + 5, y + b + 6, r, r * 0.8, '#1a0c2c60', s, 0.08);
      blob(g, x + a - 2, y + b - 2, r, r * 0.8, '#a6dcb4', s, 0.08);
      blob(g, x + a, y + b, r, r * 0.8, '#3f8f78', s, 0.08);
    }
    for (const [a, b] of [[-36, -96], [-10, -112], [14, -136], [36, -108], [18, -100], [-4, -152]]) blob(g, x + a, y + b, 7, 7, '#e8433f', a + 60);
  }

  // One moth folds the walls and roof, two plant the garden, three finish it
  function appleHouse(g, x, y, stage) {
    g.save();
    g.translate(x, y);
    if (stage > 2) cut(g, [[34, -118], [34, -166], [56, -166], [56, -104]], '#b7604f', '#ffd9b0');
    cut(g, [[-56, 4], [-60, -74], [60, -74], [56, 4]], '#f4b272');
    shape(g, [[-60, -74], [60, -74], [59, -60], [-59, -60]], '#c9774e');
    const apple = curve([[0, -134], [34, -152], [76, -130], [84, -92], [62, -66], [0, -60], [-62, -66], [-84, -92], [-76, -130], [-34, -152], [0, -134]], 6);
    cut(g, apple, '#d9443f', '#ffb49a');
    shape(g, curve([[-66, -118], [-46, -138], [-26, -138], [-46, -120], [-58, -96], [-66, -118]], 5), '#f0786a');
    brush(g, [[0, -134], [3, -152], [12, -168]], 9, '#64294f', 5);
    cut(g, curve([[12, -160], [32, -178], [56, -172], [38, -154], [12, -160]], 5), '#4fb089', '#c8f0c8');
    cut(g, curve([[-15, 4], [-15, -34], [0, -48], [15, -34], [15, 4]], 5), '#7c3b5e', '#ffd9b0');
    blob(g, 8, -18, 2.6, 2.6, '#ffd98c', 2);
    for (const q of [-37, 37]) {
      blob(g, q, -32, 14, 14, '#64294f', 4);
      if (stage < 2) blob(g, q, -32, 10.5, 10.5, '#3a2340', 4);
    }
    if (stage > 1) {
      for (let i = 0; i < 7; i++) {
        const a = -92 + i * 11 + (i > 3 ? 106 : 0);
        cut(g, [[a, 14], [a, -8], [a + 3.5, -13], [a + 7, -8], [a + 7, 14]], '#ffe9bd', '#ffffff');
      }
      for (const [a, b, c] of [[-84, 26, '#e8433f'], [-62, 32, '#ffd98c'], [-38, 25, '#f28ba0'], [34, 28, '#ffd98c'], [58, 33, '#e8433f'], [80, 25, '#f28ba0']]) {
        brush(g, [[a, b + 12], [a + 1, b + 5], [a, b]], 3, '#a6dcb4', a);
        blob(g, a, b, 6, 6, c, a + 100, 0.2);
        blob(g, a, b, 2, 2, '#fffaf0', a);
      }
    }
    if (stage > 2) {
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
        shape(g, [[a - 6, b], [a + 6, b], [a, b + 12]], ['#ffe9bd', '#4fb089', '#ffd98c'][i % 3]);
      }
      brush(g, [[112, 12], [113, -50], [111, -92]], 9, '#64294f', 7);
      brush(g, [[110, -88], [124, -94], [138, -88]], 7, '#64294f', 8);
    }
    g.restore();
  }

  function paintStill(save, W, scale) {
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale);
    c.height = Math.round(WORLD_H * scale);
    const g = c.getContext('2d');
    g.scale(scale, scale);
    backdrop(g, W);
    LANDS.forEach(({ id }, land) => {
      const x = plotX(land, W);
      const y = groundY(x);
      const stage = FOLK[id] ? save.moths[land] : 0;
      if (stage && save.green[land]) appleTree(g, x - 124, y - 2);
      if (stage) appleHouse(g, x, y, stage);
      else outline(g, x, y);
    });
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
      const [x, y] = [plotX(land, W), groundY(plotX(land, W))];
      const stage = save.moths[land];
      if (!FOLK[id]) {
        // Home, but still waiting for a house of their own
        for (let i = 0; i < stage; i++) moth(g, { size: 0.62, wing: '#fff6e2', under: '#8fb6b0', spot: '#c79bff' }, x + (i - 1) * 44, y - 60 - (i % 2) * 34, land * 3 + i);
        return;
      }
      if (stage > 1) for (const q of [-37, 37]) {
        glow(g, x + q, y - 32, 52, 0.5 + 0.06 * Math.sin(t * 5 + q));
        blob(g, x + q, y - 32, 10.5, 10.5, '#ffe48f', 4);
        g.fillStyle = '#64294f';
        g.fillRect(x + q - 1.2, y - 43, 2.4, 22);
        g.fillRect(x + q - 11, y - 33.2, 22, 2.4);
      }
      if (stage > 2) for (let i = 0; i < 4; i++) {
        const u = (t * 0.16 + i / 4) % 1;
        g.globalAlpha = 0.5 * (1 - u);
        blob(g, x + 45 + Math.sin(u * 5 + i) * 9 + u * 16, y - 172 - u * 84, 7 + u * 13, 6 + u * 11, '#fff6e2', i, 0.12);
        g.globalAlpha = 1;
      }
    });
    for (const o of villageSpots(save, W)) {
      if (o.kind === 'lantern') {
        const carried = save.lantern === o.lantern.id;
        glow(g, o.x, o.y, 78, carried ? 0.75 : 0.4);
        g.save();
        g.globalAlpha = 1;
        g.translate(o.x + 4, o.y);
        g.scale(0.92, 0.92);
        lantern(g, { x: 0, y: 0, vx: Math.sin(t * 1.3) * 70 }, false, o.lantern.id);
        g.restore();
        if (carried) ring(g, o.x + 4, o.y + 4, 50, '#ffffff');
        continue;
      }
      if (!(save.met[o.land] & (1 << o.who))) ring(g, o.x, o.y, 44 + Math.sin(t * 3) * 4, '#ffd98c');
      moth(g, o.moth, o.x, o.y, o.land * 3 + o.who);
    }
  }

  function moth(g, look, x, y, n) {
    g.save();
    g.translate(x + Math.sin(t * 0.9 + n * 2) * 9, y + Math.sin(t * 1.7 + n) * 7);
    g.rotate(-Math.PI / 2 + Math.sin(t * 0.8 + n) * 0.22);
    g.scale(look.size, look.size);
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

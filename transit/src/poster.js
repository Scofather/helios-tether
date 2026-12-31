// A mission poster: the real path, drawn from above, as a PNG.
import { AU, BODIES, bodyState, norm } from './astro.js';
import { dateText } from './charts.js';
import { INK, MUTED, ROUTE, SHIP, durationText, font } from './view.js';

export function drawPoster(flight, name) {
  const W = 1500, H = 2000, c = document.createElement('canvas'), g = c.getContext('2d'), m = flight.mission;
  c.width = W; c.height = H;
  g.fillStyle = '#0a1011'; g.fillRect(0, 0, W, H);
  const reach = Math.max(...flight.path.map(norm), ...m.route.map((p) => BODIES[p].a)) * 1.06, cx = W / 2, cy = 780, k = 640 / reach;
  // Outer missions would squash the inner planets into a dot, so distances from the Sun are eased for them
  const squash = reach > 4 * AU ? 0.6 : 1;
  const at = (r) => { const d = Math.hypot(r[0], r[1]), q = (640 * ((d * k) / 640) ** squash) / (d || 1); return [cx + r[0] * q, cy - r[1] * q]; };
  const trace = (pts) => { g.beginPath(); pts.forEach((p, i) => { const [x, y] = at(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); };
  g.save(); g.beginPath(); g.rect(60, 60, W - 120, 1400); g.clip();
  BODIES.forEach((b, i) => {
    if (b.a > reach * 1.1) return;
    g.strokeStyle = b.color; g.globalAlpha = m.route.includes(i) ? 0.8 : 0.28; g.lineWidth = m.route.includes(i) ? 3 : 2;
    trace(Array.from({ length: 241 }, (_, j) => bodyState(i, m.dates[0] + (b.period * j) / 240).r));
  });
  g.globalAlpha = 1;
  g.fillStyle = '#fff2cf'; g.beginPath(); g.arc(cx, cy, 13, 0, 7); g.fill();
  g.strokeStyle = SHIP; g.lineWidth = 7; g.lineJoin = 'round'; g.lineCap = 'round'; trace(flight.path);
  g.restore();
  flight.meetings.forEach((v) => {
    const [x, y] = at(bodyState(v.body, v.t).r), side = x > cx ? 1 : -1;
    g.fillStyle = BODIES[v.body].color; g.strokeStyle = '#0a1011'; g.lineWidth = 8;
    g.beginPath(); g.arc(x, y, 17, 0, 7); g.stroke(); g.fill();
    const right = side > 0 ? x < W - 330 : x < 330;
    g.textAlign = right ? 'left' : 'right';
    g.fillStyle = INK; g.font = font(34, 700); g.fillText(BODIES[v.body].name, x + (right ? 32 : -32), y + 2);
    g.fillStyle = MUTED; g.font = font(26); g.fillText(dateText(v.t), x + (right ? 32 : -32), y + 34);
  });
  g.textAlign = 'left'; g.fillStyle = INK;
  let size = 150;
  do { g.font = font(size, 700); size -= 6; } while (g.measureText(name).width > W - 200 && size > 50);
  g.fillText(name, 100, 1640);
  g.fillStyle = ROUTE; g.fillRect(100, 1690, W - 200, 4);
  const facts = [['Launch', dateText(m.dates[0])], ['Journey', durationText(m.days)], ['Total burn', `${m.total.toFixed(2)} km/s`]];
  facts.forEach(([a, b], i) => { const x = 100 + i * 450; g.fillStyle = MUTED; g.font = font(32); g.fillText(a, x, 1760); g.fillStyle = INK; g.font = font(56, 700); g.fillText(b, x, 1822); });
  g.fillStyle = MUTED; g.font = font(26);
  g.fillText(squash < 1 ? 'Planned in Helios Transit. Distances from the Sun are compressed to fit.' : 'Planned in Helios Transit. Drawn to scale.', 100, 1915);
  return c;
}

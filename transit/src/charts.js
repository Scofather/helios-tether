// The launch-window map and the speed chart.
import { BODIES, toDate } from './astro.js';
import { evaluate, legRange } from './mission.js';
import { INK, MUTED, SHIP, font } from './view.js';

export const dateText = (t) => toDate(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortDate = (t) => toDate(t).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const GRID = 'rgba(150,162,159,.16)', LINE = '#c98500', SURFACE = '#0f1617';
// One hue, bright = little fuel. Eight steps read as contour bands.
const BANDS = [[255, 226, 158], [245, 196, 104], [222, 162, 62], [188, 130, 40], [150, 102, 30], [112, 76, 24], [78, 54, 20], [48, 36, 18]];

function setup(canvas) {
  const box = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  if (!box.width) return null;
  canvas.width = Math.round(box.width * dpr); canvas.height = Math.round(box.height * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.font = font(11);
  return { g, w: box.width, h: box.height, dpr };
}

const tip = (el, x, y, w, text) => {
  el.textContent = text;
  el.hidden = false;
  el.style.left = `${Math.max(0, Math.min(w - el.offsetWidth, x - el.offsetWidth / 2))}px`;
  el.style.top = `${y - el.offsetHeight - 12 < 0 ? y + 16 : y - el.offsetHeight - 12}px`;
};

function follow(canvas, onMove, onLeave, onPick) {
  let held = false;
  const at = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  canvas.addEventListener('pointerdown', (e) => { held = true; canvas.setPointerCapture(e.pointerId); onPick(...at(e), false); });
  canvas.addEventListener('pointermove', (e) => { onMove(...at(e)); if (held) onPick(...at(e), false); });
  canvas.addEventListener('pointerup', (e) => { if (held) onPick(...at(e), true); held = false; });
  canvas.addEventListener('pointercancel', () => { held = false; onLeave(); });
  canvas.addEventListener('pointerleave', onLeave);
}

/** Total fuel need for every departure date and travel time of one leg, the other dates held still. */
export function createWindowMap(canvas, tooltip, onPick) {
  const pad = { l: 44, r: 8, t: 8, b: 22 };
  let mission = null, leg = 0, area = null, image = null, view = null, low = 0;

  function ranges() {
    const { route, dates } = mission, days = dates[leg + 1] - dates[leg], simple = route.length === 2;
    const span = simple ? 330 : Math.max(30, Math.min(200, BODIES[route[leg]].period / 5));
    let [y0, y1] = simple ? legRange(route[0], route[1]) : [days * 0.72, days * 1.28];
    y0 = Math.min(y0, days * 0.8); y1 = Math.max(y1, days * 1.15);
    return { x0: dates[leg] - span, x1: dates[leg] + span, y0, y1 };
  }
  const withDates = (depart, days) => mission.dates.map((d, i) => (i === leg ? depart : i === leg + 1 ? depart + days : d));
  const valid = (d) => d.every((x, i) => i === 0 || x - d[i - 1] > 8);

  function compute() {
    const nx = 96, ny = 64, cells = new Float32Array(nx * ny);
    low = Infinity;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const d = withDates(area.x0 + ((i + 0.5) / nx) * (area.x1 - area.x0), area.y1 - ((j + 0.5) / ny) * (area.y1 - area.y0));
      const m = valid(d) ? evaluate(mission.route, d, mission.arrive) : null;
      cells[j * nx + i] = m ? m.total : Infinity;
      if (m) low = Math.min(low, m.total);
    }
    const buf = document.createElement('canvas');
    buf.width = nx; buf.height = ny;
    const g = buf.getContext('2d'), data = g.createImageData(nx, ny);
    cells.forEach((c, k) => {
      const band = Math.floor(c - low);
      const color = BANDS[band];
      if (color) data.data.set([...color, 255], k * 4);
    });
    g.putImageData(data, 0, 0);
    image = buf;
  }

  const px = (t) => pad.l + ((t - area.x0) / (area.x1 - area.x0)) * (view.w - pad.l - pad.r);
  const py = (d) => view.h - pad.b - ((d - area.y0) / (area.y1 - area.y0)) * (view.h - pad.t - pad.b);
  const read = (x, y) => [
    area.x0 + Math.max(0, Math.min(1, (x - pad.l) / (view.w - pad.l - pad.r))) * (area.x1 - area.x0),
    area.y0 + Math.max(0, Math.min(1, (view.h - pad.b - y) / (view.h - pad.t - pad.b))) * (area.y1 - area.y0),
  ];

  function draw() {
    view = mission && setup(canvas);
    if (!view) return;
    const { g, w, h } = view;
    g.fillStyle = SURFACE; g.fillRect(0, 0, w, h);
    g.imageSmoothingEnabled = false;
    g.drawImage(image, pad.l, pad.t, w - pad.l - pad.r, h - pad.t - pad.b);
    g.fillStyle = MUTED; g.strokeStyle = GRID; g.lineWidth = 1;
    const years = area.y1 > 1500;
    g.textAlign = 'right';
    for (let k = 0; k <= 3; k++) {
      const d = area.y0 + ((area.y1 - area.y0) * (k + 0.5)) / 4;
      g.fillText(years ? `${(d / 365.25).toFixed(1)} yr` : `${Math.round(d)} d`, pad.l - 5, py(d) + 4);
    }
    for (let k = 0; k < 3; k++) {
      const t = area.x0 + ((area.x1 - area.x0) * (k + 0.5)) / 3;
      g.textAlign = 'center'; g.fillText(area.x1 - area.x0 < 200 ? dateText(t).replace(/ \d+$/, '') : shortDate(t), px(t), h - 7);
    }
    const x = px(mission.dates[leg]), y = py(mission.dates[leg + 1] - mission.dates[leg]);
    g.lineWidth = 4; g.strokeStyle = SURFACE; g.beginPath(); g.arc(x, y, 7, 0, 7); g.stroke();
    g.lineWidth = 2; g.strokeStyle = INK; g.beginPath(); g.arc(x, y, 7, 0, 7); g.moveTo(x - 13, y); g.lineTo(x - 7, y); g.moveTo(x + 7, y); g.lineTo(x + 13, y); g.moveTo(x, y - 13); g.lineTo(x, y - 7); g.moveTo(x, y + 7); g.lineTo(x, y + 13); g.stroke();
  }

  follow(canvas, (x, y) => {
    if (!view || !area) return;
    const [t, days] = read(x, y), d = withDates(t, days), m = valid(d) && evaluate(mission.route, d, mission.arrive);
    tip(tooltip, x, y, view.w, m ? `${dateText(t)}, ${Math.round(days)} days: ${m.total.toFixed(2)} km/s` : 'No path here');
  }, () => { tooltip.hidden = true; }, (x, y, done) => {
    if (!view || !area) return;
    const [t, days] = read(x, y), d = withDates(t, days);
    if (valid(d) && evaluate(mission.route, d, mission.arrive)) onPick(d, done);
  });

  return {
    /** keep = the change came from this map, so leave its axes alone. */
    show(next, nextLeg = leg, keep = false) {
      mission = next;
      leg = Math.min(nextLeg, next.route.length - 2);
      if (!keep || !area) { area = ranges(); compute(); }
      draw();
    },
    draw,
    get lowest() { return low; },
  };
}

/** Speed around the Sun through the mission, against the speed needed to leave the Solar System. */
export function createSpeedChart(canvas, tooltip, onSeek) {
  const pad = { l: 28, r: 8, t: 12, b: 20 };
  let flight = null, view = null, top = 50, now = 0;
  const px = (t) => pad.l + ((t - flight.start) / (flight.end - flight.start)) * (view.w - pad.l - pad.r);
  const py = (v) => view.h - pad.b - (v / top) * (view.h - pad.t - pad.b);
  const tAt = (x) => flight.start + Math.max(0, Math.min(1, (x - pad.l) / (view.w - pad.l - pad.r))) * (flight.end - flight.start);
  const nearest = (t) => flight.speeds.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));

  function draw() {
    view = flight && setup(canvas);
    if (!view) return;
    const { g, w, h } = view, list = flight.speeds;
    g.fillStyle = SURFACE; g.fillRect(0, 0, w, h);
    top = Math.ceil(Math.max(...list.map((s) => Math.max(s.speed, s.escape))) / 10) * 10;
    g.lineWidth = 1; g.strokeStyle = GRID; g.fillStyle = MUTED; g.textAlign = 'right';
    const step = top > 60 ? 20 : 10;
    for (let v = 0; v <= top; v += step) { g.beginPath(); g.moveTo(pad.l, py(v)); g.lineTo(w - pad.r, py(v)); g.stroke(); g.fillText(v, pad.l - 5, py(v) + 4); }
    g.textAlign = 'left'; g.fillText(shortDate(flight.start), pad.l, h - 5);
    g.textAlign = 'right'; g.fillText(shortDate(flight.end), w - pad.r, h - 5);
    const curve = (key) => { g.beginPath(); list.forEach((s, i) => (i ? g.lineTo(px(s.t), py(s[key])) : g.moveTo(px(s.t), py(s[key])))); g.stroke(); };
    g.strokeStyle = MUTED; g.lineWidth = 1.5; g.setLineDash([4, 4]); curve('escape'); g.setLineDash([]);
    g.strokeStyle = LINE; g.lineWidth = 2; g.lineJoin = 'round'; curve('speed');
    const x = px(now), s = nearest(now);
    g.strokeStyle = 'rgba(236,230,214,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, pad.t); g.lineTo(x, h - pad.b); g.stroke();
    g.fillStyle = SHIP; g.strokeStyle = SURFACE; g.lineWidth = 2; g.beginPath(); g.arc(x, py(s.speed), 5, 0, 7); g.fill(); g.stroke();
  }
  follow(canvas, (x, y) => {
    if (!view) return;
    const s = nearest(tAt(x));
    tip(tooltip, x, y, view.w, `${dateText(s.t)}: ${s.speed.toFixed(1)} km/s (leaving needs ${s.escape.toFixed(1)})`);
  }, () => { tooltip.hidden = true; }, (x) => { if (view) onSeek(tAt(x)); });
  return { show(next) { flight = next; draw(); }, at(t) { now = Math.max(flight?.start ?? t, Math.min(flight?.end ?? t, t)); draw(); }, draw };
}

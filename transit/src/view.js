// The big picture (a free camera around the Solar System) and the view from the ship.
import { AU, BODIES, DAY, add, bodyState, cross, dot, norm, scale, sub, unit } from './astro.js';
import { BRIGHT, FAINT, FIGURES, randomFrom } from './sky.js';
import { drawSphere } from './planets.js';

export const INK = '#ece6d6';
export const MUTED = '#96a29f';
export const SHIP = '#ffb52e';
export const ROUTE = '#58b8a8';
const FONT = '"DIN Alternate", Bahnschrift, "Avenir Next Condensed", "Roboto Condensed", sans-serif-condensed, "Arial Narrow", sans-serif';
export const font = (size, weight = 500) => `${weight} ${size}px ${FONT}`;
const RAD = Math.PI / 180;

// Asteroid belt for scale only: made-up rocks on believable orbits, missing where Jupiter clears them out
const BELT = (() => {
  const rand = randomFrom(99), out = [];
  while (out.length < 700) {
    const a = 2.12 + rand() * 1.18;
    if ([2.5, 2.82, 2.95].some((gap) => Math.abs(a - gap) < 0.03)) continue;
    out.push({ a, e: rand() * 0.16, w: rand() * 6.283, m: rand() * 6.283, i: (rand() - 0.5) * 0.3, node: rand() * 6.283, n: 0.0172021 / a ** 1.5 });
  }
  return out;
})();

export function distanceText(km) {
  const n = Math.abs(km);
  if (n >= 0.1 * AU) return `${(n / AU).toFixed(n < 10 * AU ? 2 : 1)} AU`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} million km`;
  return `${Math.round(n / (n > 1e4 ? 100 : 1)) * (n > 1e4 ? 100 : 1)}`.replace(/\B(?=(\d{3})+$)/g, ',') + ' km';
}
export const durationText = (days) => {
  const d = Math.abs(days);
  if (d < 1 / 24) return `${Math.round(d * 1440)} min`;
  if (d < 2) return `${(d * 24).toFixed(1)} hours`;
  if (d < 700) return `${Math.round(d)} days`;
  return `${(d / 365.25).toFixed(1)} years`;
};

export function createView(canvas) {
  const ctx = canvas.getContext('2d');
  const cam = { pos: [0, 0, 0], f: [0, 1, 0], r: [1, 0, 0], u: [0, 0, 1], focal: 800, w: 0, h: 0, cx: 0, cy: 0, dpr: 1 };
  const orbit = { yaw: -1.9, pitch: 0.75, dist: 5.2 * AU, goal: 5.2 * AU, at: [0, 0, 0], jump: 0 };
  const look = { yaw: 0, pitch: 0, dir: null, zoom: 1 };
  const inset = { left: 0, right: 0, top: 0, bottom: 0 };
  let labels = [], hits = [], pixels = 60000;

  function resize() {
    const box = canvas.getBoundingClientRect();
    cam.dpr = Math.min(2, window.devicePixelRatio || 1);
    cam.w = box.width; cam.h = box.height;
    canvas.width = Math.round(box.width * cam.dpr); canvas.height = Math.round(box.height * cam.dpr);
  }

  /** Screen position of a point in space: [x, y, depth], or null when behind the eye. */
  function project(p) {
    const d = sub(p, cam.pos), z = dot(d, cam.f);
    return z <= 0 ? null : [cam.cx + (dot(d, cam.r) / z) * cam.focal, cam.cy - (dot(d, cam.u) / z) * cam.focal, z];
  }
  const projectDir = (d) => {
    const z = dot(d, cam.f);
    return z < 0.02 ? null : [cam.cx + (dot(d, cam.r) / z) * cam.focal, cam.cy - (dot(d, cam.u) / z) * cam.focal, z];
  };
  const onScreen = (s, pad = 0) => s && s[0] > -pad && s[0] < cam.w + pad && s[1] > -pad && s[1] < cam.h + pad;

  function aim(f) {
    cam.f = unit(f);
    cam.r = unit(cross(cam.f, [0, 0, 1]));
    cam.u = cross(cam.r, cam.f);
  }

  function line(points, from = 0, to = points.length) {
    ctx.beginPath();
    let open = false;
    for (let i = from; i < to; i++) {
      const s = points[i] && project(points[i]);
      if (!s || Math.abs(s[0]) > 2e4 || Math.abs(s[1]) > 2e4) { open = false; continue; }
      if (open) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]);
      open = true;
    }
    ctx.stroke();
  }

  function label(text, x, y, color = INK, size = 13, align = 'left') {
    ctx.font = font(size);
    const w = ctx.measureText(text).width, left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    const box = [left - 3, y - size, left + w + 3, y + 4];
    if (labels.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return false;
    labels.push(box);
    ctx.textAlign = 'left';
    ctx.fillStyle = color;
    ctx.fillText(text, left, y);
    return true;
  }

  function sky(strength) {
    ctx.fillStyle = INK;
    for (const s of FAINT) {
      const p = projectDir(s.dir);
      if (!onScreen(p)) continue;
      ctx.globalAlpha = Math.min(1, s.alpha * strength * 1.5);
      ctx.fillRect(p[0], p[1], 1.4, 1.4);
    }
    for (const s of BRIGHT) {
      const p = projectDir(s.dir);
      if (!onScreen(p, 5)) continue;
      ctx.globalAlpha = s.alpha * strength;
      ctx.beginPath(); ctx.arc(p[0], p[1], s.size * 0.95, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function sun(strength = 1) {
    const s = project([0, 0, 0]);
    if (!s) return;
    const real = (695700 / s[2]) * cam.focal, r = Math.max(real, 3.5), glow = Math.min(900, Math.max(r * 5, 46 * strength));
    if (!onScreen(s, glow)) return;
    const g = ctx.createRadialGradient(s[0], s[1], r * 0.6, s[0], s[1], glow);
    g.addColorStop(0, 'rgba(255,236,190,.95)'); g.addColorStop(0.12, 'rgba(255,205,110,.38)'); g.addColorStop(0.45, 'rgba(255,160,60,.08)'); g.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(s[0], s[1], glow, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff6df';
    ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, 7); ctx.fill();
    hits.push({ id: 'sun', x: s[0], y: s[1], r: Math.max(18, r) });
  }

  function planet(index, r, t, dot) {
    const b = BODIES[index], s = project(r);
    if (!s) { if (norm(sub(r, cam.pos)) < b.radius * 4) drawSphere(ctx, cam, index, r, t, pixels); return null; }
    const px = (b.radius / s[2]) * cam.focal;
    if (px > 2.2) drawSphere(ctx, cam, index, r, t, pixels);
    else if (onScreen(s, 8)) {
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.arc(s[0], s[1], Math.max(dot, px), 0, 7); ctx.fill();
    }
    hits.push({ id: index, x: s[0], y: s[1], r: Math.max(18, px) });
    return [s[0], s[1], px];
  }

  // --- The Solar System from outside ---
  function drawSystem({ t, flight, focus, dt, route }) {
    const centre = focus === 'sun' ? [0, 0, 0] : focus === 'ship' && flight ? flight.position(clampT(flight, t)) : bodyState(focus === 'ship' ? 2 : focus, t).r;
    orbit.dist += (orbit.goal - orbit.dist) * Math.min(1, dt * 5);
    orbit.jump = Math.max(0, orbit.jump - dt * 1.6);
    const k = orbit.jump > 0 ? Math.min(1, dt * 7) : 1;
    orbit.at = orbit.jump > 0 ? add(orbit.at, sub(centre, orbit.at), k) : centre;
    const cp = Math.cos(orbit.pitch), back = [Math.cos(orbit.yaw) * cp, Math.sin(orbit.yaw) * cp, Math.sin(orbit.pitch)];
    cam.pos = add(orbit.at, back, orbit.dist);
    aim(scale(back, -1));
    cam.focal = Math.min(cam.w, cam.h) * 1.15;
    cam.cx = (inset.left + cam.w - inset.right) / 2; cam.cy = (inset.top + cam.h - inset.bottom) / 2;
    sky(0.6);

    const far = orbit.dist > 0.8 * AU;
    if (far && orbit.dist < 40 * AU) {
      ctx.fillStyle = 'rgba(190,176,150,.42)';
      for (const a of BELT) {
        const M = a.m + a.n * t, v = M + 2 * a.e * Math.sin(M), r = (a.a * AU * (1 - a.e * a.e)) / (1 + a.e * Math.cos(v)), l = v + a.w;
        const p = project([r * Math.cos(l), r * Math.sin(l), r * Math.sin(a.i) * Math.sin(l - a.node)]);
        if (p) ctx.fillRect(p[0], p[1], 1.1, 1.1);
      }
    }
    // Orbits, brightest just behind each planet
    const places = BODIES.map((_, i) => bodyState(i, t).r);
    ctx.lineWidth = 1;
    BODIES.forEach((b, i) => {
      const seen = route?.includes(i);
      ctx.strokeStyle = b.color;
      const pts = [];
      for (let j = 0; j <= 150; j++) pts.push(j === 0 ? places[i] : bodyState(i, t - b.period * (j / 150) ** 2).r);
      for (let j = 0; j < 150; j += 10) { ctx.globalAlpha = (seen ? 0.75 : 0.42) * (1 - j / 175); line(pts, j, Math.min(151, j + 11)); }
    });
    ctx.globalAlpha = 1;

    let shipAt = null;
    if (flight) {
      const close = flight.meetings.find((m) => m.body === focus && orbit.dist < BODIES[m.body].soi * 1.2 && Math.abs(t - m.t) < (BODIES[m.body].soi * 5) / m.vin / DAY);
      const now = clampT(flight, t);
      shipAt = flight.position(now);
      ctx.lineJoin = 'round';
      if (close) {
        ctx.strokeStyle = ROUTE; ctx.lineWidth = 1.6;
        line(close.local.map((p) => add(places[close.body], p)));
      } else {
        const split = flight.times.findIndex((x) => x > now), cut = split < 0 ? flight.path.length : split;
        ctx.strokeStyle = ROUTE; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
        line([shipAt, ...flight.path.slice(cut)]);
        ctx.setLineDash([]);
        ctx.strokeStyle = SHIP; ctx.lineWidth = 2.2;
        line([...flight.path.slice(0, cut), shipAt]);
      }
    }
    sun();
    // Far planets first, so near ones cover them
    const order = places.map((r, i) => ({ r, i, d: norm(sub(r, cam.pos)) })).sort((a, b) => b.d - a.d);
    const drawn = [];
    for (const { r, i } of order) { const s = planet(i, r, t, i === 4 || i === 5 ? 4.2 : i > 5 && i < 8 ? 3.4 : 2.8); if (s) drawn[i] = s; }
    if (shipAt) ship(project(shipAt), 'Ship');
    const wanted = [...(route ?? []), ...BODIES.keys()];
    for (const i of new Set(wanted)) {
      const s = drawn[i];
      if (onScreen(s)) label(BODIES[i].name, s[0] + Math.min(s[2], 400) + 8, s[1] + 4, route?.includes(i) ? INK : MUTED);
    }
    if (flight && far) flight.meetings.forEach((m) => {
      const s = project(bodyState(m.body, m.t).r);
      if (!onScreen(s) || Math.abs(m.t - t) < 3) return;
      ctx.strokeStyle = ROUTE; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(s[0], s[1], 5, 0, 7); ctx.stroke();
    });
    if (onScreen(project([0, 0, 0])) && far) { const s = project([0, 0, 0]); label('Sun', s[0] + 12, s[1] + 4, MUTED); }
  }

  function ship(s, name) {
    if (!onScreen(s, 10)) return;
    ctx.save();
    ctx.translate(s[0], s[1]); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = SHIP; ctx.strokeStyle = '#0a0f0f'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.rect(-4.5, -4.5, 9, 9); ctx.stroke(); ctx.fill();
    ctx.restore();
    hits.push({ id: 'ship', x: s[0], y: s[1], r: 20 });
    label(name, s[0] + 11, s[1] - 7, SHIP);
  }

  // --- From the ship ---
  function drawCockpit({ t, flight, facing, dt }) {
    const now = clampT(flight, t), state = flight.state(now);
    const target = nextMeeting(flight, now), planetNow = bodyState(target.body, now).r;
    const toTarget = sub(planetNow, state.r), range = norm(toTarget), body = BODIES[target.body];
    const earth = bodyState(2, now).r;
    const want = unit(facing === 'ahead' ? state.v : facing === 'sun' ? scale(state.r, -1) : facing === 'earth' ? sub(earth, state.r) : toTarget);
    look.dir = look.dir ? unit(add(look.dir, sub(want, look.dir), Math.min(1, dt * 4))) : want;
    if (dot(look.dir, want) < -0.99 || dot(look.dir, want) > 1 - 5e-7) look.dir = want;
    const lon = Math.atan2(look.dir[1], look.dir[0]) + look.yaw, lat = Math.max(-1.45, Math.min(1.45, Math.asin(look.dir[2]) + look.pitch));
    cam.pos = state.r;
    aim([Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]);
    cam.focal = Math.min(cam.w, cam.h * 1.2) * 0.85 * look.zoom;
    cam.cx = (inset.left + cam.w - inset.right) / 2; cam.cy = (inset.top + cam.h - inset.bottom) / 2;
    sky(1);
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(150,170,190,.2)';
    for (const f of FIGURES) {
      for (const run of f.runs) {
        ctx.beginPath();
        let open = false;
        for (const i of run) { const p = projectDir(BRIGHT[i].dir); if (!p) { open = false; continue; } if (open) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); open = true; }
        ctx.stroke();
      }
    }
    sun(1.4 / Math.max(0.3, Math.sqrt(norm(state.r) / AU)));
    const order = BODIES.map((_, i) => { const r = bodyState(i, now).r; return { i, r, d: norm(sub(r, state.r)) }; }).sort((a, b) => b.d - a.d);
    const spots = order.map(({ i, r, d }) => ({ i, d, s: planet(i, r, now, 1.9) }));
    instruments({ state, target, toTarget, range, body, now, lon, lat });
    if (cam.w - inset.right - inset.left > 520 && cam.h > 540) labels.push([inset.left, cam.cy - 20, inset.left + 90, cam.cy + 20], [cam.w - inset.right - 118, cam.cy - 20, cam.w - inset.right, cam.cy + 20]);
    labels.push([cam.cx - 215, inset.top, cam.cx + 215, inset.top + 50], [cam.cx - 100, cam.h - inset.bottom - 5, cam.cx + 100, cam.h]);
    const targetSpot = spots.find((p) => p.i === target.body);
    if (targetSpot?.s) brackets(targetSpot.s, body.name, range, target.t - now);
    for (const { i, s } of spots.reverse()) if (s && i !== target.body && onScreen(s)) label(BODIES[i].name, s[0] + Math.min(s[2], 300) + 7, s[1] + 4, INK, 12);
    const sunAt = project([0, 0, 0]);
    if (onScreen(sunAt)) label('Sun', sunAt[0] + 14, sunAt[1] + 4, INK, 12);
    for (const s of BRIGHT) { const p = s.name && projectDir(s.dir); if (onScreen(p)) label(s.name, p[0] + 5, p[1] + 3, 'rgba(150,162,170,.6)', 11); }
    for (const f of FIGURES) { const p = projectDir(f.at); if (onScreen(p)) label(f.name, p[0] + 5, p[1] + 16, 'rgba(150,162,170,.45)', 11); }
  }

  function brackets(s, name, range, days) {
    const r = Math.max(16, Math.min(s[2] + 10, Math.min(cam.w, cam.h) * 0.42)), k = r * 0.35;
    if (onScreen(s)) {
      ctx.strokeStyle = SHIP; ctx.lineWidth = 1.6;
      const fills = s[2] > Math.min(cam.w, cam.h) * 0.42;
      for (const [a, b] of fills ? [] : [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.beginPath(); ctx.moveTo(s[0] + a * r, s[1] + b * (r - k)); ctx.lineTo(s[0] + a * r, s[1] + b * r); ctx.lineTo(s[0] + a * (r - k), s[1] + b * r); ctx.stroke();
      }
      const when = Math.abs(days) < 0.002 ? 'closest approach' : `${durationText(days)} ${days > 0 ? 'to go' : 'ago'}`;
      label(`${name}  ${distanceText(range - BODIES.find((b) => b.name === name).radius)}`, s[0], Math.min(cam.h - inset.bottom - 28, s[1] + r + 18), SHIP, 14, 'center');
      label(when, s[0], Math.min(cam.h - inset.bottom - 10, s[1] + r + 35), INK, 12, 'center');
    }
  }

  function instruments({ state, lon, lat, range, body }) {
    const left = inset.left, right = cam.w - inset.right, top = inset.top, mid = cam.cy, roomy = right - left > 520 && cam.h > 540;
    ctx.save();
    ctx.save();
    ctx.beginPath(); ctx.rect(left, top + 58, right - left, cam.h - inset.bottom - top - 58); ctx.clip();
    // Level lines: degrees above and below the plane of Earth's orbit
    ctx.font = font(11);
    const deg = lat / RAD, half = 5.5;
    for (let d = Math.ceil((deg - 28) / 10) * 10; d <= deg + 28; d += 10) {
      if (Math.abs(d) > 80) continue;
      for (const side of [-1, 1]) {
        ctx.strokeStyle = d === 0 ? 'rgba(88,184,168,.8)' : 'rgba(88,184,168,.42)'; ctx.setLineDash(d < 0 ? [5, 4] : []); ctx.lineWidth = d === 0 ? 1.6 : 1.1;
        ctx.beginPath();
        let end = null;
        for (let q = 0; q <= 4; q++) {
          const l = lon + side * (half + q * (d === 0 ? 3 : 1.4)) * RAD / Math.max(0.2, Math.cos(d * RAD));
          const p = projectDir([Math.cos(d * RAD) * Math.cos(l), Math.cos(d * RAD) * Math.sin(l), Math.sin(d * RAD)]);
          if (!p) continue;
          if (q) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
          end = p;
        }
        ctx.stroke();
        if (end && d && roomy) { ctx.fillStyle = 'rgba(88,184,168,.8)'; ctx.textAlign = end[0] > cam.cx ? 'left' : 'right'; ctx.fillText(`${Math.abs(d)}°`, end[0] + (end[0] > cam.cx ? 5 : -5), end[1] + 4); }
      }
    }
    ctx.setLineDash([]);
    ctx.restore();
    // Fixed cross: where the view points
    ctx.strokeStyle = INK; ctx.lineWidth = 1.3;
    ctx.beginPath(); for (const [x, y] of [[-14, 0], [14, 0], [0, -14], [0, 14]]) { ctx.moveTo(cam.cx + x * 0.45, mid + y * 0.45); ctx.lineTo(cam.cx + x, mid + y); } ctx.stroke();
    // Where the ship is really heading
    const v = projectDir(unit(state.v));
    if (onScreen(v)) {
      ctx.strokeStyle = ROUTE; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(v[0], v[1], 7, 0, 7); ctx.moveTo(v[0] - 18, v[1]); ctx.lineTo(v[0] - 7, v[1]); ctx.moveTo(v[0] + 7, v[1]); ctx.lineTo(v[0] + 18, v[1]); ctx.moveTo(v[0], v[1] - 7); ctx.lineTo(v[0], v[1] - 15); ctx.stroke();
      label('Heading', v[0], v[1] + 22, ROUTE, 11, 'center');
    }
    // Compass along the top
    const half2 = Math.min(210, (right - left) * 0.34), y = top + 18, now = (((lon / RAD) % 360) + 360) % 360, scaleX = 7;
    ctx.beginPath(); ctx.rect(cam.cx - half2, y - 16, half2 * 2, 46); ctx.clip();
    ctx.strokeStyle = MUTED; ctx.fillStyle = MUTED; ctx.lineWidth = 1; ctx.textAlign = 'center';
    for (let d = Math.floor((now - half2 / scaleX) / 5) * 5; d <= now + half2 / scaleX; d += 5) {
      const x = cam.cx - (d - now) * scaleX;
      ctx.beginPath(); ctx.moveTo(x, y + 22); ctx.lineTo(x, y + (d % 10 ? 17 : 13)); ctx.stroke();
      if (d % 10 === 0) ctx.fillText(`${(d + 360) % 360}°`, x, y + 8);
    }
    ctx.restore();
    ctx.fillStyle = SHIP; ctx.beginPath(); ctx.moveTo(cam.cx, y + 24); ctx.lineTo(cam.cx - 5, y + 31); ctx.lineTo(cam.cx + 5, y + 31); ctx.fill();
    if (!roomy) return;
    const tall = Math.min(150, (cam.h - top - inset.bottom) * 0.3);
    tape(left + 78, -1, norm(state.v), 1, 14, (x) => (x >= 0 && x % 5 === 0 ? `${x}` : ''), `${norm(state.v).toFixed(2)}`, 'km/s', tall);
    const height = Math.max(1, range - body.radius);
    tape(right - 118, 1, Math.log10(height), 0.25, 48, (x) => (Number.isInteger(x) ? ['1', '10', '100', '1,000', '10,000', '100,000', '1 M', '10 M', '100 M', '1,000 M', '10,000 M'][x] ?? '' : ''), distanceText(height).replace(' million', ' M'), `to ${body.name}`, tall);
  }

  /** A sliding scale: value sits at the pointer, ticks move past it. */
  function tape(x, side, value, step, gap, text, now, unitName, tall) {
    const mid = cam.cy;
    ctx.save();
    ctx.beginPath(); ctx.rect(x - 90, mid - tall, 180, tall * 2); ctx.clip();
    ctx.strokeStyle = MUTED; ctx.fillStyle = MUTED; ctx.lineWidth = 1; ctx.font = font(11); ctx.textAlign = side < 0 ? 'right' : 'left';
    ctx.beginPath(); ctx.moveTo(x, mid - tall); ctx.lineTo(x, mid + tall);
    for (let n = Math.floor(value / step - tall / gap); n <= value / step + tall / gap; n++) {
      const y = mid - (n - value / step) * gap, name = text(+(n * step).toFixed(3));
      ctx.moveTo(x, y); ctx.lineTo(x + side * (name ? 9 : 5), y);
      if (name && Math.abs(y - mid) > 20) ctx.fillText(name, x + side * 14, y + 4);
    }
    ctx.stroke();
    ctx.restore();
    ctx.font = font(16, 700);
    const w = Math.max(56, ctx.measureText(now).width + 14), bx = side < 0 ? x - 8 - w : x + 8;
    ctx.fillStyle = 'rgba(10,15,15,.88)'; ctx.strokeStyle = SHIP; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.rect(bx, mid - 13, w, 26); ctx.fill(); ctx.stroke();
    ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(now, bx + w / 2, mid + 6);
    ctx.fillStyle = MUTED; ctx.font = font(11); ctx.fillText(unitName, bx + w / 2, mid + tall + 14);
  }

  return {
    cam, orbit, look, inset, resize,
    setPixels(n) { pixels = n; },
    draw(scene) {
      labels = []; hits = [];
      ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#080c0d';
      ctx.fillRect(0, 0, cam.w, cam.h);
      if (scene.mode === 'cockpit' && scene.flight) drawCockpit(scene); else drawSystem(scene);
    },
    pick(x, y) {
      const near = hits.map((h) => ({ ...h, d: Math.hypot(h.x - x, h.y - y) })).filter((h) => h.d < h.r + 8);
      return near.sort((a, b) => a.d - b.d)[0]?.id ?? null;
    },
  };
}

export const clampT = (flight, t) => Math.max(flight.start, Math.min(flight.end, t));

/** The planet that matters now: the next one, or the one just passed while it is still close. */
export function nextMeeting(flight, t) {
  const list = flight.meetings;
  const fresh = list.find((m) => t >= m.t && t - m.t < Math.min(12, (BODIES[m.body].soi / m.vout / DAY) * 0.6));
  return fresh ?? list.find((m) => m.t > t) ?? list[list.length - 1];
}

// Draws planets pixel by pixel: a ray from the eye through each pixel, lit by the Sun, with procedural surfaces.
import { BODIES, cross, dot, fromLonLat, norm, scale, sub, unit } from './astro.js';
import { randomFrom } from './sky.js';

const W = 384, H = 192;
const rand = randomFrom(42), LATTICE = Float32Array.from({ length: 4096 }, () => rand());
const cell = (x, y, z) => LATTICE[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & 4095];
const ease = (f) => f * f * (3 - 2 * f), mix = (a, b, f) => a + (b - a) * f;

function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = ease(x - i), v = ease(y - j), w = ease(z - k);
  const row = (b, c) => mix(cell(i, b, c), cell(i + 1, b, c), u);
  return mix(mix(row(j, k), row(j + 1, k), v), mix(row(j, k + 1), row(j + 1, k + 1), v), w);
}
function fbm(p, size, octaves = 5) {
  let sum = 0, amp = 0.5, f = size;
  for (let o = 0; o < octaves; o++) { sum += amp * noise(p[0] * f + o * 17, p[1] * f, p[2] * f); amp /= 2; f *= 2.05; }
  return sum;
}

const blend = (a, b, f) => { const k = Math.max(0, Math.min(1, f)); return [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]; };
function ramp(stops, x) {
  for (let i = 1; i < stops.length; i++) if (x <= stops[i][0]) return blend(stops[i - 1][1], stops[i][1], (x - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  return stops[stops.length - 1][1];
}

// Rough coastlines, [longitude, latitude]
const LAND = [
  [[-168, 66], [-155, 71], [-125, 70], [-95, 72], [-80, 73], [-62, 60], [-56, 52], [-66, 45], [-75, 36], [-81, 26], [-90, 30], [-97, 26], [-95, 18], [-87, 21], [-83, 10], [-78, 8], [-92, 14], [-106, 21], [-117, 33], [-124, 42], [-130, 55], [-150, 60], [-165, 55]],
  [[-78, 8], [-62, 11], [-50, 1], [-35, -7], [-39, -18], [-48, -27], [-58, -38], [-66, -48], [-69, -55], [-75, -48], [-71, -30], [-70, -18], [-81, -5]],
  [[-17, 15], [-6, 35], [10, 37], [32, 31], [43, 11], [51, 11], [40, -4], [40, -16], [32, -28], [19, -35], [12, -18], [9, 3], [-8, 5]],
  [[-9, 37], [-9, 43], [-1, 46], [8, 54], [5, 60], [15, 69], [28, 71], [60, 69], [80, 73], [105, 77], [140, 73], [180, 69], [163, 60], [156, 51], [142, 59], [135, 45], [127, 35], [121, 30], [110, 20], [105, 9], [98, 9], [92, 22], [80, 7], [73, 20], [58, 25], [59, 22], [44, 12], [35, 30], [36, 37], [27, 37], [20, 40], [12, 45], [3, 43], [0, 38]],
  [[114, -22], [122, -17], [131, -12], [137, -16], [142, -11], [153, -26], [150, -37], [140, -38], [131, -31], [116, -35]],
  [[-55, 60], [-22, 70], [-20, 81], [-60, 82], [-55, 70]], [[96, 5], [106, -6], [115, -8], [119, 1], [109, 2]], [[131, -1], [150, -6], [147, -10], [138, -8]],
  [[-6, 50], [1, 52], [-3, 58], [-6, 57]], [[130, 32], [141, 36], [145, 44], [138, 37]], [[44, -25], [50, -15], [47, -25]], [[167, -46], [178, -38], [174, -41]],
];
const inside = (poly, x, y) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i], [c, d] = poly[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
};

const SURFACE = {
  mercury: (p) => { const n = fbm(p, 4), c = fbm(p, 14, 3); return blend([92, 84, 78], [188, 176, 162], n * 1.3 - 0.15 + (c > 0.56 ? 0.25 : 0)); },
  venus: (p, lat) => blend([196, 156, 92], [247, 230, 184], fbm([p[0], p[1], p[2] * 2.6], 2.2) * 1.4 - 0.15 + Math.abs(lat) / 400),
  earth: (p, lat, lon) => {
    const wob = (fbm(p, 6) - 0.48) * 12, land = lat < -70 + wob || LAND.some((poly) => inside(poly, lon + wob, lat + wob * 0.6));
    const dry = Math.exp(-(((Math.abs(lat) - 24) / 11) ** 2)) * fbm(p, 3) * 2;
    let c = land ? blend([58, 92, 48], [186, 156, 102], dry) : blend([12, 40, 84], [24, 74, 122], fbm(p, 3));
    if (Math.abs(lat) + wob * 0.7 > 71) c = [236, 242, 246];
    return blend(c, [250, 251, 252], (fbm([p[0] + 9, p[1], p[2] * 1.8], 3.2) - 0.5) * 4.6);
  },
  mars: (p, lat) => { const n = fbm(p, 2.4); return Math.abs(lat) + n * 14 > 86 ? [240, 232, 226] : blend([112, 58, 40], [222, 140, 92], n * 2 - 0.5); },
  jupiter: (p, lat, lon) => {
    const warp = lat + (fbm([p[0] * 1.6, p[1] * 1.6, p[2] * 6], 3) - 0.48) * 9, band = Math.sin(warp * 0.21) * 0.5 + Math.sin(warp * 0.47 + 1) * 0.3;
    const c = ramp([[-0.8, [142, 92, 62]], [-0.2, [194, 146, 104]], [0.2, [228, 204, 172]], [0.8, [246, 236, 218]]], band);
    const spot = ((lon + 60) / 13) ** 2 + ((lat + 22) / 6.5) ** 2;
    return spot < 1.5 ? blend([190, 84, 52], c, (spot - 0.7) / 0.8) : c;
  },
  saturn: (p, lat) => { const w = lat + (fbm(p, 3) - 0.48) * 3; return ramp([[-0.8, [186, 152, 104]], [0, [222, 196, 146]], [0.8, [244, 228, 190]]], Math.sin(w * 0.24) * 0.5 + Math.sin(w * 0.6) * 0.2); },
  uranus: (p, lat) => blend([142, 204, 212], [196, 232, 234], (lat + 90) / 180 + (fbm(p, 2) - 0.5) * 0.2),
  neptune: (p, lat) => { const n = fbm([p[0], p[1], p[2] * 5], 2.4); return blend([48, 86, 178], [122, 164, 232], n * 1.5 - 0.35 + Math.sin(lat * 0.13) * 0.12); },
  pluto: (p, lat, lon) => { const heart = ((lon - 175) / 34) ** 2 + ((lat - 18) / 28) ** 2, n = fbm(p, 3); return heart + (n - 0.5) * 1.2 < 1 ? [238, 222, 200] : blend([92, 62, 50], [206, 178, 152], n * 1.8 - 0.4); },
};
const textures = {};
function texture(id) {
  if (textures[id]) return textures[id];
  const data = new Uint8ClampedArray(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lat = 90 - ((y + 0.5) / H) * 180, lon = ((x + 0.5) / W) * 360 - 180;
    data.set(SURFACE[id](fromLonLat(lon, lat), lat, lon), (y * W + x) * 3);
  }
  return (textures[id] = data);
}

const AIR = { earth: [120, 170, 255], venus: [255, 226, 160], mars: [226, 160, 120], jupiter: [230, 204, 170], saturn: [236, 214, 160], uranus: [170, 226, 232], neptune: [120, 160, 255] };
const buffers = new Map();

/** Draws one planet as seen by cam (see view.js). limit = most pixels to work out, so close passes stay smooth. */
export function drawSphere(ctx, cam, index, centre, t, limit = 60000) {
  const b = BODIES[index], C = sub(centre, cam.pos), dist = norm(C), depth = dot(C, cam.f);
  const reach = b.radius * (b.rings ? b.rings[1] : 1.03);
  if (dist <= b.radius * 1.001 || depth < -reach) return;
  let x0 = 0, y0 = 0, x1 = cam.w, y1 = cam.h;
  if (depth > reach * 1.2) {
    const s = cam.focal / Math.sqrt(Math.max(1, depth * depth - reach * reach)) * reach * 1.25 + 2;
    const px = cam.cx + (dot(C, cam.r) / depth) * cam.focal, py = cam.cy - (dot(C, cam.u) / depth) * cam.focal;
    x0 = Math.max(0, Math.floor(px - s)); y0 = Math.max(0, Math.floor(py - s)); x1 = Math.min(cam.w, Math.ceil(px + s)); y1 = Math.min(cam.h, Math.ceil(py + s));
  }
  const w = x1 - x0, h = y1 - y0;
  if (w < 1 || h < 1) return;
  const step = Math.max(1 / (cam.dpr || 1), Math.sqrt((w * h) / limit)), nx = Math.max(1, Math.ceil(w / step)), ny = Math.max(1, Math.ceil(h / step));
  let buf = buffers.get(index);
  if (!buf || buf.canvas.width !== nx || buf.canvas.height !== ny) {
    const canvas = document.createElement('canvas');
    canvas.width = nx; canvas.height = ny;
    const g = canvas.getContext('2d');
    buf = { canvas, g, image: g.createImageData(nx, ny) };
    buffers.set(index, buf);
  }
  const out = buf.image.data, tex = texture(b.id), air = AIR[b.id] ?? [0, 0, 0], hasAir = Boolean(AIR[b.id]);
  const sun = unit(scale(centre, -1)), pole = fromLonLat(...b.pole), ax = unit(cross([0.3, 0.2, 1], pole)), ay = cross(pole, ax);
  const spin = ((t / b.day) % 1) * 2 * Math.PI, R2 = b.radius * b.radius, C2 = dist * dist, planeC = dot(C, pole);
  const soft = (dist / cam.focal) * step;
  for (let j = 0, o = 0; j < ny; j++) for (let i = 0; i < nx; i++, o += 4) {
    const sx = (x0 + ((i + 0.5) * w) / nx - cam.cx) / cam.focal, sy = (cam.cy - y0 - ((j + 0.5) * h) / ny) / cam.focal;
    let dx = cam.f[0] + cam.r[0] * sx + cam.u[0] * sy, dy = cam.f[1] + cam.r[1] * sx + cam.u[1] * sy, dz = cam.f[2] + cam.r[2] * sx + cam.u[2] * sy;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx /= len; dy /= len; dz /= len;
    const m = dx * C[0] + dy * C[1] + dz * C[2], miss2 = C2 - m * m, miss = Math.sqrt(Math.max(0, miss2));
    let red = 0, green = 0, blue = 0, alpha = 0, near = Infinity;
    const edge = Math.min(1, (b.radius - miss) / soft + 0.5);
    if (m > 0 && edge > 0) {
      near = m - Math.sqrt(Math.max(0, R2 - miss2));
      const px = (dx * near - C[0]) / b.radius, py = (dy * near - C[1]) / b.radius, pz = (dz * near - C[2]) / b.radius;
      const lat = Math.asin(Math.max(-1, Math.min(1, px * pole[0] + py * pole[1] + pz * pole[2])));
      let lon = (Math.atan2(px * ay[0] + py * ay[1] + pz * ay[2], px * ax[0] + py * ax[1] + pz * ax[2]) - spin) / (2 * Math.PI);
      lon -= Math.floor(lon);
      const k = (Math.min(H - 1, Math.floor((0.5 - lat / Math.PI) * H)) * W + Math.floor(lon * W) % W) * 3;
      const lit = px * sun[0] + py * sun[1] + pz * sun[2], face = -(px * dx + py * dy + pz * dz);
      let light = Math.max(0, hasAir ? (lit + 0.08) / 1.08 : lit) ** 0.8;
      if (b.rings && lit > 0) {
        const up = sun[0] * pole[0] + sun[1] * pole[1] + sun[2] * pole[2], s = -Math.sin(lat) / up;
        if (s > 0) { const q = Math.hypot(px + sun[0] * s, py + sun[1] * s, pz + sun[2] * s); if (q > b.rings[0] && q < b.rings[1]) light *= 1 - ringDensity(q) * 0.7; }
      }
      const rim = hasAir ? (1 - Math.max(0, face)) ** 3 * Math.max(0, lit + 0.25) * 0.8 : 0;
      red = tex[k] * light + air[0] * rim + 5; green = tex[k + 1] * light + air[1] * rim + 6; blue = tex[k + 2] * light + air[2] * rim + 8;
      alpha = edge;
    }
    if (b.rings) {
      const s = planeC / (dx * pole[0] + dy * pole[1] + dz * pole[2]);
      if (s > 0 && s < near) {
        const qx = dx * s - C[0], qy = dy * s - C[1], qz = dz * s - C[2], q = Math.sqrt(qx * qx + qy * qy + qz * qz) / b.radius;
        if (q > b.rings[0] && q < b.rings[1]) {
          const along = qx * sun[0] + qy * sun[1] + qz * sun[2], side = Math.sqrt(Math.max(0, q * q * R2 - along * along));
          const a = ringDensity(q), glow = along < 0 && side < b.radius ? 0.04 : 0.95;
          red = mix(red * (alpha || 1), 226 * glow, a); green = mix(green * (alpha || 1), 204 * glow, a); blue = mix(blue * (alpha || 1), 164 * glow, a);
          alpha = alpha + (1 - alpha) * a;
          if (near === Infinity && a < 1) { red /= Math.max(a, 0.01); green /= Math.max(a, 0.01); blue /= Math.max(a, 0.01); }
        }
      }
    }
    out[o] = red; out[o + 1] = green; out[o + 2] = blue; out[o + 3] = alpha * 255;
  }
  buf.g.putImageData(buf.image, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(buf.canvas, x0, y0, w, h);
}

// Saturn's C, B and A rings with the Cassini Division between B and A
function ringDensity(q) {
  if (q < 1.53) return 0.2 + 0.07 * Math.sin(q * 60);
  if (q < 1.95) return 0.88 + 0.05 * Math.sin(q * 70);
  if (q < 2.03) return 0.06;
  return q > 2.2 && q < 2.22 ? 0.1 : 0.64 + 0.03 * Math.sin(q * 60);
}

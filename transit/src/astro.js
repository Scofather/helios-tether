// Where the planets are and how things coast between them.
// Units: kilometres, seconds, and "t" in days since J2000 (2000-01-01 12:00 UTC).

export const MU_SUN = 1.32712440018e11;
export const AU = 149597870.7;
export const DAY = 86400;
export const LIGHT = 299792.458;
const RAD = Math.PI / 180;
const J2000_MS = Date.UTC(2000, 0, 1, 12);

export const toT = (date) => (new Date(date).getTime() - J2000_MS) / 864e5;
export const toDate = (t) => new Date(J2000_MS + t * 864e5);

// Orbits: JPL "Approximate Positions of the Planets", table 1 (fitted to 1800-2050).
// [value, change per century] for a (AU), e, I, L, long. of perihelion, long. of node (degrees).
// pole = direction of the north pole as ecliptic [longitude, latitude]; day = rotation in days.
export const BODIES = [
  { id: 'mercury', name: 'Mercury', mu: 22031.9, radius: 2439.7, color: '#b3a79a', pole: [318, 83], day: 58.65,
    el: [[0.38709927, 0.00000037], [0.20563593, 0.00001906], [7.00497902, -0.00594749], [252.2503235, 149472.67411175], [77.45779628, 0.16047689], [48.33076593, -0.12534081]] },
  { id: 'venus', name: 'Venus', mu: 324858.6, radius: 6051.8, color: '#e6c987', pole: [30, 87], day: -243.02,
    el: [[0.72333566, 0.0000039], [0.00677672, -0.00004107], [3.39467605, -0.0007889], [181.9790995, 58517.81538729], [131.60246718, 0.00268329], [76.67984255, -0.27769418]] },
  { id: 'earth', name: 'Earth', mu: 398600.44, radius: 6378.1, color: '#6fa8dc', pole: [90, 66.56], day: 0.99727,
    el: [[1.00000261, 0.00000562], [0.01671123, -0.00004392], [-0.00001531, -0.01294668], [100.46457166, 35999.37244981], [102.93768193, 0.32327364], [0, 0]] },
  { id: 'mars', name: 'Mars', mu: 42828.4, radius: 3396.2, color: '#d9744a', pole: [352.9, 63.3], day: 1.02596,
    el: [[1.52371034, 0.00001847], [0.0933941, 0.00007882], [1.84969142, -0.00813131], [-4.55343205, 19140.30268499], [-23.94362959, 0.44441088], [49.55953891, -0.29257343]] },
  { id: 'jupiter', name: 'Jupiter', mu: 126686534, radius: 71492, color: '#d8b48c', pole: [247.8, 87.8], day: 0.41354,
    el: [[5.202887, -0.00011607], [0.04838624, -0.00013253], [1.30439695, -0.00183714], [34.39644051, 3034.74612775], [14.72847983, 0.21252668], [100.47390909, 0.20469106]] },
  { id: 'saturn', name: 'Saturn', mu: 37931187, radius: 60268, color: '#e3cf9d', pole: [79.5, 61.9], day: 0.44401, rings: [1.24, 2.27],
    el: [[9.53667594, -0.0012506], [0.05386179, -0.00050991], [2.48599187, 0.00193609], [49.95424423, 1222.49362201], [92.59887831, -0.41897216], [113.66242448, -0.28867794]] },
  { id: 'uranus', name: 'Uranus', mu: 5793939, radius: 25559, color: '#9fd6d9', pole: [257.6, 7.7], day: -0.71833,
    el: [[19.18916464, -0.00196176], [0.04725744, -0.00004397], [0.77263783, -0.00242939], [313.23810451, 428.48202785], [170.9542763, 0.40805281], [74.01692503, 0.04240589]] },
  { id: 'neptune', name: 'Neptune', mu: 6836529, radius: 24764, color: '#6c8ee0', pole: [318.3, 61.5], day: 0.67125,
    el: [[30.06992276, 0.00026291], [0.00859048, 0.00005105], [1.77004347, 0.00035372], [-55.12002969, 218.45945325], [44.96476227, -0.32241464], [131.78422574, -0.00508664]] },
  { id: 'pluto', name: 'Pluto', mu: 869.6, radius: 1188.3, color: '#cdb39a', pole: [315.6, -52.1], day: -6.3872,
    el: [[39.48211675, -0.00031596], [0.2488273, 0.0000517], [17.14001206, 0.00004818], [238.92903833, 145.20780515], [224.06891629, -0.04062942], [110.30393684, -0.01183482]] },
];
BODIES.forEach((b) => {
  b.a = b.el[0][0] * AU;
  b.soi = b.a * (b.mu / MU_SUN) ** 0.4;
  b.period = (2 * Math.PI * Math.sqrt(b.a ** 3 / MU_SUN)) / DAY;
});

export const bodyIndex = (id) => BODIES.findIndex((b) => b.id === id);

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a) => Math.hypot(a[0], a[1], a[2]);
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const unit = (a) => scale(a, 1 / (norm(a) || 1));
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const fromLonLat = (lon, lat) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];

/** Heliocentric ecliptic position (km) and velocity (km/s) of a planet. */
export function bodyState(index, t) {
  const c = t / 36525;
  const [a0, e, inc, L, peri, node] = BODIES[index].el.map(([value, rate]) => value + rate * c);
  const a = a0 * AU;
  let M = ((L - peri) * RAD) % (2 * Math.PI);
  if (M > Math.PI) M -= 2 * Math.PI;
  if (M < -Math.PI) M += 2 * Math.PI;
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 12; i++) {
    const step = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= step;
    if (Math.abs(step) < 1e-13) break;
  }
  const b = Math.sqrt(1 - e * e);
  const rate = Math.sqrt(MU_SUN / a) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * b * Math.sin(E);
  const vx = -rate * Math.sin(E), vy = rate * b * Math.cos(E);
  const w = (peri - node) * RAD, O = node * RAD, i = inc * RAD;
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), ci = Math.cos(i), si = Math.sin(i);
  const P = [cw * cO - sw * sO * ci, cw * sO + sw * cO * ci, sw * si];
  const Q = [-sw * cO - cw * sO * ci, -sw * sO + cw * cO * ci, cw * si];
  return {
    r: [P[0] * x + Q[0] * y, P[1] * x + Q[1] * y, P[2] * x + Q[2] * y],
    v: [P[0] * vx + Q[0] * vy, P[1] * vx + Q[1] * vy, P[2] * vx + Q[2] * vy],
  };
}

function stumpff(z) {
  if (z > 1e-6) { const s = Math.sqrt(z); return [(1 - Math.cos(s)) / z, (s - Math.sin(s)) / (s * z)]; }
  if (z < -1e-6) { const s = Math.sqrt(-z); return [(1 - Math.cosh(s)) / z, (Math.sinh(s) - s) / (-z * s)]; }
  return [0.5 - z / 24, 1 / 6 - z / 120];
}

/** Coasts from r0, v0 for dt seconds around a body. Works for ellipses and escape paths alike. */
export function coast(r0, v0, dt, mu = MU_SUN) {
  if (!dt) return { r: r0, v: v0 };
  if (dt < 0) { const back = coast(r0, scale(v0, -1), -dt, mu); return { r: back.r, v: scale(back.v, -1) }; }
  const R = norm(r0), vr = dot(r0, v0) / R, root = Math.sqrt(mu);
  const alpha = 2 / R - dot(v0, v0) / mu;
  // Newton's method on Kepler's equation in universal form. It only ever rises with x, so the answer
  // stays boxed between lo and hi, and a wild or sluggish step is replaced by halving the box.
  let x = (root * dt) / R, C = 0.5, S = 1 / 6, lo = 0, hi = Infinity, last = Infinity;
  for (let i = 0; i < 200; i++) {
    const z = alpha * x * x;
    [C, S] = stumpff(z);
    const f = ((R * vr) / root) * x * x * C + (1 - alpha * R) * x ** 3 * S + R * x - root * dt;
    const d = ((R * vr) / root) * x * (1 - z * S) + (1 - alpha * R) * x * x * C + R;
    if (f < 0) lo = x; else hi = x; // also taken when f has overflowed
    let next = x - f / d;
    if (!(next > lo && next < hi) || (hi < Infinity && Math.abs(next - x) > last / 2)) next = hi === Infinity ? x * 2 : (lo + hi) / 2;
    const step = Math.abs(next - x);
    last = step;
    x = next;
    if (step < 1e-12 * x) break;
  }
  [C, S] = stumpff(alpha * x * x);
  const f = 1 - ((x * x) / R) * C, g = dt - (x ** 3 * S) / root;
  const r = add(scale(r0, f), v0, g), Rn = norm(r);
  const fd = (root / (Rn * R)) * (alpha * x ** 3 * S - x), gd = 1 - ((x * x) / Rn) * C;
  return { r, v: add(scale(r0, fd), v0, gd) };
}

function flightTime(x, lam) {
  const d = Math.abs(x - 1);
  if (d > 0.01) {
    const a = 1 / (1 - x * x);
    if (a > 0) {
      const al = 2 * Math.acos(x);
      const be = 2 * Math.asin(Math.sqrt((lam * lam) / a)) * Math.sign(lam || 1);
      return (a * Math.sqrt(a) * (al - Math.sin(al) - (be - Math.sin(be)))) / 2;
    }
    const al = 2 * Math.acosh(x);
    const be = 2 * Math.asinh(Math.sqrt((-lam * lam) / a)) * Math.sign(lam || 1);
    return (-a * Math.sqrt(-a) * (be - Math.sinh(be) - (al - Math.sinh(al)))) / 2;
  }
  const E = x * x - 1, z = Math.sqrt(1 + lam * lam * E), eta = z - lam * x, s1 = 0.5 * (1 - lam - x * eta);
  let term = 1, sum = 1;
  for (let j = 0; j < 60 && Math.abs(term) > 1e-12; j++) { term *= (((3 + j) * (1 + j)) / (2.5 + j)) * (s1 / (j + 1)); sum += term; }
  return (eta ** 3 * (4 / 3) * sum + 4 * lam * eta) / 2;
}

/**
 * Lambert's problem: the path from r1 to r2 taking exactly dt seconds, travelling the way the planets do
 * and going less than once around the Sun. Izzo's method (2015). Returns the two end velocities, or null.
 */
export function lambert(r1, r2, dt, mu = MU_SUN) {
  if (!(dt > 0)) return null;
  const R1 = norm(r1), R2 = norm(r2), c = norm(sub(r2, r1)), s = (R1 + R2 + c) / 2;
  const u1 = scale(r1, 1 / R1), u2 = scale(r2, 1 / R2);
  const h = unit(cross(u1, u2));
  let lam = Math.sqrt(Math.max(0, 1 - c / s)), t1 = cross(h, u1), t2 = cross(h, u2);
  if (h[2] < 0) { lam = -lam; t1 = scale(t1, -1); t2 = scale(t2, -1); }
  const T = Math.sqrt((2 * mu) / s ** 3) * dt, l2 = lam * lam, l3 = l2 * lam, l5 = l3 * l2;
  const T0 = Math.acos(lam) + lam * Math.sqrt(1 - l2), T1 = (2 / 3) * (1 - l3);
  let x = T >= T0 ? -(T - T0) / (T - T0 + 4)
    : T <= T1 ? 1 + (2.5 * T1 * (T1 - T)) / (T * (1 - l5))
      : (T / T0) ** (Math.LN2 / Math.log(T1 / T0)) - 1;
  for (let i = 0; i < 25; i++) {
    if (Math.abs(1 - x * x) < 1e-10) x -= 1e-6;
    const tof = flightTime(x, lam), u = 1 - x * x, y = Math.sqrt(1 - l2 * u);
    const d1 = (3 * tof * x - 2 + (2 * l3 * x) / y) / u;
    const d2 = (3 * tof + 5 * x * d1 + (2 * (1 - l2) * l3) / y ** 3) / u;
    const d3 = (7 * x * d2 + 8 * d1 - (6 * (1 - l2) * l5 * x) / y ** 5) / u;
    const f = tof - T, q = d1 * d1;
    const step = (f * (q - (f * d2) / 2)) / (d1 * (q - f * d2) + (d3 * f * f) / 6);
    x -= step;
    if (!(x > -1)) return null;
    if (Math.abs(step) < 1e-11) break;
  }
  const y = Math.sqrt(1 - l2 + l2 * x * x), g = Math.sqrt((mu * s) / 2), rho = (R1 - R2) / c, sig = Math.sqrt(1 - rho * rho);
  const a = lam * y - x, b = rho * (lam * y + x), vt = g * sig * (y + lam * x);
  const v1 = add(scale(u1, (g * (a - b)) / R1), t1, vt / R1);
  const v2 = add(scale(u2, (-g * (a + b)) / R2), t2, vt / R2);
  return Number.isFinite(v1[0] + v2[0]) ? { v1, v2 } : null;
}

import { AU, BODIES, DAY, MU_SUN, add, bodyIndex, bodyState, coast, cross, dot, lambert, norm, scale, sub, toT, unit } from './astro.js';

// Real missions, by real dates. "closest" is the published closest approach, measured from the planet's centre in km.
export const FAMOUS = [
  { id: 'voyager2', name: 'Voyager 2', year: 1977, note: 'The Grand Tour: the only visit to Uranus and Neptune so far.', arrive: 'flyby',
    route: ['earth', 'jupiter', 'saturn', 'uranus', 'neptune'], closest: [null, 721670, 161000, 107000, 29240],
    dates: ['1977-08-20T14:29Z', '1979-07-09T22:29Z', '1981-08-26T03:24Z', '1986-01-24T17:59Z', '1989-08-25T03:56Z'] },
  { id: 'voyager1', name: 'Voyager 1', year: 1977, note: 'Now the most distant thing people have made.', arrive: 'flyby',
    route: ['earth', 'jupiter', 'saturn'], closest: [null, 348890, 184300],
    dates: ['1977-09-05T12:56Z', '1979-03-05T12:05Z', '1980-11-12T23:46Z'] },
  { id: 'newhorizons', name: 'New Horizons', year: 2006, note: 'The fastest launch ever, and the first look at Pluto.', arrive: 'flyby',
    route: ['earth', 'jupiter', 'pluto'], closest: [null, 2300000, 13700],
    dates: ['2006-01-19T19:00Z', '2007-02-28T05:43Z', '2015-07-14T11:49Z'] },
  { id: 'mariner10', name: 'Mariner 10', year: 1973, note: 'The first gravity assist used to reach another planet.', arrive: 'flyby',
    route: ['earth', 'venus', 'mercury'], closest: [null, 11820, 3143],
    dates: ['1973-11-03T05:45Z', '1974-02-05T17:01Z', '1974-03-29T20:47Z'] },
  { id: 'mars2020', name: 'Perseverance', year: 2020, note: 'Seven months to Jezero crater, with a helicopter aboard.', arrive: 'flyby',
    route: ['earth', 'mars'], closest: [null, null],
    dates: ['2020-07-30T11:50Z', '2021-02-18T20:55Z'] },
];

const rocky = (b) => b.radius < 10000;
/** Closest a flyby may come to the planet's centre: above the air, or a tenth of a radius over a giant. */
export const minPass = (b) => (rocky(b) ? b.radius + 300 : b.radius * 1.1);
const parking = (b) => (rocky(b) ? b.radius + 300 : b.radius * 1.1);

/** Burn to leave a low circular orbit with speed vinf left over. */
export function departBurn(b, vinf) {
  const r = parking(b);
  return Math.sqrt(vinf * vinf + (2 * b.mu) / r) - Math.sqrt(b.mu / r);
}

/** Burn to be caught in a long, loose orbit (eccentricity 0.9) that dips close to the planet. */
export function captureBurn(b, vinf) {
  const r = parking(b);
  return Math.sqrt(vinf * vinf + (2 * b.mu) / r) - Math.sqrt((1.9 * b.mu) / r);
}

const bend = (b, v, rp) => Math.asin(1 / (1 + (rp * v * v) / b.mu));

/** What it takes to turn the arriving velocity into the leaving one: a pass distance and, if gravity is not enough, a burn. */
export function flyby(b, vin, vout) {
  const a = norm(vin), c = norm(vout), low = minPass(b);
  const turn = Math.acos(Math.max(-1, Math.min(1, dot(vin, vout) / (a * c))));
  const most = bend(b, a, low) + bend(b, c, low);
  let rp = low, extra = 0;
  if (turn > most) extra = 2 * Math.min(a, c) * Math.sin((turn - most) / 2);
  else {
    let lo = Math.log(low), hi = Math.log(b.soi * 4);
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2, r = Math.exp(mid);
      if (bend(b, a, r) + bend(b, c, r) > turn) lo = mid; else hi = mid;
    }
    rp = Math.exp((lo + hi) / 2);
  }
  const esc = (2 * b.mu) / rp;
  return { turn, rp, dv: Math.abs(Math.sqrt(a * a + esc) - Math.sqrt(c * c + esc)) + extra, enough: !extra, vinIn: a, vinOut: c };
}

/** Works out a whole mission from its route (planet indexes) and dates. Returns null if there is no such path. */
export function evaluate(route, dates, arrive = 'flyby') {
  const at = route.map((p, i) => bodyState(p, dates[i]));
  const legs = [];
  for (let i = 0; i + 1 < route.length; i++) {
    const path = lambert(at[i].r, at[i + 1].r, (dates[i + 1] - dates[i]) * DAY);
    if (!path) return null;
    legs.push({ t1: dates[i], t2: dates[i + 1], r1: at[i].r, r2: at[i + 1].r, v1: path.v1, v2: path.v2 });
  }
  const last = route.length - 1;
  const vDep = sub(legs[0].v1, at[0].v), vArr = sub(legs[last - 1].v2, at[last].v);
  const depart = departBurn(BODIES[route[0]], norm(vDep));
  const passes = [];
  let total = depart;
  for (let i = 1; i < last; i++) {
    const vin = sub(legs[i - 1].v2, at[i].v), vout = sub(legs[i].v1, at[i].v);
    const pass = { ...flyby(BODIES[route[i]], vin, vout), vin, vout, gain: norm(legs[i].v1) - norm(legs[i - 1].v2) };
    passes.push(pass);
    total += pass.dv;
  }
  const capture = arrive === 'orbit' ? captureBurn(BODIES[route[last]], norm(vArr)) : 0;
  return { route, dates, arrive, legs, passes, vDep, vArr, c3: dot(vDep, vDep), depart, capture, total: total + capture, days: dates[last] - dates[0] };
}

/** Least-energy travel time between two orbits, in days. */
export const hohmannDays = (p, q) => (Math.PI * Math.sqrt((BODIES[p].a + BODIES[q].a) ** 3 / (8 * MU_SUN))) / DAY;

/** Shortest and longest leg worth looking at, in days. Legs between the outer planets follow an assist, so run much faster. */
export function legRange(p, q) {
  const h = hohmannDays(p, q), far = 1.6 * AU, a = BODIES[p].a > far, b = BODIES[q].a > far;
  if (a && b) return [h * 0.04, h * 0.7];
  return a || b ? [h * 0.2, h * 1.3] : [h * 0.3, h * 1.8];
}

// How much a leg-time as long as the direct trip counts against a route, in km/s
export const PRIORITY = { fuel: 0, balanced: 3, fast: 9 };

const timeCost = (route, priority) => (PRIORITY[priority] ?? 0) / hohmannDays(route[0], route[route.length - 1]);

/** Improves dates by nudging them, with smaller and smaller nudges. */
export function polish(route, dates, arrive, priority, from = -Infinity, to = Infinity) {
  const perDay = timeCost(route, priority);
  const cost = (d) => {
    if (d[0] < from || d[0] > to) return Infinity;
    for (let i = 1; i < d.length; i++) if (d[i] - d[i - 1] < 10) return Infinity;
    const m = evaluate(route, d, arrive);
    return m ? m.total + perDay * m.days : Infinity;
  };
  let best = dates.slice(), value = cost(best);
  const steps = route.map((p) => Math.min(40, BODIES[p].period / 40));
  for (let round = 0; round < 90 && Math.max(...steps) > 0.02; round++) {
    let moved = false;
    for (let i = 0; i < best.length; i++) {
      for (const [k, tail] of [[1, false], [-1, false], [1, true], [-1, true]]) {
        const next = best.map((d, j) => (j === i || (tail && j > i) ? d + k * steps[i] : d));
        const c = cost(next);
        if (c < value - 1e-9) { best = next; value = c; moved = true; }
      }
    }
    if (!moved) for (let i = 0; i < steps.length; i++) steps[i] /= 2;
  }
  return { dates: best, value };
}

/**
 * Looks for the best dates for a route. A generator, so the page can draw between slices; yields progress 0-1
 * and returns missions, best first, each from a different launch window.
 */
function* search(route, from, to, { arrive = 'flyby', priority = 'balanced', keep = 5 } = {}) {
  const n = route.length, perDay = timeCost(route, priority), ranges = [];
  const times = [grid(from, to, Math.max(4, (to - from) / 380))];
  let lo = from, hi = to;
  for (let i = 1; i < n; i++) {
    const range = legRange(route[i - 1], route[i]);
    ranges.push(range);
    lo += range[0];
    hi += range[1];
    times.push(grid(lo, hi, Math.max(BODIES[route[i]].period / 60, 5, (hi - lo) / 260)));
  }
  const states = times.map((list, i) => list.map((t) => bodyState(route[i], t)));
  // incoming[j] = ways to reach stop i on its j-th date, cheapest first
  let incoming = null;
  for (let i = 0; i + 1 < n; i++) {
    const next = times[i + 1].map(() => []);
    const last = i + 2 === n;
    for (let a = 0; a < times[i].length; a++) {
      if (a % 6 === 0) yield (i + a / times[i].length) / (n - 1) * 0.85;
      if (incoming && !incoming[a].length) continue;
      const here = states[i][a];
      for (let b = 0; b < times[i + 1].length; b++) {
        const days = times[i + 1][b] - times[i][a];
        if (days < ranges[i][0] || days > ranges[i][1]) continue;
        const there = states[i + 1][b], path = lambert(here.r, there.r, days * DAY);
        if (!path) continue;
        const vout = sub(path.v1, here.v);
        let cost = Infinity, prev = null;
        if (!incoming) cost = departBurn(BODIES[route[0]], norm(vout));
        else {
          for (const way of incoming[a]) {
            if (way.cost >= cost) break;
            const c = way.cost + flyby(BODIES[route[i]], way.vin, vout).dv;
            if (c < cost) { cost = c; prev = way; }
          }
        }
        cost += perDay * days;
        const vin = sub(path.v2, there.v);
        if (last && arrive === 'orbit') cost += captureBurn(BODIES[route[n - 1]], norm(vin));
        if (cost < 60) next[b].push({ cost, vin, prev, dates: [times[i][a], times[i + 1][b]] });
      }
    }
    next.forEach((ways) => ways.sort((p, q) => p.cost - q.cost));
    incoming = next;
  }
  // One seed per stretch of launch dates, so the answers are different windows and not five copies of one
  const gap = Math.min(150, (to - from) / 4), seeds = [];
  for (const way of incoming.flat().sort((p, q) => p.cost - q.cost)) {
    const dates = [way.dates[1]];
    for (let w = way; w; w = w.prev) dates.unshift(w.dates[0]);
    if (seeds.every((s) => Math.abs(s[0] - dates[0]) > gap)) seeds.push(dates);
    if (seeds.length >= keep + 2) break;
  }
  const found = [];
  for (const [k, dates] of seeds.entries()) {
    yield 0.85 + (0.15 * k) / seeds.length;
    const { dates: better, value } = polish(route, dates, arrive, priority, from, to);
    const mission = Number.isFinite(value) && evaluate(route, better, arrive);
    if (mission && found.every((f) => Math.abs(f.dates[0] - better[0]) > gap / 3)) found.push({ ...mission, score: value });
  }
  return found.sort((p, q) => p.score - q.score).slice(0, keep);
}

export { search };

function grid(from, to, step) {
  const count = Math.max(2, Math.ceil((to - from) / step) + 1);
  return Array.from({ length: count }, (_, i) => from + ((to - from) * i) / (count - 1));
}

/** Runs a search to the end in one go. */
export function searchNow(...args) {
  const run = search(...args);
  let step = run.next();
  while (!step.done) step = run.next();
  return step.value;
}

/** Routes worth comparing for a trip: straight there, and with the usual gravity assists. */
export function routeIdeas(from, to) {
  const [V, E, J, S] = ['venus', 'earth', 'jupiter', 'saturn'].map(bodyIndex);
  const outer = to > J;
  const vias = [[], [V], [V, E], ...(outer ? [[J], [V, E, J], [J, S]] : [])];
  return vias.map((via) => [from, ...via, to]).filter((r) => r.every((p, i) => i === 0 || p !== r[i - 1]) && !r.slice(1, -1).includes(to));
}

// --- Flying it ---

/** Hyperbola past a planet: position relative to it, in km, at dt seconds from closest approach. */
function swing(mu, rp, v, P, Q, dt) {
  const a = mu / (v * v), e = 1 + rp / a, M = Math.sqrt(mu / a ** 3) * dt;
  let F = Math.asinh(M / e);
  for (let i = 0; i < 40; i++) {
    const step = (e * Math.sinh(F) - F - M) / (e * Math.cosh(F) - 1);
    F -= step;
    if (Math.abs(step) < 1e-10) break;
  }
  return add(scale(P, a * (e - Math.cosh(F))), Q, a * Math.sqrt(e * e - 1) * Math.sinh(F));
}

const smooth = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

/** Turns a mission into something that can be flown: where the craft is at any moment, and what happens when. */
export function createFlight(mission) {
  const { route, dates, legs, passes } = mission, last = route.length - 1;
  const meetings = route.map((p, i) => {
    const body = BODIES[p], pass = passes[i - 1];
    const vin = i === 0 ? null : i === last ? mission.vArr : pass.vin;
    const vout = i === last ? null : i === 0 ? mission.vDep : pass.vout;
    const rp = i === 0 || i === last ? parking(body) : pass.rp;
    const known = vin ?? vout, dir = unit(known), sin = 1 / (1 + (rp * dot(known, known)) / body.mu), cos = Math.sqrt(1 - sin * sin);
    // P points at closest approach, Q along the motion there
    let side = vin && vout ? sub(vout, scale(dir, dot(vout, dir))) : cross([0, 0, 1], dir);
    side = norm(side) > 1e-9 ? unit(side) : unit(cross([0, 0, 1], dir));
    const Q = vin ? add(scale(dir, cos), side, sin) : add(scale(dir, cos), side, -sin);
    const P = vin ? add(scale(dir, sin), side, -cos) : add(scale(dir, -sin), side, -cos);
    return { index: i, body: p, t: dates[i], rp, P: unit(P), Q: unit(Q), vin: vin ? norm(vin) : norm(vout), vout: vout ? norm(vout) : norm(vin) };
  });

  function position(t) {
    const k = Math.max(0, Math.min(legs.length - 1, legs.findIndex((l) => t <= l.t2) === -1 ? legs.length - 1 : legs.findIndex((l) => t <= l.t2)));
    const leg = legs[k];
    let { r } = coast(leg.r1, leg.v1, (Math.min(Math.max(t, dates[0]), dates[last]) - leg.t1) * DAY);
    // Close to a planet its gravity takes over: ease from the Sun-centred path to the real swing past it
    for (const m of [meetings[k], meetings[k + 1]]) {
      const dt = (t - m.t) * DAY, v = dt < 0 ? m.vin : m.vout, b = BODIES[m.body];
      const near = 1 - smooth((Math.abs(dt) * v / b.soi - 0.6) / 1.6);
      if (near <= 0) continue;
      const planet = bodyState(m.body, t).r;
      const rel = add(scale(sub(r, planet), 1 - near), swing(b.mu, m.rp, v, m.P, m.Q, dt), near);
      r = add(planet, rel);
    }
    return r;
  }
  const clampT = (t) => Math.max(dates[0], Math.min(dates[last], t));
  function state(t) {
    t = clampT(t);
    const near = Math.min(...dates.map((d) => Math.abs(d - t)));
    const h = Math.max(20 / DAY, Math.min(0.05, near * 0.05)), a = clampT(t - h), b = clampT(t + h);
    return { r: position(t), v: scale(sub(position(b), position(a)), 1 / ((b - a) * DAY)) };
  }

  // Sample more often near the ends of a leg, where the path bends
  const times = [];
  for (const leg of legs) for (let i = 0; i < 180; i++) times.push(leg.t1 + (leg.t2 - leg.t1) * (0.5 - 0.5 * Math.cos((Math.PI * i) / 180)));
  times.push(dates[last]);
  const path = times.map((t) => position(t));
  // Speed on the Sun-centred path, so it shows what each assist gave rather than the dip into the planet's gravity
  const speeds = legs.flatMap((leg) => Array.from({ length: 121 }, (_, i) => {
    const t = leg.t1 + ((leg.t2 - leg.t1) * i) / 120, s = coast(leg.r1, leg.v1, (t - leg.t1) * DAY), r = norm(s.r);
    return { t, speed: norm(s.v), escape: Math.sqrt((2 * MU_SUN) / r), r };
  }));
  // The path as seen from each planet it meets
  for (const m of meetings) {
    const span = (BODIES[m.body].soi / Math.min(m.vin, m.vout) / DAY) * 1.6;
    m.local = [];
    for (let i = -90; i <= 90; i++) {
      const t = m.t + Math.sign(i) * span * (Math.abs(i) / 90) ** 4;
      if (t < dates[0] || t > dates[last]) continue;
      m.local.push(sub(position(t), bodyState(m.body, t).r));
    }
  }
  return { mission, meetings, times, path, speeds, position, state, start: dates[0], end: dates[last], log: buildLog(mission, speeds) };
}

function buildLog(mission, speeds) {
  const { route, dates } = mission, log = [{ t: dates[0], text: `Left ${BODIES[route[0]].name}` }];
  let away = false;
  speeds.forEach((s, i) => {
    const before = speeds[i - 1];
    if (!before) { away = s.speed > s.escape; if (away) log.push({ t: s.t, text: 'Already fast enough to leave the Solar System' }); return; }
    if (!away && s.speed > s.escape) { away = true; log.push({ t: s.t, text: 'Fast enough to leave the Solar System for good' }); }
    if (away && s.speed < s.escape) away = false;
    BODIES.forEach((b, p) => {
      const d = b.a, crossed = (before.r - d) * (s.r - d) < 0;
      if (crossed && !dates.some((x, k) => route[k] === p && Math.abs(x - s.t) < 40)) log.push({ t: s.t, text: `Crossed the orbit of ${b.name}` });
    });
  });
  route.forEach((p, i) => {
    if (!i) return;
    const b = BODIES[p], pass = mission.passes[i - 1];
    if (!pass) return void log.push({ t: dates[i], text: mission.arrive === 'orbit' ? `In orbit around ${b.name}` : `Reached ${b.name}` });
    const g = pass.gain;
    log.push({ t: dates[i], text: `Passed ${b.name}: ${g >= 0 ? 'gained' : 'lost'} ${Math.abs(g).toFixed(1)} km/s` });
  });
  return log.sort((p, q) => p.t - q.t);
}

/** True when a craft at r is on the far side of the Sun and within 3 degrees of it, as seen from Earth. */
export function nearSun(r, t) {
  const earth = bodyState(2, t).r, toCraft = sub(r, earth), toSun = scale(earth, -1);
  return norm(toCraft) > norm(toSun) && dot(toCraft, toSun) / (norm(toCraft) * norm(toSun)) > Math.cos((3 * Math.PI) / 180);
}

// --- Fuel ---
export const ENGINES = {
  methane: { name: 'Methane rocket', isp: 370 },
  hydrogen: { name: 'Hydrogen rocket', isp: 450 },
  nuclear: { name: 'Nuclear thermal rocket', isp: 900 },
};
/** Share of the ship's starting mass that has to be fuel, 0-1. */
export const fuelShare = (dv, engine) => 1 - Math.exp(-dv / (ENGINES[engine].isp * 0.00980665));

// --- Links ---
export const encodeMission = (m) => `${m.route.map((p) => BODIES[p].id).join('-')}/${m.dates.map((d) => d.toFixed(2)).join(',')}/${m.arrive}`;

export function decodeMission(text) {
  const [stops = '', when = '', arrive] = decodeURIComponent(text).split('/');
  const route = stops.split('-').map(bodyIndex), dates = when.split(',').map(Number);
  const ok = route.length >= 2 && route.length <= 6 && route.length === dates.length && route.every((p, i) => p >= 0 && p !== route[i - 1])
    && dates.every((d, i) => Number.isFinite(d) && d > -18263 && d < 36525 && (i === 0 || d > dates[i - 1])) && ['flyby', 'orbit'].includes(arrive);
  return ok ? evaluate(route, dates, arrive) : null;
}

export const famousMission = (f) => evaluate(f.route.map(bodyIndex), f.dates.map(toT), f.arrive);

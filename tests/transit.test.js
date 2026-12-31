import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AU, BODIES, DAY, add, bodyIndex, bodyState, coast, lambert, norm, sub, toDate, toT } from '../transit/src/astro.js';
import { FAMOUS, createFlight, decodeMission, encodeMission, evaluate, famousMission, flyby, fuelShare, minPass, routeIdeas, searchNow } from '../transit/src/mission.js';
import { buildTransit } from '../scripts/build.js';

const near = (got, want, share, what) => assert.ok(Math.abs(got - want) <= Math.abs(want) * share, `${what}: got ${got}, wanted ${want}`);
const route = (...ids) => ids.map(bodyIndex);

test('Earth is closest to the Sun in early January and farthest in early July', () => {
  near(norm(bodyState(2, toT('2026-01-03T17:00Z')).r) / AU, 0.9833, 0.0005, 'perihelion');
  near(norm(bodyState(2, toT('2026-07-06T18:00Z')).r) / AU, 1.0166, 0.0005, 'aphelion');
});

// JPL's table lets each orbit drift a little, so the two differ by up to 7 m/s
test('planet velocity matches how the position changes', () => {
  BODIES.forEach((b, i) => {
    const h = 0.01, moved = sub(bodyState(i, 9000 + h).r, bodyState(i, 9000 - h).r), v = bodyState(i, 9000).v;
    moved.forEach((d, k) => assert.ok(Math.abs(d / (2 * h * DAY) - v[k]) < 0.01, b.name));
  });
});

test("Lambert's problem: Curtis, Orbital Mechanics, example 5.2", () => {
  const { v1, v2 } = lambert([5000, 10000, 2100], [-14600, 2500, 7000], 3600, 398600);
  [-5.9925, 1.9254, 3.2456].forEach((v, i) => near(v1[i], v, 1e-4, 'v1'));
  [-3.3125, -4.1966, -0.38529].forEach((v, i) => near(v2[i], v, 1e-4, 'v2'));
});

test('every solved path really arrives, short way, long way and fast', () => {
  let tried = 0;
  for (let k = 0; k < 400; k++) {
    const p = k % 9, q = (k * 5 + 1) % 9;
    if (p === q) continue;
    const t = 8000 + k * 37, days = 60 + ((k * 97) % 2500), a = bodyState(p, t).r, b = bodyState(q, t + days).r;
    const path = lambert(a, b, days * DAY);
    assert.ok(path, `no path ${p} to ${q}`);
    const miss = norm(sub(coast(a, path.v1, days * DAY).r, b));
    assert.ok(miss < 1e-5 * norm(b), `${BODIES[p].name} to ${BODIES[q].name} in ${days} days missed by ${miss} km`);
    tried++;
  }
  assert.ok(tried > 300);
});

test('coasting survives a path so fast it barely bends', () => {
  const v = bodyState(1, 8000).r, path = lambert(v, bodyState(6, 8060).r, 60 * DAY);
  assert.ok(norm(sub(coast(v, path.v1, 60 * DAY).r, bodyState(6, 8060).r)) < 1e5);
});

test('real missions: launch energy and flyby distances come out close to what happened', () => {
  const by = Object.fromEntries(FAMOUS.map((f) => [f.id, famousMission(f)]));
  near(by.mars2020.c3, 14.49, 0.03, 'Perseverance C3');
  near(by.newhorizons.c3, 157.75, 0.02, 'New Horizons C3');
  for (const f of FAMOUS) by[f.id].passes.forEach((p, i) => {
    near(p.rp, f.closest[i + 1], 0.05, `${f.name} at ${f.route[i + 1]}`);
    assert.ok(p.enough && p.dv < 0.06, `${f.name} should need almost no burn at ${f.route[i + 1]}`);
  });
});

test('a flyby that would skim too low is held at the safe height and charged as a burn', () => {
  const venus = BODIES[1], hard = flyby(venus, [12, 0, 0], [-12, 0, 0]), easy = flyby(venus, [5, 0, 0], [4.9, 1, 0]);
  assert.equal(hard.enough, false);
  assert.equal(hard.rp, minPass(venus));
  assert.ok(hard.dv > 5);
  assert.ok(easy.enough && easy.rp > minPass(venus) && easy.dv < 0.02);
});

test('the search finds the well-known 2028 Mars window and the Venus-Earth-Jupiter saving', () => {
  const from = toT('2027-01-01');
  const [mars] = searchNow(route('earth', 'mars'), from, from + 3 * 365.25, { priority: 'fuel' });
  assert.equal(toDate(mars.dates[0]).getUTCFullYear(), 2028);
  assert.ok(mars.total < 3.75, `${mars.total}`);
  const found = searchNow(route('earth', 'jupiter'), from, from + 2 * 365.25, { priority: 'fuel' });
  assert.ok(found.length > 1);
  found.forEach((m, i) => { assert.ok(m.dates[0] >= from && m.dates[0] <= from + 731); if (i) assert.ok(m.score >= found[i - 1].score); });
});

test('flight: starts and ends at the planets, passes each at the planned height, never jumps', () => {
  for (const f of FAMOUS) {
    const m = famousMission(f), flight = createFlight(m);
    flight.meetings.forEach((v) => near(norm(sub(flight.position(v.t), bodyState(v.body, v.t).r)), v.rp, 1e-6, `${f.name} height`));
    for (const v of flight.meetings) for (let k = -60; k < 60; k++) {
      const t = v.t + k * 0.5;
      if (t < flight.start || t + 0.5 > flight.end) continue;
      const speed = norm(sub(flight.position(t + 0.5), flight.position(t))) / (0.5 * DAY);
      assert.ok(speed < 90, `${f.name}: ${speed.toFixed(0)} km/s near ${BODIES[v.body].name}`);
    }
  }
});

test('Voyager 2 reaches escape speed at Jupiter', () => {
  const m = famousMission(FAMOUS[0]), entry = createFlight(m).log.find((e) => /leave the Solar System/.test(e.text));
  assert.ok(Math.abs(entry.t - m.dates[1]) < 1);
});

test('links bring a mission back, and nonsense is turned away', () => {
  const m = famousMission(FAMOUS[2]), again = decodeMission(encodeMission(m));
  near(again.total, m.total, 0.002, 'total');
  for (const bad of ['', 'earth', 'earth-moon/1,2/orbit', 'earth-mars/9000/orbit', 'earth-mars/9300,9000/orbit', 'earth-mars/NaN,1/orbit', 'earth-earth/9000,9200/orbit', 'earth-mars/9000,9200/crash']) assert.equal(decodeMission(bad), null, bad);
});

test('route ideas never repeat a planet back to back, and fuel share behaves', () => {
  for (let a = 0; a < 9; a++) for (let b = 0; b < 9; b++) if (a !== b) for (const r of routeIdeas(a, b)) { r.forEach((p, i) => assert.ok(i === 0 || p !== r[i - 1])); assert.deepEqual([r[0], r[r.length - 1]], [a, b]); }
  assert.equal(fuelShare(0, 'hydrogen'), 0);
  assert.ok(fuelShare(4, 'nuclear') < fuelShare(4, 'hydrogen'));
  assert.equal(evaluate(route('earth', 'mars'), [9200, 9000]), null);
  assert.deepEqual(add([1, 2, 3], [1, 1, 1], 2), [3, 4, 5]);
});

test('the built page is one file that needs nothing else', () => {
  const html = fs.readFileSync(buildTransit(), 'utf8');
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+stylesheet|@import|url\(\s*['"]?http/);
  assert.doesNotMatch(html, /^\s*(import|export)\s/m);
  assert.doesNotMatch(html, /fetch\(|XMLHttpRequest|https?:\/\/(?!www\.w3\.org)/);
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
  for (const [, id] of html.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(ids.has(id), `#${id} is missing from the page`);
});

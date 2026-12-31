import { AU, BODIES, DAY, LIGHT, bodyIndex, bodyState, norm, sub, toDate, toT } from './astro.js';
import { ENGINES, FAMOUS, createFlight, decodeMission, encodeMission, evaluate, famousMission, fuelShare, nearSun, routeIdeas, search } from './mission.js';
import { clampT, createView, distanceText, durationText, nextMeeting } from './view.js';
import { createSpeedChart, createWindowMap, dateText } from './charts.js';
import { createAudio } from './audio.js';
import { drawPoster } from './poster.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const view = createView($('view')), audio = createAudio();
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = window.matchMedia('(max-width: 1040px), (max-height: 540px)');
const MARS = bodyIndex('mars'), EARTH = bodyIndex('earth');

const state = { t: toT(Date.now()), playing: false, warp: 'auto', mode: 'system', facing: 'target', focus: 'sun', mission: null, flight: null, name: '', famous: null, leg: 0, stops: [EARTH, MARS] };
let job = 0, results = [];

// --- Loading a mission ---
const routeName = (route) => `${BODIES[route[0]].name} to ${BODIES[route[route.length - 1]].name}${route.length > 2 ? ` by way of ${route.slice(1, -1).map((p) => BODIES[p].name).join(', ')}` : ''}`;

function load(mission, { famous = null, keepMap = false, quick = false, seek = true } = {}) {
  const changed = !state.mission || state.mission.route.join() !== mission.route.join();
  state.mission = mission;
  state.flight = createFlight(mission);
  state.famous = famous;
  state.name = famous?.name ?? routeName(mission.route);
  if (changed) { state.leg = 0; view.look.dir = null; }
  state.t = seek ? mission.dates[0] : clampT(state.flight, state.t);
  if (seek && changed) frame();
  renderFacts(keepMap);
  if (!quick) {
    try { history.replaceState(null, '', `#${encodeMission(mission)}`); } catch { /* some embedded pages do not allow this */ }
  }
}

/** Puts the whole route in view. */
function frame() {
  setFocus('sun');
  const reach = Math.max(...state.mission.route.map((p) => BODIES[p].a));
  view.orbit.goal = reach * 2.9;
}

function renderFacts(keepMap) {
  const m = state.mission, f = state.famous;
  $('mname').textContent = state.name;
  $('mnote').textContent = f ? `${f.year}. ${f.note}` : `${dateText(m.dates[0])} to ${dateText(m.dates[m.dates.length - 1])}, ${durationText(m.days)}.`;
  $('total').textContent = m.total.toFixed(2);
  const short = m.passes.findIndex((p) => !p.enough), best = m.total < 7 ? 'Within reach of rockets flying today.' : m.total < 10 ? 'Only the biggest rockets with a small probe could do this.' : 'Beyond any rocket flying today.';
  $('verdict').textContent = short >= 0 ? `${BODIES[m.route[short + 1]].name} cannot bend the path enough on these dates, so the engines must make up ${m.passes[short].dv.toFixed(1)} km/s.` : best;
  $('verdict').className = short >= 0 ? 'bad' : '';
  renderFuel();
  $('legs').hidden = m.route.length === 2;
  $('legs').replaceChildren(...m.legs.map((_, i) => {
    const b = make('button', { type: 'button', textContent: `${BODIES[m.route[i]].name} to ${BODIES[m.route[i + 1]].name}` });
    b.setAttribute('aria-pressed', i === state.leg);
    b.onclick = () => { state.leg = i; renderFacts(false); };
    return b;
  }));
  map.show(m, state.leg, keepMap);
  chart.show(state.flight);
  const row = (name, date, detail, burn) => make('tr', {}, make('td', {}, name, make('small', { textContent: date })), make('td', {}, ...detail.map((d) => make('small', { textContent: d }))), make('td', { textContent: burn ? `${burn.toFixed(2)} km/s` : 'No burn' }));
  const rows = m.route.map((p, i) => {
    const b = BODIES[p], when = dateText(m.dates[i]);
    if (i === 0) return row(`Leave ${b.name}`, when, [`${Math.sqrt(m.c3).toFixed(1)} km/s left after escaping`, `Launch energy (C3) ${m.c3.toFixed(1)}`], m.depart);
    const pass = m.passes[i - 1], real = f?.closest[i];
    if (!pass) return row(m.arrive === 'orbit' ? `Orbit ${b.name}` : `Reach ${b.name}`, when, [`Arrives at ${norm(m.vArr).toFixed(1)} km/s`], m.capture);
    return row(`Pass ${b.name}`, when, [
      `${pass.enough ? '' : 'As low as is safe: '}${distanceText(pass.rp - b.radius)} up, ${pass.gain >= 0 ? 'gains' : 'loses'} ${Math.abs(pass.gain).toFixed(1)} km/s`,
      ...(real ? [`Real mission: ${distanceText(real - b.radius)} up`] : []),
    ], pass.dv < 0.005 ? 0 : pass.dv);
  });
  $('table').replaceChildren(make('thead', {}, make('tr', {}, ...['Step', 'What happens', 'Burn'].map((x) => make('th', { textContent: x })))), make('tbody', {}, ...rows));
  $('log').replaceChildren(...state.flight.log.map((e) => {
    const b = make('button', { type: 'button' }, make('span', { textContent: dateText(e.t) }), make('span', { textContent: e.text }));
    b.onclick = () => { state.t = e.t; };
    return make('li', {}, b);
  }));
  const { start, end } = state.flight;
  $('marks').replaceChildren(...m.dates.map((d, i) => { const el = make('i', { title: BODIES[m.route[i]].name }); el.style.left = `${((d - start) / (end - start)) * 100}%`; return el; }));
  for (const [box, id] of [['famous', f?.id], ['results', results.find((r) => r === m)?.key]]) for (const b of $(box).children) b.setAttribute('aria-pressed', Boolean(id) && b.dataset.key === id);
}

function renderFuel() {
  const share = fuelShare(state.mission.total, $('engine').value);
  $('fuel').textContent = `Of every 100 tonnes in orbit, ${(share * 100).toFixed(0)} would be fuel. The other ${(100 - share * 100).toFixed(0)} is everything else: tanks, engines and cargo.`;
}

// --- Planner ---
function renderStops() {
  const n = state.stops.length;
  $('stops').replaceChildren(...state.stops.map((p, i) => {
    const pick = make('select', { ariaLabel: i === 0 ? 'Leave from' : i === n - 1 ? 'Go to' : `Gravity assist ${i}` }, ...BODIES.map((b, k) => make('option', { value: k, textContent: b.name, selected: k === p })));
    pick.onchange = () => { state.stops[i] = Number(pick.value); renderStops(); };
    const row = make('div', { className: 'stop' }, make('span', { textContent: i === 0 ? 'From' : i === n - 1 ? 'To' : 'Past' }), pick);
    if (i > 0 && i < n - 1) {
      const del = make('button', { type: 'button', textContent: '×', ariaLabel: `Remove ${BODIES[p].name}` });
      del.onclick = () => { state.stops.splice(i, 1); renderStops(); };
      row.append(del);
    }
    return row;
  }));
  $('addstop').hidden = n >= 6;
  const twice = state.stops.some((p, i) => i && p === state.stops[i - 1]);
  $('find').disabled = twice;
  $('compare').disabled = state.stops[0] === state.stops[n - 1];
  if (!job) $('status').textContent = twice ? 'Two stops in a row are the same planet. Change one of them.' : '';
}

const settings = () => {
  const typed = $('from').valueAsNumber, from = toT(Number.isFinite(typed) ? typed : Date.now());
  return { from, to: from + Number($('span').value) * 365.25, arrive: $('arrive').value, priority: $('priority').value };
};

/** Runs searches a slice at a time so the picture keeps moving. Resolves to null if a newer search took over. */
async function run(routes, keep) {
  const mine = ++job, { from, to, ...options } = settings(), all = [];
  $('progress').hidden = false;
  $('status').textContent = 'Searching…';
  for (const [i, route] of routes.entries()) {
    const work = search(route, from, to, { ...options, keep });
    let step = work.next(), slice = performance.now();
    while (!step.done) {
      if (performance.now() - slice > 14) {
        $('progress').value = (i + step.value) / routes.length;
        await new Promise((go) => { setTimeout(go, 0); });
        if (mine !== job) return null;
        slice = performance.now();
      }
      step = work.next();
    }
    all.push(...step.value);
  }
  job = 0;
  $('progress').hidden = true;
  return all.sort((p, q) => p.score - q.score);
}

function showResults(list, compare) {
  results = list.map((m, i) => Object.assign(m, { key: `r${i}` }));
  $('status').textContent = !list.length ? 'No workable path in that period. Try looking further ahead.' : compare ? 'Best date for each route:' : 'Best launch dates:';
  $('results').replaceChildren(...results.map((m) => {
    const via = m.route.slice(1, -1).map((p) => BODIES[p].name).join(', ');
    const b = make('button', { type: 'button' }, make('b', { textContent: compare ? (via ? `Past ${via}` : 'Straight there') : dateText(m.dates[0]) }), make('b', { textContent: `${m.total.toFixed(2)} km/s` }),
      make('small', { textContent: `${compare ? `${dateText(m.dates[0])}, ` : ''}${durationText(m.days)}, arrives ${dateText(m.dates[m.dates.length - 1])}` }));
    b.dataset.key = m.key;
    b.onclick = () => { load(m); };
    return b;
  }));
  if (results[0]) load(results[0]);
}

async function find() { const list = await run([state.stops.slice()], 5); if (list) showResults(list, false); }
async function compare() {
  const own = state.stops.slice(), ideas = routeIdeas(own[0], own[own.length - 1]);
  if (own.length > 2 && !ideas.some((r) => r.join() === own.join())) ideas.push(own);
  const list = await run(ideas, 1);
  if (list) showResults(list, true);
}

// --- Views and time ---
function setMode(mode) {
  state.mode = mode;
  $('v-system').setAttribute('aria-pressed', mode === 'system');
  $('v-cockpit').setAttribute('aria-pressed', mode === 'cockpit');
  $('facing').hidden = mode !== 'cockpit';
  $('centre').hidden = mode === 'cockpit';
  Object.assign(view.look, { dir: null, yaw: 0, pitch: 0, zoom: 1 });
}
function setFocus(id) {
  if (state.focus !== id) view.orbit.jump = 1;
  state.focus = id;
  $('centre').value = id;
  if (typeof id === 'number') view.orbit.goal = Math.min(view.orbit.goal, BODIES[id].radius * 400);
  if (id === 'sun') view.orbit.goal = Math.max(view.orbit.goal, 0.6 * AU);
}
function setPlaying(on) {
  if (on && state.flight && (state.t >= state.flight.end || state.t < state.flight.start)) state.t = state.flight.start;
  if (on && state.flight && Math.abs(state.t - state.flight.start) < 0.01) audio.burn();
  state.playing = on;
  $('play').textContent = on ? 'Pause' : 'Play';
}
function openPanel(id) {
  for (const p of ['plan', 'facts']) {
    const open = p === id && !$(p).classList.contains('open');
    $(p).classList.toggle('open', open);
    $(`t-${p}`).setAttribute('aria-expanded', open);
  }
  document.body.classList.toggle('panel', Boolean(document.querySelector('aside.open')));
  layout();
  map.draw(); chart.draw();
}

function layout() {
  view.resize();
  const wide = !small.matches, box = (id) => $(id).getBoundingClientRect(), open = document.querySelector('aside.open');
  const sheet = !wide && open, full = window.innerWidth <= 640;
  if (!$('intro').hidden) {
    // Keep the picture clear of the words
    const words = $('intro').firstElementChild.getBoundingClientRect();
    return void Object.assign(view.inset, full ? { left: 0, right: 0, top: 0, bottom: window.innerHeight - words.top } : { left: words.right, right: 0, top: 0, bottom: 0 });
  }
  Object.assign(view.inset, {
    left: wide ? box('plan').right : sheet && !full ? box(open.id).right : 0,
    right: wide ? window.innerWidth - box('facts').left : 0,
    top: wide ? 56 : window.innerHeight < 540 ? 58 : 100,
    bottom: sheet && full ? window.innerHeight - box(open.id).top : sheet ? 0 : box('bar').height,
  });
}

/** Days per second: quick between planets, slowing right down for each encounter. */
function autoRate() {
  const { start, end, mission } = state.flight, gap = Math.min(...mission.dates.map((d) => Math.abs(d - state.t)));
  // Seen from far away there is nothing to slow down for except the bend itself
  const close = state.mode === 'cockpit' || view.orbit.dist < 0.5 * AU, leaving = state.t - start < 1;
  return Math.max(close ? (leaving ? 0.03 : 0.006) : 1.5, Math.min((end - start) / 26, gap * 0.8 + 0.004));
}
function advance(dt) {
  if (!state.playing) return;
  const before = state.t, rate = state.warp === 'auto' ? (state.flight ? autoRate() : 1) : state.warp === 'real' ? 1 / DAY : Number(state.warp);
  state.t += rate * dt;
  const f = state.flight;
  if (!f) return;
  f.mission.dates.forEach((d, i) => { if (i && before < d && state.t >= d) { audio.chime(i * 2); const p = f.mission.passes[i - 1]; if ((p?.dv ?? f.mission.capture) > 0.1) audio.burn(); } });
  if (state.t >= f.end) { state.t = f.end; setPlaying(false); }
}

let slow = 0;
function readouts() {
  const f = state.flight, flying = f && state.t >= f.start && state.t <= f.end;
  const when = toDate(state.t);
  $('date').textContent = dateText(state.t) + (state.warp === 'real' || (flying && Math.min(...f.mission.dates.map((d) => Math.abs(d - state.t))) < 2) ? `, ${when.toISOString().slice(11, 16)} UTC` : '');
  if (!f) return;
  const t = clampT(f, state.t), s = f.state(t), sun = norm(s.r), earth = norm(sub(s.r, bodyState(EARTH, t).r));
  $('r-speed').textContent = `${norm(s.v).toFixed(1)} km/s`;
  $('r-sun').textContent = distanceText(sun);
  $('r-earth').textContent = distanceText(earth - BODIES[EARTH].radius);
  const delay = earth / LIGHT;
  $('r-signal').textContent = delay < 60 ? `${delay.toFixed(1)} s` : delay < 5400 ? `${Math.floor(delay / 60)} min ${Math.round(delay % 60)} s` : `${(delay / 3600).toFixed(1)} hours`;
  $('r-light').textContent = `${((AU / sun) ** 2 * 100).toFixed(sun > 3 * AU ? 1 : 0)}% of Earth's`;
  const next = nextMeeting(f, t), last = f.log.filter((e) => e.t <= state.t + 1e-6).pop(), quiet = flying && nearSun(s.r, t);
  $('event').textContent = !flying ? (state.t < f.start ? `Launch in ${durationText(f.start - state.t)}` : 'Mission complete') : quiet ? 'Behind the Sun: radio contact unreliable'
    : next.t > t && next.t - t < 30 ? `${BODIES[next.body].name} in ${durationText(next.t - t)}` : last?.text ?? '';
  $('event').className = quiet ? 'alert' : '';
  $('scrub').value = (t - f.start) / (f.end - f.start);
  [...$('log').children].forEach((li, i) => li.classList.toggle('ahead', f.log[i].t > state.t + 1e-6));
  chart.at(state.t);
}

let before = '', still = 0;
let last = performance.now(), cost = 8, tick = 0;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  advance(dt);
  if (document.body.classList.contains('intro') && !calm) view.orbit.yaw += dt * 0.04;
  // Paused and nothing moving: draw once more at full detail, then rest
  const scene = [state.t, state.mode, state.focus, state.facing, state.playing, view.orbit.yaw, view.orbit.pitch, view.orbit.dist.toPrecision(5), view.orbit.goal, view.orbit.jump, view.look.yaw, view.look.pitch, view.look.zoom, ...(view.look.dir ?? []).map((x) => x.toFixed(6)), view.cam.w, view.cam.h, ...Object.values(view.inset), state.mission?.dates].join();
  still = scene === before ? still + 1 : 0;
  before = scene;
  if (still > 2) { requestAnimationFrame(loop); return; }
  const begin = performance.now();
  view.setPixels(still === 2 ? 600000 : [90000, 45000, 20000, 9000][slow]);
  view.draw({ mode: state.mode, t: state.t, flight: state.flight, focus: state.focus, route: state.mission?.route, facing: state.facing, dt });
  // Slower devices get coarser planets instead of a stutter
  if (!still) cost += (performance.now() - begin - cost) * 0.1;
  if (++tick % 30 === 0) { slow = cost > 18 ? Math.min(3, slow + 1) : cost < 7 ? Math.max(0, slow - 1) : slow; }
  if (tick % 5 === 0 || still) readouts();
  requestAnimationFrame(loop);
}

// --- Wiring ---
const map = createWindowMap($('map'), $('map').nextElementSibling, (dates, done) => {
  const m = evaluate(state.mission.route, dates, state.mission.arrive);
  if (m) load(m, { keepMap: true, quick: !done, seek: false });
});
const chart = createSpeedChart($('speed'), $('speed').nextElementSibling, (t) => { state.t = t; });

$('famous').append(...FAMOUS.map((f) => {
  const b = make('button', { type: 'button' }, make('b', { textContent: f.name }), make('span', { textContent: f.year }), make('small', { textContent: f.route.slice(1).map((id) => BODIES[bodyIndex(id)].name).join(', ') }));
  b.dataset.key = f.id;
  b.onclick = () => { load(famousMission(f), { famous: f }); if (small.matches) openPanel(null); setPlaying(true); };
  return b;
}));
$('engine').append(...Object.entries(ENGINES).map(([id, e]) => make('option', { value: id, textContent: e.name, selected: id === 'hydrogen' })));
$('centre').append(make('option', { value: 'sun', textContent: 'Centre: Sun' }), make('option', { value: 'ship', textContent: 'Centre: ship' }), ...BODIES.map((b, i) => make('option', { value: i, textContent: `Centre: ${b.name}` })));
$('from').value = new Date().toISOString().slice(0, 10);
$('engine').onchange = renderFuel;
$('addstop').onclick = () => {
  const at = state.stops.length - 1, options = [bodyIndex('venus'), EARTH, bodyIndex('jupiter')];
  state.stops.splice(at, 0, options.find((p) => p !== state.stops[at - 1] && p !== state.stops[at]));
  renderStops();
};
$('find').onclick = find;
$('compare').onclick = compare;
$('v-system').onclick = () => setMode('system');
$('v-cockpit').onclick = () => setMode('cockpit');
$('facing').onchange = (e) => { state.facing = e.target.value; Object.assign(view.look, { yaw: 0, pitch: 0 }); };
$('centre').onchange = (e) => setFocus(/^\d+$/.test(e.target.value) ? Number(e.target.value) : e.target.value);
$('warp').onchange = (e) => { state.warp = e.target.value; };
$('play').onclick = () => setPlaying(!state.playing);
$('today').onclick = () => { setPlaying(false); setMode('system'); state.t = toT(Date.now()); };
$('scrub').oninput = (e) => { const f = state.flight; state.t = f.start + Number(e.target.value) * (f.end - f.start); };
$('sound').onclick = () => { const on = audio.toggle(); $('sound').textContent = on ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', on); };
$('help').onclick = () => $('about').showModal();
$('t-plan').onclick = () => openPanel('plan');
$('t-facts').onclick = () => openPanel('facts');
const flash = (button, text) => { const was = button.dataset.text ?? (button.dataset.text = button.textContent); button.textContent = text; setTimeout(() => { button.textContent = was; }, 1800); };
$('share').onclick = async () => {
  const link = `${location.href.split('#')[0]}#${encodeMission(state.mission)}`;
  try { await navigator.clipboard.writeText(link); flash($('share'), 'Copied'); } catch { window.prompt('Copy this link', link); }
};
$('poster').onclick = () => drawPoster(state.flight, state.name).toBlob((blob) => {
  const url = URL.createObjectURL(blob);
  make('a', { href: url, download: `${state.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  flash($('poster'), 'Saved');
});

// Turning, zooming and tapping
const fingers = new Map();
let moved = 0, pinch = 0;
const canvas = $('view');
const zoom = (k) => {
  if (state.mode === 'cockpit') view.look.zoom = Math.max(0.6, Math.min(40, view.look.zoom / k));
  else view.orbit.goal = Math.max(typeof state.focus === 'number' ? BODIES[state.focus].radius * 2.2 : state.focus === 'ship' ? 2e5 : 0.05 * AU, Math.min(160 * AU, view.orbit.goal * k));
};
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 1) moved = 0; pinch = 0; });
canvas.addEventListener('pointermove', (e) => {
  const was = fingers.get(e.pointerId);
  if (!was) return;
  const dx = e.clientX - was[0], dy = e.clientY - was[1];
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  moved += Math.abs(dx) + Math.abs(dy);
  if (fingers.size === 2) {
    const [a, b] = [...fingers.values()], gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) zoom(pinch / gap);
    pinch = gap;
  } else if (state.mode === 'cockpit') {
    view.look.yaw += dx / view.cam.focal; view.look.pitch += dy / view.cam.focal;
  } else {
    view.orbit.yaw -= dx * 0.006; view.orbit.pitch = Math.max(-1.5, Math.min(1.5, view.orbit.pitch + dy * 0.006));
  }
});
const lift = (e) => {
  if (e.type === 'pointerup' && moved < 8 && fingers.size === 1 && state.mode === 'system') {
    const box = canvas.getBoundingClientRect(), id = view.pick(e.clientX - box.left, e.clientY - box.top);
    if (id !== null) { setFocus(id); if (id === 'ship') view.orbit.goal = Math.min(view.orbit.goal, 0.4 * AU); }
  }
  fingers.delete(e.pointerId); pinch = 0;
};
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.004)); }, { passive: false });
window.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, button') || $('about').open || !$('intro').hidden) return;
  const act = { ' ': () => setPlaying(!state.playing), ArrowRight: () => { state.t += e.shiftKey ? 30 : 1; }, ArrowLeft: () => { state.t -= e.shiftKey ? 30 : 1; }, v: () => setMode(state.mode === 'system' ? 'cockpit' : 'system'), '+': () => zoom(0.8), '=': () => zoom(0.8), '-': () => zoom(1.25) }[e.key];
  if (act) { e.preventDefault(); act(); }
});
window.addEventListener('resize', () => { layout(); map.draw(); chart.draw(); });
window.addEventListener('hashchange', () => { const m = readLink(); if (m) load(m); });
document.addEventListener('visibilitychange', () => { last = performance.now(); });

function readLink() { try { return location.hash.length > 1 ? decodeMission(location.hash.slice(1)) : null; } catch { return null; } }

function leaveIntro() {
  $('intro').hidden = true;
  document.body.classList.remove('intro');
  layout(); map.draw(); chart.draw();
}
$('i-fly').onclick = () => { leaveIntro(); load(famousMission(FAMOUS[0]), { famous: FAMOUS[0] }); setPlaying(!calm); };
$('i-plan').onclick = () => { leaveIntro(); if (small.matches) openPanel('plan'); find(); };

renderStops();
setMode('system');
const linked = readLink();
if (linked) { leaveIntro(); load(linked); state.stops = linked.route.slice(); $('arrive').value = linked.arrive; renderStops(); }
else {
  document.body.classList.add('intro');
  load(famousMission(FAMOUS[0]), { famous: FAMOUS[0], quick: true, seek: false });
  state.t = toT(Date.now());
  view.orbit.goal = view.orbit.dist = 13 * AU;
  layout();
  $('i-fly').focus();
}
requestAnimationFrame(loop);

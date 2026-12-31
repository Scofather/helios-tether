import { WORLD_H, WATCH_SECONDS, LANDS, CHARMS, OMENS, MOTHS_PER_NIGHT, omenOf, dayNumber } from './data.js';
import { createNight, rollCharms, clamp } from './sim.js';
import { createPainter, buildLand, paintVista, drawWing, drawKeepsakes } from './art.js';
import { FOLK } from './folk.js';
import { createVillage, villageSpots, ELBOW_ROOM } from './village.js';
import { createAudio } from './audio.js';
import { createStick } from './stick.js';
import { loadSave, writeSave, isOpen, allSaved, recordDawn, recordLongNight, charmsOwed, mothsHome, bringHome, recordDaily, MAX_RETURNS } from './save.js';

const $ = (id) => document.getElementById(id);
const memory = { getItem: () => null, setItem() {} };
const storage = (() => {
  try {
    window.localStorage.getItem('x');
    return window.localStorage;
  } catch (_) {
    return memory; // blocked: play without saving
  }
})();
const save = loadSave(storage);
const keep = () => writeSave(save, storage);

const view = $('view');
const painter = createPainter(view);
const audio = createAudio();
audio.setOn(save.settings.sound);
const LONG_NIGHT_OPENS = 2; // lands saved before the endless night unlocks

let screen = 'title'; // 'title' | 'map' | 'play' | 'charm' | 'end' | 'rest'
let worldW = 1000;
let unit = 1; // CSS pixels per world unit
let night = null;
let hintTime = 0;
let restingFrom = 'title';
let pending = null; // what happens once the end-of-night pause is over

// ---- sizes ----
function resize() {
  const [w, h] = [window.innerWidth, window.innerHeight];
  const aspect = clamp(w / h, 1.45, 2.3);
  unit = Math.min(h / WORLD_H, w / (WORLD_H * aspect));
  worldW = Math.round(WORLD_H * aspect);
  view.style.width = `${worldW * unit}px`;
  view.style.height = `${WORLD_H * unit}px`;
  painter.resize(worldW, Math.min(1.6, unit * Math.min(2, window.devicePixelRatio || 1)));
  if (night && night.W !== worldW) night.resize(worldW);
  if (screen === 'village') placeFolk();
}

// ---- telling the player things ----
// One thing at a time. Tips wait their turn; news of a boss goes to the front and cannot be talked over.
const waiting = [];
let urgent = false;
function say(text, seconds = 6, first = false) {
  if (first) waiting.length = 0;
  else if ($('hint').textContent && (urgent || waiting.length || hintTime > 0.6)) {
    if (waiting.length < 3) waiting.push([text, seconds]);
    return;
  }
  urgent = first;
  $('hint').textContent = text;
  hintTime = seconds;
}
function stepHint(dt) {
  hintTime -= dt;
  if (hintTime > 0 || !$('hint').textContent) return;
  urgent = false;
  $('hint').textContent = '';
  if (waiting.length) say(...waiting.shift());
}
function buzz(pattern) {
  if (save.settings.buzz && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
}

function report(type, d) {
  audio.play(type, d);
  const { fx } = painter;
  if (type === 'hint') {
    if (save.hints.includes(d.key)) return;
    save.hints.push(d.key);
    keep();
    say(d.text, 8);
  } else if (type === 'burn') { fx.splash(d.x, d.y, 13); fx.shake(0.45); buzz(10); }
  else if (type === 'strike') fx.splash(d.x, d.y, 4);
  else if (type === 'bosshit') { fx.splash(d.x, d.y, 10); fx.shake(0.75); buzz(28); }
  else if (type === 'hurt') { fx.splash(night.moth.x, night.moth.y, 7); fx.shake(1); buzz(70); }
  else if (type === 'ember') fx.ring(night.lamp.x, night.lamp.y, 100);
  else if (type === 'practice') {
    audio.play(d.step > 2 ? 'watch' : 'ember');
    coach(d.step);
  } else if (type === 'flare') fx.ring(d.x, d.y, 150, '#ffb347');
  else if (type === 'breath') { fx.ring(d.x, d.y, 280, '#ffffff'); say('Second breath.', 3); }
  else if (type === 'crash') { fx.shake(1); buzz(40); }
  else if (type === 'stab') fx.shake(0.5);
  else if (type === 'ignite') { fx.shake(0.4); buzz(20); }
  else if (type === 'freed') { fx.ring(d.x, d.y, 160, '#ffffff'); welcome(d); buzz([15, 40, 15]); }
  else if (type === 'post' && d.all) { fx.ring(d.x, d.y, 180, '#ffd98c'); buzz([15, 40, 15]); }
  else if (type === 'window' && d.all) { fx.ring(d.x, d.y, 200, '#ffe48f'); buzz([15, 40, 15]); }
  else if (type === 'scorching') { say('Not beside a house! If it burns, it costs you a wing.', 3, true); buzz(30); }
  else if (type === 'landed') { fx.ring(d.x, d.y, 180, '#ffd98c'); buzz([15, 40, 15]); }
  else if (type === 'zap') fx.ring(d.x, d.y, 40, '#fff3c4');
  else if (type === 'watch') { fx.ring(night.moth.x, night.moth.y, 120, '#ffffff'); if (night.job !== 'seals') say('A watch has passed. A wing mends.', 4); remember = true; }
  else if (type === 'bubble') { fx.splash(d.x, d.y, 6); fx.shake(0.4); buzz(20); }
  else if (type === 'unsealed') { fx.ring(d.x, d.y, 200, '#ffc79a'); fx.shake(0.6); buzz([15, 40, 15]); }
  else if (type === 'fall') { fx.fall(); buzz(60); if (d.depth < 3) say(d.depth === 1 ? 'Deeper. A wing mends, but your light shrinks.' : 'Deeper still. The bottom is close.', 5, true); }
  else if (type === 'boss') say(d.text, 7, true);
  else if (type === 'bossdown') { for (const [x, y] of d.bodies) fx.splash(x, y, 7); fx.shake(1); buzz([50, 40, 90]); }
  else if (type === 'newland') { say(LANDS[d.land].name, 5); remember = true; }
  else if (type === 'charm') openCharm(d.choices, 'The night goes on. Take something with you.', (id) => { night.chooseCharm(id); returns = 0; writeNight(); show('play'); });
  else if (type === 'won') finish(true, d);
  else if (type === 'lost') finish(false, d);
}

// The first night opens with three things to try, worded for whatever is in your hands
const LESSONS = {
  touch: ['Hold a thumb down and push to fly.', 'Now tap anywhere to set the lantern down.', 'Tap again to pull it back to you.'],
  drag: ['Drag a thumb to fly.', 'Now tap anywhere to set the lantern down.', 'Tap again to pull it back to you.'],
  keys: ['Move the mouse to fly, or use WASD.', 'Click, or press Space, to set the lantern down.', 'Again, to pull it back to you.'],
};
const byTouch = () => matchMedia('(pointer: coarse)').matches;
function coach(step) {
  if (step > 2) say('Swing the lantern into what comes. Its light is all you have.', 7, true);
  else say(LESSONS[byTouch() ? (save.settings.stick ? 'touch' : 'drag') : 'keys'][step], 60, true);
}

// Home the moment they are free: nothing that happens to you afterwards can take it back
function welcome({ who }) {
  const { name } = FOLK[LANDS[night.land].id].moths[who];
  const first = bringHome(save, night.land, who);
  if (first) {
    night.rescued.push(name);
    keep();
  }
  say(first ? `${name} is free, and flies home to the village.` : `${name} had wandered off again.`, 5);
}
const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

// ---- the village ----
const village = createVillage();
let villageFrom = 'title';
function openVillage() {
  if (screen === 'title' || screen === 'map') villageFrom = screen;
  audio.play('page');
  const home = mothsHome(save);
  $('tale').textContent = home === LANDS.length * MOTHS_PER_NIGHT ? 'Everyone is home. They are whispering about something.' : home ? 'Tap a moth to hear what they remember.' : 'Nobody is home yet. Find the moths lost in the dark, and they will build here.';
  show('village');
  placeFolk();
}
function tell(name, text) {
  const b = document.createElement('b');
  b.textContent = `${name}. `;
  $('tale').replaceChildren(b, text);
}
function placeFolk() {
  const r = view.getBoundingClientRect();
  // As large as they can be without touching each other
  $('folk').style.setProperty('--size', `${Math.min(64, ELBOW_ROOM * unit)}px`);
  $('folk').replaceChildren(...villageSpots(save, worldW).map((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.left = `${r.left + o.x * unit}px`;
    b.style.top = `${r.top + o.y * unit}px`;
    b.setAttribute('aria-label', o.kind === 'moth' ? `Talk to ${o.moth.name}` : o.lantern.name);
    b.addEventListener('click', () => {
      if (o.kind === 'moth') {
        audio.play('post');
        save.met[o.land] |= 1 << o.who;
        tell(o.moth.name, o.moth.tale);
      } else {
        const take = save.lantern !== o.lantern.id;
        audio.play(take ? 'freed' : 'setdown');
        save.lantern = take ? o.lantern.id : '';
        tell(o.lantern.name, take ? `${o.lantern.tale} You carry it now. Tap again to go back to your own.` : 'Back on its pole. You carry your own lantern again.');
      }
      keep();
    });
    return b;
  }));
}

// ---- screens ----
const SCREENS = ['title', 'village', 'map', 'charm', 'end', 'rest'];
let shownAt = 0;
function show(name) {
  if (name === 'title') {
    const n = save.night;
    $('return').hidden = !n;
    if (n) $('return').textContent = n.omen ? 'Back into tonight\'s omen' : n.endless ? 'Back into the Long Night' : `Back to ${LANDS[n.land].name}`;
    $('begin').classList.toggle('main', !n);
    $('begin').textContent = n || save.wings[0] ? 'The folding screen' : 'Begin';
    const home = mothsHome(save);
    $('tovillage').hidden = !home && !save.wings[0];
    const all = LANDS.length * MOTHS_PER_NIGHT;
    $('home').hidden = !home;
    $('home').textContent = home === all ? 'Every lost moth is home.' : `${home} of ${all} lost moths are home.`;
  }
  screen = name;
  shownAt = performance.now();
  for (const id of SCREENS) $(id).hidden = id !== name;
  const playing = name === 'play';
  $('lamp').hidden = $('pause').hidden = !playing;
  if (!playing) {
    $('hint').textContent = '';
    letGo();
    keys.clear();
  }
  const first = { title: save.night ? 'return' : 'begin', map: null, end: 'again', rest: 'resume' }[name];
  if (first) $(first).focus({ preventScroll: true });
  else document.activeElement?.blur?.();
}
// Taps meant for the fight must not press what appears under the thumb
const settled = () => performance.now() - shownAt > 350;

let remember = false; // write the night down once the step that ended a watch is over
let returns = 0;
function writeNight() {
  save.night = { ...night.snapshot(), returns, day: night.day };
  keep();
}
function forgetNight() {
  save.night = null;
  keep();
}

/** Keeps the button from hiding what it sits on. */
function thinLamp() {
  const r = $('lamp').getBoundingClientRect();
  const v = view.getBoundingClientRect();
  const [x, y, reach] = [(r.left + r.width / 2 - v.left) / unit, (r.top + r.height / 2 - v.top) / unit, r.width / 2 / unit + 34];
  const under = (o) => Math.hypot(o.x - x, o.y - y) < reach;
  $('lamp').classList.toggle('thin', under(night.moth) || under(night.lamp) || night.foes.some(under) || night.embers.some(under));
}

function startNight(land, endless = false, from = null, day = 0) {
  painter.fx.clear();
  pending = null;
  waiting.length = 0;
  $('hint').textContent = '';
  urgent = false;
  const lesson = !save.hints.includes('fly');
  night = createNight({ land, endless, charms: from ? from.charms : endless ? [] : save.charms, width: worldW, seed: day ? day * 7919 + 13 : Math.floor(Math.random() * 2 ** 31), emit: report, from, practice: lesson, omen: day ? omenOf(day) : '' });
  night.day = day;
  night.rescued = []; // new to the village tonight
  returns = from ? from.returns + 1 : 0;
  remember = false;
  if (from && returns < MAX_RETURNS) writeNight();
  else forgetNight();
  mableRound('start');
  show('play');
  syncLamp();
  audio.wake();
  if (lesson) {
    save.hints.push('fly');
    keep();
    coach(0);
  } else say(day ? `${OMENS[night.omen].name}. ${OMENS[night.omen].desc}` : endless ? 'The Long Night' : LANDS[land].name, day ? 6 : 4);
}

const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function finish(won, d) {
  const n = night;
  forgetNight();
  $('lamp').hidden = $('pause').hidden = true;
  $('hint').textContent = '';
  let title = won ? 'Dawn' : 'The ink took you';
  let text = '';
  let again = won ? 'Onward' : 'Light it again';
  let after = () => (n.day ? startDaily(n.day) : startNight(n.land, n.endless));
  $('share').hidden = true;
  $('board').hidden = true;
  if (won) {
    const first = recordDawn(save, n.land, d.lives, n);
    const moths = n.freed ? `${n.freed} of ${MOTHS_PER_NIGHT} lost moths came home` : 'No lost moths came home';
    text = `${LANDS[n.land].name} is paper again. ${moths}, and ${n.scorched ? `${n.scorched} ${n.scorched === 1 ? 'thing' : 'things'} burned that should not have` : 'nothing of it burned'}.`;
    after = openMap;
    if (first && allSaved(save)) {
      title = 'Morning, everywhere';
      text = 'The ink has gone back into the well, and the whole world is paper again. Only the Long Night is left, for those who miss the dark.';
    } else if (first) {
      again = 'Choose a charm'; // openMap asks for it, whichever button gets there
    }
  } else if (n.day) {
    const best = recordDaily(save, n.day, n.score());
    title = OMENS[n.omen].name;
    text = `${n.score().toLocaleString()} points in ${clock(n.time)}.${best ? ' Your best tonight.' : ` Your best tonight is ${save.daily.best.toLocaleString()}.`}`;
    $('share').hidden = false;
    $('share').textContent = 'Copy result';
    $('share').onclick = async () => {
      const link = location.hostname.endsWith('.github.io') ? `\n${location.origin}${location.pathname}` : '';
      const day = new Date(n.day * 86400000).toISOString().slice(0, 10);
      try {
        await navigator.clipboard.writeText(`Lantern, ${day}: ${OMENS[n.omen].name}\n${n.score().toLocaleString('en-US')} points, ${clock(n.time)} in the dark${link}`);
        $('share').textContent = 'Copied';
      } catch (_) {
        $('share').textContent = 'Copying is blocked here';
      }
    };
  } else if (n.endless) {
    const best = recordLongNight(save, n.score(), n.time);
    title = best ? 'Your longest night' : 'The Long Night ends';
    text = `${n.score().toLocaleString()} points. You lasted ${clock(n.time)} and burned ${n.kills}.${best ? '' : ` Your best is ${save.best.toLocaleString()}.`}`;
  } else {
    text = n.boss ? 'You were close. It was already bleeding.' : `You lasted ${clock(n.time)} and burned ${n.kills}.`;
    if (n.boss && n.boss.hp === n.boss.max) text = LANDS[n.land].bossHint;
    if (n.rescued.length) text += ` ${listed(n.rescued)} made it home.`;
  }
  keep();
  mableRound('end', n.score());
  pending = {
    wait: won ? 3 : 1.1,
    open() {
      $('endtitle').textContent = title;
      $('endtext').textContent = text;
      $('again').textContent = again;
      $('end').classList.toggle('dawn', won);
      $('again').onclick = () => settled() && after();
      show('end');
    },
  };
}

function openCharm(choices, note, chosen) {
  $('charmnote').textContent = note;
  $('choices').replaceChildren(...choices.map((id) => {
    const b = document.createElement('button');
    b.type = 'button';
    const name = document.createElement('b');
    name.textContent = CHARMS[id].name;
    const desc = document.createElement('span');
    desc.textContent = CHARMS[id].desc;
    b.append(name, desc);
    b.addEventListener('click', () => {
      if (!settled()) return;
      audio.play('choose');
      chosen(id);
    });
    return b;
  }));
  show('charm');
}

const startDaily = (day) => startNight(day % LANDS.length, true, null, day);

function openMap() {
  if (charmsOwed(save) > 0) {
    openCharm(rollCharms(save.charms, Math.random), 'It stays with you on every night of the journey.', (id) => {
      save.charms.push(id);
      keep();
      openMap();
    });
    return;
  }
  audio.play('page');
  const next = save.wings.findIndex((w) => w === 0);
  $('panels').replaceChildren(...LANDS.map((land, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `panel${i === next ? ' next' : ''}`;
    b.disabled = !isOpen(save, i);
    const c = document.createElement('canvas');
    paintPanel(c, i, save.wings[i] > 0, isOpen(save, i));
    if (save.wings[i]) b.setAttribute('aria-label', `${land.name}: ${save.wings[i]} wings left, ${save.moths[i]} of ${MOTHS_PER_NIGHT} moths home${save.green[i] ? ', nothing burned' : ''}`);
    const label = document.createElement('span');
    const state = document.createElement('b');
    state.textContent = save.wings[i] ? `${save.wings[i]} ${save.wings[i] === 1 ? 'wing' : 'wings'} left` : i === next ? 'Tonight' : '';
    label.append(state, isOpen(save, i) ? land.name : '. . .');
    b.append(c, label);
    b.addEventListener('click', () => startNight(i));
    return b;
  }));
  $('held').textContent = save.charms.length ? `You carry ${save.charms.map((c) => CHARMS[c].name.toLowerCase()).join(', ')}. Moths show who came home; a leaf, that nothing burned.` : 'Save a land, and it comes back in colour.';
  const saved = save.wings.filter(Boolean).length;
  $('long').disabled = saved < LONG_NIGHT_OPENS;
  $('long').textContent = saved < LONG_NIGHT_OPENS ? `The Long Night opens after ${LONG_NIGHT_OPENS} dawns` : save.best ? `The Long Night. Best ${save.best.toLocaleString()}` : 'The Long Night';
  const day = dayNumber();
  const omen = OMENS[omenOf(day)];
  $('daily').hidden = saved < LONG_NIGHT_OPENS;
  $('daily').textContent = `Tonight's omen: ${omen.name}${save.daily.day === day ? `. Best ${save.daily.best.toLocaleString()}` : ''}`;
  $('daily').title = omen.desc;
  $('mapvillage').hidden = !mothsHome(save) && !save.wings[0];
  show('map');
  $('panels').children[next === -1 ? 0 : next].focus({ preventScroll: true });
}

function paintPanel(c, land, isSaved, open) {
  c.width = 260;
  c.height = 420;
  const g = c.getContext('2d');
  const k = c.height / WORLD_H;
  g.scale(k, k);
  const w = c.width / k;
  paintVista(g, buildLand(land, w, k));
  if (isSaved) {
    drawKeepsakes(g, w, save.moths[land], MOTHS_PER_NIGHT, save.green[land]);
    return;
  }
  // Not saved yet: a small hole of light in the ink, and something looking out
  const [x, y, r] = [w / 2, WORLD_H * 0.4, open ? 120 : 0];
  g.beginPath();
  g.rect(0, 0, w, WORLD_H);
  for (let i = 60; i >= 0 && r; i--) {
    const a = (i / 60) * Math.PI * 2;
    const q = r * (1 + 0.05 * Math.sin(a * 5) + 0.04 * Math.sin(a * 13 + land));
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.fillStyle = LANDS[land].night;
  g.fill('evenodd');
  g.fillStyle = '#ffe0a0';
  for (const [ex, ey] of open ? [[w * 0.2, WORLD_H * 0.13]] : [[w * 0.42, WORLD_H * 0.38]]) for (const q of [0, 20]) {
    g.beginPath();
    g.ellipse(ex + q, ey, 5, 4, 0, 0, 7);
    g.fill();
  }
}

// ---- settings ----
const TOGGLES = {
  sound: ['Sound', () => audio.setOn(save.settings.sound)],
  buzz: ['Vibration', () => buzz(20)],
  calm: ['Calmer motion', () => {}],
  day: ['Daylight: thinner dark', () => {}],
  stick: ['Steering', () => {}, ['hold and push', 'drag']],
  lefty: ['Buttons', () => applyHand(), ['on the left', 'on the right']],
};
const applyHand = () => document.body.classList.toggle('lefty', save.settings.lefty);
function openRest(from) {
  restingFrom = from;
  const inNight = from === 'play';
  $('restnote').textContent = inNight ? `${night.endless ? 'The Long Night' : LANDS[night.land].name}. Nothing moves while you rest.` : 'Make yourself comfortable.';
  $('resume').textContent = inNight ? 'Back to the night' : 'Done';
  $('leave').hidden = !inNight;
  $('toggles').replaceChildren(...Object.entries(TOGGLES).map(([key, [label, apply, words = ['on', 'off']]]) => {
    const b = document.createElement('button');
    b.type = 'button';
    const paint = () => {
      b.setAttribute('aria-pressed', save.settings[key]);
      b.textContent = `${label}: ${words[save.settings[key] ? 0 : 1]}`;
    };
    b.addEventListener('click', () => {
      save.settings[key] = !save.settings[key];
      keep();
      apply();
      paint();
    });
    paint();
    return b;
  }));
  show('rest');
}
const rest = () => screen === 'play' && !pending && openRest('play');

// ---- Mable: use the host's round calls when there is a host, a plain message otherwise ----
function mableRound(what, score = 0) {
  let round = null;
  try {
    round = window.Mable?.round || null;
    if (round && what === 'start') round.start?.();
    if (round?.end && what === 'end') {
      $('board').hidden = false;
      round.end({ score, leaderboard: $('board') });
      return;
    }
  } catch (_) {
    $('board').hidden = true;
  }
  if (what !== 'end') return;
  try {
    window.parent.postMessage({ source: 'mable-playable', type: 'round_end', score }, '*');
  } catch (_) {
    // No host listening
  }
}

// ---- hands ----
const keys = new Set();
const stick = createStick();
let last = [0, 0];
function letGo() {
  const tapped = stick.up(performance.now());
  $('stick').hidden = true;
  if (night) [night.aim.x, night.aim.y] = [night.moth.x, night.moth.y]; // hands off means hover
  return tapped;
}
function drawStick() {
  if (!save.settings.stick) return;
  $('stick').hidden = false;
  $('stick').style.left = `${stick.centre[0]}px`;
  $('stick').style.top = `${stick.centre[1]}px`;
  $('stick').firstElementChild.style.transform = `translate(${stick.knob[0]}px, ${stick.knob[1]}px)`;
}
function toggleLamp() {
  if (screen !== 'play' || pending) return;
  night.toggle();
  buzz(12);
  syncLamp();
}
function syncLamp() {
  const { down } = night;
  $('lamp').classList.toggle('ripe', night.ripe());
  if ($('lamp').classList.contains('on') === down && $('lamp').textContent) return;
  $('lamp').textContent = down ? 'Pull' : 'Set down';
  $('lamp').classList.toggle('on', down);
}
const toWorld = (e) => {
  const r = view.getBoundingClientRect();
  return [(e.clientX - r.left) / unit, (e.clientY - r.top) / unit];
};
$('stage').addEventListener('pointerdown', (e) => {
  audio.wake();
  if (screen !== 'play') return;
  if (e.pointerType === 'mouse') {
    toggleLamp();
    return;
  }
  if (stick.held) {
    toggleLamp(); // a second finger anywhere works like the button
    return;
  }
  stick.down(e.pointerId, e.clientX, e.clientY, performance.now());
  last = [e.clientX, e.clientY];
  $('stage').setPointerCapture(e.pointerId);
});
$('stage').addEventListener('pointermove', (e) => {
  if (screen !== 'play') return;
  if (e.pointerType === 'mouse') {
    [night.aim.x, night.aim.y] = toWorld(e);
    return;
  }
  if (e.pointerId !== stick.id) return;
  stick.move(e.clientX, e.clientY);
  if (save.settings.stick) {
    drawStick();
    return;
  }
  // Drag steering: the moth copies how the thumb moves
  const { moth, aim } = night;
  aim.x = clamp(aim.x + ((e.clientX - last[0]) / unit) * 1.5, moth.x - 170, moth.x + 170);
  aim.y = clamp(aim.y + ((e.clientY - last[1]) / unit) * 1.5, moth.y - 170, moth.y + 170);
  last = [e.clientX, e.clientY];
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  $('stage').addEventListener(type, (e) => {
    if (e.pointerId !== stick.id) return;
    // A quick tap with the steering thumb is the lantern too, so one thumb can play it all
    if (letGo() && type === 'pointerup') toggleLamp();
  });
}
$('stage').addEventListener('contextmenu', (e) => e.preventDefault());
$('lamp').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  toggleLamp();
});
window.addEventListener('keydown', (e) => {
  audio.wake();
  if (screen === 'play') {
    keys.add(e.code);
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Space') toggleLamp();
    else if (e.code === 'Escape' || e.code === 'KeyP') rest();
  } else if (e.code === 'Escape') {
    if (screen === 'rest') $('resume').click();
    else if (screen === 'map') show('title');
    else if (screen === 'village') $('unvillage').click();
  } else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
    const all = [...document.querySelectorAll('.screen:not([hidden]) button:not(:disabled):not([hidden])')];
    const at = all.indexOf(document.activeElement);
    all[(at + (e.code === 'ArrowRight' ? 1 : -1) + all.length) % all.length]?.focus();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

// ---- gamepad: stick flies, any face button is the lantern ----
let padHeld = {};
function readPad() {
  let pad = null;
  try {
    pad = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected);
  } catch (_) {
    // The host page may forbid it
  }
  if (!pad) return [0, 0];
  const now = { act: [0, 1, 2, 3, 5, 7].some((i) => pad.buttons[i]?.pressed), start: Boolean(pad.buttons[9]?.pressed) };
  const [x, y] = [pad.axes[0] || 0, pad.axes[1] || 0];
  now.side = Math.abs(x) > 0.6 || pad.buttons[14]?.pressed || pad.buttons[15]?.pressed;
  const fresh = (k) => now[k] && !padHeld[k];
  if (screen === 'play') {
    if (fresh('act')) toggleLamp();
    if (fresh('start')) rest();
  } else if (fresh('side')) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: x > 0 || pad.buttons[15]?.pressed ? 'ArrowRight' : 'ArrowLeft' }));
  } else if (fresh('act') || (fresh('start') && screen === 'rest')) document.activeElement?.click?.();
  padHeld = now;
  return Math.hypot(x, y) > 0.2 ? [x, y] : [0, 0];
}

// ---- buttons ----
$('begin').addEventListener('click', () => {
  audio.wake();
  // A first-time player goes straight into the first night
  if (save.wings[0] === 0 && !save.night) startNight(0);
  else openMap();
});
$('return').addEventListener('click', () => {
  audio.wake();
  const n = save.night;
  startNight(n.land, n.endless, n, n.omen ? n.day : 0);
});
$('options').addEventListener('click', () => openRest('title'));
$('tovillage').addEventListener('click', openVillage);
$('mapvillage').addEventListener('click', openVillage);
$('unvillage').addEventListener('click', () => (villageFrom === 'map' ? openMap() : show('title')));
$('back').addEventListener('click', () => show('title'));
$('daily').addEventListener('click', () => startDaily(dayNumber()));
$('long').addEventListener('click', () => startNight(0, true));
$('tomap').addEventListener('click', () => settled() && openMap());
$('pause').addEventListener('click', rest);
$('resume').addEventListener('click', () => {
  if (restingFrom === 'play') night.inv = Math.max(night.inv, 1.5); // time to find your thumbs again
  show(restingFrom);
});
$('leave').addEventListener('click', () => {
  if (night.day) recordDaily(save, night.day, night.score());
  else if (night.endless) {
    recordLongNight(save, night.score(), night.time);
    keep();
  }
  forgetNight();
  mableRound('end', night.score());
  night.mode = 'left';
  openMap();
});
$('fullscreen').addEventListener('click', async () => {
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await window.screen.orientation?.lock?.('landscape');
  } catch (_) {
    // Full screen without the rotation lock is still fine
  }
});
$('fullscreen').hidden = !document.fullscreenEnabled || !matchMedia('(pointer: coarse)').matches || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
document.addEventListener('fullscreenchange', () => {
  $('fullscreen').hidden = Boolean(document.fullscreenElement);
  if (!document.fullscreenElement) rest();
});
document.addEventListener('visibilitychange', () => document.hidden && rest());
window.addEventListener('blur', () => {
  keys.clear();
  rest();
});
window.addEventListener('resize', resize);

// ---- the scene behind the title ----
let demo = null;
function stepDemo(dt) {
  if (!demo || demo.W !== worldW) {
    const land = Math.max(0, save.wings.filter(Boolean).length - 1) % LANDS.length;
    demo = createNight({ land, width: worldW, seed: 5 });
    for (const k of ['crawler', 'crow', 'mask', 'crawler']) demo.addFoe(k);
    demo.foes.forEach((f, i) => { f.x = worldW * [0.3, 0.74, 0.6, 0.16][i]; f.y = WORLD_H * [0.62, 0.25, 0.75, 0.3][i]; });
  }
  demo.inv = 1;
  demo.lost = demo.boat = null;
  // Everyone you have brought home, flying with you
  while (demo.flock.length < mothsHome(save)) demo.flock.push({ x: demo.moth.x, y: demo.moth.y, a: 0 });
  demo.fuel = 0.75;
  demo.watchTime = 0;
  demo.aim.x = worldW * (0.5 + 0.27 * Math.cos(demo.time * 0.6));
  demo.aim.y = WORLD_H * (0.5 + 0.24 * Math.sin(demo.time * 1.03));
  demo.step(dt);
}

// ---- frame ----
function drawHud(s) {
  const g = view.getContext('2d');
  const k = view.height / WORLD_H;
  g.setTransform(k, 0, 0, k, 0, 0);
  for (let i = 0; i < s.maxLives(); i++) drawWing(g, 30 + i * 36, 34, i < s.lives);
  const w = Math.min(340, s.W * 0.36);
  const x0 = (s.W - w) / 2;
  const arc = (p) => 42 - Math.sin(p * Math.PI) * 20;
  g.strokeStyle = '#ffe9bd55';
  g.lineWidth = 2;
  g.setLineDash([2, 7]);
  g.beginPath();
  for (let i = 0; i <= 30; i++) g.lineTo(x0 + (w * i) / 30, arc(i / 30));
  g.stroke();
  g.setLineDash([]);
  // The moon is the clock: it crosses once per three watches, and turns red for a boss
  const p = s.boss ? 1 : ((s.watch % 3) * WATCH_SECONDS + s.watchTime) / (WATCH_SECONDS * 3);
  // With a job to do, it shines when it is hurrying and dulls when it is not
  const pace = s.job && !s.boss ? s.moonPace() : 0;
  if (pace > 0.8) {
    g.fillStyle = pace > 1.1 ? '#ffd98c66' : '#ffd98c33';
    g.beginPath();
    g.arc(x0 + w * p, arc(p), 18 + Math.sin(s.time * 5) * 2, 0, 7);
    g.fill();
  }
  g.fillStyle = s.boss ? '#e8433f' : pace && pace < 0.5 ? '#a89f92' : '#fff3d0';
  g.beginPath();
  g.arc(x0 + w * p, arc(p), 12, 0, 7);
  g.fill();
  if (!s.boss) {
    g.fillStyle = LANDS[s.land].night;
    g.beginPath();
    g.arc(x0 + w * p + 5 - p * 10, arc(p) - 2, 9, 0, 7);
    g.fill();
  } else {
    for (let i = 0; i < s.boss.max; i++) {
      g.fillStyle = i < s.boss.hp ? '#e8433f' : '#ffffff2b';
      g.fillRect(x0 + (i * w) / s.boss.max + 2, 60, w / s.boss.max - 4, 7);
    }
  }
  if (s.endless) {
    g.fillStyle = '#ffe9bd';
    g.font = '700 22px Palatino, Georgia, serif';
    g.textAlign = 'left';
    g.fillText(s.score().toLocaleString(), 14, 78);
  }
}

let steering = false;
let before = performance.now();
function frame(now) {
  const dt = Math.min(0.1, Math.max(0.001, (now - before) / 1000));
  before = now;
  const [px, py] = readPad();
  const live = screen === 'play';
  const s = live || screen === 'charm' || screen === 'end' || (screen === 'rest' && restingFrom === 'play') ? night : null;
  const steps = Math.max(1, Math.ceil(dt * 60 - 0.01));
  if (s && live) {
    const kx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + px + (save.settings.stick ? stick.vector[0] : 0);
    const ky = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) + py + (save.settings.stick ? stick.vector[1] : 0);
    for (let i = 0; i < steps; i++) {
      if (kx || ky) {
        [s.aim.x, s.aim.y] = [s.moth.x + kx * 130, s.moth.y + ky * 130];
        steering = true;
      } else if (steering) {
        // Let go and you stop here, rather than coasting to where you were pointing
        [s.aim.x, s.aim.y] = [s.moth.x, s.moth.y];
        steering = false;
      }
      s.step(dt / steps);
    }
    if (remember && s.mode === 'play') {
      remember = false;
      returns = 0;
      writeNight();
    }
    syncLamp();
    stepHint(dt);
    thinLamp();
  }
  if (screen === 'title' || (screen === 'rest' && restingFrom === 'title')) for (let i = 0; i < steps; i++) stepDemo(dt / steps);
  if (pending) {
    pending.wait -= dt;
    if (pending.wait <= 0) {
      const { open } = pending;
      pending = null;
      open();
    }
  }
  if (screen === 'village') village.draw(view.getContext('2d'), save, { W: worldW, scale: view.width / worldW, dt, calm: save.settings.calm });
  const drawn = s || (screen === 'map' || screen === 'village' ? null : demo);
  if (drawn) {
    if (!(screen === 'rest' && s)) painter.step(dt, drawn);
    painter.draw(drawn, { ...save.settings, lantern: save.lantern });
    if (s && live && !pending) drawHud(s);
  }
  audio.setMood({ playing: live && !pending, danger: s?.boss ? 1 : 0 });
  requestAnimationFrame(frame);
}

if ('serviceWorker' in navigator && location.protocol === 'https:' && document.querySelector('link[rel="manifest"]')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
if (matchMedia('(prefers-reduced-motion: reduce)').matches && !save.hints.length) save.settings.calm = true;

window.__LANTERN__ = { get night() { return night; }, get screen() { return screen; }, save, startNight, openMap, openVillage }; // for automated checks
applyHand();
resize();
stepDemo(1 / 60);
show('title');
requestAnimationFrame(frame);

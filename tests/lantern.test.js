import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createNight, rollCharms, createRng } from '../lantern/src/sim.js';
import { LANDS, FOES, CHARMS, WATCH_SECONDS } from '../lantern/src/data.js';
import { createBoss } from '../lantern/src/bosses.js';
import { loadSave, writeSave, defaultSave, recordDawn, recordLongNight, charmsOwed, isOpen, SAVE_KEY, MAX_RETURNS } from '../lantern/src/save.js';
import { createStick } from '../lantern/src/stick.js';
import { playNight, charmsFor } from '../scripts/simulate-lantern.js';
import { buildLantern } from '../scripts/build.js';

function night(options = {}) {
  const events = [];
  const s = createNight({ width: 1240, seed: 3, emit: (type, d) => events.push([type, d]), ...options });
  s.spawnT = 1e9; // tests place their own monsters
  s.inv = 0;
  const run = (seconds) => { for (let i = 0; i < seconds * 60; i++) s.step(1 / 60); };
  const seen = (type) => events.filter(([t]) => t === type).length;
  // Pins the moth and hangs the lantern still beside it
  const settle = (x = 620, y = 280) => {
    Object.assign(s.moth, { x, y, vx: 0, vy: 0 });
    Object.assign(s.aim, { x, y });
    Object.assign(s.lamp, { x: x - 100, y, vx: 0, vy: 0 });
  };
  settle();
  return { s, run, seen, settle, events };
}
const swing = (s, foe) => {
  Object.assign(s.lamp, { x: foe.x - 20, y: foe.y, vx: 400, vy: 0 });
  s.step(1 / 60);
};

test('only a moving lantern burns, and what it burns leaves an ember', () => {
  const { s, seen } = night();
  const still = s.addFoe('crawler', s.lamp.x, s.lamp.y);
  s.down = true;
  s.step(1 / 60);
  assert.equal(still.dead, undefined);
  s.down = false;
  swing(s, still);
  assert.equal(still.dead, true);
  assert.equal(seen('burn'), 1);
  assert.equal(s.embers.length, 1);
});

test('light fades all night, embers bring it back, and the lit circle follows it', () => {
  const { s, run } = night();
  const [fuel, radius] = [s.fuel, s.lightRadius()];
  run(5);
  assert.ok(s.fuel < fuel && s.lightRadius() < radius);
  const low = s.fuel;
  s.embers.push({ x: s.moth.x, y: s.moth.y, t: 0 });
  run(0.1);
  assert.ok(s.fuel > low + 0.1);
  s.fuel = 0;
  assert.ok(s.lightRadius() > 80, 'never total darkness');
});

test('set down, the lantern stays put and lures; pulled, it comes home through them', () => {
  const { s, run, settle } = night();
  settle(900, 280);
  s.lamp.x = 500;
  s.toggle();
  s.inv = 1e9;
  const bugs = [160, 210, 250].map((x) => s.addFoe('crawler', x, 280));
  run(5.5);
  assert.equal(s.lamp.x, 500);
  assert.ok(bugs.every((b) => Math.hypot(b.x - 500, b.y - 280) < 110), 'they gather round it, not round the moth');
  s.toggle();
  run(1);
  assert.equal(s.pull, false);
  assert.ok(Math.hypot(s.lamp.x - s.moth.x, s.lamp.y - s.moth.y) < 160);
});

test('a mask moves only unlit, and is harmless while lit', () => {
  const { s, run } = night();
  s.fuel = 1;
  s.toggle();
  const lit = s.addFoe('mask', s.lamp.x + 60, s.lamp.y);
  const dark = s.addFoe('mask', 60, 60);
  run(1);
  assert.equal(lit.x, s.lamp.x + 60);
  assert.ok(dark.x > 100);
  lit.x = s.moth.x;
  lit.y = s.moth.y;
  s.lamp.x = s.moth.x - 60;
  s.step(1 / 60);
  assert.equal(s.lives, 3);
});

test('each newcomer does its own thing', () => {
  const blot = night();
  const b = blot.s.addFoe('blot', 300, 280);
  swing(blot.s, b);
  assert.equal(blot.s.foes.filter((f) => f.k === 'blotling').length, 2);

  const drink = night();
  drink.s.addFoe('blot', 100, 100);
  drink.s.embers.push({ x: 160, y: 100, t: 0 });
  drink.run(2);
  assert.equal(drink.seen('drink'), 1);
  assert.equal(drink.s.embers.length, 0);

  const cling = night();
  cling.s.toggle();
  const c = cling.s.addFoe('snuffer', cling.s.lamp.x, cling.s.lamp.y);
  const before = cling.s.fuel;
  cling.run(2);
  assert.ok(c.latched && before - cling.s.fuel > 0.15);
  cling.s.toggle();
  cling.s.step(1 / 60);
  cling.s.step(1 / 60);
  assert.equal(c.dead, true, 'a hard pull shakes it off');

  const lure = night();
  const a = lure.s.addFoe('angler', 1100, 80);
  a.wait = 0;
  lure.run(2);
  assert.equal(a.x, 1100, 'waits');
  lure.settle(1010, 80);
  lure.s.inv = 9;
  lure.run(0.2);
  assert.equal(lure.seen('snap'), 1);
});

test('street lamps catch from the lantern and burn out', () => {
  const { s, run, seen } = night({ land: 3 });
  assert.equal(s.posts.length, 4);
  const [p] = s.posts;
  assert.equal(s.litAt(p.x, p.y), 0);
  Object.assign(s.lamp, { x: p.x, y: p.y });
  s.step(1 / 60);
  assert.equal(seen('post'), 1);
  Object.assign(s.lamp, { x: 1100, y: 500 });
  s.toggle();
  assert.equal(s.litAt(p.x, p.y), 1);
  s.inv = 1e9;
  run(13);
  assert.equal(s.litAt(p.x, p.y), 0);
});

test('three watches, then a boss, then dawn', () => {
  for (const [land, { boss }] of LANDS.entries()) {
    const { s, run, seen } = night({ land });
    s.inv = 1e9;
    run(WATCH_SECONDS * 3 + 1);
    assert.equal(s.boss?.k, boss);
    run(10); // enters and fights without breaking
    s.boss.hp = 1;
    s.bossBeaten();
    assert.equal(s.mode, 'won');
    assert.equal(seen('won'), 1);
    assert.equal(s.foes.length, 0);
  }
});

test('heron and stag can be hurt only in their openings', () => {
  const h = night({ land: 1 });
  h.s.boss = createBoss('heron', h.s);
  Object.assign(h.s.boss, { x: 900, y: 280, tx: 700, ty: 200, state: 'aim', t: 9 });
  swing(h.s, { x: 900, y: 280 });
  assert.equal(h.s.boss.hp, h.s.boss.max);
  Object.assign(h.s.boss, { state: 'stuck', t: 2 });
  swing(h.s, { x: 700, y: 200 });
  assert.equal(h.s.boss.hp, h.s.boss.max - 1);

  const g = night({ land: 2 });
  g.s.boss = createBoss('stag', g.s);
  Object.assign(g.s.boss, { x: 900, y: 280, a: 0, state: 'paw', t: 0 });
  g.s.inv = 1e9;
  g.run(1.2);
  assert.equal(g.s.boss.state, 'dazed', 'the edge stops it');
  assert.equal(g.seen('crash'), 1);
  swing(g.s, g.s.boss);
  assert.equal(g.s.boss.hp, g.s.boss.max - 1);
});

test('the Ink Moth unlights whatever its lantern covers', () => {
  const { s } = night({ land: 4 });
  const [x, y] = [s.lamp.x + 30, s.lamp.y];
  assert.equal(s.litAt(x, y), 1);
  s.boss = createBoss('inkmoth', s);
  Object.assign(s.boss.shade, { x, y });
  assert.equal(s.litAt(x, y), 0);
});

test('charms change what they say they change', () => {
  assert.equal(night({ charms: ['extraWing'] }).s.lives, 4);
  const breath = night({ charms: ['secondBreath'] });
  breath.s.lives = 1;
  breath.s.hurt('crow');
  assert.equal(breath.s.mode, 'play');
  breath.s.inv = 0;
  breath.s.hurt('crow');
  assert.equal(breath.s.mode, 'lost', 'only once');

  const fades = (charms) => { const n = night({ charms }); const f = n.s.fuel; n.run(5); return f - n.s.fuel; };
  assert.ok(fades(['slowWick']) < fades([]) * 0.8);

  const glass = night({ charms: ['hotGlass'] });
  glass.s.toggle();
  glass.s.inv = 1e9;
  const bug = glass.s.addFoe('crawler', glass.s.lamp.x + 40, glass.s.lamp.y);
  glass.run(3);
  assert.equal(bug.dead, true);

  const friend = night({ charms: ['firefly'] });
  friend.s.inv = 9;
  const near = friend.s.addFoe('crow', friend.s.moth.x + 90, friend.s.moth.y);
  friend.run(0.2);
  assert.equal(near.dead, true);

  const call = night({ charms: ['emberCall'] });
  call.s.embers.push({ x: 60, y: 60, t: 0 });
  call.run(3);
  assert.equal(call.s.embers.length, 0);
});

test('the Long Night offers charms, changes land after a boss and never dawns', () => {
  const { s, run, seen } = night({ endless: true });
  s.inv = 1e9;
  for (let watch = 0; watch < 7; watch++) {
    run(WATCH_SECONDS + 0.5);
    if (s.boss) {
      s.boss.hp = 1;
      s.bossBeaten();
    }
    assert.equal(s.mode, 'charm', `after watch ${watch + 1}`);
    assert.equal(s.chooseCharm('nonsense'), false);
    assert.equal(s.chooseCharm(s.charmChoices[0]), true);
    s.spawnT = 1e9;
  }
  assert.equal(seen('newland'), 2);
  assert.equal(s.land, 2);
  assert.equal(s.charms.length, 7);
  assert.equal(seen('won'), 0);
});

test('balance: idling loses at once, blind circling rarely wins, playing well wins some of every land', () => {
  for (const [land] of LANDS.entries()) {
    const nights = (player, n) => Array.from({ length: n }, (_, i) => playNight(player, { land, seed: i + 1, charms: charmsFor(land, i + 1) }));
    assert.ok(nights('hider', 6).every((n) => n.mode === 'lost'), 'hiding must not work');
    assert.ok(nights('still', 4).every((n) => n.mode === 'lost' && n.time < 30));
    assert.ok(nights('circler', 10).filter((n) => n.mode === 'won').length <= 2);
    assert.ok(nights('keen', 30).some((n) => n.mode === 'won'), LANDS[land].name);
  }
});

test('random play for a long while never breaks the world', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const rng = createRng(seed);
    const s = createNight({ width: [812, 1000, 1288][seed % 3], seed, endless: true });
    for (let i = 0; i < 60 * 240; i++) {
      s.lives = 3;
      if (s.mode === 'charm') s.chooseCharm(s.charmChoices[0]);
      if (rng() < 0.05) Object.assign(s.aim, { x: rng() * s.W, y: rng() * s.H });
      if (rng() < 0.02) s.toggle();
      if (s.boss && rng() < 0.01) s.boss.hp > 1 ? (s.boss.hp -= 1) : s.bossBeaten();
      s.step([1 / 60, 1 / 120, 1 / 40][i % 3]);
      const all = [s.moth, s.lamp, ...s.foes, ...s.embers, ...(s.boss && !s.boss.pts ? [s.boss] : [])];
      assert.ok(all.every((o) => Number.isFinite(o.x) && Number.isFinite(o.y)), `seed ${seed} step ${i}`);
      assert.ok(s.lamp.x >= 0 && s.lamp.x <= s.W && s.fuel >= 0 && s.fuel <= 1);
      assert.ok(s.foes.length <= 20 && s.embers.length < 60);
    }
  }
});

test('progress: lands open in order, charms are owed until taken, damage is survived', () => {
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  const save = loadSave(storage);
  assert.deepEqual([isOpen(save, 0), isOpen(save, 1)], [true, false]);
  assert.equal(recordDawn(save, 0, 2), true);
  assert.equal(recordDawn(save, 0, 1), false);
  assert.equal(save.wings[0], 2, 'keeps the better dawn');
  writeSave(save, storage);
  assert.equal(charmsOwed(loadSave(storage)), 1, 'closing the page does not lose it');
  save.charms.push('firefly');
  assert.equal(charmsOwed(save), 0);
  save.wings = [1, 1, 1, 1, 1];
  save.charms = ['firefly', 'flare', 'hotGlass', 'slowWick'];
  assert.equal(charmsOwed(save), 0, 'the last land pays with the ending');
  assert.equal(recordLongNight(save, 500, 90), true);
  assert.equal(recordLongNight(save, 400, 99), false);

  for (const bad of ['', '{', 'null', '[]', '{"wings":"x","charms":[1,"firefly","firefly","nope"],"best":-4}']) {
    map.set(SAVE_KEY, bad);
    const s = loadSave(storage);
    assert.deepEqual(s.wings, defaultSave().wings);
    assert.ok(s.best === 0 && s.charms.every((c) => CHARMS[c]));
  }
  assert.doesNotThrow(() => loadSave({ getItem() { throw new Error('blocked'); } }));
});

test('every land, monster and charm is complete', () => {
  for (const land of LANDS) {
    assert.equal(land.mix.length, 3);
    for (const [k] of land.mix.flat()) assert.ok(FOES[k], k);
    assert.ok(land.name && land.bossHint && land.bands.length === 4 && land.decor.length === 6);
  }
  const picks = rollCharms([], createRng(4));
  assert.equal(new Set(picks).size, 3);
  assert.deepEqual(rollCharms(Object.keys(CHARMS), Math.random), []);
});

test('built Lantern is one self-contained file that parses, and its offline list is complete', () => {
  const html = fs.readFileSync(buildLantern(), 'utf8');
  assert.doesNotMatch(html, /<a\s|rel="manifest"\s+href|src="src\/|href="styles/);
  assert.match(html, /id="mable-leaderboard"/);
  const js = html.match(/<script>\n([\s\S]+)\n<\/script>/)[1];
  assert.doesNotMatch(js, /^(import|export) /m);
  assert.doesNotThrow(() => new vm.Script(js));
  const files = JSON.parse(fs.readFileSync('lantern/sw.js', 'utf8').match(/const FILES = (\[[\s\S]*?\]);/)[1]);
  for (const f of files) assert.ok(fs.existsSync(`lantern/${f}`), f);
  for (const f of fs.readdirSync('lantern/src')) assert.ok(files.includes(`./src/${f}`), f);
});

test('a lantern left alone stops luring, and burns faster on the ground', () => {
  const { s, run, settle, seen } = night();
  settle(1000, 280);
  s.lamp.x = 400;
  s.toggle();
  s.inv = 1e9;
  const bug = s.addFoe('crawler', 330, 280);
  run(5.5);
  assert.ok(Math.hypot(bug.x - 400, bug.y - 280) < 110);
  run(4);
  assert.equal(seen('bored'), 1);
  assert.ok(bug.x > 520, 'it comes for you instead');

  const burn = (down) => { const n = night(); if (down) n.s.toggle(); const f = n.s.fuel; n.run(3); return f - n.s.fuel; };
  assert.ok(burn(true) > burn(false) * 1.5);
});

test('ink runs in the dark and drags in the light', () => {
  const pace = (x, y) => {
    const { s, run } = night();
    s.toggle();
    s.downTime = 99;
    s.inv = 1e9;
    const f = s.addFoe('blot', x, y);
    run(0.5);
    return Math.hypot(f.x - x, f.y - y);
  };
  const { s } = night();
  assert.ok(pace(1200, 540) > pace(s.lamp.x - 60, s.lamp.y) * 1.5);
});

test('light is worth having: pinned empty, a good player wins far less', () => {
  const wins = (empty) => Array.from({ length: 40 }, (_, i) => playNight('keen', { land: 0, seed: i + 1, pinFuel: empty ? 0 : undefined })).filter((n) => n.mode === 'won').length;
  assert.ok(wins(true) < wins(false) * 0.7);
});

test('the first night introduces a crow, then a mask, in its first watch', () => {
  const { s, run } = night();
  s.inv = 1e9;
  run(11);
  assert.equal(s.foes.length, 0);
  run(2);
  assert.deepEqual(s.foes.map((f) => f.k), ['crow']);
  run(13);
  assert.ok(s.foes.some((f) => f.k === 'mask'));
});

test('a changed screen carries everything along, and its edges move with it', () => {
  const { s, run } = night({ width: 870 });
  s.inv = 1e9;
  s.boss = createBoss('centipede', s);
  const share = s.moth.x / s.W;
  s.resize(1244);
  assert.ok(Math.abs(s.moth.x / s.W - share) < 1e-9);
  s.boss = null;
  Object.assign(s.aim, { x: 5000 });
  run(4);
  assert.ok(s.moth.x > 1200, `reached ${s.moth.x}`);
});

test('a closed page comes back at the start of its watch, a limited number of times', () => {
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  const { s, run } = night({ land: 2, charms: ['firefly', 'extraWing'] });
  s.inv = 1e9;
  run(WATCH_SECONDS + 1);
  s.lives = 2;
  const save = loadSave(storage);
  save.night = { ...s.snapshot(), returns: 0 };
  writeSave(save, storage);
  const from = loadSave(storage).night;
  const again = createNight({ width: 900, land: from.land, charms: from.charms, from });
  assert.deepEqual([again.land, again.watch, again.lives, again.charms.length, again.watchTime], [2, 1, 2, 2, 0]);
  assert.ok(again.fuel >= 0.5);

  for (const bad of [{ returns: MAX_RETURNS }, { lives: 0 }, { land: 9 }, { fuel: 'x' }, { time: -1 }]) {
    writeSave({ ...save, night: { ...save.night, ...bad } }, storage);
    assert.equal(loadSave(storage).night, null, JSON.stringify(bad));
  }
});

test('stick: holding a direction keeps flying, and turning back answers at once', () => {
  const stick = createStick();
  assert.deepEqual(stick.vector, [0, 0]);
  stick.down(1, 200, 200, 0);
  stick.move(204, 200);
  assert.deepEqual(stick.vector, [0, 0], 'a wobble is not a push');
  stick.move(260, 200);
  assert.ok(stick.vector[0] > 0.99);
  stick.move(500, 200); // the thumb strays far, and the centre follows
  stick.move(440, 200);
  assert.ok(stick.vector[0] < 0, `60px back should already reverse, got ${stick.vector[0]}`);
  stick.move(440, 100);
  assert.ok(Math.hypot(...stick.vector) <= 1.0001);
  assert.equal(stick.up(2000), false);
  assert.deepEqual(stick.vector, [0, 0]);
});

test('stick: a quick still touch is a tap, a steer or a long rest is not', () => {
  const touch = (dx, ms, back = false) => {
    const s = createStick();
    s.down(1, 100, 100, 1000);
    if (dx) s.move(100 + dx, 100);
    if (back) s.move(100, 100);
    return s.up(1000 + ms);
  };
  assert.equal(touch(0, 90), true);
  assert.equal(touch(6, 90), true);
  assert.equal(touch(40, 90), false);
  assert.equal(touch(40, 90, true), false, 'coming back to the start is still a steer');
  assert.equal(touch(0, 500), false);
});

test('practice waits for each move, harms nobody, and never traps anyone', () => {
  const { s, run, events } = night({ practice: true });
  s.spawnT = 0;
  const fuel = s.fuel;
  run(3);
  assert.equal(s.practice.step, 0);
  assert.equal(s.foes.length + s.time, 0);
  assert.equal(s.fuel, fuel);
  for (const x of [900, 300]) { s.aim.x = x; run(1.5); }
  assert.equal(s.practice.step, 1);
  s.toggle();
  assert.equal(s.practice.step, 2);
  s.toggle();
  assert.equal(s.practice, null);
  assert.deepEqual(events.filter(([t]) => t === 'practice').map(([, d]) => d.step), [1, 2, 3]);
  run(1);
  assert.ok(s.time > 0 && s.foes.length > 0);

  const idle = night({ practice: true });
  idle.run(14 * 3 + 1);
  assert.equal(idle.s.practice, null);
});

test('the lure counts down, and says when a pull is worth it', () => {
  const { s, run } = night();
  assert.deepEqual([s.lure(), s.ripe()], [0, false]);
  s.toggle();
  run(3);
  assert.ok(Math.abs(s.lure() - 0.5) < 0.05);
  s.addFoe('crawler', s.lamp.x + 60, s.lamp.y);
  assert.equal(s.ripe(), false);
  s.addFoe('crawler', s.lamp.x - 60, s.lamp.y);
  assert.equal(s.ripe(), true);
});

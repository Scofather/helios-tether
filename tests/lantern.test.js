import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createNight, rollCharms, createRng } from '../lantern/src/sim.js';
import { LANDS, FOES, CHARMS, WATCH_SECONDS, WORLD_H, OMENS, BURNS, MOTHS_PER_NIGHT, layScenery, omenOf, dayNumber } from '../lantern/src/data.js';
import { createBoss } from '../lantern/src/bosses.js';
import { loadSave, writeSave, defaultSave, recordDawn, recordLongNight, charmsOwed, isOpen, mothsHome, bringHome, recordDaily, SAVE_KEY, MAX_RETURNS } from '../lantern/src/save.js';
import { FOLK } from '../lantern/src/folk.js';
import { villageSpots, ELBOW_ROOM } from '../lantern/src/village.js';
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
  const { s, run, seen } = night({ land: 3, endless: true });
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
    if (s.job) for (let i = 0; i < 260 && !s.boss; i++) run(1); // left undone, a job makes the night long, never endless
    else run(WATCH_SECONDS * 3 + 1);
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
    assert.ok(nights('keeper', 30).some((n) => n.mode === 'won'), LANDS[land].name);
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
  const wins = (empty) => [0, 1].flatMap((land) => Array.from({ length: 50 }, (_, i) => playNight('keen', { land, seed: i + 1, charms: charmsFor(land, i + 1), pinFuel: empty ? 0 : undefined }))).filter((n) => n.mode === 'won').length;
  const [dark, normal] = [wins(true), wins(false)];
  assert.ok(dark < normal * 0.75, `${dark} against ${normal}`);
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
  for (let i = 0; i < 90 && s.watch < 1; i++) run(1); // the marsh keeps its own time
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

const leaveBeside = (n, plant) => {
  n.settle(plant.x > 620 ? 200 : 1040, 60);
  Object.assign(n.s.lamp, { x: plant.x, y: plant.y - 16, vx: 0, vy: 0 });
  n.s.toggle();
};

test('fire: a lantern left beside something dry sets it alight, a passing one does not', () => {
  const n = night();
  const grass = n.s.plants.find((p) => p.burns);
  Object.assign(n.s.lamp, { x: grass.x, y: grass.y - 16 });
  n.s.step(1 / 60);
  assert.equal(grass.heat, 0);
  leaveBeside(n, grass);
  n.run(1);
  assert.ok(grass.heat > 0.4 && grass.fire <= 0);
  n.run(1);
  assert.ok(grass.fire > 0);
  assert.equal(n.s.scorched, 1);
  assert.equal(n.s.litAt(grass.x, grass.y), 1);

  const stone = night();
  const cold = stone.s.plants.find((p) => !p.burns);
  leaveBeside(stone, cold);
  stone.run(4);
  assert.equal(cold.fire, 0);
});

test('fire burns monsters and careless moths, spreads to neighbours, and leaves ash', () => {
  const n = night();
  const near = (a, b) => a !== b && a.burns && b.burns && Math.hypot(a.x - b.x, a.y - b.y) < 115;
  const first = n.s.plants.find((p) => n.s.plants.some((o) => near(p, o)));
  const next = n.s.plants.find((o) => near(first, o));
  leaveBeside(n, first);
  n.run(2);
  n.s.toggle();
  n.settle(first.x > 620 ? 100 : 1140, 500);
  const bug = n.s.addFoe('mask', first.x, first.y - 18);
  n.run(1.5);
  assert.equal(bug.dead, true);
  n.run(2);
  assert.ok(next.fire > 0, 'it finds its neighbour');
  n.s.inv = 0;
  const lives = n.s.lives;
  Object.assign(n.s.moth, { x: next.x, y: next.y - 18 });
  Object.assign(n.s.aim, { x: next.x, y: next.y - 18 });
  n.run(0.2);
  assert.equal(n.s.lives, lives - 1);
  n.settle(first.x > 620 ? 100 : 1140, 500);
  n.s.inv = 1e9;
  n.run(20);
  assert.ok(first.ash && next.ash);
  assert.ok(n.s.plants.every((p) => p.fire <= 0), 'every fire ends');
  assert.deepEqual(n.s.snapshot().ash.length, n.s.scorched);
});

test('what is drawn and what burns are laid out alike, and stretch together', () => {
  for (const [land] of LANDS.entries()) {
    const plan = layScenery(land, 1240);
    const { s } = night({ land });
    assert.deepEqual(s.plants.map((p) => [p.i, p.y, p.burns]), plan.map((o) => [o.i, o.y, BURNS.has(o.k)]));
    assert.ok(plan.every((o) => o.u >= 0 && o.u < 1 && o.y > 0 && o.y < WORLD_H * 1.01));
    assert.ok(plan.some((o) => BURNS.has(o.k)), `${LANDS[land].name} has something to burn`);
  }
});

test('lost moths: one a watch, found by holding light on them, and they come home', () => {
  const n = night();
  assert.ok(n.s.lost);
  assert.equal(n.s.litAt(n.s.lost.x, n.s.lost.y), 0, 'hidden to begin with');
  for (let i = 1; i <= MOTHS_PER_NIGHT; i++) {
    const { x, y } = n.s.lost;
    n.settle(x + 60, y);
    Object.assign(n.s.lamp, { x: x + 30, y });
    n.s.inv = 1e9;
    n.run(1);
    assert.ok(n.s.lost?.warm > 0.4, 'takes a moment');
    n.run(1);
    assert.equal(n.s.freed, i);
    assert.equal(n.s.lost, null);
    if (i < MOTHS_PER_NIGHT) n.run(WATCH_SECONDS);
  }
  assert.equal(n.s.flock.length, 3);
  assert.equal(night({ endless: true }).s.lost, null);
});

test('omens: everyone gets the same one each day, with the same charms, and each one runs', () => {
  assert.equal(dayNumber(Date.UTC(2026, 11, 31, 23, 59)), dayNumber(Date.UTC(2026, 11, 31)));
  const week = Array.from({ length: 5 }, (_, i) => omenOf(20000 + i));
  assert.equal(new Set(week).size, 5);
  for (const omen of Object.keys(OMENS)) {
    const offers = [1, 2].map((style) => {
      const n = night({ endless: true, omen, seed: 77 });
      n.s.inv = 1e9;
      n.s.aim.x = style * 300; // different play, same offer
      n.s.spawnT = 0;
      n.run(WATCH_SECONDS + 1);
      return n.s.charmChoices;
    });
    assert.equal(offers[0].length, 3);
    assert.deepEqual(offers[0], offers[1], omen);
  }
  assert.equal(night({ endless: true, omen: 'lamplight' }).s.posts.length, 4);
});

test('keepsakes: the best of each land is remembered, and one day at a time', () => {
  const save = defaultSave();
  assert.equal(bringHome(save, 0, 0), true);
  assert.equal(bringHome(save, 0, 2), true);
  assert.equal(bringHome(save, 0, 2), false, 'already home');
  recordDawn(save, 0, 3, { scorched: 1 });
  assert.deepEqual([save.moths[0], save.green[0]], [2, false]);
  recordDawn(save, 0, 1, { scorched: 0 });
  assert.deepEqual([save.wings[0], save.moths[0], save.green[0]], [3, 2, true]);
  assert.equal(mothsHome(save), 2);
  assert.equal(recordDaily(save, 100, 50), true);
  assert.equal(recordDaily(save, 100, 40), false);
  assert.equal(recordDaily(save, 101, 10), true);
  assert.equal(save.daily.best, 10);

  // Saves from the version already live have none of this
  const map = new Map([[SAVE_KEY, JSON.stringify({ wings: [3, 1, 0, 0, 0], charms: ['flare'], best: 900, hints: ['fly'], settings: { sound: false }, night: { land: 1, endless: false, charms: ['flare'], time: 40, watch: 1, kills: 9, bosses: 0, fuel: 0.7, lives: 2, breath: false, returns: 0 } })]]);
  const old = loadSave({ getItem: (k) => map.get(k) ?? null });
  assert.deepEqual([old.wings[0], old.best, old.settings.sound, mothsHome(old), old.night.watch], [3, 900, false, 0, 1]);
  assert.doesNotThrow(() => createNight({ width: 1000, land: 1, from: old.night }).step(1 / 60));
});

test('snow: campfires drive the moon, the wind eats them, and the moon never stops', () => {
  const { s, run, events } = night({ land: 1 });
  s.inv = 1e9;
  s.spawnT = 1e9;
  assert.equal(s.posts.length, 3);
  const pace = [s.moonPace()];
  for (const p of s.posts) { p.lit = 1; pace.push(s.moonPace()); }
  assert.ok(pace[0] > 0 && pace.every((v, i) => !i || v > pace[i - 1]), String(pace));

  const [p] = s.posts;
  const burnt = (on) => { p.lit = 1; s.wind.on = on; s.wind.t = 9; run(1); return 1 - p.lit; };
  Object.assign(s.moth, { x: 600, y: 200 });
  Object.assign(s.aim, { x: 600, y: 200 });
  Object.assign(s.lamp, { x: 600, y: 250 });
  assert.ok(burnt(1) > burnt(0) * 2.5);
  p.lit = 0.001;
  run(0.2);
  assert.ok(events.some(([t]) => t === 'fireout'));
  Object.assign(s.lamp, { x: p.x, y: p.y });
  s.step(1 / 60);
  assert.ok(p.lit > 0.9);
});

test('snow: only the story night has the job, and a night picked up again starts with its fires lit', () => {
  assert.equal(night({ land: 1, endless: true }).s.posts.length, 0);
  assert.equal(night({ land: 1, endless: true }).s.moonPace(), 1);
  assert.equal(night({ land: 0 }).s.moonPace(), 1);
  const back = createNight({ land: 1, width: 1000, from: night({ land: 1 }).s.snapshot() });
  assert.ok(back.posts.every((p) => p.lit === 1));
});

test('marsh: the boat moves only by light, is dragged back in the dark, and ends the watch when it lands', () => {
  const { s, run, seen } = night({ land: 2 });
  s.inv = 1e9;
  s.spawnT = 1e9;
  const beside = (far) => {
    const y = far ? (s.boat.y > 280 ? 20 : 540) : s.boat.y;
    const x = far ? (s.boat.x > 500 ? 20 : s.W - 20) : s.boat.x;
    for (const o of [s.moth, s.aim, s.lamp]) Object.assign(o, { x, y, vx: 0, vy: 0 });
    s.fuel = 0.5;
  };
  beside(true);
  run(1);
  assert.equal(s.boat.p, 0);
  assert.equal(s.boat.v, 0);
  assert.ok(s.moonPace() > 0 && s.moonPace() < 0.5, 'the moon crawls');
  for (let i = 0; i < 5; i++) { beside(false); run(1); }
  const reached = s.boat.p;
  assert.ok(reached > 0.15, String(reached));
  assert.ok(s.moonPace() > 1);

  beside(true);
  const grip = [0, 1].map((i) => s.addFoe('crawler', s.boat.x + (i ? 30 : -30), s.boat.y));
  for (const f of grip) f.id *= 3; // the ones that go for boats
  const coast = s.boat.p;
  run(1);
  assert.ok(s.boat.p > coast, 'its lamp carries it on for a moment');
  const x = s.boat.p;
  run(4);
  assert.ok(s.boat.p < x + 0.06 && s.boat.v < 0);
  assert.equal(seen('grab'), 1);
  s.foes = [];
  s.boat.p = 0.999;
  s.boat.v = 0;
  run(0.1);
  beside(false);
  run(0.3);
  assert.equal(seen('landed'), 1);
  assert.equal(s.watch, 1);
  assert.equal(s.boat.dir, -1, 'the next one comes back the other way');
});

test('marsh: boats stay on the water at any width, and only on story nights', () => {
  for (const width of [900, 1240, 1500]) {
    const { s } = night({ land: 2, width });
    for (let p = 0; p <= 1.0001; p += 0.05) {
      const { x, y } = s.boatAt(p);
      assert.ok(x > 50 && x < width - 50 && y > 90 && y < 470, `${x} ${y}`);
    }
  }
  assert.equal(night({ land: 2, endless: true }).s.boat, null);
  assert.equal(night({ land: 1 }).s.boat, null);
});

test('marsh: one sweep of the lantern across the boat clears its riders', () => {
  const { s } = night({ land: 2 });
  s.boat.p = 0.4;
  s.step(1 / 60);
  const { x, y } = s.boat;
  Object.assign(s.moth, { x: x - 120, y });
  Object.assign(s.lamp, { x: x - 210, y });
  for (const q of [-28, 30]) s.addFoe('crawler', x + q, y + 4).id *= 3;
  for (let i = 0; i < 150; i++) {
    s.inv = 9;
    s.spawnT = 9;
    Object.assign(s.aim, { x: x + 190, y });
    s.step(1 / 60);
  }
  assert.equal(s.foes.length, 0);
});

test('city: passing lights a house, monsters put it out, and a whole street hurries the moon', () => {
  const { s, run, seen } = night({ land: 3 });
  s.inv = 1e9;
  s.spawnT = 1e9;
  assert.equal(s.houses().length, 8);
  assert.equal(s.posts.length, 0);
  const crawl = s.moonPace();
  assert.ok(crawl > 0 && crawl < 0.5);
  const [h] = s.houses();
  for (const o of [s.moth, s.aim]) Object.assign(o, { x: h.x + 20, y: h.y });
  Object.assign(s.lamp, { x: h.x + 100, y: h.y });
  run(0.1);
  assert.equal(h.on, true);
  assert.equal(s.litAt(h.x, h.y - 14), 1);

  for (const o of [s.moth, s.aim]) Object.assign(o, { x: 700, y: 280 });
  Object.assign(s.lamp, { x: 700, y: 380 });
  const f = s.addFoe('crawler', h.x + 90, h.y);
  f.id *= 3; // the ones that go for windows
  run(5);
  assert.equal(h.on, false);
  assert.equal(seen('snuffed'), 1);
  for (const o of s.houses()) o.on = true;
  assert.ok(s.moonPace() > 1.15);
  assert.equal(night({ land: 3, endless: true }).s.moonPace(), 1);
});

test('city: only a careless lantern burns a house; it costs one wing and never shines again', () => {
  const { s, run, seen } = night({ land: 3 });
  s.spawnT = 1e9;
  const [h] = s.houses();
  const grass = s.plants.find((p) => p.burns && !p.house);
  Object.assign(grass, { x: h.x + 60, y: h.y, fire: 7 });
  const lives = s.lives;
  for (const o of [s.moth, s.aim]) Object.assign(o, { x: 900, y: 280 });
  run(6);
  assert.equal(h.fire <= 0 && !h.ash, true, 'fire in the grass leaves houses alone');
  s.foes = [];
  s.spawnT = 1e9;
  Object.assign(s.lamp, { x: h.x, y: h.y - 16, vx: 0, vy: 0 });
  s.toggle();
  run(0.8);
  assert.equal(seen('scorching'), 1, 'there is time to pull it away');
  run(1.2);
  assert.equal(s.lives, lives);
  run(1);
  assert.equal(s.lives, lives - 1);
  s.toggle();
  s.spawnT = 1e9;
  run(8);
  assert.equal(h.ash, true);
  assert.equal(s.lives, lives - 1);
  for (const o of s.houses()) o.on = !o.ash;
  assert.ok(s.moonPace() < 1.05, 'burning houses is no shortcut');
  const back = createNight({ land: 3, width: 1240, from: s.snapshot() });
  assert.deepEqual(back.houses().map((o) => o.on), s.houses().map((o) => !o.ash));
});

test('well: light burns the seal, it spits, and flying in drops a level with less light', () => {
  const { s, run, seen, events } = night({ land: 4 });
  s.inv = 1e9;
  s.spawnT = 1e9;
  const top = s.plants.map((p) => p.x);
  s.fuel = 1;
  const wide = s.lightRadius();
  assert.ok(s.moonPace() < 0.5);
  const glow = (n) => { for (let i = 0; i < n * 60 && !s.seal.open; i++) {
    for (const o of [s.moth, s.aim]) Object.assign(o, { x: s.seal.x + 110, y: s.seal.y });
    Object.assign(s.lamp, { x: s.seal.x + 60, y: s.seal.y, vx: 0, vy: 0 });
    [s.fuel, s.spawnT] = [1, 9];
    s.step(1 / 60);
  } };
  glow(4);
  assert.ok(s.seal.burnt > 0.3 && s.moonPace() > 1);
  const kept = s.seal.burnt;
  for (const o of [s.moth, s.aim]) Object.assign(o, { x: 900, y: 280 });
  Object.assign(s.lamp, { x: 900, y: 360 });
  run(2);
  assert.equal(s.seal.burnt, kept, 'work done is kept');
  glow(9);
  assert.equal(s.seal.open, true);
  assert.equal(seen('bubble'), 3);

  Object.assign(s.aim, { x: s.seal.x, y: s.seal.y });
  run(0.6);
  assert.equal(s.watch, 0, 'you see it open first');
  run(0.6);
  assert.equal(s.watch, 1);
  assert.equal(s.foes.length, 0);
  assert.equal(events.filter(([t]) => t === 'fall').length, 1);
  s.fuel = 1;
  assert.ok(s.lightRadius() < wide * 0.9);
  assert.notDeepEqual(s.plants.map((p) => p.x), top);

  const back = createNight({ land: 4, width: 1240, from: s.snapshot() });
  assert.equal(back.depth(), 1);
  assert.deepEqual(back.plants.map((p) => p.y), s.plants.map((p) => p.y));
  assert.equal(night({ land: 4, endless: true }).s.seal, null);
});

test('well: the bottom gives the light back, and burned things are remembered between levels', () => {
  const { s, run } = night({ land: 4 });
  s.inv = 1e9;
  s.scorched = 2;
  s.watch = 2;
  s.fuel = 1;
  const low = s.lightRadius();
  s.watchTime = WATCH_SECONDS;
  run(0.1);
  assert.equal(s.boss.k, 'inkmoth');
  assert.equal(s.seal, null);
  assert.ok(s.lightRadius() > low * 1.2);
  assert.equal(createNight({ land: 4, width: 1240, from: { ...s.snapshot(), watch: 1 } }).scorched, 2);
});

test('balance: every job is worth doing, but skipping it is not certain defeat', () => {
  const wins = { keeper: 0, keen: 0 };
  for (const [land, { job, name }] of LANDS.entries()) {
    if (!job) continue;
    const won = (player) => Array.from({ length: 60 }, (_, i) => playNight(player, { land, seed: i + 1, charms: charmsFor(land, i + 1) })).filter((n) => n.mode === 'won').length;
    const [does, skips] = [won('keeper'), won('keen')];
    assert.ok(does > skips, `${name}: ${does} against ${skips}`);
    wins.keeper += does;
    wins.keen += skips;
  }
  assert.ok(wins.keeper > wins.keen * 1.3, JSON.stringify(wins));
  assert.ok(wins.keen > 0);
});

const stored = (data) => loadSave({ getItem: () => JSON.stringify(data) });

test('village: earlier rescues move in, and what is stored is checked', () => {
  const old = stored({ wings: [3, 0, 0, 0, 0], moths: [2, 1, 0, 0, 0] });
  assert.deepEqual([old.folk, old.moths, old.lantern], [[3, 1, 0, 0, 0], [2, 1, 0, 0, 0], '']);
  const now = stored({ moths: [9, 0, 0, 0, 0], folk: [5, 0, 0, 0, 0], met: [7, 7], lantern: 'orchard' });
  assert.deepEqual([now.folk[0], now.moths[0], now.met[0], now.met[1], now.lantern], [5, 2, 5, 0, ''], 'the lantern needs all three');
  assert.equal(stored({ folk: [7], lantern: 'orchard' }).lantern, 'orchard');
  assert.equal(stored({ folk: [7], lantern: '__proto__' }).lantern, '');
});

test('village: each moth is lost in their own watch, and is there to talk to once home', () => {
  const n = night();
  n.s.inv = 1e9;
  Object.assign(n.s.lamp, { x: n.s.lost.x, y: n.s.lost.y });
  Object.assign(n.s.moth, { x: n.s.lost.x + 40, y: n.s.lost.y });
  Object.assign(n.s.aim, { x: n.s.lost.x + 40, y: n.s.lost.y });
  n.run(2.5);
  assert.equal(n.events.find(([t]) => t === 'freed')[1].who, 0);

  const save = defaultSave();
  assert.equal(villageSpots(save, 1240).length, 0);
  bringHome(save, 0, 2);
  assert.deepEqual(villageSpots(save, 1240).map((o) => o.moth.name), [FOLK.orchard.moths[2].name]);
  for (const [land] of LANDS.entries()) for (let who = 0; who < MOTHS_PER_NIGHT; who++) bringHome(save, land, who);
  assert.equal(mothsHome(save), 15);
  for (const width of [812, 1000, 1240, 1288]) {
    const spots = villageSpots(save, width);
    assert.equal(spots.length, 20);
    for (const a of spots) {
      assert.ok(a.x > 30 && a.x < width - 30 && a.y > 80 && a.y < 440, `${width}: ${a.x} ${a.y}`);
      for (const b of spots) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > ELBOW_ROOM - 1, `${width}: ${a.moth?.name || a.lantern.name} and ${b.moth?.name || b.lantern.name}`);
    }
  }
});

test('village: fifteen different moths and five different lanterns, each with something to say', () => {
  const all = LANDS.flatMap(({ id }) => FOLK[id].moths);
  assert.equal(all.length, 15);
  assert.equal(new Set(all.map((m) => m.name)).size, 15);
  for (const m of all) assert.ok(m.tale.length > 60 && m.tale.length < 190, `${m.name}: ${m.tale.length}`);
  assert.deepEqual(LANDS.map(({ id }) => FOLK[id].lantern.id), LANDS.map(({ id }) => id));
});

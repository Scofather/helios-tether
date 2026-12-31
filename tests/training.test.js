import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { ENEMY_TYPES, FIRST_SIGHT } from '../src/enemies.js';
import { TRAINING_STEPS, getTrainingStep } from '../src/training.js';
import { SECTORS, getBrightestBackdrop } from '../src/sectors.js';
import { getTechniqueNudge } from '../src/session.js';
import { SAVE_KEY, RUN_KEY } from '../src/storage.js';

function makeMemoryStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
}

function startTraining(storage = makeMemoryStorage()) {
  const events = [];
  const game = createGame({ storage, onEvent: (type, d) => events.push([type, d]), onRoundEnd: () => events.push(['ROUND_END']) });
  game.startRun('vanguard', { training: true });
  const run = (frames, input = {}) => {
    for (let i = 0; i < frames && game.state.mode === 'playing'; i++) game.step(1 / 60, input);
  };
  return { game, state: game.state, run, events, storage };
}

test('training can be finished by doing what each step says', () => {
  const { state, run, events } = startTraining();
  const at = () => getTrainingStep(state.training)?.id;
  assert.equal(at(), 'move');
  run(60, { moveX: 1 });
  run(60, { moveX: -1 });
  assert.equal(at(), 'tether');

  for (let i = 0; i < 20 && at() === 'tether'; i++) {
    const foe = state.enemies[0];
    Object.assign(state.ship, { x: foe.x + 90, y: foe.y });
    Object.assign(state.core, { x: foe.x - 90, y: foe.y });
    run(30);
  }
  assert.equal(at(), 'dash');

  for (let i = 0; i < 2; i++) {
    run(1, { dashPressed: true, moveX: 1 });
    run(170);
  }
  assert.equal(at(), 'slam');

  run(1, { anchorPressed: true });
  const foe = state.enemies[0];
  Object.assign(state.core, { x: foe.x - 150, y: foe.y });
  Object.assign(state.ship, { x: foe.x + 150, y: foe.y });
  run(1, { anchorPressed: true });
  run(60);
  assert.equal(at(), 'vent');

  run(600, { fire: state.reactor.heat < 90 });
  for (let i = 0; i < 600 && at() === 'vent'; i++) run(1, { fire: state.reactor.heat < 70, ventPressed: state.reactor.heat >= 65 });
  assert.equal(at(), undefined);
  run(200);
  assert.equal(state.mode, 'title');
  assert.deepEqual(events.filter(([t]) => t === 'training_end'), [['training_end', { finished: true }]]);
});

test('training is safe and leaves no trace: no damage, no payout, no round, saved run untouched', () => {
  const storage = makeMemoryStorage();
  const before = createGame({ storage });
  before.startRun('scythe', { seed: 'KEEP-1' });
  before.state.pendingSpawns = [];
  while (before.state.wave === 1) before.step(1 / 60, {});
  const [save, checkpoint] = [storage.getItem(SAVE_KEY), storage.getItem(RUN_KEY)];

  const { game, state, run, events } = startTraining(storage);
  run(1, { fire: true });
  assert.equal(state.playerBolts.length, 0, 'the cannon waits for its lesson');
  state.training.step = 1;
  run(2);
  const foe = state.enemies[0];
  Object.assign(state.ship, { x: foe.x, y: foe.y });
  run(300, { fire: true });
  assert.equal(state.ship.hp, state.ship.maxHp);
  assert.equal(state.mode, 'playing');
  game.abandonRun();
  assert.equal(state.mode, 'title');
  assert.equal(storage.getItem(SAVE_KEY), save);
  assert.equal(storage.getItem(RUN_KEY), checkpoint);
  assert.equal(events.some(([t]) => ['ROUND_END', 'run_start', 'contract', 'first_sight', 'game_over'].includes(t)), false);

  assert.equal(game.resumeRun(), true, 'the interrupted run is still there');
  assert.equal(state.training, null);
  assert.equal(state.wave, 2);
});

test('slam targets survive the tether, so flying past one does not remove it', () => {
  const { state, run } = startTraining();
  state.training.step = TRAINING_STEPS.findIndex((s) => s.id === 'slam');
  run(2);
  const foe = state.enemies[0];
  state.core.mode = 'anchored';
  Object.assign(state.core, { x: foe.x - 120, y: foe.y });
  Object.assign(state.ship, { x: foe.x + 120, y: foe.y });
  run(180);
  assert.equal(foe.hp, foe.maxHp);
  run(1, { anchorPressed: true });
  run(30);
  assert.equal(getTrainingStep(state.training).id, 'vent');
});

test('an early action does not skip the step that teaches it', () => {
  const { state, run } = startTraining();
  run(1, { dashPressed: true, moveX: 1 });
  run(200, { moveX: -1 });
  assert.equal(getTrainingStep(state.training).id, 'tether');
  assert.equal(state.training.dashes, 0);
});

test('every step has both wordings, and its targets are real enemies', () => {
  for (const step of TRAINING_STEPS) {
    assert.ok(step.keys && step.touch && step.goal > 0);
    assert.ok(step.foes.every((f) => ENEMY_TYPES[f]));
  }
});

test('each enemy type introduces itself once ever', () => {
  assert.equal(new Set(Object.values(FIRST_SIGHT).map((f) => f.bit)).size, Object.keys(FIRST_SIGHT).length);
  const storage = makeMemoryStorage();
  const meet = () => {
    const seen = [];
    const game = createGame({ storage, onEvent: (t, d) => t === 'first_sight' && seen.push(d.name) });
    game.startRun('vanguard', { seed: 'SEEN' });
    game.state.pendingSpawns = ['sniper', 'sniper', 'leech', 'swarmer'].map((type) => ({ type, delay: 0, scale: 1 }));
    game.step(1 / 60, {});
    return seen;
  };
  assert.deepEqual(meet().sort(), ['Leech Weaver', 'Sniper Prism']);
  assert.deepEqual(meet(), []);
});

test('technique nudges wait for the third run and stop once all are found', () => {
  const goals = [{ technique: 'a', hint: 'A', done: true }, { technique: 'b', hint: 'B', done: false }, { name: 'contract' }];
  assert.equal(getTechniqueNudge(goals, 1), '');
  assert.equal(getTechniqueNudge(goals, 3), 'B');
  assert.equal(getTechniqueNudge(goals, 4), '');
  assert.equal(getTechniqueNudge([{ technique: 'a', done: true }], 5), '');
});

test('every enemy stands out at 3:1 or better against the brightest part of every sector', () => {
  const linear = (c) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  for (const [i, sector] of SECTORS.entries()) {
    const back = luminance(getBrightestBackdrop(sector));
    for (const e of Object.values(ENEMY_TYPES)) {
      const front = luminance([1, 3, 5].map((k) => Number.parseInt(e.color.slice(k, k + 2), 16)));
      const ratio = (front + 0.05) / (back + 0.05);
      assert.ok(ratio >= 3, `${e.type} in sector ${i + 1}: ${ratio.toFixed(2)}`);
    }
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { findLayoutProblems, findPictureProblems } from '../scripts/playtest/checks.js';
import { groupProblems, renderReport } from '../scripts/playtest/report.js';

const box = (x, y, w, h) => ({ x, y, w, h });
const button = (name, rect, more = {}) => ({ name, rect, visible: rect, coveredBy: '', ...more });
const text = (name, rect, more = {}) => ({ name, rect, visible: rect, inButton: false, box: box(0, 0, 400, 400), boxName: 'card', lines: 1, words: 3, clipped: false, ...more });
const screen = (more) => ({ buttons: [], texts: [], ...more });
const kinds = (snapshot, touch = false) => findLayoutProblems(snapshot, { touch }).map((p) => p.kind);

test('playtest: a tidy screen has no problems', () => {
  const s = screen({ buttons: [button('A', box(0, 0, 100, 44)), button('B', box(100, 0, 100, 44))], texts: [text('Hello', box(10, 10, 80, 20), { inButton: true })] });
  assert.deepEqual(kinds(s, true), []);
});

test('playtest: buttons cut off by the screen edge are reported, sub-pixel rounding is not', () => {
  assert.deepEqual(kinds(screen({ buttons: [button('Go', box(-30, 0, 100, 50), { visible: box(0, 0, 70, 50) })] })), ['off-screen']);
  assert.deepEqual(kinds(screen({ buttons: [button('Go', box(500, 0, 100, 50), { visible: null })] })), ['off-screen']);
  assert.deepEqual(kinds(screen({ buttons: [button('Go', box(-1, 0, 100, 50), { visible: box(0, 0, 99, 50) })] })), []);
});

test('playtest: overlapping and covered buttons are reported once each', () => {
  const s = screen({ buttons: [button('A', box(0, 0, 100, 50)), button('B', box(80, 0, 100, 50))] });
  assert.deepEqual(kinds(s), ['overlap']);
  assert.deepEqual(kinds(screen({ buttons: [button('A', box(0, 0, 100, 50), { coveredBy: '#toast' })] })), ['covered']);
});

test('playtest: small targets matter on touch screens only', () => {
  const s = screen({ buttons: [button('Tiny', box(0, 0, 100, 30))] });
  assert.deepEqual(kinds(s, true), ['small-target']);
  assert.deepEqual(kinds(s, false), []);
});

test('playtest: a button scrolled partly out of a list is not called small', () => {
  const s = screen({ buttons: [button('Row', box(0, 90, 100, 50), { visible: box(0, 90, 100, 10), scrolls: true })] });
  assert.deepEqual(kinds(s, true), []);
});

test('playtest: text that is clipped, spills out or is squeezed is reported', () => {
  assert.deepEqual(kinds(screen({ texts: [text('Long', box(0, 0, 80, 20), { clipped: true })] })), ['text-cut']);
  assert.deepEqual(kinds(screen({ texts: [text('Long', box(300, 0, 150, 20))] })), ['text-spill']);
  assert.deepEqual(kinds(screen({ texts: [text('One word each line', box(0, 0, 40, 120), { lines: 6, words: 7 })] })), ['text-squeezed']);
  assert.deepEqual(kinds(screen({ texts: [text('A normal paragraph', box(0, 0, 300, 120), { lines: 6, words: 50 })] })), []);
});

test('playtest: text hidden under a button is reported, a button\'s own label is not', () => {
  const buttons = [button('Set down', box(100, 0, 90, 90))];
  assert.deepEqual(kinds(screen({ buttons, texts: [text('Hold a thumb down', box(0, 20, 130, 20))] })), ['text-under']);
  assert.deepEqual(kinds(screen({ buttons, texts: [text('Set down', box(110, 20, 60, 20), { inButton: true })] })), []);
  assert.deepEqual(kinds(screen({ buttons, texts: [text('Beside it', box(0, 20, 100, 20))] })), []);
});

test('playtest: blank, frozen and still-moving-while-paused pictures are reported', () => {
  const moving = { contrast: 40, changed: 0.2, clock: 0.5 };
  const pic = (kind, phase, sample) => assert.deepEqual(findPictureProblems([{ phase, ...sample }]).map((p) => p.kind), kind);
  pic([], 'playing', moving);
  pic(['blank'], 'playing', { ...moving, contrast: 0 });
  pic(['frozen'], 'playing', { ...moving, changed: 0 });
  pic(['frozen'], 'playing', { ...moving, clock: 0 });
  pic(['not-paused'], 'paused', moving);
  pic([], 'paused', { contrast: 40, changed: 0, clock: 0 });
});

const result = (size, problems) => ({ game: 'Lantern', size, screens: [{ name: 'title', shot: 'a.png', problems }] });
const problem = { kind: 'overlap', what: '<b>"A"</b>', detail: 'by 20px' };

test('playtest: the same problem on several sizes is listed once', () => {
  const other = { ...result('laptop', []), screens: [{ name: 'map', shot: 'b.png', problems: [problem] }] };
  const groups = groupProblems([result('desktop', [problem]), result('laptop', [problem, problem]), other]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].screens, ['title', 'map']);
  assert.deepEqual(groups[0].sizes, ['desktop', 'laptop']);
});

test('playtest: the report escapes page text and says so when all is well', () => {
  const html = renderReport([result('desktop', [problem])]);
  assert.ok(html.includes('&lt;b&gt;') && !html.includes('<b>"A"'));
  assert.match(renderReport([result('desktop', [])]), /No problems found/);
});

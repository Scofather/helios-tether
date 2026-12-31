// The rules a screen is judged by. Pure functions over measurements, so they are tested without a browser.

const SLACK = 2; // px lost to rounding that nobody can see
const TEXT_SLACK = 4; // text rectangles include empty room above and below the letters
const TARGET = 44; // the size the games' own phone styles use
const px = (n) => `${Math.round(n)}px`;
const shared = (a, b) => ({
  w: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x),
  h: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y),
});

/**
 * @param {{ buttons: object[], texts: object[] }} snapshot from `measureScreen` in probe.js
 * @returns {{ kind: string, what: string, detail: string }[]}
 */
export function findLayoutProblems({ buttons, texts }, { touch = false } = {}) {
  const problems = [];
  const add = (kind, what, detail) => problems.push({ kind, what, detail });

  for (const b of buttons) {
    if (!b.visible) {
      add('off-screen', `"${b.name}"`, 'cannot be seen at all');
      continue;
    }
    const lostX = b.rect.w - b.visible.w;
    const lostY = b.scrolls ? 0 : b.rect.h - b.visible.h; // scrolling brings the rest into view
    if (Math.max(lostX, lostY) > SLACK) add('off-screen', `"${b.name}"`, `${px(Math.max(lostX, lostY))} of it is cut off`);
    if (b.coveredBy) add('covered', `"${b.name}"`, `${b.coveredBy} is on top of it`);
    if (touch && Math.min(b.rect.w, b.rect.h) < TARGET - 1) {
      add('small-target', `"${b.name}"`, `${px(b.rect.w)} by ${px(b.rect.h)}; thumbs need ${TARGET}px`);
    }
  }

  for (const [i, a] of buttons.entries()) {
    for (const b of buttons.slice(i + 1)) {
      if (!a.visible || !b.visible) continue;
      const { w, h } = shared(a.visible, b.visible);
      if (Math.min(w, h) > SLACK) add('overlap', `"${a.name}" and "${b.name}"`, `they overlap by ${px(w)} by ${px(h)}`);
    }
  }

  for (const t of texts) {
    const spill = Math.max(
      t.box.x - t.rect.x,
      t.rect.x + t.rect.w - (t.box.x + t.box.w),
      t.box.y - t.rect.y,
      t.rect.y + t.rect.h - (t.box.y + t.box.h)
    );
    if (t.clipped) add('text-cut', `"${t.name}"`, 'part of the text is hidden');
    else if (spill > TEXT_SLACK) add('text-spill', `"${t.name}"`, `runs ${px(spill)} outside ${t.boxName}`);
    else if (t.lines >= 4 && t.words / t.lines < 1.5) add('text-squeezed', `"${t.name}"`, `${t.words} words over ${t.lines} lines, in ${px(t.rect.w)}`);

    for (const b of t.inButton ? [] : buttons) {
      if (!b.visible || !t.visible) continue;
      const { w, h } = shared(t.visible, b.visible);
      if (Math.min(w, h) > TEXT_SLACK) add('text-under', `"${t.name}"`, `${px(w)} of it is behind the "${b.name}" button`);
    }
  }
  return problems;
}

/**
 * Each sample compares two moments: `contrast` of the picture, share of pixels `changed`, and how far the game's `clock` moved.
 * @param {{ phase: 'playing' | 'paused', contrast: number, changed: number, clock: number }[]} samples
 */
export function findPictureProblems(samples) {
  const problems = new Map();
  const add = (kind, detail) => problems.set(kind, { kind, what: 'The game picture', detail });
  for (const s of samples) {
    if (s.contrast < 1) add('blank', 'is one flat colour');
    else if (s.phase === 'playing' && s.changed === 0) add('frozen', 'did not change during play');
    else if (s.phase === 'playing' && s.clock <= 0) add('frozen', 'moves, but the game clock is stopped');
    if (s.phase === 'paused' && s.clock > 0) add('not-paused', 'the game kept running while paused');
  }
  return [...problems.values()];
}

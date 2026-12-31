// The sizes the games are checked at, and what a player does in each game.

export const SIZES = [
  { name: 'desktop', width: 1920, height: 1080 },
  { name: 'small laptop', width: 1280, height: 640 },
  { name: 'phone upright', width: 390, height: 763, touch: true },
  { name: 'phone sideways', width: 763, height: 360, touch: true },
];

const DIRECTIONS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]];
const KEYS = { x: { 1: 'KeyD', '-1': 'KeyA' }, y: { 1: 'KeyS', '-1': 'KeyW' } };

/** Flies one way for a second: a held key at a desk, a held thumb on a phone. */
async function fly(player, turn, thumb) {
  const [x, y] = DIRECTIONS[turn % DIRECTIONS.length];
  if (player.touch) {
    await player.dragThumb(thumb, [x * 45, y * 45], 1000);
    return;
  }
  await player.holdKeys([KEYS.x[x], KEYS.y[y]].filter(Boolean), 1000);
}

// Some screens take minutes of good play to reach. These run in the page and set up the moment just before,
// so that the game itself opens the screen. Each is repeated until it does, so it must be safe to run twice.
const skipTo = {
  bossWaveCleared() {
    const { state } = window.__HELIOS_GAME__;
    state.isBossWave = true;
    state.pendingSpawns = [];
    state.enemies = [];
  },
  lastWingLost() {
    const { night } = window.__LANTERN__;
    night.lives = 1;
    night.inv = 0;
    night.hurt('playtest');
  },
  bossBeaten() {
    const { night } = window.__LANTERN__;
    night.practice = null;
    if (night.boss) night.bossBeaten();
    else Object.assign(night, { watch: 2, watchTime: 999 }); // the last watch is over, so the boss comes
  },
};

const helios = {
  name: 'Helios Tether',
  path: '/index.html?seed=PLAYTEST',
  canvas: '#game-canvas',
  // Read in the page through the hook the game exposes for automated playtesting
  status: () => ({ mode: window.__HELIOS_GAME__.state.mode, clock: window.__HELIOS_GAME__.state.time }),
  // What can interrupt play: the screen it brings up, and the button that gets past it
  interruptions: {
    levelup: { name: 'level up', scope: '#overlay-levelup', next: '#upgrade-cards button' },
    pact: { name: 'pact', scope: '#overlay-pact', next: '#pact-cards button' },
    gameover: { name: 'run over', scope: '#overlay-gameover', next: '#btn-go-retry' },
  },
  controls: '#touch-ui, #rotate-hint, #coach, #toast',
  async act(player, turn) {
    if (!player.touch) {
      if (turn === 0) await player.key('KeyF'); // auto-fire
      await player.key(['ShiftLeft', 'KeyE', 'KeyE', 'KeyR'][turn % 4]);
    } else if (turn % 4 !== 3) await player.press(['#tb-dash', '#tb-anchor', '#tb-vent'][turn % 3], { ifStill: 'playing' });
    await fly(player, turn, [0.15, 0.7]);
  },
  async journey(player) {
    const title = '#overlay-title';
    await player.look('title', title);
    await player.press('#howto summary');
    await player.look('title (how to play toggled)', title);
    await player.press('#btn-open-workshop');
    await player.look('workshop', '#overlay-workshop');
    await player.press('#btn-close-workshop');
    await player.press('#btn-open-contracts');
    await player.look('goals', '#overlay-contracts');
    await player.press('#btn-goals-tab');
    await player.look('goals (second tab)', '#overlay-contracts');
    await player.press('#btn-close-contracts');
    await player.press('#btn-launch');
    await player.play();
    await player.pause({ button: '#tb-pause', name: 'paused', scope: '#overlay-pause', mode: 'paused' });
    await player.press('#btn-resume-run');
    await player.resumed();
    await player.skip(skipTo.bossWaveCleared, { mode: 'pact', name: 'pact', scope: '#overlay-pact' });
    await player.press('#pact-cards button');
    await player.pause({ button: '#tb-pause', name: 'paused with a pact', scope: '#overlay-pause', mode: 'paused' });
    await player.press('#btn-abort-run');
    await player.look('run over', '#overlay-gameover');
    await player.press('#btn-go-hangar');
    await player.look('title after a run', title);
  },
};

const lantern = {
  name: 'Lantern',
  path: '/lantern/index.html',
  canvas: '#view',
  status: () => {
    const { screen, night } = window.__LANTERN__;
    return { mode: screen !== 'play' ? screen : night.mode === 'play' ? 'playing' : 'ending', clock: night?.practice?.t ?? night?.time ?? 0 }; // the opening lesson keeps its own time
  },
  interruptions: {
    charm: { name: 'charm', scope: '#charm', next: '#choices button' },
    end: { name: 'night over', scope: '#end', next: '#again' },
  },
  controls: '#lamp, #pause, #hint, #turn',
  async act(player, turn) {
    if (turn % 2 === 0) await (player.touch ? player.press('#lamp', { ifStill: 'playing' }) : player.key('Space'));
    await fly(player, turn, [0.25, 0.6]);
  },
  async journey(player) {
    await player.look('title', '#title');
    await player.press('#options');
    await player.look('settings', '#rest');
    await player.press('#resume');
    await player.press('#begin');
    await player.play();
    await player.pause({ button: '#pause', name: 'resting', scope: '#rest', mode: 'rest' });
    await player.press('#resume');
    await player.resumed();
    await player.pause({ button: '#pause', mode: 'rest' });
    await player.press('#leave');
    await player.look('folding screen', '#map');
    await player.press('#back');
    await player.look('title after a night', '#title');
    await player.press('#begin');
    await player.skip(skipTo.lastWingLost, { mode: 'end', name: 'night over', scope: '#end' });
    await player.press('#again');
    // A first dawn pays a charm, and the folding screen then shows the saved land
    await player.skip(skipTo.bossBeaten, { mode: 'end', name: 'dawn', scope: '#end' });
    await player.press('#again');
    await player.look('charm', '#charm');
    await player.press('#choices button');
    await player.look('folding screen (one land saved)', '#map');
  },
};

export const GAMES = { helios, lantern };

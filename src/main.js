import { createGame, ARENA_WIDTH, ARENA_HEIGHT } from './game.js';
import { createRenderer } from './renderer.js';
import { createAudioEngine } from './audio.js';
import { CHASSIS } from './chassis.js';
import { WORKSHOP_ITEMS, getWorkshopCost } from './storage.js';
import { getDailySeedString } from './director.js';
import { getHeatZone } from './reactor.js';

// Register live Mable local-debug tuning parameters (keyed object schema per mable-debug.js)
window.__MABLE_TUNING__ = {
  schema: {
    shipSpeedMult: { label: 'Ship Speed Multiplier', min: 0.5, max: 2.0, step: 0.05 },
    cannonDamageMult: { label: 'Cannon Damage Multiplier', min: 0.5, max: 3.0, step: 0.1 },
    tetherDpsMult: { label: 'Tether DPS Multiplier', min: 0.5, max: 3.0, step: 0.1 },
    coolRateMult: { label: 'Reactor Cooling Multiplier', min: 0.5, max: 2.5, step: 0.1 },
  },
};
window.MABLE_PARAMS = window.MABLE_PARAMS || {
  shipSpeedMult: 1.0,
  cannonDamageMult: 1.0,
  tetherDpsMult: 1.0,
  coolRateMult: 1.0,
};

function notifyMableRoundEnd(score) {
  if (!Number.isFinite(score)) return;
  const message = {
    source: 'mable-playable',
    type: 'round_end',
    score: Math.max(0, Math.floor(score)),
  };
  try {
    window.parent.postMessage(message, '*');
  } catch (_) {
    // Ignore cross-origin frame errors if any
  }
}

const canvas = document.getElementById('game-canvas');
const renderer = createRenderer(canvas);

let selectedChassis = 'vanguard';
let useDailySeed = false;
let workshopOpen = false;
let lastOverlayKey = '';

const audio = createAudioEngine(false);

const game = createGame({
  onRoundEnd: notifyMableRoundEnd,
  onEvent: (type, detail) => {
    audio.handleGameEvent(type, detail);
    if (type === 'level_up' || type === 'game_over' || type === 'workshop_purchase') {
      syncOverlays(true);
    }
  },
  getTuning: () => window.MABLE_PARAMS || null,
});

// Sync persisted mute preference
audio.setMuted(Boolean(game.getSave().settings?.muted));

// --- INPUT STATE ---
const keys = new Set();
const oneShot = {
  dashPressed: false,
  anchorPressed: false,
  ventPressed: false,
  toggleAutoFire: false,
};
const pointer = {
  x: ARENA_WIDTH * 0.5,
  y: ARENA_HEIGHT * 0.35,
  down: false,
  active: false,
  lastActiveAt: 0,
};

function updatePointerCoords(clientX, clientY, markActive = true) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  pointer.x = ((clientX - rect.left) / rect.width) * ARENA_WIDTH;
  pointer.y = ((clientY - rect.top) / rect.height) * ARENA_HEIGHT;
  if (markActive) {
    pointer.active = true;
    pointer.lastActiveAt = performance.now();
  }
}

window.addEventListener('pointerdown', (e) => {
  window.focus();
  audio.unlock();
  if (e.target === canvas && e.pointerType !== 'touch' && game.state.mode === 'playing') {
    updatePointerCoords(e.clientX, e.clientY, true);
    if (e.button === 0) {
      pointer.down = true;
    } else if (e.button === 2) {
      oneShot.dashPressed = true;
    } else if (e.button === 1) {
      oneShot.anchorPressed = true;
    }
  }
});

window.addEventListener('pointermove', (e) => {
  if (game.state.mode === 'playing') {
    updatePointerCoords(e.clientX, e.clientY);
  }
});

window.addEventListener('pointerup', (e) => {
  if (e.button === 0) pointer.down = false;
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// --- TOUCH CONTROLS: left-thumb joystick, right-thumb verbs, auto-aim/auto-fire ---
const touch = { active: false, joyId: null, moveX: 0, moveY: 0 };
const joyZone = document.getElementById('joy-zone');
const joyKnob = document.getElementById('joy-knob');
function enableTouch() { touch.active = true; }
window.addEventListener('touchstart', enableTouch, { passive: true });
if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) enableTouch();
function joyVector(e) {
  const base = document.getElementById('joy-base').getBoundingClientRect();
  const cx = base.left + base.width / 2, cy = base.top + base.height / 2;
  let dx = (e.clientX - cx) / (base.width / 2), dy = (e.clientY - cy) / (base.height / 2);
  const m = Math.hypot(dx, dy);
  if (m > 1) { dx /= m; dy /= m; }
  if (Math.hypot(dx, dy) < 0.15) { dx = 0; dy = 0; }
  touch.moveX = dx; touch.moveY = dy;
  joyKnob.style.transform = `translate(calc(-50% + ${dx * 32}px), calc(-50% + ${dy * 32}px))`;
}
joyZone.addEventListener('pointerdown', (e) => { enableTouch(); audio.unlock(); touch.joyId = e.pointerId; joyZone.setPointerCapture(e.pointerId); joyVector(e); e.preventDefault(); });
joyZone.addEventListener('pointermove', (e) => { if (e.pointerId === touch.joyId) joyVector(e); });
const joyEnd = (e) => { if (e.pointerId === touch.joyId) { touch.joyId = null; touch.moveX = 0; touch.moveY = 0; joyKnob.style.transform = 'translate(-50%,-50%)'; } };
joyZone.addEventListener('pointerup', joyEnd);
joyZone.addEventListener('pointercancel', joyEnd);
for (const [id, fn] of [['tb-dash', () => { oneShot.dashPressed = true; }], ['tb-anchor', () => { oneShot.anchorPressed = true; }], ['tb-vent', () => { oneShot.ventPressed = true; }], ['tb-pause', () => { game.togglePause(); syncOverlays(true); }]]) {
  document.getElementById(id).addEventListener('pointerdown', (e) => { enableTouch(); audio.unlock(); fn(); e.preventDefault(); e.stopPropagation(); });
}

// --- STAGED FIRST-RUN COACH: one read at a time, advances when used ---
const coachEl = document.getElementById('coach');
let coachStep = 0, coachMoved = 0;
const COACH = [
  '① MOVE — WASD / left-thumb drag. Your cannon auto-aims while you learn.',
  '② THE TETHER IS THE WEAPON — drag the plasma line across enemies; the Core follows you.',
  '③ SECOND BODY — DASH whips the Core, ANCHOR plants it as a tripwire, tap again to Recall Slam.',
  '④ HEAT — firing builds it. 40–84% OVERCLOCK = stronger tether. Near 100%? VENT or lock out.',
];
function updateCoach(dt, input) {
  let done = false;
  try { done = localStorage.getItem('helios-coach-done') === '1'; } catch (_) {}
  if (done || game.state.mode !== 'playing') { coachEl.hidden = true; return; }
  coachMoved += Math.hypot(input.moveX, input.moveY) * dt;
  if (coachStep === 0 && coachMoved > 1.2) coachStep = 1;
  else if (coachStep === 1 && game.state.waveElapsed > 14) coachStep = 2;
  else if (coachStep === 2 && (input.dashPressed || input.anchorPressed)) coachStep = 3;
  else if (coachStep === 3 && game.state.reactor.heat >= 40) {
    coachStep = 4;
    try { localStorage.setItem('helios-coach-done', '1'); } catch (_) {}
  }
  coachEl.hidden = coachStep >= COACH.length;
  if (!coachEl.hidden) coachEl.textContent = COACH[coachStep];
}

window.addEventListener('blur', () => {
  keys.clear();
  pointer.down = false;
});

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
    e.preventDefault();
  }
  audio.unlock();
  keys.add(e.code);

  if (e.repeat) return;

  if (e.code === 'KeyM') {
    const nextMuted = !audio.isMuted();
    audio.setMuted(nextMuted);
    game.updateSettings({ muted: nextMuted });
    syncOverlays(true);
    return;
  }

  // Modal & state keyboard navigation
  const mode = game.state.mode;
  const activeEl = document.activeElement;
  const isFocusedOverlayButton =
    activeEl &&
    activeEl.tagName === 'BUTTON' &&
    !activeEl.disabled &&
    activeEl.closest('.overlay:not([hidden])');

  if (workshopOpen && mode === 'title') {
    if (e.code === 'Escape') {
      e.preventDefault();
      workshopOpen = false;
      syncOverlays(true);
    } else if ((e.code === 'Enter' || e.code === 'Space') && isFocusedOverlayButton) {
      e.preventDefault();
      activeEl.click();
    }
    return;
  }

  if (mode === 'title') {
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      if (isFocusedOverlayButton) {
        activeEl.click();
      } else {
        launchNewRun();
      }
    } else if (e.code === 'Digit1') {
      selectChassisCard('vanguard');
    } else if (e.code === 'Digit2') {
      selectChassisCard('scythe');
    } else if (e.code === 'Digit3') {
      selectChassisCard('bastion');
    }
    return;
  }

  if (mode === 'levelup') {
    const choices = game.state.upgradeChoices;
    if ((e.code === 'Enter' || e.code === 'Space') && isFocusedOverlayButton) {
      e.preventDefault();
      activeEl.click();
    } else if (e.code === 'Digit1' && choices[0]) {
      game.selectUpgrade(choices[0].id);
      syncOverlays(true);
    } else if (e.code === 'Digit2' && choices[1]) {
      game.selectUpgrade(choices[1].id);
      syncOverlays(true);
    } else if (e.code === 'Digit3' && choices[2]) {
      game.selectUpgrade(choices[2].id);
      syncOverlays(true);
    }
    return;
  }

  if (mode === 'gameover') {
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      if (isFocusedOverlayButton) {
        activeEl.click();
      } else {
        launchNewRun();
      }
    }
    return;
  }

  if (mode === 'paused' && (e.code === 'Enter' || e.code === 'Space') && isFocusedOverlayButton) {
    e.preventDefault();
    activeEl.click();
    return;
  }

  if (e.code === 'Escape' || e.code === 'KeyP') {
    game.togglePause();
    syncOverlays(true);
    return;
  }

  if (mode === 'playing') {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      oneShot.dashPressed = true;
    } else if (e.code === 'KeyE' || e.code === 'KeyQ') {
      oneShot.anchorPressed = true;
    } else if (e.code === 'KeyR' || e.code === 'KeyV') {
      oneShot.ventPressed = true;
    } else if (e.code === 'KeyF') {
      oneShot.toggleAutoFire = true;
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

// --- UI RENDERING & SCREEN STACK ---
const elTitle = document.getElementById('overlay-title');
const elWorkshop = document.getElementById('overlay-workshop');
const elLevelup = document.getElementById('overlay-levelup');
const elPause = document.getElementById('overlay-pause');
const elGameover = document.getElementById('overlay-gameover');

function selectChassisCard(id) {
  const save = game.getSave();
  if (!save.unlockedChassis.includes(id)) return;
  selectedChassis = id;
  renderTitlePanel();
}

function launchNewRun() {
  workshopOpen = false;
  pointer.active = false;
  pointer.down = false;
  const opts = useDailySeed ? { seed: getDailySeedString() } : {};
  game.startRun(selectedChassis, opts);
  syncOverlays(true);
}

function renderTitlePanel() {
  const save = game.getSave();
  document.getElementById('hud-best-score').textContent = save.bestScore.toLocaleString();
  document.getElementById('hud-best-wave').textContent = String(save.bestWave);
  document.getElementById('hud-solar-cores').textContent = String(save.solarCores);

  const seedBtn = document.getElementById('btn-seed-mode');
  seedBtn.textContent = useDailySeed ? `📅 ${getDailySeedString()}` : '🎲 SEED: RANDOM';

  const muteBtn = document.getElementById('btn-mute-title');
  muteBtn.textContent = audio.isMuted() ? '🔇 AUDIO: MUTED' : '🔊 AUDIO: ON';

  const container = document.getElementById('chassis-cards');
  container.innerHTML = '';

  Object.values(CHASSIS).forEach((ch, idx) => {
    const unlocked = save.unlockedChassis.includes(ch.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card-btn${selectedChassis === ch.id ? ' selected' : ''}`;
    btn.disabled = !unlocked;
    btn.innerHTML = `
      <div class="card-title">
        <span style="color:${ch.color}">[${idx + 1}] ${ch.name}</span>
        <span>${unlocked ? (selectedChassis === ch.id ? '✓ ACTIVE' : '') : '🔒 LOCKED'}</span>
      </div>
      <p class="card-desc">${ch.tagline}</p>
      <div class="card-meta">
        ${
          unlocked
            ? `HP ${ch.maxHp} • SHD ${ch.maxShield} • SPD ${ch.moveSpeed} • TETHER ${ch.tetherLength}px`
            : `Reach Wave 3 or unlock in Workshop (${ch.workshopCost} ☀)`
        }
      </div>
    `;
    btn.addEventListener('click', () => selectChassisCard(ch.id));
    container.appendChild(btn);
  });
}

function renderWorkshopPanel() {
  const save = game.getSave();
  document.getElementById('ws-cores-count').textContent = String(save.solarCores);
  const container = document.getElementById('workshop-cards');
  container.innerHTML = '';

  for (const item of Object.values(WORKSHOP_ITEMS)) {
    const cost = getWorkshopCost(save, item.key);
    const rank = item.isChassisUnlock
      ? save.unlockedChassis.includes('bastion')
        ? 1
        : 0
      : save.workshop[item.key] || 0;
    const maxRank = item.isChassisUnlock ? 1 : item.maxRank;
    const maxed = rank >= maxRank;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'card-btn';
    btn.disabled = maxed || save.solarCores < cost;
    btn.innerHTML = `
      <div class="card-title">
        <span>${item.name}</span>
        <span>Rank ${rank} / ${maxRank}</span>
      </div>
      <p class="card-desc">${item.desc}</p>
      <div class="card-meta">${maxed ? '✓ MAX CALIBRATION' : `Upgrade: ${cost} ☀ Solar Cores`}</div>
    `;
    btn.addEventListener('click', () => {
      if (game.buyWorkshop(item.key)) {
        renderWorkshopPanel();
        renderTitlePanel();
      }
    });
    container.appendChild(btn);
  }
}

function renderLevelUpPanel() {
  document.getElementById('draft-level').textContent = String(game.state.level);
  const container = document.getElementById('upgrade-cards');
  container.innerHTML = '';

  game.state.upgradeChoices.forEach((up, idx) => {
    const currentRank = game.state.acquiredUpgrades[up.id] || 0;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card-btn${up.isKeystone ? ' keystone' : ''}`;
    btn.innerHTML = `
      <div class="card-title">
        <span>${up.icon} [${idx + 1}] ${up.name}</span>
        <span>Rank ${currentRank + 1}/${up.maxRanks}</span>
      </div>
      <p class="card-desc">${up.desc}</p>
      <div class="card-meta">${up.tree.toUpperCase()} TREE${up.isKeystone ? ' • KEYSTONE' : ''}</div>
    `;
    btn.addEventListener('click', () => {
      game.selectUpgrade(up.id);
      syncOverlays(true);
    });
    container.appendChild(btn);
    if (idx === 0) setTimeout(() => btn.focus(), 0);
  });
}

function renderPausePanel() {
  const save = game.getSave();
  document.getElementById('pause-seed-line').textContent = `Wave ${game.state.wave} • Score ${game.state.score.toLocaleString()} • Seed ${game.state.seed}`;

  const entries = Object.entries(game.state.acquiredUpgrades);
  const modEl = document.getElementById('pause-modules');
  if (entries.length === 0) {
    modEl.textContent = 'Installed Modules: None yet — collect blue Flux shards to level up.';
  } else {
    modEl.textContent =
      'Installed Modules: ' +
      entries.map(([id, r]) => `${game.UPGRADES[id]?.name || id} (x${r})`).join(' • ');
  }

  document.getElementById('btn-toggle-shake').textContent = `Screen Shake: ${save.settings.reduceShake ? 'OFF' : 'ON'}`;
  document.getElementById('btn-toggle-flash').textContent = `Bright Flashes: ${save.settings.reduceFlash ? 'REDUCED' : 'ON'}`;
  document.getElementById('btn-toggle-mute').textContent = `Audio: ${audio.isMuted() ? 'MUTED' : 'ON'}`;
}

function renderGameOverPanel() {
  const sum = game.state.lastRunSummary;
  if (!sum) return;

  document.getElementById('go-cause').textContent = `Destroyed on Wave ${sum.wave} by ${sum.killedBy}`;
  document.getElementById('go-seed').textContent = sum.seed;

  const statsEl = document.getElementById('go-stats');
  statsEl.innerHTML = `
    <div class="summary-box"><div class="label">Final Score</div><div class="val" style="color:#facc15">${sum.score.toLocaleString()}</div></div>
    <div class="summary-box"><div class="label">Personal Best</div><div class="val">${sum.bestScore.toLocaleString()}</div></div>
    <div class="summary-box"><div class="label">Solar Cores Earned</div><div class="val" style="color:#fb923c">+${sum.earnedCores} ☀</div></div>
    <div class="summary-box"><div class="label">Wave Reached</div><div class="val">${sum.wave}</div></div>
    <div class="summary-box"><div class="label">Hostiles Destroyed</div><div class="val">${sum.kills}</div></div>
    <div class="summary-box"><div class="label">Tether &amp; Clean Severs</div><div class="val" style="color:#38bdf8">${sum.tetherKills} (${sum.cleanSevers} clean)</div></div>
  `;

  const banner = document.getElementById('go-unlock-banner');
  banner.textContent =
    sum.unlockedNow.length > 0
      ? `★ NEW UNLOCK: ${sum.unlockedNow.join(', ')} is now available in the Hangar!`
      : 'Tip: Anchor your Core [E] behind Aegis Lancers to sever past their frontal shields.';
}

function syncOverlays(force = false) {
  const mode = game.state.mode;
  const key = `${mode}:${workshopOpen}`;
  if (!force && key === lastOverlayKey) return;
  lastOverlayKey = key;

  if (mode !== 'title') {
    workshopOpen = false;
  }
  elTitle.hidden = !(mode === 'title' && !workshopOpen);
  elWorkshop.hidden = !(mode === 'title' && workshopOpen);
  elLevelup.hidden = mode !== 'levelup';
  elPause.hidden = mode !== 'paused';
  elGameover.hidden = mode !== 'gameover';

  if (!elTitle.hidden) {
    renderTitlePanel();
    document.getElementById('btn-launch').focus();
  } else if (!elWorkshop.hidden) {
    renderWorkshopPanel();
    document.getElementById('btn-close-workshop').focus();
  } else if (!elLevelup.hidden) {
    renderLevelUpPanel();
  } else if (!elPause.hidden) {
    renderPausePanel();
    document.getElementById('btn-resume-run').focus();
  } else if (!elGameover.hidden) {
    renderGameOverPanel();
    document.getElementById('btn-go-retry').focus();
  }
}

// Wire button listeners
document.getElementById('btn-launch').addEventListener('click', launchNewRun);
document.getElementById('btn-seed-mode').addEventListener('click', () => {
  useDailySeed = !useDailySeed;
  renderTitlePanel();
});
document.getElementById('btn-open-workshop').addEventListener('click', () => {
  if (game.state.mode !== 'title') return;
  workshopOpen = true;
  syncOverlays(true);
});
document.getElementById('btn-close-workshop').addEventListener('click', () => {
  workshopOpen = false;
  syncOverlays(true);
});
// The feedback link exists only on the public GitHub Pages site: inside an embedded host such as
// Mable an external link would strand the player on another page.
if (location.hostname.endsWith('.github.io')) {
  const link = document.createElement('a');
  link.className = 'btn';
  link.href = 'https://github.com/Scofather/helios-tether/issues/new?template=tester-suggestion.md';
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = '💬 PLAYTEST FEEDBACK';
  document.getElementById('btn-mute-title').after(link);
}
document.getElementById('btn-mute-title').addEventListener('click', () => {
  const nextMuted = !audio.isMuted();
  audio.setMuted(nextMuted);
  game.updateSettings({ muted: nextMuted });
  renderTitlePanel();
});

document.getElementById('btn-toggle-shake').addEventListener('click', () => {
  const cur = game.getSave().settings.reduceShake;
  game.updateSettings({ reduceShake: !cur });
  renderPausePanel();
});
document.getElementById('btn-toggle-flash').addEventListener('click', () => {
  const cur = game.getSave().settings.reduceFlash;
  game.updateSettings({ reduceFlash: !cur });
  renderPausePanel();
});
document.getElementById('btn-toggle-mute').addEventListener('click', () => {
  const nextMuted = !audio.isMuted();
  audio.setMuted(nextMuted);
  game.updateSettings({ muted: nextMuted });
  renderPausePanel();
});
document.getElementById('btn-resume-run').addEventListener('click', () => {
  game.togglePause();
  syncOverlays(true);
});
document.getElementById('btn-abort-run').addEventListener('click', () => {
  game.state.mode = 'title';
  syncOverlays(true);
});

document.getElementById('btn-go-retry').addEventListener('click', launchNewRun);
document.getElementById('btn-go-hangar').addEventListener('click', () => {
  game.state.mode = 'title';
  syncOverlays(true);
});

// Expose read-only inspection hook for automated playtesting
window.__HELIOS_GAME__ = game;

const loadingEl = document.getElementById('loading-screen');
if (loadingEl) {
  loadingEl.hidden = true;
}

syncOverlays(true);

// --- MAIN 60 FPS FRAME LOOP ---
let lastTime = performance.now();

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  const up = keys.has('ArrowUp') || keys.has('KeyW');
  const down = keys.has('ArrowDown') || keys.has('KeyS');

  // Decay stale pointer aim after 1.4s of idle mouse when using keyboard fire so hybrid/keyboard play auto-aims
  if (pointer.active && !pointer.down && keys.has('Space') && now - pointer.lastActiveAt > 1400) {
    pointer.active = false;
  }

  const input = {
    moveX: ((right ? 1 : 0) - (left ? 1 : 0)) + touch.moveX,
    moveY: ((down ? 1 : 0) - (up ? 1 : 0)) + touch.moveY,
    fire: pointer.down || keys.has('Space') || touch.active,
    pointerActive: pointer.active && !touch.active,
    aimX: pointer.x,
    aimY: pointer.y,
    dashPressed: oneShot.dashPressed,
    anchorPressed: oneShot.anchorPressed,
    ventPressed: oneShot.ventPressed,
    toggleAutoFire: oneShot.toggleAutoFire,
  };

  oneShot.dashPressed = false;
  oneShot.anchorPressed = false;
  oneShot.ventPressed = false;
  oneShot.toggleAutoFire = false;

  document.getElementById('touch-ui').hidden = !(touch.active && game.state.mode === 'playing');
  updateCoach(dt, input);
  game.step(dt, input);
  syncOverlays(false);

  audio.syncMusicState({
    playing: game.state.mode === 'playing',
    zone: getHeatZone(game.state.reactor),
    isBoss: game.state.isBossWave && game.state.enemies.some((e) => e.isBoss),
  });

  renderer.render(game, pointer, audio.isMuted());
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

import { createGame, ARENA_WIDTH, ARENA_HEIGHT, SUPERNOVA_HEAT } from './game.js';
import { createRenderer } from './renderer.js';
import { createAudioEngine } from './audio.js';
import { CHASSIS, getChassis } from './chassis.js';
import { SAVE_KEY, WORKSHOP_ITEMS, getWorkshopCost } from './storage.js';
import { CONTRACTS, isContractDone } from './contracts.js';
import { getDailySeedString } from './director.js';
import { TRAINING_STEPS, getTrainingStep } from './training.js';
import { PACTS, REPAIR_HULL } from './pacts.js';
import { getHeatZone } from './reactor.js';
import { readGamepad } from './gamepad.js';
import { splitFrame, parseSeedParam, formatDuration, buildShareText, getDeathTip, getTechniqueNudge } from './session.js';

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

// On Mable the host injects window.Mable, which also draws the leaderboard into the summary screen.
// Everywhere else, and if that call fails, the plain round_end message is sent instead.
function getMableRound() {
  try {
    return window.Mable?.round || null;
  } catch (_) {
    return null;
  }
}

function startMableRound() {
  try {
    getMableRound()?.start?.();
  } catch (_) {
    // The round still ends through the plain message
  }
}

function endMableRound(score) {
  const round = getMableRound();
  if (typeof round?.end !== 'function' || !Number.isFinite(score)) {
    notifyMableRoundEnd(score);
    return;
  }
  const board = document.getElementById('go-leaderboard');
  try {
    board.hidden = false;
    round.end({ score: Math.max(0, Math.floor(score)), leaderboard: board });
  } catch (_) {
    board.hidden = true;
    notifyMableRoundEnd(score);
  }
}

const canvas = document.getElementById('game-canvas');
const renderer = createRenderer(canvas);

let selectedChassis = 'vanguard';
// 'random' | 'daily' | 'challenge' (a seed that came in the link)
const challengeSeed = parseSeedParam(window.location.search);
let seedMode = challengeSeed ? 'challenge' : 'random';
let titlePanel = ''; // '' | 'workshop' | 'contracts'
let showTechniques = false; // which half of the goals page is open
let lastOverlayKey = '';
let overlayOpenedAt = 0;

// A player mashing Space or DASH when a panel appears must not pick a module or skip the summary
const OVERLAY_GUARD_MS = 400;
const overlayReady = () => performance.now() - overlayOpenedAt >= OVERLAY_GUARD_MS;

const audio = createAudioEngine(false);

// Short pulses on touch devices, only for things that happen to your own two bodies
const VIBRATION = {
  hull_hit: 60,
  shield_hit: 20,
  dash: 12,
  core_anchor: 15,
  tether_kill: 10,
  nova_vent: 45,
  overheat_lockout: [40, 40, 40],
  boss_kill: [50, 40, 90],
  game_over: [90, 50, 140],
};
const canVibrate = typeof navigator.vibrate === 'function';
function vibrate(type) {
  if (canVibrate && touch.active && VIBRATION[type] && !game.getSave().settings.hapticsOff) {
    navigator.vibrate(VIBRATION[type]);
  }
}

const game = createGame({
  onRoundEnd: endMableRound,
  onEvent: (type, detail) => {
    audio.handleGameEvent(type, detail);
    vibrate(type);
    if (type === 'run_start') startMableRound();
    if (type === 'contract') showToast(`${detail.technique ? '🔬' : '🏅'} ${detail.name}`, `${detail.technique ? 'Technique discovered' : 'Contract complete'}: +${detail.cores} ☀`);
    if (type === 'first_sight') showToast(detail.name, detail.tip);
    if (type === 'training_end') {
      if (detail.finished) {
        finishCoach();
        showToast('🎓 TRAINING COMPLETE', 'You know every move. The rest is practice.');
      }
      syncOverlays(true);
    }
    if (type === 'wave_clear' && detail.wave === 9) showToast('☀ SECTOR SECURED', 'Every boss has fallen. How deep can you go?');
    if (type === 'level_up' || type === 'pact_offer' || type === 'game_over' || type === 'workshop_purchase') {
      syncOverlays(true);
    }
  },
  getTuning: () => window.MABLE_PARAMS || null,
});

// Sync persisted audio preferences
audio.setMuted(Boolean(game.getSave().settings?.muted));
audio.setMusicOff(Boolean(game.getSave().settings?.musicOff));

// First visit: start from the system's reduced-motion preference; the pause menu can change it later
try {
  const firstVisit = window.localStorage.getItem(SAVE_KEY) === null;
  if (firstVisit && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    game.updateSettings({ reduceShake: true, reduceFlash: true });
  }
} catch (_) {
  // Storage blocked: keep the defaults
}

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
  if (e.pointerType === 'touch') return;
  touch.active = false; // a real mouse takes over from touch controls on hybrid laptops
  if (game.state.mode === 'playing') {
    updatePointerCoords(e.clientX, e.clientY);
  }
});

window.addEventListener('pointerup', (e) => {
  if (e.button === 0) pointer.down = false;
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// --- TOUCH CONTROLS: left-thumb joystick, right-thumb verbs, auto-aim/auto-fire ---
const touch = { active: false, joyId: null, moveX: 0, moveY: 0, overcharge: false };
const touchUi = document.getElementById('touch-ui');
const joyZone = document.getElementById('joy-zone');
const joyBase = document.getElementById('joy-base');
const joyKnob = document.getElementById('joy-knob');

function enableTouch() {
  touch.active = true;
}
window.addEventListener('touchstart', enableTouch, { passive: true });
if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) enableTouch();

function moveJoystick(e) {
  const base = joyBase.getBoundingClientRect();
  let dx = (e.clientX - base.left) / (base.width / 2) - 1;
  let dy = (e.clientY - base.top) / (base.height / 2) - 1;
  const len = Math.hypot(dx, dy);
  if (len > 1) {
    dx /= len;
    dy /= len;
  }
  const live = len >= 0.15;
  touch.moveX = live ? dx : 0;
  touch.moveY = live ? dy : 0;
  joyKnob.style.transform = `translate(calc(-50% + ${dx * 32}px), calc(-50% + ${dy * 32}px))`;
}

function releaseJoystick() {
  touch.joyId = null;
  touch.moveX = 0;
  touch.moveY = 0;
  joyKnob.style.transform = 'translate(-50%, -50%)';
  joyBase.style.left = '';
  joyBase.style.top = '';
  joyBase.style.bottom = '';
}

joyZone.addEventListener('pointerdown', (e) => {
  if (touch.joyId !== null) return;
  enableTouch();
  audio.unlock();
  touch.joyId = e.pointerId;
  joyZone.setPointerCapture(e.pointerId);
  // The stick centres under the thumb wherever it lands
  const zone = joyZone.getBoundingClientRect();
  joyBase.style.left = `${e.clientX - zone.left - joyBase.offsetWidth / 2}px`;
  joyBase.style.top = `${e.clientY - zone.top - joyBase.offsetHeight / 2}px`;
  joyBase.style.bottom = 'auto';
  moveJoystick(e);
  e.preventDefault();
});
joyZone.addEventListener('pointermove', (e) => {
  if (e.pointerId === touch.joyId) moveJoystick(e);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  joyZone.addEventListener(type, (e) => {
    if (e.pointerId === touch.joyId) releaseJoystick();
  });
}

const touchButtons = {
  dash: document.getElementById('tb-dash'),
  anchor: document.getElementById('tb-anchor'),
  vent: document.getElementById('tb-vent'),
  pause: document.getElementById('tb-pause'),
};
const touchActions = {
  dash: () => { oneShot.dashPressed = true; },
  anchor: () => { oneShot.anchorPressed = true; },
  vent: () => { touch.overcharge = true; },
  pause: () => togglePause(),
};
for (const [name, button] of Object.entries(touchButtons)) {
  button.addEventListener('pointerdown', (e) => {
    enableTouch();
    audio.unlock();
    touchActions[name]();
    e.preventDefault();
    e.stopPropagation();
  });
}

// VENT goes off on release. Holding it keeps the cannon firing past the auto-fire limit, toward a Supernova.
for (const type of ['pointerup', 'pointercancel']) {
  window.addEventListener(type, () => {
    if (!touch.overcharge) return;
    touch.overcharge = false;
    if (type === 'pointerup') oneShot.ventPressed = true;
  });
}

// The buttons carry the cooldown/ready state that the desktop HUD shows in its bottom bar
function syncTouchUi() {
  const { state } = game;
  const visible = touch.active && state.mode === 'playing';
  if (touchUi.hidden === visible) {
    touchUi.hidden = !visible;
    if (!visible) {
      // otherwise the ship drifts, or keeps firing, after a level-up steals the thumbs
      releaseJoystick();
      touch.overcharge = false;
    }
  }
  if (!visible) return;
  const ready = {
    dash: state.ship.dashCooldownTimer <= 0,
    anchor: state.core.mode !== 'recalling',
    vent: !state.reactor.overheated && state.reactor.heat >= state.reactor.minVentHeat,
  };
  for (const [name, isReady] of Object.entries(ready)) touchButtons[name].classList.toggle('ready', isReady);
  const ventLabel = ready.vent && state.reactor.heat >= SUPERNOVA_HEAT ? 'NOVA!' : touch.overcharge ? 'HOLD' : 'VENT';
  if (touchButtons.vent.textContent !== ventLabel) touchButtons.vent.textContent = ventLabel;
  const label = state.core.mode === 'orbit' ? 'ANCHOR' : 'RECALL';
  if (touchButtons.anchor.textContent !== label) touchButtons.anchor.textContent = label;
}

// --- TOASTS: short news that must not interrupt a fight, one at a time ---
const toastEl = document.getElementById('toast');
const toastQueue = [];
let toastTimer = 0;
function showToast(title, detail) {
  toastQueue.push([title, detail]);
  if (!toastTimer) nextToast();
}
function nextToast() {
  const next = toastQueue.shift();
  toastEl.hidden = !next;
  if (!next) {
    toastTimer = 0;
    return;
  }
  toastEl.firstElementChild.textContent = next[0];
  toastEl.lastElementChild.textContent = next[1];
  toastTimer = setTimeout(nextToast, 3400);
}

// --- STAGED FIRST-RUN COACH: one read at a time, advances when used ---
const COACH_KEY = 'helios-coach-done';
const coachEl = document.getElementById('coach');
const COACH = [
  {
    keys: '① MOVE with WASD. Your cannon aims itself until you move the mouse.',
    touch: '① MOVE: drag your left thumb. The cannon aims and fires itself.',
  },
  {
    keys: '② THE TETHER IS THE WEAPON. Drag the plasma line across enemies.',
    touch: '② THE TETHER IS THE WEAPON. Drag the line across enemies.',
  },
  {
    keys: '③ SHIFT dashes and whips the Core. E plants it as a tripwire; E again slams it back.',
    touch: '③ DASH whips the Core. ANCHOR plants it; tap again to slam it back.',
  },
  {
    keys: '④ HEAT: firing builds it. 40–84% is Overclock. Near 100%, press R to vent or you lock up.',
    touch: '④ HEAT: yellow is Overclock. When VENT lights up, use it to blast and shield.',
  },
];
let coachStep = 0;
let coachMoved = 0;
let coachStepTime = 0;
try {
  if (window.localStorage.getItem(COACH_KEY) === '1') coachStep = COACH.length;
} catch (_) {
  // Storage blocked: teach every visit
}

function finishCoach() {
  coachStep = COACH.length;
  try {
    window.localStorage.setItem(COACH_KEY, '1');
  } catch (_) {
    // Storage blocked: teach again next visit
  }
}

function showTrainingText() {
  const { training } = game.state;
  const step = getTrainingStep(training);
  coachEl.hidden = game.state.mode !== 'playing';
  const count = step && step.goal > 1 && step.goal < 10 ? ` (${Math.min(step.goal, step.progress(training))}/${step.goal})` : '';
  const text = step
    ? `${training.step + 1}/${TRAINING_STEPS.length}  ${step[touch.active ? 'touch' : 'keys']}${count}`
    : '✓ That is everything. Good hunting.';
  if (coachEl.textContent !== text) coachEl.textContent = text;
}

function updateCoach(dt, input) {
  if (game.state.training) {
    showTrainingText();
    return;
  }
  const show = coachStep < COACH.length && game.state.mode === 'playing';
  if (coachEl.hidden === show) coachEl.hidden = !show;
  if (!show) return;

  coachStepTime += dt;
  coachMoved += Math.hypot(input.moveX, input.moveY) * dt;
  const done = [
    coachMoved > 1.2,
    coachStepTime > 7,
    input.dashPressed || input.anchorPressed,
    coachStepTime > 6 && game.state.reactor.heat >= 40,
  ][coachStep];
  if (done) {
    coachStep += 1;
    coachStepTime = 0;
    if (coachStep === COACH.length) {
      finishCoach();
      return;
    }
  }
  const text = COACH[coachStep][touch.active ? 'touch' : 'keys'];
  if (coachEl.textContent !== text) coachEl.textContent = text;
}

function togglePause() {
  game.togglePause();
  syncOverlays(true);
}

// Looking away must not cost a run
function pauseIfPlaying() {
  if (game.state.mode === 'playing') togglePause();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseIfPlaying();
});

window.addEventListener('blur', () => {
  keys.clear();
  pointer.down = false;
  pauseIfPlaying();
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
  const isFocusedOverlayButton = isOverlayControl(activeEl);

  if (mode !== 'playing' && /^Arrow/.test(e.code)) {
    moveOverlayFocus(e.code === 'ArrowRight' || e.code === 'ArrowDown' ? 1 : -1);
    return;
  }

  if (titlePanel && mode === 'title') {
    if (e.code === 'Escape') {
      e.preventDefault();
      openTitlePanel('');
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
    } else if (e.code === 'Digit4') {
      selectChassisCard('meridian');
    }
    return;
  }

  if (mode === 'levelup') {
    const picked = game.state.upgradeChoices[['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
    if ((e.code === 'Enter' || e.code === 'Space') && isFocusedOverlayButton) {
      e.preventDefault();
      activeEl.click();
    } else if (picked) {
      pickUpgrade(picked.id);
    } else if (e.code === 'KeyR') {
      rerollDraft();
    }
    return;
  }

  if (mode === 'pact') {
    const at = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    const card = document.getElementById('pact-cards').children[at];
    if ((e.code === 'Enter' || e.code === 'Space') && isFocusedOverlayButton) {
      e.preventDefault();
      activeEl.click();
    } else if (card) {
      card.click();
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
    togglePause();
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
const elContracts = document.getElementById('overlay-contracts');
const elLevelup = document.getElementById('overlay-levelup');
const elPact = document.getElementById('overlay-pact');
const elPause = document.getElementById('overlay-pause');
const elGameover = document.getElementById('overlay-gameover');

function selectChassisCard(id) {
  const save = game.getSave();
  if (!save.unlockedChassis.includes(id)) return;
  selectedChassis = id;
  renderTitlePanel();
}

function isOverlayControl(el) {
  return Boolean(el && el.matches('button:not(:disabled), summary') && el.closest('.overlay:not([hidden])'));
}

function moveOverlayFocus(direction) {
  const controls = [...document.querySelectorAll('.overlay:not([hidden]) :is(button:not(:disabled), summary)')];
  if (controls.length === 0) return;
  const at = controls.indexOf(document.activeElement);
  const next = at === -1 ? 0 : (at + direction + controls.length) % controls.length;
  controls[next].focus();
}

function openTitlePanel(name) {
  if (game.state.mode !== 'title') return;
  titlePanel = name;
  syncOverlays(true);
}

function rerollDraft() {
  if (!overlayReady() || !game.rerollDraft()) return;
  overlayOpenedAt = performance.now(); // new cards get the same grace period
  renderLevelUpPanel();
}

function pickUpgrade(id) {
  if (!overlayReady()) return;
  game.selectUpgrade(id);
  syncOverlays(true);
}

function getSelectedSeed() {
  if (seedMode === 'daily') return getDailySeedString();
  return seedMode === 'challenge' ? challengeSeed : '';
}

function launchNewRun() {
  startRunWithSeed(getSelectedSeed());
}

function continueRun() {
  pointer.active = false;
  pointer.down = false;
  if (game.resumeRun()) {
    selectedChassis = game.state.chassisId;
    syncOverlays(true);
  }
}

function launchTraining() {
  if (game.state.mode !== 'title') return;
  titlePanel = '';
  pointer.active = false;
  pointer.down = false;
  game.startRun(selectedChassis, { training: true });
  syncOverlays(true);
}

function startRunWithSeed(seed) {
  if (game.state.mode === 'gameover' && !overlayReady()) return;
  titlePanel = '';
  pointer.active = false;
  pointer.down = false;
  game.startRun(selectedChassis, seed ? { seed } : {});
  syncOverlays(true);
}

function renderTitlePanel() {
  const save = game.getSave();
  document.getElementById('hud-best-score').textContent = save.bestScore.toLocaleString();
  document.getElementById('hud-best-wave').textContent = String(save.bestWave);
  document.getElementById('hud-solar-cores').textContent = String(save.solarCores);

  const seedBtn = document.getElementById('btn-seed-mode');
  const daily = getDailySeedString();
  const dailyBest = save.dailySeed === daily ? ` • BEST ${save.dailyBest.toLocaleString()}` : '';
  seedBtn.textContent = {
    random: '🎲 SEED: RANDOM',
    daily: `📅 ${daily}${dailyBest}`,
    challenge: `⚔ CHALLENGE: ${challengeSeed}`,
  }[seedMode];

  const muteBtn = document.getElementById('btn-mute-title');
  muteBtn.textContent = audio.isMuted() ? '🔇 AUDIO: MUTED' : '🔊 AUDIO: ON';

  const resumable = game.getResumable();
  const continueBtn = document.getElementById('btn-continue');
  continueBtn.hidden = !resumable;
  if (resumable) continueBtn.textContent = `▶ CONTINUE WAVE ${resumable.wave}`;
  document.getElementById('btn-launch').classList.toggle('btn-primary', !resumable);
  // Offered up front until it has been useful; after that it lives under How to Play
  document.getElementById('btn-training').hidden = save.runs >= 3 || Boolean(resumable);

  const container = document.getElementById('chassis-cards');
  const hadFocus = container.contains(document.activeElement);
  container.innerHTML = '';

  Object.values(CHASSIS).forEach((ch, idx) => {
    const unlocked = save.unlockedChassis.includes(ch.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card-btn${selectedChassis === ch.id ? ' selected' : ''}`;
    btn.disabled = !unlocked;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(selectedChassis === ch.id));
    btn.innerHTML = `
      <div class="card-title">
        <span style="color:${ch.color}">[${idx + 1}] ${ch.name}</span>
        <span>${unlocked ? (selectedChassis === ch.id ? '✓' : '') : '🔒'}</span>
      </div>
      <p class="card-desc">${ch.tagline}</p>
      <div class="card-meta">
        ${
          unlocked
            ? `HP ${ch.maxHp} • SHD ${ch.maxShield} • SPD ${ch.moveSpeed} • TETHER ${ch.tetherLength}px`
            : `Reach Wave ${ch.unlockWave} or unlock in Workshop (${ch.workshopCost} ☀)`
        }
      </div>
    `;
    btn.addEventListener('click', () => selectChassisCard(ch.id));
    container.appendChild(btn);
    if (hadFocus && selectedChassis === ch.id) btn.focus({ preventScroll: true });
  });
}

function renderWorkshopPanel() {
  const save = game.getSave();
  document.getElementById('ws-cores-count').textContent = String(save.solarCores);
  const container = document.getElementById('workshop-cards');
  const focusedKey = container.contains(document.activeElement) ? document.activeElement.dataset.key : '';
  container.innerHTML = '';

  for (const item of Object.values(WORKSHOP_ITEMS)) {
    const cost = getWorkshopCost(save, item.key);
    const rank = item.isChassisUnlock
      ? save.unlockedChassis.includes(item.key)
        ? 1
        : 0
      : save.workshop[item.key] || 0;
    const maxRank = item.isChassisUnlock ? 1 : item.maxRank;
    const maxed = rank >= maxRank;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'card-btn';
    btn.dataset.key = item.key;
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
    if (focusedKey === item.key && !btn.disabled) btn.focus({ preventScroll: true });
  }
  if (focusedKey && !isOverlayControl(document.activeElement)) {
    document.getElementById('btn-close-workshop').focus({ preventScroll: true });
  }
}

function renderContractsPanel() {
  const save = game.getSave();
  const goals = CONTRACTS.filter((c) => Boolean(c.technique) === showTechniques);
  const done = goals.filter((c) => isContractDone(save.contracts, c)).length;
  document.getElementById('contracts-count').textContent = `${done} / ${goals.length}`;
  document.getElementById('contracts-heading').textContent = showTechniques ? 'TECHNIQUES' : 'CONTRACTS';
  document.getElementById('contracts-subtitle').textContent = showTechniques
    ? 'Your ship, Core and enemies affect each other in ways nobody tells you. Each discovery pays once.'
    : 'One-time goals. Each pays Solar Cores the moment you meet it.';
  document.getElementById('btn-goals-tab').textContent = showTechniques ? '🏅 CONTRACTS' : '🔬 TECHNIQUES';
  document.getElementById('career-line').textContent =
    `Career: ${save.runs.toLocaleString()} runs • best wave ${save.bestWave} • ${save.tetherKills.toLocaleString()} tether kills`;
  const container = document.getElementById('contract-cards');
  container.innerHTML = '';
  for (const contract of goals) {
    const complete = isContractDone(save.contracts, contract);
    const secret = contract.technique && !complete;
    const card = document.createElement('div');
    card.className = `contract${complete ? ' done' : ''}`;
    card.innerHTML = `
      <div class="card-title"><span>${secret ? '? ? ?' : contract.name}</span><span class="contract-pay">${complete ? '✓ PAID' : `+${contract.cores} ☀`}</span></div>
      <p class="card-desc">${secret ? contract.hint : contract.desc}</p>
    `;
    container.appendChild(card);
  }
}

function renderLevelUpPanel() {
  const rerollBtn = document.getElementById('btn-reroll');
  rerollBtn.disabled = game.state.rerolls <= 0;
  rerollBtn.firstChild.textContent = `🎲 REROLL (${game.state.rerolls})`;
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
      </div>
      <p class="card-desc">${up.desc}</p>
      <div class="card-meta">${up.tree.toUpperCase()} • ${up.isKeystone ? 'KEYSTONE' : `RANK ${currentRank + 1}/${up.maxRanks}`}</div>
    `;
    btn.addEventListener('click', () => pickUpgrade(up.id));
    container.appendChild(btn);
    if (idx === 0) btn.focus({ preventScroll: true });
  });
}

function renderPactPanel() {
  const { ship, pactChoices } = game.state;
  document.getElementById('pact-hull').textContent = `${Math.ceil(ship.hp)} / ${ship.maxHp}`;
  const container = document.getElementById('pact-cards');
  container.innerHTML = '';
  const options = [
    ...pactChoices.map((p) => ({ id: p.id, title: `${p.icon} ${p.name}`, gain: p.gain, cost: p.cost })),
    { id: '', title: '🔧 Repair', gain: `Restore ${REPAIR_HULL} hull`, cost: '' },
  ];
  options.forEach((option, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card-btn${option.cost ? ' pact' : ''}`;
    btn.innerHTML = `
      <div class="card-title"><span>${option.title.replace(' ', ` [${idx + 1}] `)}</span></div>
      <p class="pact-line gain">▲ ${option.gain}</p>
      <p class="pact-line cost">${option.cost ? `▼ ${option.cost}` : 'No strings attached'}</p>
    `;
    btn.addEventListener('click', () => {
      if (!overlayReady()) return;
      game.choosePact(option.id || undefined);
      syncOverlays(true);
    });
    container.appendChild(btn);
  });
  // Start on the safe option: a pact should never be taken by reflex
  container.lastElementChild.focus({ preventScroll: true });
}

function renderPausePanel() {
  const save = game.getSave();
  const inTraining = Boolean(game.state.training);
  document.getElementById('btn-abort-run').textContent = inTraining ? 'LEAVE TRAINING' : 'END RUN & BANK CORES';
  document.getElementById('pause-seed-line').textContent = inTraining ? 'Training: nothing here can hurt you.' : `Wave ${game.state.wave} • Score ${game.state.score.toLocaleString()} • Seed ${game.state.seed}`;

  const entries = Object.entries(game.state.acquiredUpgrades);
  const modEl = document.getElementById('pause-modules');
  if (entries.length === 0) {
    modEl.textContent = 'Installed Modules: None yet — collect blue Flux shards to level up.';
  } else {
    modEl.textContent =
      'Installed Modules: ' +
      entries.map(([id, r]) => `${game.UPGRADES[id]?.name || id} (x${r})`).join(' • ');
  }
  document.getElementById('pause-pacts').textContent = game.state.pacts
    .map((id) => `${PACTS[id].icon} ${PACTS[id].name}: ${PACTS[id].gain}, ${PACTS[id].cost.toLowerCase()}`)
    .join(' • ');

  document.getElementById('btn-toggle-shake').textContent = `Screen Shake: ${save.settings.reduceShake ? 'OFF' : 'ON'}`;
  document.getElementById('btn-toggle-flash').textContent = `Bright Flashes: ${save.settings.reduceFlash ? 'REDUCED' : 'ON'}`;
  document.getElementById('btn-toggle-mute').textContent = `Audio: ${audio.isMuted() ? 'MUTED' : 'ON'}`;
  document.getElementById('btn-toggle-music').textContent = `Music: ${save.settings.musicOff ? 'OFF' : 'ON'}`;
  const hapticsBtn = document.getElementById('btn-toggle-haptics');
  hapticsBtn.hidden = !(canVibrate && touch.active);
  hapticsBtn.textContent = `Vibration: ${save.settings.hapticsOff ? 'OFF' : 'ON'}`;
}

function renderGameOverPanel() {
  const sum = game.state.lastRunSummary;
  if (!sum) return;

  document.getElementById('gameover-heading').textContent = sum.aborted ? 'SORTIE ENDED' : 'SIGNAL LOST';
  document.getElementById('go-cause').textContent = sum.aborted
    ? `Recalled on Wave ${sum.wave}. Your score and Solar Cores are banked.`
    : `Destroyed on Wave ${sum.wave} by ${sum.killedBy}`;
  document.getElementById('btn-go-share').textContent = '📋 COPY RESULT';
  document.getElementById('go-seed').textContent = sum.seed;

  const statsEl = document.getElementById('go-stats');
  statsEl.innerHTML = `
    <div class="summary-box"><div class="label">Final Score</div><div class="val" style="color:#facc15">${sum.score.toLocaleString()}</div></div>
    <div class="summary-box"><div class="label">${sum.isNewBest ? '★ New Personal Best' : 'Personal Best'}</div><div class="val">${sum.bestScore.toLocaleString()}</div></div>
    <div class="summary-box"><div class="label">Solar Cores Earned</div><div class="val" style="color:#fb923c">+${sum.earnedCores} ☀</div></div>
    <div class="summary-box"><div class="label">Wave • Time</div><div class="val">${sum.wave} • ${formatDuration(sum.seconds)}</div></div>
    <div class="summary-box"><div class="label">Hostiles Destroyed</div><div class="val">${sum.kills}</div></div>
    <div class="summary-box"><div class="label">Tether Kills • Best Chain</div><div class="val" style="color:#38bdf8">${sum.tetherKills} • ${sum.bestChain}</div></div>
  `;

  const banner = document.getElementById('go-unlock-banner');
  const save = game.getSave();
  const nudge = getTechniqueNudge(CONTRACTS.map((c) => ({ ...c, done: isContractDone(save.contracts, c) })), save.runs);
  const news = [];
  if (sum.unlockedNow.length > 0) news.push(`★ UNLOCKED: ${sum.unlockedNow.join(', ')}`);
  if (sum.contractsDone.length > 0) news.push(`🏅 GOALS PAID: ${sum.contractsDone.join(', ')}`);
  banner.textContent =
    news.length > 0
      ? news.join('  •  ')
      : nudge
        ? `🔬 Something to try: ${nudge}`
        : `Tip: ${getDeathTip(sum.killedBy)}`;
}

function syncOverlays(force = false) {
  const mode = game.state.mode;
  const key = `${mode}:${titlePanel}`;
  if (!force && key === lastOverlayKey) return;
  if (key !== lastOverlayKey) overlayOpenedAt = performance.now();
  lastOverlayKey = key;

  if (mode !== 'title') {
    titlePanel = '';
  }
  elTitle.hidden = !(mode === 'title' && !titlePanel);
  elWorkshop.hidden = titlePanel !== 'workshop';
  elContracts.hidden = titlePanel !== 'contracts';
  elLevelup.hidden = mode !== 'levelup';
  elPact.hidden = mode !== 'pact';
  elPause.hidden = mode !== 'paused';
  elGameover.hidden = mode !== 'gameover';

  if (!elTitle.hidden) {
    renderTitlePanel();
    const continueBtn = document.getElementById('btn-continue');
    (continueBtn.hidden ? document.getElementById('btn-launch') : continueBtn).focus({ preventScroll: true });
  } else if (!elWorkshop.hidden) {
    renderWorkshopPanel();
    document.getElementById('btn-close-workshop').focus({ preventScroll: true });
  } else if (!elContracts.hidden) {
    renderContractsPanel();
    document.getElementById('btn-close-contracts').focus({ preventScroll: true });
  } else if (!elLevelup.hidden) {
    renderLevelUpPanel();
  } else if (!elPact.hidden) {
    renderPactPanel();
  } else if (!elPause.hidden) {
    renderPausePanel();
    document.getElementById('btn-resume-run').focus({ preventScroll: true });
  } else if (!elGameover.hidden) {
    renderGameOverPanel();
    document.getElementById('btn-go-retry').focus({ preventScroll: true });
  }
}

// Wire button listeners
document.getElementById('btn-launch').addEventListener('click', launchNewRun);
document.getElementById('btn-continue').addEventListener('click', continueRun);
document.getElementById('btn-training').addEventListener('click', launchTraining);
document.getElementById('btn-training-howto').addEventListener('click', launchTraining);
document.getElementById('btn-seed-mode').addEventListener('click', () => {
  const modes = challengeSeed ? ['random', 'daily', 'challenge'] : ['random', 'daily'];
  seedMode = modes[(modes.indexOf(seedMode) + 1) % modes.length];
  renderTitlePanel();
});
document.getElementById('btn-open-workshop').addEventListener('click', () => {
  openTitlePanel('workshop');
});
document.getElementById('btn-open-contracts').addEventListener('click', () => openTitlePanel('contracts'));
document.getElementById('btn-goals-tab').addEventListener('click', () => {
  showTechniques = !showTechniques;
  renderContractsPanel();
});
document.getElementById('btn-close-contracts').addEventListener('click', () => openTitlePanel(''));
document.getElementById('btn-reroll').addEventListener('click', rerollDraft);
document.getElementById('btn-close-workshop').addEventListener('click', () => {
  openTitlePanel('');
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
document.getElementById('btn-toggle-music').addEventListener('click', () => {
  const musicOff = !game.getSave().settings.musicOff;
  audio.setMusicOff(musicOff);
  game.updateSettings({ musicOff });
  renderPausePanel();
});
document.getElementById('btn-toggle-haptics').addEventListener('click', () => {
  game.updateSettings({ hapticsOff: !game.getSave().settings.hapticsOff });
  renderPausePanel();
});
document.getElementById('btn-resume-run').addEventListener('click', togglePause);
document.getElementById('btn-abort-run').addEventListener('click', () => game.abandonRun());

document.getElementById('btn-go-retry').addEventListener('click', launchNewRun);
document.getElementById('btn-go-same-seed').addEventListener('click', () => {
  startRunWithSeed(game.state.lastRunSummary?.seed || '');
});
document.getElementById('btn-go-share').addEventListener('click', async (e) => {
  const sum = game.state.lastRunSummary;
  if (!sum) return;
  // Only the public site gets a link back: other hosts wrap the game in a page of their own
  const pageUrl = location.hostname.endsWith('.github.io') ? location.origin + location.pathname : '';
  const button = e.currentTarget;
  try {
    await navigator.clipboard.writeText(buildShareText(sum, getChassis(sum.chassisId).name, pageUrl));
    button.textContent = '✓ COPIED';
  } catch (_) {
    button.textContent = 'COPY BLOCKED BY BROWSER';
  }
});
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

// New players see the briefing; it folds away once they have flown, and on phones where space is tight
document.getElementById('howto').open = game.getSave().runs === 0 && window.innerHeight > 500;

syncOverlays(true);

// --- FULL SCREEN & INSTALL ---
const installed = window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
const fullscreenBtn = document.getElementById('btn-fullscreen');
fullscreenBtn.hidden = installed || !touch.active || !document.fullscreenEnabled;
fullscreenBtn.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch (_) {
    // Some browsers allow full screen but not the rotation lock
  }
});
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) pauseIfPlaying();
});

// Only pages that link the manifest can be installed; the single-file build has no service worker
if ('serviceWorker' in navigator && location.protocol === 'https:' && document.querySelector('link[rel="manifest"]')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// --- GAMEPAD ---
let padHeld = {};
function pollGamepad() {
  let pad = null;
  try {
    pad = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected);
  } catch (_) {
    // Embedding page may forbid gamepad access
  }
  if (!pad) {
    padHeld = {};
    return null;
  }
  const read = readGamepad(pad, padHeld);
  padHeld = read.held;
  if (read.active) touch.active = false;

  const { pressed } = read;
  if (game.state.mode === 'playing') {
    if (pressed.pause) togglePause();
    if (pressed.dash) oneShot.dashPressed = true;
    if (pressed.anchor) oneShot.anchorPressed = true;
    if (pressed.vent) oneShot.ventPressed = true;
    return read;
  }
  if (pressed.navNext) moveOverlayFocus(1);
  else if (pressed.navPrev) moveOverlayFocus(-1);
  else if (pressed.confirm && isOverlayControl(document.activeElement)) document.activeElement.click();
  else if (pressed.back && titlePanel) openTitlePanel('');
  else if (pressed.vent && game.state.mode === 'levelup') rerollDraft();
  else if ((pressed.back || pressed.pause) && game.state.mode === 'paused') togglePause();
  return null;
}

// Draw at the display's own resolution up to 1.5x; touch devices keep the cheap 1280x720 canvas
function syncPixelScale() {
  const cssWidth = canvas.getBoundingClientRect().width;
  const wanted = (cssWidth * (window.devicePixelRatio || 1)) / ARENA_WIDTH;
  renderer.setPixelScale(touch.active || renderer.isLite() ? 1 : Math.min(1.5, wanted));
}
window.addEventListener('resize', syncPixelScale);
syncPixelScale();

// A device that cannot hold about 40 FPS in a fight loses the glow effects, once, for this visit
let slowFrames = 0;
let countedFrames = 0;
function watchFrameRate(dt) {
  if (game.state.mode !== 'playing' || renderer.isLite()) return;
  countedFrames += 1;
  if (dt > 0.025) slowFrames += 1;
  if (countedFrames < 150) return;
  if (slowFrames > 90) {
    renderer.setLite(true);
    renderer.setPixelScale(1);
  }
  countedFrames = 0;
  slowFrames = 0;
}

// --- FRAME LOOP ---
let lastTime = performance.now();

function frame(now) {
  const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  const pad = pollGamepad();
  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  const up = keys.has('ArrowUp') || keys.has('KeyW');
  const down = keys.has('ArrowDown') || keys.has('KeyS');

  // Decay stale pointer aim after 1.4s of idle mouse when using keyboard fire so hybrid/keyboard play auto-aims
  if (pointer.active && !pointer.down && keys.has('Space') && now - pointer.lastActiveAt > 1400) {
    pointer.active = false;
  }

  const padAiming = Boolean(pad?.aiming);
  const input = {
    moveX: (right ? 1 : 0) - (left ? 1 : 0) + touch.moveX + (pad?.moveX || 0),
    moveY: (down ? 1 : 0) - (up ? 1 : 0) + touch.moveY + (pad?.moveY || 0),
    fire: touch.overcharge || pointer.down || keys.has('Space') || Boolean(pad?.fire),
    assistFire: touch.active,
    pointerActive: padAiming || (pointer.active && !touch.active && !pad?.active),
    aimX: padAiming ? game.state.ship.x + pad.aimX * 200 : pointer.x,
    aimY: padAiming ? game.state.ship.y + pad.aimY * 200 : pointer.y,
    dashPressed: oneShot.dashPressed,
    anchorPressed: oneShot.anchorPressed,
    ventPressed: oneShot.ventPressed,
    toggleAutoFire: oneShot.toggleAutoFire,
  };
  const heldInput = { ...input, dashPressed: false, anchorPressed: false, ventPressed: false, toggleAutoFire: false };

  oneShot.dashPressed = false;
  oneShot.anchorPressed = false;
  oneShot.ventPressed = false;
  oneShot.toggleAutoFire = false;

  updateCoach(dt, input);
  const sim = splitFrame(dt);
  for (let i = 0; i < sim.steps; i++) game.step(sim.dt, i === 0 ? input : heldInput);
  syncTouchUi();
  syncOverlays(false);

  audio.syncMusicState({
    playing: game.state.mode === 'playing',
    zone: getHeatZone(game.state.reactor),
    isBoss: game.state.isBossWave && game.state.enemies.some((e) => e.isBoss),
  });

  watchFrameRate(dt);
  renderer.render(game, pointer, audio.isMuted(), touch.active);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

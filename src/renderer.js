import { ARENA_WIDTH, ARENA_HEIGHT, CHAIN_WINDOW, SUPERNOVA_HEAT, getChainMultiplier } from './game.js';
import { WAVE_THEMES } from './director.js';
import { getReactorMultipliers } from './reactor.js';
import { getChassis } from './chassis.js';
import { ENEMY_TYPES, getBeamSegment } from './enemies.js';

const STARFIELD = Array.from({ length: 78 }, (_, i) => ({
  x: ((i * 173 + 47) % ARENA_WIDTH),
  y: ((i * 293 + 89) % ARENA_HEIGHT),
  r: (i % 3) * 0.55 + 0.7,
  alpha: 0.16 + (i % 5) * 0.07,
  parallax: 0.025 + (i % 4) * 0.015,
}));

function makeCanvas(width, height) {
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  return el;
}

// One look per stretch between bosses, so distance travelled is visible. The last one is the endless deep.
const SECTORS = [
  { base: ['#050814', '#0b1329'], clouds: ['180, 83, 9', '76, 29, 149', '14, 116, 144'], sun: '251, 146, 60', sunAt: [1190, 700, 170] },
  { base: ['#04100f', '#0a1f24'], clouds: ['4, 120, 87', '14, 116, 144', '30, 64, 175'], sun: '45, 212, 191', sunAt: [110, 640, 130] },
  { base: ['#0f0514', '#1f0a26'], clouds: ['157, 23, 77', '88, 28, 135', '30, 27, 75'], sun: '232, 121, 249', sunAt: [1150, 90, 210] },
  { base: ['#100404', '#240a0a'], clouds: ['153, 27, 27', '124, 45, 18', '69, 10, 10'], sun: '248, 113, 113', sunAt: [640, 860, 300] },
];

export function getSectorIndex(wave) {
  return Math.min(SECTORS.length - 1, Math.floor((Math.max(1, wave) - 1) / 3));
}

// An eclipsed star and its nebula, painted once per sector: free per frame, and it gives the arena a place
function paintBackdrop(sector) {
  const el = makeCanvas(ARENA_WIDTH, ARENA_HEIGHT);
  const g = el.getContext('2d');
  const base = g.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
  base.addColorStop(0, sector.base[0]);
  base.addColorStop(1, sector.base[1]);
  g.fillStyle = base;
  g.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  const cloud = (x, y, radius, rgb, alpha) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0, `rgba(${rgb}, ${alpha})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
  };
  const [sx, sy, sunRadius] = sector.sunAt;
  cloud(sx, sy, 620, sector.clouds[0], 0.2);
  cloud(ARENA_WIDTH - sx, ARENA_HEIGHT - sy, 480, sector.clouds[1], 0.2);
  cloud(560, 420, 420, sector.clouds[2], 0.12);
  cloud(sx, sy, sunRadius * 1.95, sector.sun, 0.34);
  g.fillStyle = '#060814';
  g.beginPath();
  g.arc(sx, sy, sunRadius, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = `rgba(${sector.sun}, 0.6)`;
  g.stroke();
  g.lineWidth = 9;
  g.strokeStyle = `rgba(${sector.sun}, 0.14)`;
  g.stroke();
  return el;
}

// Soft light sprites, one per colour. Drawing an image is far cheaper than canvas shadows.
const GLOW_SIZE = 64;
const glowCache = new Map();
function getGlow(color) {
  let el = glowCache.get(color);
  if (!el) {
    el = makeCanvas(GLOW_SIZE, GLOW_SIZE);
    const g = el.getContext('2d');
    const half = GLOW_SIZE / 2;
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
    glowCache.set(color, el);
  }
  return el;
}

const TRAIL_LENGTH = 9;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const backdrops = [];
  let lite = false; // set on slow devices: same game, no glow or trails

  function getBackdrop(wave) {
    const index = getSectorIndex(wave);
    backdrops[index] ||= paintBackdrop(SECTORS[index]);
    return backdrops[index];
  }
  const trail = [];
  let trailTime = 0;

  function drawGlow(x, y, radius, color, alpha) {
    if (lite) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.drawImage(getGlow(color), x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  // One pass for everything numerous: switching blend mode per sprite is what makes glow expensive
  function drawCrowdGlow(state) {
    if (lite) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const put = (x, y, radius, color) => ctx.drawImage(getGlow(color), x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = 0.4;
    for (const e of state.enemies) put(e.x, e.y, e.radius * (e.isBoss ? 2.4 : 2.1), e.color);
    ctx.globalAlpha = 0.6;
    for (const b of state.playerBolts) put(b.x, b.y, 15, b.color);
    for (const p of state.enemyProjectiles) put(p.x, p.y, p.radius * 2.8, p.color);
    ctx.restore();
  }

  // Afterimages of the tether, so a whip reads as one sweeping blade
  function drawTetherTrail(state, color) {
    if (lite) return;
    const { ship, core } = state;
    if (state.time < trailTime) trail.length = 0; // new run
    if (state.time - trailTime >= 1 / 62 || trail.length === 0) {
      trail.push([ship.x, ship.y, core.x, core.y]);
      if (trail.length > TRAIL_LENGTH) trail.shift();
      trailTime = state.time;
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = color;
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1];
      const b = trail[i];
      ctx.globalAlpha = (i / trail.length) * 0.16;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(a[2], a[3]);
      ctx.lineTo(b[2], b[3]);
      ctx.lineTo(b[0], b[1]);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function polygon(points) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }

  function ringOf(sides, radius, turn = 0) {
    return Array.from({ length: sides }, (_, i) => {
      const a = (Math.PI * 2 * i) / sides + turn;
      return [Math.cos(a) * radius, Math.sin(a) * radius];
    });
  }

  function eye(x, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x + radius * 0.2, 0, radius * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // Each hull is a dark shell with a lit rim, drawn facing +x. `lit` is the type colour (or the hit flash).
  function drawEnemyHull(e, lit, time) {
    const r = e.radius;
    // Bosses flash only at the rim: tether ticks would otherwise strobe a huge white shape
    const shell = lit === '#ffffff' && !e.isBoss ? '#ffffff' : '#111a33';
    ctx.lineJoin = 'round';
    ctx.lineWidth = e.isBoss ? 3.5 : 2.2;
    ctx.strokeStyle = lit;
    ctx.fillStyle = shell;
    const solid = () => {
      ctx.fill();
      if (!e.isBoss && shell !== lit) {
        // Tint small hulls with their own colour so they read at phone size
        ctx.save();
        ctx.globalAlpha *= 0.45;
        ctx.fillStyle = lit;
        ctx.fill();
        ctx.restore();
      }
      ctx.stroke();
    };

    if (e.type === 'swarmer' || e.type === 'shard') {
      const flap = Math.sin(time * 22 + e.id) * r * 0.16;
      polygon([[r + 4, 0], [0, -r * 0.62], [-r, -r * 1.05 + flap], [-r * 0.55, 0], [-r, r * 1.05 - flap], [0, r * 0.62]]);
      ctx.fillStyle = lit;
      ctx.fill();
      eye(r * 0.15, r * 0.24, shell);
    } else if (e.type === 'lancer') {
      polygon([[r, -r * 0.45], [r, r * 0.45], [r * 0.1, r], [-r * 0.9, r * 0.62], [-r * 0.55, 0], [-r * 0.9, -r * 0.62], [r * 0.1, -r]]);
      solid();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, 0);
      ctx.lineTo(r + 7, 0);
      ctx.stroke();
      eye(-r * 0.1, r * 0.26, lit);
    } else if (e.type === 'sniper') {
      polygon([[r + 5, 0], [0, -r * 0.85], [-r, 0], [0, r * 0.85]]);
      solid();
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.85);
      ctx.lineTo(r * 0.25, 0);
      ctx.lineTo(0, r * 0.85);
      ctx.stroke();
      eye(r * 0.25, e.telegraphing ? r * 0.42 : r * 0.24, lit);
    } else if (e.type === 'leech') {
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 + 0.3;
        const curl = a + Math.sin(time * 7 + i + e.id) * 0.35;
        ctx.moveTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6);
        ctx.lineTo(Math.cos(curl) * r * 1.35, Math.sin(curl) * r * 1.35);
      }
      ctx.stroke();
      polygon(ringOf(7, r * 0.72));
      solid();
      eye(r * 0.12, r * 0.32, lit);
    } else if (e.type === 'splitter') {
      polygon(ringOf(6, r, 0.2));
      solid();
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (Math.PI * 2 * i) / 3 + 0.35;
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
      }
      ctx.stroke();
      eye(0, r * (0.26 + Math.sin(time * 5 + e.id) * 0.05), lit);
    } else if (e.type === 'boss_warden') {
      for (const turn of [0, Math.PI / 4]) {
        polygon(ringOf(4, r * 1.04, turn));
        solid();
      }
      ctx.lineWidth = 2;
      polygon(ringOf(8, r * 0.62, time * 0.5));
      ctx.stroke();
      eye(r * 0.12, r * 0.32, lit);
    } else if (e.type === 'boss_leviathan') {
      // Segmented serpent head with trailing plates
      for (let i = 3; i >= 1; i--) {
        const sway = Math.sin(time * 3 - i * 0.8) * r * 0.16;
        polygon(ringOf(6, r * (0.72 - i * 0.12)).map(([x, y]) => [x - r * 0.52 * i, y + sway]));
        solid();
      }
      polygon([[r * 1.15, -r * 0.2], [r * 1.15, r * 0.2], [r * 0.3, r * 0.92], [-r * 0.7, r * 0.7], [-r * 0.45, 0], [-r * 0.7, -r * 0.7], [r * 0.3, -r * 0.92]]);
      solid();
      for (const side of [-1, 1]) {
        polygon([[r * 0.35, side * r * 0.86], [-r * 0.1, side * r * 1.35], [-r * 0.25, side * r * 0.76]]);
        solid();
      }
      eye(r * 0.45, r * 0.27, lit);
    } else if (e.type === 'boss_umbra') {
      polygon(Array.from({ length: 24 }, (_, i) => {
        const a = (Math.PI * 2 * i) / 24 + time * 0.25;
        const d = i % 2 ? r * 0.74 : r * 1.08;
        return [Math.cos(a) * d, Math.sin(a) * d];
      }));
      solid();
      ctx.lineWidth = 2;
      polygon(ringOf(3, r * 0.58, -time * 0.8));
      ctx.stroke();
      polygon(ringOf(3, r * 0.58, -time * 0.8 + Math.PI));
      ctx.stroke();
      eye(0, r * 0.24, lit);
    }
  }
  let pixelScale = 1;

  // The game always draws in 1280x720 units; a sharper backing canvas only changes how crisp that looks
  function setPixelScale(scale) {
    const next = Math.max(1, Math.min(2, scale || 1));
    if (Math.abs(next - pixelScale) < 0.01) return;
    pixelScale = next;
    canvas.width = Math.round(ARENA_WIDTH * next);
    canvas.height = Math.round(ARENA_HEIGHT * next);
  }

  function drawGravityGrid(state, settings) {
    const core = state.core;
    const pullStrength = core.mode === 'anchored' ? (state.stats.gravityWellRank > 0 ? 34 : 22) : 12;
    const spacing = 64;

    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.075)';
    ctx.lineWidth = 1;

    for (let gx = 0; gx <= ARENA_WIDTH; gx += spacing) {
      ctx.beginPath();
      for (let gy = 0; gy <= ARENA_HEIGHT; gy += 32) {
        const dx = core.x - gx;
        const dy = core.y - gy;
        const distSq = dx * dx + dy * dy + 2800;
        const warp = Math.min(0.32, (pullStrength * 260) / distSq);
        const px = gx + dx * warp;
        const py = gy + dy * warp;
        if (gy === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    for (let gy = 0; gy <= ARENA_HEIGHT; gy += spacing) {
      ctx.beginPath();
      for (let gx = 0; gx <= ARENA_WIDTH; gx += 32) {
        const dx = core.x - gx;
        const dy = core.y - gy;
        const distSq = dx * dx + dy * dy + 2800;
        const warp = Math.min(0.32, (pullStrength * 260) / distSq);
        const px = gx + dx * warp;
        const py = gy + dy * warp;
        if (gx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Star motes with subtle ship-relative parallax
    const ox = (state.ship.x - ARENA_WIDTH * 0.5);
    const oy = (state.ship.y - ARENA_HEIGHT * 0.5);
    for (const s of STARFIELD) {
      const sx = (s.x - ox * s.parallax + ARENA_WIDTH) % ARENA_WIDTH;
      const sy = (s.y - oy * s.parallax + ARENA_HEIGHT) % ARENA_HEIGHT;
      ctx.fillStyle = `rgba(226, 232, 240, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Streaks along the current show which way Solar Wind will carry you
  function drawWind(state) {
    if (!state.wind) return;
    const { x, y } = state.wind;
    ctx.save();
    ctx.strokeStyle = 'rgba(253, 186, 116, 0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 34; i++) {
      const speed = 3 + (i % 4);
      const px = (((i * 197 + x * state.time * speed) % ARENA_WIDTH) + ARENA_WIDTH) % ARENA_WIDTH;
      const py = (((i * 311 + y * state.time * speed) % ARENA_HEIGHT) + ARENA_HEIGHT) % ARENA_HEIGHT;
      ctx.moveTo(px, py);
      ctx.lineTo(px - x * 0.45, py - y * 0.45);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawTetherAndCore(state, mults, settings) {
    const { ship, core } = state;
    const beamWidth = (mults.tetherRadius + state.stats.tetherExtraWidth) * (1 + state.reactor.heat / 160); // thickness grows with heat

    let outerColor = 'rgba(56, 189, 248, 0.35)';
    let midColor = '#38bdf8';
    let coreFilament = '#e0f2fe';
    if (mults.zone === 'overclock') {
      outerColor = 'rgba(250, 204, 21, 0.42)';
      midColor = '#facc15';
      coreFilament = '#ffffff';
    } else if (mults.zone === 'critical') {
      outerColor = 'rgba(244, 63, 94, 0.48)';
      midColor = '#fb7185';
      coreFilament = '#fff1f2';
    } else if (mults.zone === 'overheated') {
      outerColor = 'rgba(148, 163, 184, 0.2)';
      midColor = '#64748b';
      coreFilament = '#94a3b8';
    }

    ctx.save();

    // Anchor perimeter & field indicators
    if (core.mode === 'anchored') {
      const span = Math.hypot(ship.x - core.x, ship.y - core.y);
      ctx.strokeStyle = span > 390 ? 'rgba(244, 63, 94, 0.35)' : 'rgba(245, 158, 11, 0.16)';
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(core.x, core.y, 465, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (state.stats.anchorAuraRadius > 0) {
        const grad = ctx.createRadialGradient(core.x, core.y, 12, core.x, core.y, state.stats.anchorAuraRadius);
        grad.addColorStop(0, 'rgba(251, 146, 60, 0.26)');
        grad.addColorStop(1, 'rgba(251, 146, 60, 0.02)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(core.x, core.y, state.stats.anchorAuraRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      if (state.stats.gravityWellRank > 0) {
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.38)';
        ctx.lineWidth = 1.8;
        const pulseR = 175 * (1 - ((state.time * 0.9) % 1));
        ctx.beginPath();
        ctx.arc(core.x, core.y, Math.max(22, pulseR), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    drawTetherTrail(state, midColor);
    drawGlow(core.x, core.y, core.radius * 4.5, midColor, 0.5);

    // Outer plasma glow
    ctx.lineCap = 'round';
    ctx.strokeStyle = outerColor;
    ctx.lineWidth = beamWidth * 2.1;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(core.x, core.y);
    ctx.stroke();

    // Mid high-energy filament
    ctx.strokeStyle = midColor;
    ctx.lineWidth = Math.max(3, beamWidth * 0.85);
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(core.x, core.y);
    ctx.stroke();

    // White-hot center line (plus dash vaporization shimmer)
    ctx.strokeStyle = ship.dashTimer > 0 ? '#22d3ee' : coreFilament;
    ctx.lineWidth = ship.dashTimer > 0 ? 5 : 2.4;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(core.x, core.y);
    ctx.stroke();

    // Binary Star secondary mini-core
    if (state.stats.hasBinaryStar) {
      const bx = core.x + Math.cos(core.binaryAngle) * 62;
      const by = core.y + Math.sin(core.binaryAngle) * 62;
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(core.x, core.y, 62, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(bx, by, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bx, by, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Helios Core body
    const coreGlow = ctx.createRadialGradient(core.x, core.y, 4, core.x, core.y, core.radius * 1.9);
    coreGlow.addColorStop(0, '#ffffff');
    coreGlow.addColorStop(0.45, core.mode === 'anchored' ? '#f59e0b' : midColor);
    coreGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(core.x, core.y, core.radius * 1.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = core.mode === 'anchored' ? '#fb923c' : midColor;
    ctx.beginPath();
    if (core.mode === 'anchored') {
      // Locked hexagonal pylon silhouette
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + state.time * 0.8;
        const px = core.x + Math.cos(a) * (core.radius + 2);
        const py = core.y + Math.sin(a) * (core.radius + 2);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else {
      ctx.arc(core.x, core.y, core.radius, 0, Math.PI * 2);
    }
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(core.x, core.y, core.radius * 0.48, 0, Math.PI * 2);
    ctx.fill();

    if (core.mode === 'anchored') {
      // Stored charge: one lit pip per enemy shot soaked up
      const { maxCharge } = state.stats;
      for (let i = 0; i < maxCharge; i++) {
        const a = -Math.PI / 2 + (Math.PI * 2 * i) / maxCharge;
        ctx.fillStyle = i < core.charge ? '#c4b5fd' : 'rgba(196, 181, 253, 0.18)';
        ctx.beginPath();
        ctx.arc(core.x + Math.cos(a) * (core.radius + 17), core.y + Math.sin(a) * (core.radius + 17), i < core.charge ? 4.5 : 3, 0, Math.PI * 2);
        ctx.fill();
      }
      // Solar Loop progress: appears once the turn is clearly deliberate
      const progress = Math.abs(core.loopAngle) / state.stats.loopTurn;
      if (progress > 0.2) {
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.25 + progress * 0.6})`;
        ctx.lineWidth = 3 + progress * 4;
        ctx.beginPath();
        ctx.arc(core.x, core.y, core.loopRadius, core.loopFrom - core.loopAngle, core.loopFrom, core.loopAngle < 0);
        ctx.stroke();
      }
    }

    // Gun ring: on the Meridian Relay the Core is what shoots
    if (state.stats.firesFromCore) {
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        const a = state.time * 1.6 + (Math.PI * 2 * i) / 3;
        ctx.beginPath();
        ctx.arc(core.x, core.y, core.radius + 9, a, a + 1.2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function drawShip(state, settings) {
    const { ship } = state;
    const chassis = getChassis(state.chassisId);

    ctx.save();
    ctx.translate(ship.x, ship.y);

    drawGlow(0, 0, ship.radius * 2.6, chassis.color, 0.45);

    // Shield halo
    if (ship.shield > 0) {
      const shRatio = Math.min(1, ship.shield / Math.max(1, ship.maxShield));
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.35 + shRatio * 0.45})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, ship.radius + 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Invulnerability blink (tint instead of harsh strobe if reduceFlash is enabled)
    if (ship.invulnTimer > 0 && !settings?.reduceFlash && Math.floor(ship.invulnTimer * 20) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    ctx.rotate(ship.angle);

    // Thruster flame
    const speedRatio = Math.min(1.3, Math.hypot(ship.vx, ship.vy) / 300);
    if (speedRatio > 0.08) {
      ctx.fillStyle = ship.dashTimer > 0 ? '#22d3ee' : chassis.accent;
      ctx.beginPath();
      const flicker = 1 + Math.sin(state.time * 55) * 0.18;
      ctx.moveTo(-12, -5);
      ctx.lineTo(-18 - speedRatio * 16 * flicker, 0);
      ctx.lineTo(-12, 5);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = chassis.color;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.8;

    ctx.beginPath();
    if (state.chassisId === 'scythe') {
      // Crescent assassin blade silhouette
      ctx.moveTo(20, 0);
      ctx.lineTo(-10, -16);
      ctx.lineTo(-4, -4);
      ctx.lineTo(-14, 0);
      ctx.lineTo(-4, 4);
      ctx.lineTo(-10, 16);
      ctx.closePath();
    } else if (state.chassisId === 'meridian') {
      // Relay dart: long spine with swept-forward vanes, since the Core carries the gun
      ctx.moveTo(18, 0);
      ctx.lineTo(4, -5);
      ctx.lineTo(8, -16);
      ctx.lineTo(-9, -8);
      ctx.lineTo(-15, 0);
      ctx.lineTo(-9, 8);
      ctx.lineTo(8, 16);
      ctx.lineTo(4, 5);
      ctx.closePath();
    } else if (state.chassisId === 'bastion') {
      // Heavy armored siege rig silhouette
      ctx.moveTo(18, 0);
      ctx.lineTo(6, -15);
      ctx.lineTo(-13, -14);
      ctx.lineTo(-16, 0);
      ctx.lineTo(-13, 14);
      ctx.lineTo(6, 15);
      ctx.closePath();
    } else {
      // Vanguard sleek delta interceptor
      ctx.moveTo(19, 0);
      ctx.lineTo(-12, -14);
      ctx.lineTo(-8, 0);
      ctx.lineTo(-12, 14);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();

    // Panel lines and wing lights
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-7, -8);
    ctx.moveTo(12, 0);
    ctx.lineTo(-7, 8);
    ctx.stroke();
    ctx.fillStyle = chassis.accent;
    ctx.fillRect(-10, -11, 4, 3);
    ctx.fillRect(-10, 8, 4, 3);

    // Cockpit core
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(3, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawEnemies(state, settings) {
    for (const e of state.enemies) {
      ctx.save();

      // Sniper laser telegraph line (world coordinates before translating)
      if (e.type === 'sniper' && e.telegraphing) {
        const urgency = 1 - Math.max(0, e.telegraphTimer) / ENEMY_TYPES.sniper.telegraphDuration;
        ctx.strokeStyle = urgency > 0.72 ? '#ffffff' : `rgba(251, 113, 133, ${0.35 + urgency * 0.55})`;
        ctx.lineWidth = urgency > 0.72 ? 3 : 1.8;
        ctx.setLineDash(urgency > 0.72 ? [] : [10, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(e.aimAngle) * 980, e.y + Math.sin(e.aimAngle) * 980);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Warden lunge: the lane it is about to charge down
      if (e.type === 'boss_warden' && e.lungeWindup > 0) {
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.3)';
        ctx.lineWidth = e.radius * 2;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(e.lungeAngle) * 200, e.y + Math.sin(e.lungeAngle) * 200);
        ctx.stroke();
      }

      // Leviathan beam: dashed while charging, solid while it burns
      if (e.type === 'boss_leviathan' && (e.beamTelegraph > 0 || e.beamTimer > 0)) {
        const seg = getBeamSegment(e, state.core);
        const line = (width, color) => {
          ctx.lineWidth = width;
          ctx.strokeStyle = color;
          ctx.beginPath();
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
          ctx.stroke();
        };
        if (e.beamTimer > 0) {
          line(34, 'rgba(249, 115, 22, 0.28)');
          line(18, '#fb923c');
          line(6, '#fff7ed');
        } else {
          // Shade the whole wedge the beam will cross, so there is time to pick a side
          const sweep = e.beamDir * ENEMY_TYPES.boss_leviathan.beamSweep;
          ctx.fillStyle = 'rgba(249, 115, 22, 0.1)';
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.arc(e.x, e.y, 1500, e.beamAngle, e.beamAngle + sweep, sweep < 0);
          ctx.closePath();
          ctx.fill();
          ctx.setLineDash([14, 10]);
          line(3, '#fdba74');
          ctx.setLineDash([]);
        }
      }

      // Leech drain tether to Core
      if (e.type === 'leech' && e.latched) {
        ctx.strokeStyle = '#a3e635';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(state.core.x, state.core.y);
        ctx.stroke();
      }

      if (e.type === 'boss_umbra') {
        // The pull: rings falling inward, faint while it winds up
        if (e.pullWindup > 0 || e.pullTimer > 0) {
          ctx.lineWidth = 2;
          for (let k = 0; k < 4; k++) {
            const f = 1 - ((state.time * 1.1 + k / 4) % 1);
            ctx.strokeStyle = `rgba(165, 180, 252, ${(e.pullTimer > 0 ? 0.6 : 0.28) * (1 - f * 0.7)})`;
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.radius + f * 330, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        // The veil: unbroken means bolts do little
        if (e.exposedTimer <= 0) {
          ctx.strokeStyle = 'rgba(199, 210, 254, 0.8)';
          ctx.lineWidth = 5;
          ctx.setLineDash([26, 9]);
          ctx.lineDashOffset = -state.time * 40;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.radius + 14, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      ctx.translate(e.x, e.y);

      // Elite ring indicator
      if (e.elite) {
        ctx.strokeStyle = e.elite === 'haste' ? '#38bdf8' : e.elite === 'armored' ? '#facc15' : '#fb923c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 6, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Directional shield arcs!
      if (e.type === 'lancer') {
        const halfArc = ENEMY_TYPES.lancer.shieldHalfArc;
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 6, e.facing - halfArc, e.facing + halfArc);
        ctx.stroke();
      } else if (e.type === 'boss_warden') {
        const arc = (55 * Math.PI) / 180;
        ctx.strokeStyle = '#f0abfc';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 11, e.shieldRot - arc, e.shieldRot + arc);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 11, e.shieldRot + Math.PI - arc, e.shieldRot + Math.PI + arc);
        ctx.stroke();
      }

      const fill =
        e.hitFlash > 0 && !settings?.reduceFlash
          ? '#ffffff'
          : e.freezeTimer > 0
          ? '#7dd3fc'
          : e.color;

      ctx.save();
      ctx.rotate(e.facing);
      drawEnemyHull(e, fill, state.time);
      ctx.restore();

      // Non-boss damaged mini HP bar
      if (!e.isBoss && e.hp < e.maxHp) {
        const w = e.radius * 2;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(-w * 0.5, -e.radius - 11, w, 4);
        ctx.fillStyle = e.color;
        ctx.fillRect(-w * 0.5, -e.radius - 11, w * (e.hp / e.maxHp), 4);
      }

      ctx.restore();
    }
  }

  function drawProjectilesAndEffects(state) {
    // Flux pickups
    for (const pk of state.pickups) {
      ctx.save();
      ctx.translate(pk.x, pk.y);
      ctx.rotate(state.time * 3);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(6, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(-6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Player bolts
    for (const b of state.playerBolts) {
      const ang = Math.atan2(b.vy, b.vx);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(ang);
      ctx.fillStyle = b.color;
      if (b.isWreck) {
        ctx.rotate(state.time * 18);
        polygon(ringOf(5, b.radius));
        ctx.fill();
        ctx.restore();
        continue;
      }
      ctx.beginPath();
      ctx.roundRect(-9, -b.radius * 0.65, 16, b.radius * 1.3, 3);
      ctx.fill();
      ctx.restore();
    }

    // Hostile projectiles
    for (const p of state.enemyProjectiles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.kind === 'rail' || p.kind === 'spear') {
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillStyle = p.color;
        ctx.fillRect(-12, -3.5, 22, 7);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-6, -1.6, 14, 3.2);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Lightning arcs (Plasma Arc Keystone)
    for (const arc of state.arcs) {
      ctx.save();
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 2.8;
      const midX = (arc.x1 + arc.x2) * 0.5 + (Math.sin(state.time * 60) * 14);
      const midY = (arc.y1 + arc.y2) * 0.5 - (Math.cos(state.time * 60) * 14);
      ctx.beginPath();
      ctx.moveTo(arc.x1, arc.y1);
      ctx.lineTo(midX, midY);
      ctx.lineTo(arc.x2, arc.y2);
      ctx.stroke();
      ctx.restore();
    }

    // Shockwave rings
    for (const r of state.rings) {
      const alpha = Math.max(0, r.ttl / r.maxTtl);
      ctx.save();
      ctx.globalAlpha = alpha * 0.78;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of state.particles) {
      const alpha = Math.max(0, p.ttl / p.maxTtl);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      ctx.restore();
    }

    // Floating combat callouts
    for (const ft of state.floatingTexts) {
      const alpha = Math.min(1, (ft.ttl / ft.maxTtl) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(14 * ft.scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#020617';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  function drawHudPanel(x, y, w, h, stroke, lineWidth = 1.2) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
  }

  function drawHudBar(x, y, w, h, ratio, color) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * Math.max(0, Math.min(1, ratio)), h);
  }

  function drawHudText(text, x, y, size, color, align = 'left') {
    ctx.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  }

  // `touch` draws the same readouts larger and with fewer words, since a phone shows the arena at about half size
  function drawCanvasHud(state, mults, pointer, muted, touch) {
    if (state.mode === 'title') return;

    ctx.save();
    const pad = 20;
    const { ship, reactor } = state;
    const quiet = 'rgba(148, 163, 184, 0.25)';
    const panelH = touch ? 78 : 64;

    // --- TOP LEFT: HULL & SHIELD ---
    drawHudPanel(pad, 14, 260, panelH, quiet);
    const hpRatio = ship.hp / Math.max(1, ship.maxHp);
    const shRatio = ship.shield / Math.max(1, ship.maxShield);
    const hpColor = hpRatio < 0.3 ? '#e11d48' : '#15803d';
    const hpText = `${Math.ceil(ship.hp)} / ${ship.maxHp}`;
    const shText = `${Math.floor(ship.shield)} / ${ship.maxShield}`;
    if (touch) {
      drawHudBar(pad + 10, 22, 240, 34, hpRatio, hpColor);
      drawHudText(`✚ ${hpText}`, pad + 18, 48, 26, '#f8fafc');
      drawHudBar(pad + 10, 60, 240, 25, shRatio, '#0369a1');
      drawHudText(`🛡 ${shText}`, pad + 18, 80, 21, '#e0f2fe');
    } else {
      drawHudBar(pad + 12, 24, 236, 18, hpRatio, hpColor);
      drawHudText(`✚ HULL  ${hpText}`, pad + 18, 38, 13, '#f8fafc');
      drawHudBar(pad + 12, 49, 236, 16, shRatio, '#0369a1');
      drawHudText(`🛡 AEGIS  ${shText}`, pad + 18, 61, 12, '#e0f2fe');
    }

    // --- TOP CENTER: THERMAL REACTOR GAUGE ---
    const rw = 420;
    const rx = ARENA_WIDTH * 0.5 - rw / 2;
    const hot = mults.zone === 'critical' || mults.zone === 'overheated';
    drawHudPanel(
      rx, 14, rw, panelH,
      mults.zone === 'overclock' ? 'rgba(250, 204, 21, 0.7)' : hot ? 'rgba(244, 63, 94, 0.8)' : quiet,
      1.6
    );
    const barX = rx + 16;
    const barW = rw - 32;
    const barY = touch ? 54 : 42;
    const barH = touch ? 26 : 18;
    const heatColor = { overheated: '#94a3b8', critical: '#f43f5e', overclock: '#facc15', cold: '#38bdf8' }[mults.zone];
    drawHudBar(barX, barY, barW, barH, reactor.heat / 100, heatColor);

    // Outline the Overclock band on top of the fill so the target stays visible at any heat
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(
      barX + (reactor.overclockMin / 100) * barW,
      barY - 2,
      ((reactor.overclockMax + 1 - reactor.overclockMin) / 100) * barW,
      barH + 4
    );

    const ventReady = !reactor.overheated && reactor.heat >= reactor.minVentHeat;
    const key = touch ? '' : ' [R]';
    const zoneLabel =
      mults.zone === 'overheated'
        ? `🔥 LOCKOUT ${reactor.lockoutTimer.toFixed(1)}s`
        : mults.zone === 'critical'
        ? reactor.heat >= SUPERNOVA_HEAT
          ? `🌟 SUPERNOVA READY${key}`
          : `⚠ CRITICAL — VENT NOW${key}`
        : mults.zone === 'overclock'
        ? touch
          ? ventReady ? '⚡ VENT READY' : '⚡ OVERCLOCK'
          : ventReady ? '⚡ OVERCLOCK 1.5× FLUX — VENT READY [R]' : '⚡ OVERCLOCK — 1.5× FLUX, +65% TETHER'
        : touch ? '❄ COLD' : '❄ REACTOR COLD';
    const labelY = touch ? 44 : 33;
    drawHudText(zoneLabel, barX, labelY, touch ? 24 : 13, mults.zone === 'cold' ? '#e2e8f0' : heatColor);
    drawHudText(`${Math.round(reactor.heat)}%`, barX + barW, labelY, touch ? 24 : 13, '#f8fafc', 'right');

    // --- TOP RIGHT: SCORE, WAVE & FLUX LEVEL ---
    const tx = ARENA_WIDTH - pad - 270;
    drawHudPanel(tx, 14, 270, panelH, quiet);
    const fluxRatio = state.flux / Math.max(1, state.nextLevelFlux);
    if (touch) {
      drawHudText(state.score.toLocaleString(), tx + 12, 46, 26, '#facc15');
      drawHudText(`W${state.wave}`, tx + 258, 46, 26, '#cbd5e1', 'right');
      drawHudBar(tx + 12, 58, 246, 25, fluxRatio, '#7e22ce');
      drawHudText(`LEVEL ${state.level}`, tx + 135, 78, 20, '#f3e8ff', 'center');
    } else {
      drawHudText(`${state.score.toLocaleString()} PTS`, tx + 14, 36, 18, '#facc15');
      drawHudText(`WAVE ${state.wave}  •  LVL ${state.level}`, tx + 256, 35, 14, '#cbd5e1', 'right');
      drawHudBar(tx + 14, 49, 242, 14, fluxRatio, '#7e22ce');
      drawHudText(`FLUX ${state.flux} / ${state.nextLevelFlux}`, tx + 135, 60, 11, '#f3e8ff', 'center');
    }

    // --- BOSS HEALTH BAR ---
    const activeBoss = state.enemies.find((e) => e.isBoss && e.hp > 0);
    if (activeBoss) {
      const bw = 480;
      const bx = ARENA_WIDTH * 0.5 - bw / 2;
      const by = 14 + panelH + 8;
      const bh = touch ? 44 : 34;
      drawHudPanel(bx, by, bw, bh, activeBoss.color, 1.6);
      drawHudBar(bx + 10, by + bh - 15, bw - 20, 10, activeBoss.hp / activeBoss.maxHp, activeBoss.color);
      const phase = activeBoss.phase === 2 ? ' — OVERDRIVE' : '';
      drawHudText(
        `☠ ${activeBoss.name.toUpperCase()}${phase}`,
        ARENA_WIDTH * 0.5, by + (touch ? 24 : 14), touch ? 21 : 12, '#f8fafc', 'center'
      );
    }

    // --- TETHER CHAIN ---
    if (state.chain >= 2) {
      const cy = 14 + panelH + (touch ? 34 : 26);
      const right = ARENA_WIDTH - pad - 14;
      drawHudText(
        `${state.chain} CHAIN  ×${getChainMultiplier(state.chain).toFixed(1)}`,
        right, cy, touch ? 28 : 20, '#facc15', 'right'
      );
      drawHudBar(right - 150, cy + 8, 150, 4, state.chainTimer / CHAIN_WINDOW, '#facc15');
    }

    // --- WAVE ANNOUNCE BANNER ---
    if (state.waveBannerTimer > 0) {
      const alpha = Math.min(1, state.waveBannerTimer * 1.2);
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = touch ? '800 44px "Segoe UI", system-ui, sans-serif' : '800 28px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = state.isBossWave ? '#f43f5e' : '#38bdf8';
      ctx.fillText(
        state.isBossWave ? `⚠ SECTOR BOSS — WAVE ${state.wave}` : `WAVE ${state.wave}`,
        ARENA_WIDTH * 0.5,
        touch ? 190 : 166
      );
      if (state.theme) {
        const theme = WAVE_THEMES[state.theme];
        drawHudText(`${theme.name}: ${theme.hint}`, ARENA_WIDTH * 0.5, touch ? 226 : 192, touch ? 26 : 17, '#fdba74', 'center');
      }
      ctx.globalAlpha = 1;
    }

    // --- BOTTOM ABILITY BAR --- (on touch the on-screen buttons show this state themselves)
    const dashReady = state.ship.dashCooldownTimer <= 0;
    const pills = touch ? [] : [
      {
        label: dashReady ? '💨 DASH [SHIFT / RMB]' : `💨 DASH ${state.ship.dashCooldownTimer.toFixed(1)}s`,
        ready: dashReady,
        accent: '#38bdf8',
      },
      {
        label:
          state.core.mode === 'anchored'
            ? '☄ RECALL SLAM [E / Q]'
            : state.core.mode === 'recalling'
            ? '☄ RECALLING...'
            : '⚓ ANCHOR CORE [E / Q]',
        ready: state.core.mode !== 'recalling',
        accent: '#f59e0b',
      },
      {
        label: ventReady ? (reactor.heat >= SUPERNOVA_HEAT ? '🌟 SUPERNOVA [R / V]' : '🔥 NOVA VENT [R / V]') : `🔥 VENT (${state.reactor.minVentHeat}%+)`,
        ready: ventReady,
        accent: '#fb923c',
      },
      {
        label: `🎯 AUTO-FIRE [F]: ${state.ship.autoFire ? 'ON' : 'OFF'}`,
        ready: state.ship.autoFire,
        accent: '#a855f7',
      },
      {
        label: `${muted ? '🔇 MUTED' : '🔊 AUDIO'} [M]  •  ⏸ [ESC]`,
        ready: !muted,
        accent: '#94a3b8',
      },
    ];

    let px = 48;
    const py = ARENA_HEIGHT - 38;
    for (const pill of pills) {
      const w = 228;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.strokeStyle = pill.ready ? pill.accent : 'rgba(100, 116, 139, 0.3)';
      ctx.lineWidth = pill.ready ? 1.5 : 1;
      ctx.beginPath();
      ctx.roundRect(px, py, w, 26, 7);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = pill.ready ? '#f8fafc' : '#94a3b8';
      ctx.textAlign = 'center';
      ctx.fillText(pill.label, px + w * 0.5, py + 17);
      px += w + 12;
    }

    // Precision crosshair when mouse aiming
    if (pointer?.active && state.mode === 'playing') {
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.7)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 9, 0, Math.PI * 2);
      ctx.moveTo(pointer.x - 14, pointer.y);
      ctx.lineTo(pointer.x - 5, pointer.y);
      ctx.moveTo(pointer.x + 5, pointer.y);
      ctx.lineTo(pointer.x + 14, pointer.y);
      ctx.moveTo(pointer.x, pointer.y - 14);
      ctx.lineTo(pointer.x, pointer.y - 5);
      ctx.moveTo(pointer.x, pointer.y + 5);
      ctx.lineTo(pointer.x, pointer.y + 14);
      ctx.stroke();
    }

    ctx.restore();
  }

  function render(game, pointer, muted, touch = false) {
    const { state } = game;
    const settings = game.getSave().settings;
    const mults = getReactorMultipliers(state.reactor);

    ctx.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);

    ctx.drawImage(getBackdrop(state.wave), 0, 0);

    // Decaying trauma camera shake (summed sines, visual offset only — per game-feel skill)
    const shakeMag = settings?.reduceShake ? 0 : state.trauma * state.trauma * 11;
    const shakeX = shakeMag * Math.sin(state.shakeTime * 1.7);
    const shakeY = shakeMag * Math.sin(state.shakeTime * 2.3);

    ctx.save();
    ctx.translate(shakeX, shakeY);

    drawGravityGrid(state, settings);
    drawWind(state);
    drawTetherAndCore(state, mults, settings);
    drawCrowdGlow(state);
    drawProjectilesAndEffects(state);
    drawEnemies(state, settings);
    drawShip(state, settings);

    ctx.restore();

    drawCanvasHud(state, mults, pointer, muted, touch);

    // Screen-edge heat warning: readable with sound muted, no number needed.
    if (mults.zone === 'overclock' || mults.zone === 'critical' || mults.zone === 'overheated') {
      const crit = mults.zone !== 'overclock';
      const pulse = crit && !settings?.reduceFlash ? 0.55 + 0.45 * Math.sin(state.time * 9) : 0.8;
      ctx.save();
      ctx.strokeStyle = crit ? `rgba(244,63,94,${0.75 * pulse})` : 'rgba(250,204,21,0.55)';
      ctx.lineWidth = 4 + (state.reactor.heat / 100) * 14;
      ctx.strokeRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
      ctx.restore();
    }
  }

  return {
    render,
    setPixelScale,
    setLite: (on) => {
      lite = Boolean(on);
    },
    isLite: () => lite,
  };
}

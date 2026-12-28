import { ARENA_WIDTH, ARENA_HEIGHT } from './game.js';
import { getReactorMultipliers } from './reactor.js';
import { getChassis } from './chassis.js';
import { ENEMY_TYPES } from './enemies.js';

const STARFIELD = Array.from({ length: 78 }, (_, i) => ({
  x: ((i * 173 + 47) % ARENA_WIDTH),
  y: ((i * 293 + 89) % ARENA_HEIGHT),
  r: (i % 3) * 0.55 + 0.7,
  alpha: 0.16 + (i % 5) * 0.07,
  parallax: 0.025 + (i % 4) * 0.015,
}));

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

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

    ctx.restore();
  }

  function drawShip(state, settings) {
    const { ship } = state;
    const chassis = getChassis(state.chassisId);

    ctx.save();
    ctx.translate(ship.x, ship.y);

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
      ctx.moveTo(-12, -5);
      ctx.lineTo(-18 - speedRatio * 14, 0);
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

      // Leech drain tether to Core
      if (e.type === 'leech' && e.latched) {
        ctx.strokeStyle = '#a3e635';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(state.core.x, state.core.y);
        ctx.stroke();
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
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;

      ctx.beginPath();
      if (e.type === 'swarmer' || e.type === 'shard') {
        ctx.moveTo(e.radius + 3, 0);
        ctx.lineTo(-e.radius, -e.radius * 0.78);
        ctx.lineTo(-e.radius * 0.55, 0);
        ctx.lineTo(-e.radius, e.radius * 0.78);
        ctx.closePath();
      } else if (e.type === 'sniper') {
        ctx.moveTo(e.radius + 4, 0);
        ctx.lineTo(-e.radius, -e.radius);
        ctx.lineTo(-e.radius, e.radius);
        ctx.closePath();
      } else if (e.type === 'splitter' || e.isBoss) {
        const sides = e.isBoss ? 8 : 6;
        for (let i = 0; i < sides; i++) {
          const a = (Math.PI * 2 * i) / sides;
          const px = Math.cos(a) * e.radius;
          const py = Math.sin(a) * e.radius;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      } else {
        ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();

      // Splitter internal fracture lines
      if (e.type === 'splitter') {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-e.radius * 0.7, -4);
        ctx.lineTo(e.radius * 0.7, 4);
        ctx.moveTo(0, -e.radius * 0.75);
        ctx.lineTo(0, e.radius * 0.75);
        ctx.stroke();
      }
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

  function drawCanvasHud(state, mults, pointer, muted) {
    if (state.mode === 'title') return;

    ctx.save();
    // Safe-area inset HUD (20px margin, >= 18px primary readouts, color + icon + label)
    const pad = 20;

    // --- TOP LEFT: HULL & SHIELD ---
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(pad, 14, 260, 64, 10);
    ctx.fill();
    ctx.stroke();

    const hpRatio = Math.max(0, state.ship.hp / Math.max(1, state.ship.maxHp));
    ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
    ctx.fillRect(pad + 12, 24, 236, 18);
    ctx.fillStyle = hpRatio < 0.3 ? '#f43f5e' : '#22c55e';
    ctx.fillRect(pad + 12, 24, 236 * hpRatio, 18);

    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillText(`✚ HULL  ${Math.ceil(state.ship.hp)} / ${state.ship.maxHp}`, pad + 18, 37);

    const shRatio = Math.max(0, state.ship.shield / Math.max(1, state.ship.maxShield));
    ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
    ctx.fillRect(pad + 12, 49, 236, 16);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(pad + 12, 49, 236 * shRatio, 16);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`🛡 AEGIS  ${Math.floor(state.ship.shield)} / ${state.ship.maxShield}`, pad + 18, 61);

    // --- TOP CENTER: THERMAL REACTOR GAUGE ---
    const rx = ARENA_WIDTH * 0.5 - 210;
    const rw = 420;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.strokeStyle =
      mults.zone === 'overclock'
        ? 'rgba(250, 204, 21, 0.7)'
        : mults.zone === 'critical' || mults.zone === 'overheated'
        ? 'rgba(244, 63, 94, 0.8)'
        : 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(rx, 14, rw, 64, 10);
    ctx.fill();
    ctx.stroke();

    const barX = rx + 16;
    const barW = rw - 32;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(barX, 42, barW, 18);

    // Highlight Overclock sweet-spot band on gauge background
    const ocStart = barX + (state.reactor.overclockMin / 100) * barW;
    const ocWidth = ((state.reactor.overclockMax + 1 - state.reactor.overclockMin) / 100) * barW;
    ctx.fillStyle = 'rgba(250, 204, 21, 0.18)';
    ctx.fillRect(ocStart, 40, ocWidth, 22);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
    ctx.strokeRect(ocStart, 40, ocWidth, 22);

    // Heat fill
    const heatColor =
      mults.zone === 'overheated'
        ? '#94a3b8'
        : mults.zone === 'critical'
        ? '#f43f5e'
        : mults.zone === 'overclock'
        ? '#facc15'
        : '#38bdf8';
    ctx.fillStyle = heatColor;
    ctx.fillRect(barX, 42, barW * (state.reactor.heat / 100), 18);

    const zoneLabel =
      mults.zone === 'overheated'
        ? `🔥 LOCKOUT (${state.reactor.lockoutTimer.toFixed(1)}s)`
        : mults.zone === 'critical'
        ? '⚠ CRITICAL — PRESS [R / V] TO NOVA VENT!'
        : mults.zone === 'overclock'
        ? state.reactor.heat >= state.reactor.minVentHeat
          ? '⚡ OVERCLOCK (1.5x FLUX) — [R / V] NOVA VENT READY'
          : '⚡ OVERCLOCK ZONE (1.5x FLUX & +65% TETHER)'
        : '❄ REACTOR COLD';

    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = heatColor === '#38bdf8' ? '#e2e8f0' : heatColor;
    ctx.textAlign = 'left';
    ctx.fillText(zoneLabel, barX, 33);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`${Math.round(state.reactor.heat)}%`, barX + barW, 33);

    // --- TOP RIGHT: SCORE, WAVE & FLUX LEVEL ---
    const tx = ARENA_WIDTH - pad - 270;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(tx, 14, 270, 64, 10);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#facc15';
    ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${state.score.toLocaleString()} PTS`, tx + 14, 36);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`WAVE ${state.wave}  •  LVL ${state.level}`, tx + 256, 35);

    const fluxRatio = Math.min(1, state.flux / Math.max(1, state.nextLevelFlux));
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(tx + 14, 49, 242, 14);
    ctx.fillStyle = '#a855f7';
    ctx.fillRect(tx + 14, 49, 242 * fluxRatio, 14);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f3e8ff';
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`FLUX ${state.flux} / ${state.nextLevelFlux}`, tx + 135, 60);

    // --- BOSS HEALTH BAR ---
    const activeBoss = state.enemies.find((e) => e.isBoss && e.hp > 0);
    if (activeBoss) {
      const bx = ARENA_WIDTH * 0.5 - 240;
      const bw = 480;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = activeBoss.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(bx, 86, bw, 32, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(bx + 10, 102, bw - 20, 10);
      ctx.fillStyle = activeBoss.color;
      ctx.fillRect(bx + 10, 102, (bw - 20) * (activeBoss.hp / activeBoss.maxHp), 10);

      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.fillText(
        `☠ ${activeBoss.name.toUpperCase()} ${activeBoss.phase === 2 ? '[OVERDRIVE]' : ''} — ${Math.ceil(activeBoss.hp)} / ${activeBoss.maxHp}`,
        ARENA_WIDTH * 0.5,
        98
      );
    }

    // --- WAVE ANNOUNCE BANNER ---
    if (state.waveBannerTimer > 0) {
      const alpha = Math.min(1, state.waveBannerTimer * 1.2);
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = '800 28px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = state.isBossWave ? '#f43f5e' : '#38bdf8';
      ctx.fillText(
        state.isBossWave ? `⚠ SECTOR BOSS — WAVE ${state.wave}` : `WAVE ${state.wave}`,
        ARENA_WIDTH * 0.5,
        152
      );
      ctx.globalAlpha = 1;
    }

    // --- BOTTOM ABILITY BAR ---
    const dashReady = state.ship.dashCooldownTimer <= 0;
    const ventReady = !state.reactor.overheated && state.reactor.heat >= state.reactor.minVentHeat;
    const pills = [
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
        label: ventReady ? '🔥 NOVA VENT [R / V]' : `🔥 VENT (${state.reactor.minVentHeat}%+)`,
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

  function render(game, pointer, muted) {
    const { state } = game;
    const settings = game.getSave().settings;
    const mults = getReactorMultipliers(state.reactor);

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
    bg.addColorStop(0, '#050814');
    bg.addColorStop(1, '#0b1329');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Decaying trauma camera shake (summed sines, visual offset only — per game-feel skill)
    const shakeMag = settings?.reduceShake ? 0 : state.trauma * state.trauma * 11;
    const shakeX = shakeMag * Math.sin(state.shakeTime * 1.7);
    const shakeY = shakeMag * Math.sin(state.shakeTime * 2.3);

    ctx.save();
    ctx.translate(shakeX, shakeY);

    drawGravityGrid(state, settings);
    drawTetherAndCore(state, mults, settings);
    drawProjectilesAndEffects(state);
    drawEnemies(state, settings);
    drawShip(state, settings);

    ctx.restore();

    drawCanvasHud(state, mults, pointer, muted);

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

  return { render };
}

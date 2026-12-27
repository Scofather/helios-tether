export function clamp(val, min, max) {
  if (val < min) return min;
  if (val > max) return max;
  return val;
}

export function vecLen(dx, dy) {
  return Math.hypot(dx, dy);
}

export function normalize(dx, dy) {
  const len = Math.hypot(dx, dy);
  if (len < 1e-8) {
    return { x: 0, y: 0, len: 0 };
  }
  return { x: dx / len, y: dy / len, len };
}

export function distToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-12) {
    return {
      dist: Math.hypot(px - ax, py - ay),
      t: 0,
      closestX: ax,
      closestY: ay,
    };
  }
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
  const closestX = ax + t * abx;
  const closestY = ay + t * aby;
  return {
    dist: Math.hypot(px - closestX, py - closestY),
    t,
    closestX,
    closestY,
  };
}

export function segmentHitsCircle(ax, ay, bx, by, cx, cy, radius) {
  return distToSegment(cx, cy, ax, ay, bx, by).dist <= radius;
}

export function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function stepTetherCore(core, ship, opts, dt) {
  const {
    restLength = 185,
    stiffness = 14,
    damping = 0.9,
    maxAnchorSpan = 460,
    recallSpeed = 920,
    arenaWidth = 1280,
    arenaHeight = 720,
    coreRadius = 20,
  } = opts;

  const dx = ship.x - core.x;
  const dy = ship.y - core.y;
  const dir = normalize(dx, dy);

  if (core.mode === 'anchored') {
    core.vx = 0;
    core.vy = 0;
    if (dir.len > maxAnchorSpan) {
      core.mode = 'recalling';
    } else {
      return;
    }
  }

  if (core.mode === 'recalling') {
    const step = recallSpeed * dt;
    if (dir.len <= Math.max(restLength * 0.45, step + 6)) {
      // Snap cleanly into orbit without overshoot oscillation
      core.mode = 'orbit';
      if (dir.len > 1e-4) {
        const orbitDist = Math.min(dir.len, restLength * 0.45);
        core.x = ship.x - dir.x * orbitDist;
        core.y = ship.y - dir.y * orbitDist;
      }
      core.vx = (ship.vx || 0) * 0.5;
      core.vy = (ship.vy || 0) * 0.5;
    } else {
      core.vx = dir.x * recallSpeed;
      core.vy = dir.y * recallSpeed;
      core.x += core.vx * dt;
      core.y += core.vy * dt;
    }
    core.x = clamp(core.x, coreRadius, arenaWidth - coreRadius);
    core.y = clamp(core.y, coreRadius, arenaHeight - coreRadius);
    return;
  }

  // Orbit mode: spring tether + subtle tangential swirl for kinetic game feel
  const stretch = dir.len - restLength;
  let ax = 0;
  let ay = 0;
  const fallbackAngle = Number.isFinite(ship.angle) ? ship.angle : 0;
  const ux = dir.len > 1e-4 ? dir.x : Math.cos(fallbackAngle);
  const uy = dir.len > 1e-4 ? dir.y : Math.sin(fallbackAngle);

  // Stronger tension when stretched beyond restLength; gentle repulsion if too close (< 45% restLength)
  if (stretch > 0) {
    ax += ux * stretch * stiffness;
    ay += uy * stretch * stiffness;
  } else if (dir.len < restLength * 0.45) {
    const push = (restLength * 0.45 - dir.len) * (stiffness * 0.55);
    ax -= ux * push;
    ay -= uy * push;
  }
  // Gentle orbital drift perpendicular to tether so the core feels alive
  const perpX = -uy;
  const perpY = ux;
  ax += perpX * 85;
  ay += perpY * 85;

  core.vx = (core.vx + ax * dt) * Math.pow(damping, dt * 60);
  core.vy = (core.vy + ay * dt) * Math.pow(damping, dt * 60);

  // Hard cap extreme tether snap stretch (e.g., after dash) so core whips fast
  core.x += core.vx * dt;
  core.y += core.vy * dt;

  core.x = clamp(core.x, coreRadius, arenaWidth - coreRadius);
  core.y = clamp(core.y, coreRadius, arenaHeight - coreRadius);
}

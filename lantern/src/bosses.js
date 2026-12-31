// Five bosses, one idea each. All positions are in world units.
const TAU = Math.PI * 2;
const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const HEALTH = { centipede: 9, heron: 6, stag: 7, twins: 8, inkmoth: 8 };

export function createBoss(k, s, tough = 1) {
  const hp = Math.round(HEALTH[k] * tough);
  const b = { k, hp, max: hp, cd: 0, t: 0, a: 0, state: 'enter', x: -60, y: s.H * 0.5 };
  if (k === 'centipede') b.pts = Array.from({ length: 15 }, (_, i) => [-60 - i * 27, s.H * 0.5]);
  if (k === 'heron') Object.assign(b, { x: s.W + 40, y: s.H * 0.4, state: 'stalk', t: 1.6, tx: 0, ty: 0, hits: 0, again: false });
  if (k === 'stag') Object.assign(b, { x: s.W + 40, y: s.H * 0.5, state: 'wait', t: 1.4, hits: 0 });
  if (k === 'twins') {
    b.masks = [-60, s.W + 60].map((x, i) => ({ x, y: s.H * (0.35 + i * 0.3), hp: hp / 2, cd: 0, a: 0, lit: 0 }));
    b.hp = b.masks[0].hp + b.masks[1].hp;
    b.max = b.hp;
  }
  if (k === 'inkmoth') {
    Object.assign(b, { x: s.W * 0.5, y: -50, vx: 0, vy: 0, spin: 1, state: 'dance', t: 6 });
    b.shade = { x: b.x, y: b.y - 60, vx: 0, vy: 0, r: 120 };
  }
  return b;
}

/** Points worth splashing when a boss dies. */
export function bossBodies(b) {
  if (b.pts) return b.pts;
  if (b.masks) return b.masks.map((m) => [m.x, m.y]);
  return [[b.x, b.y], ...(b.shade ? [[b.shade.x, b.shade.y]] : [])];
}

function wound(s, b, x, y, cooldown = 0.5) {
  b.hp -= 1;
  b.cd = cooldown;
  s.embers.push({ x: Math.max(20, Math.min(s.W - 20, x)), y: Math.max(20, Math.min(s.H - 20, y)), t: 0 });
  s.emit('bosshit', { x, y, hp: b.hp });
  if (b.hp <= 0) s.bossBeaten();
  return b.hp <= 0;
}

const STEP = {
  centipede(s, b, dt) {
    const h = b.pts[0];
    const goal = s.down ? s.lamp : s.moth;
    const e = turn(b.a, Math.atan2(goal.y - h[1], goal.x - h[0]));
    b.a += Math.max(-1.5 * dt, Math.min(1.5 * dt, e));
    const v = 138 + (b.max - b.hp) * 7;
    h[0] += Math.cos(b.a + Math.sin(s.time * 3) * 0.3) * v * dt;
    h[1] += Math.sin(b.a + Math.sin(s.time * 3) * 0.3) * v * dt;
    for (let i = 1; i < b.pts.length; i++) {
      const [p, c] = [b.pts[i - 1], b.pts[i]];
      const [x, y] = [c[0] - p[0], c[1] - p[1]];
      const q = Math.hypot(x, y) || 1;
      c[0] = p[0] + (x / q) * 27;
      c[1] = p[1] + (y / q) * 27;
    }
    [b.x, b.y] = h;
    if (b.cd <= 0 && s.lampSpeed() > 150 && s.lampTouches(h[0], h[1], 34)) {
      b.a += Math.PI * 0.8;
      if (wound(s, b, h[0], h[1], 0.55)) return;
    }
    if (b.pts.some((p, i) => i < 11 && Math.hypot(p[0] - s.moth.x, p[1] - s.moth.y) < (i ? 30 : 38))) s.hurt('centipede');
  },

  // Walks, takes aim, stabs. Baited onto the lantern, its beak sticks for longer.
  heron(s, b, dt) {
    const goal = s.down ? s.lamp : s.moth;
    b.t -= dt;
    if (b.state === 'stalk') {
      const d = dist(goal, b) || 1;
      const v = d > 210 ? 95 : d < 150 ? -70 : 0;
      b.x += ((goal.x - b.x) / d) * v * dt;
      b.y += ((goal.y - b.y) / d) * v * dt;
      b.a = Math.atan2(goal.y - b.y, goal.x - b.x);
      if (b.t <= 0 && d < 330) {
        Object.assign(b, { state: 'aim', t: b.hp <= b.max * 0.45 ? 0.75 : 0.95, tx: goal.x, ty: goal.y, baited: s.down });
        s.emit('warn', { k: 'heron' });
      }
    } else if (b.state === 'aim' && b.t <= 0) {
      Object.assign(b, { state: 'stuck', t: b.baited ? 3.4 : 2.4, hits: 0 });
      s.emit('stab', { x: b.tx, y: b.ty });
      if (Math.hypot(s.moth.x - b.tx, s.moth.y - b.ty) < 34) s.hurt('heron');
    } else if (b.state === 'stuck') {
      if (b.cd <= 0 && s.lampStrikes(b.tx, b.ty, 36)) {
        b.hits += 1;
        if (wound(s, b, b.tx, b.ty, 0.4)) return;
        if (b.hits >= 3) b.t = 0;
      }
      if (b.t <= 0) {
        const again = b.hp <= b.max * 0.45 && !b.again;
        Object.assign(b, { again, state: 'stalk', t: again ? 0.25 : 1.5 });
      }
    }
    if (b.state !== 'stuck' && dist(s.moth, b) < 28) s.hurt('heron');
  },

  // Charges in a straight line until the edge of the world stops it.
  stag(s, b, dt) {
    const goal = s.down ? s.lamp : s.moth;
    b.t -= dt;
    if (b.state === 'wait') {
      const d = dist(goal, b) || 1;
      b.a += turn(b.a, Math.atan2(goal.y - b.y, goal.x - b.x)) * Math.min(1, dt * 5);
      b.x += ((goal.x - b.x) / d) * 60 * dt;
      b.y += ((goal.y - b.y) / d) * 60 * dt;
      if (b.t <= 0) {
        Object.assign(b, { state: 'paw', t: b.hp <= b.max * 0.45 ? 0.6 : 0.85, a: Math.atan2(goal.y - b.y, goal.x - b.x) });
        s.emit('warn', { k: 'stag' });
      }
    } else if (b.state === 'paw' && b.t <= 0) {
      Object.assign(b, { state: 'charge', t: 3 });
      s.emit('charge', {});
    } else if (b.state === 'charge') {
      b.x += Math.cos(b.a) * 640 * dt;
      b.y += Math.sin(b.a) * 640 * dt;
      const out = b.x < 40 || b.x > s.W - 40 || b.y < 44 || b.y > s.H - 44;
      const leaving = (b.x < 40 && Math.cos(b.a) < 0) || (b.x > s.W - 40 && Math.cos(b.a) > 0) || (b.y < 44 && Math.sin(b.a) < 0) || (b.y > s.H - 44 && Math.sin(b.a) > 0);
      if ((out && leaving) || b.t <= 0) {
        b.x = Math.max(40, Math.min(s.W - 40, b.x));
        b.y = Math.max(44, Math.min(s.H - 44, b.y));
        Object.assign(b, { state: 'dazed', t: 3.2, hits: 0 });
        s.emit('crash', { x: b.x, y: b.y });
      }
    } else if (b.state === 'dazed') {
      if (b.cd <= 0 && s.lampStrikes(b.x, b.y, 42)) {
        b.hits += 1;
        if (wound(s, b, b.x, b.y, 0.45)) return;
        if (b.hits >= 3) b.t = 0;
      }
      if (b.t <= 0) Object.assign(b, { state: 'wait', t: 1.3 });
    }
    if (b.state === 'charge' && Math.hypot(b.x - s.moth.x, b.y - s.moth.y) < 46) s.hurt('stag');
  },

  // Two great masks that move only unlit, and try to stand on opposite sides of you.
  twins(s, b, dt) {
    const alive = b.masks.filter((m) => m.hp > 0);
    alive.forEach((m, i) => {
      m.cd -= dt;
      m.lit = s.litAt(m.x, m.y);
      m.a = Math.atan2(s.moth.y - m.y, s.moth.x - m.x);
      if (m.lit < 0.25) {
        const other = alive[1 - i];
        let goal = s.moth;
        if (other && dist(m, s.moth) > 170) {
          const d = dist(other, s.moth) || 1;
          goal = { x: s.moth.x + ((s.moth.x - other.x) / d) * 150, y: s.moth.y + ((s.moth.y - other.y) / d) * 150 };
        }
        const d = Math.hypot(goal.x - m.x, goal.y - m.y) || 1;
        const v = alive.length === 1 ? 180 : 135;
        m.x += ((goal.x - m.x) / d) * v * dt;
        m.y += ((goal.y - m.y) / d) * v * dt;
      }
      if (m.cd <= 0 && s.lampStrikes(m.x, m.y, 44)) {
        const v = s.lampSpeed();
        m.x = Math.max(30, Math.min(s.W - 30, m.x + (s.lamp.vx / v) * 70));
        m.y = Math.max(30, Math.min(s.H - 30, m.y + (s.lamp.vy / v) * 70));
        m.hp -= 1;
        m.cd = 0.45;
        if (wound(s, b, m.x, m.y, 0)) return;
        if (m.hp <= 0) s.emit('burn', { x: m.x, y: m.y, k: 'mask' });
      }
      if (m.hp > 0 && m.lit < 0.4 && dist(m, s.moth) < 42) s.hurt('twins');
    });
  },

  // Your reflection: it swings a lantern that swallows light.
  inkmoth(s, b, dt) {
    const h = b.shade;
    b.t -= dt;
    const angry = b.hp <= b.max * 0.5;
    const d = dist(s.moth, b) || 1;
    const away = Math.atan2(b.y - s.moth.y, b.x - s.moth.x);
    const around = away + b.spin * (angry ? 1.15 : 0.95);
    let gx = s.moth.x + Math.cos(around) * 150;
    let gy = s.moth.y + Math.sin(around) * 150;
    const wall = 60;
    gx = Math.max(wall, Math.min(s.W - wall, gx));
    gy = Math.max(wall, Math.min(s.H - wall, gy));
    if (b.t <= 0) {
      b.spin *= -1;
      b.t = angry ? 2.6 : 4.2;
    }
    const q = Math.hypot(gx - b.x, gy - b.y) || 1;
    const v = Math.min((angry ? 235 : 185) * (b.cd > 0 ? 0.5 : 1), q * 5);
    b.vx += (((gx - b.x) / q) * v - b.vx) * Math.min(1, dt * 6);
    b.vy += (((gy - b.y) / q) * v - b.vy) * Math.min(1, dt * 6);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.a = Math.atan2(b.vy, b.vx);
    const x = b.x - h.x;
    const y = b.y - h.y;
    const l = Math.hypot(x, y) || 1;
    const slack = Math.max(0, l - 105);
    h.vx = (h.vx + ((x / l) * slack * 30 - (y / l) * 60 * b.spin) * dt) * Math.pow(0.3, dt);
    h.vy = (h.vy + ((y / l) * slack * 30 + (x / l) * 60 * b.spin) * dt) * Math.pow(0.3, dt);
    h.x += h.vx * dt;
    h.y += h.vy * dt;
    h.r = angry ? 135 : 110;
    if (b.cd <= 0 && s.lampStrikes(b.x, b.y, 26)) {
      if (wound(s, b, b.x, b.y, 1.1)) return;
      h.vx *= 0.2; // a hit takes the swing out of it, so landing one buys a breath
      h.vy *= 0.2;
      b.vx += s.lamp.vx * 0.8;
      b.vy += s.lamp.vy * 0.8;
      b.spin *= -1;
    }
    if ((b.cd <= 0 && d < 22) || (Math.hypot(h.vx, h.vy) > 160 && Math.hypot(h.x - s.moth.x, h.y - s.moth.y) < 31)) s.hurt('inkmoth');
  },
};

export function stepBoss(s, dt) {
  const b = s.boss;
  b.cd -= dt;
  STEP[b.k](s, b, dt);
}

export { TAU };

// All sound is made here: plucked strings for the world, breath and hiss for the ink.
const SCALE = [146.83, 174.61, 196, 220, 261.63, 293.66, 349.23, 392, 440, 523.25];

export function createAudio() {
  let ctx = null;
  let out = null;
  let noise = null;
  let on = true;
  let next = 0;
  let timer = null;
  let mood = { playing: false, danger: 0, land: 0 };

  function wake() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!ctx) {
      ctx = new Ctx();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      out = ctx.createGain();
      out.gain.value = on ? 0.6 : 0;
      out.connect(limiter);
      limiter.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, to, length, gain, type = 'triangle', delay = 0) {
    if (!on || !wake()) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + length + 0.05);
  }

  function hiss(from, to, length, gain, delay = 0) {
    if (!on || !wake()) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = noise;
    s.loop = true;
    f.type = 'bandpass';
    f.Q.value = 0.9;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    s.connect(f);
    f.connect(g);
    g.connect(out);
    s.start(t, Math.random() * 0.5);
    s.stop(t + length + 0.05);
  }

  const pluck = (f, gain = 0.16, delay = 0) => {
    tone(f, f * 0.995, 1.1, gain, 'triangle', delay);
    tone(f * 2, f * 1.99, 0.35, gain * 0.35, 'sine', delay);
  };

  const PLAY = {
    burn: () => { hiss(2600, 500, 0.28, 0.3); pluck(SCALE[4 + Math.floor(Math.random() * 5)], 0.12); },
    strike: () => { hiss(1500, 600, 0.12, 0.2); tone(180, 90, 0.12, 0.2); },
    bosshit: () => { hiss(3200, 300, 0.4, 0.34); tone(130, 55, 0.35, 0.34, 'sawtooth'); },
    hurt: () => { tone(220, 60, 0.45, 0.36, 'sawtooth'); hiss(700, 200, 0.35, 0.3); },
    ember: () => pluck(SCALE[6 + Math.floor(Math.random() * 4)], 0.1),
    setdown: () => { tone(320, 150, 0.09, 0.26, 'sine'); tone(110, 80, 0.12, 0.2); },
    pull: () => hiss(500, 2600, 0.24, 0.2),
    flare: () => hiss(900, 4000, 0.4, 0.3),
    warn: () => { tone(330, 311, 0.22, 0.14, 'square'); tone(330, 311, 0.22, 0.14, 'square', 0.14); },
    stab: () => { hiss(4000, 700, 0.14, 0.34); tone(90, 50, 0.2, 0.3); },
    charge: () => tone(60, 120, 0.7, 0.3, 'sawtooth'),
    crash: () => { hiss(400, 90, 0.6, 0.45); tone(70, 30, 0.5, 0.4); },
    snap: () => { hiss(3000, 1200, 0.09, 0.3); tone(500, 160, 0.1, 0.2, 'square'); },
    bored: () => tone(262, 196, 0.35, 0.12, 'sine'),
    latch: () => tone(520, 250, 0.4, 0.14, 'sine'),
    drink: () => tone(300, 120, 0.3, 0.14, 'sine'),
    post: () => { pluck(SCALE[5], 0.14); pluck(SCALE[8], 0.1, 0.09); },
    wind: () => hiss(300, 900, 2.4, 0.16),
    zap: () => tone(900, 1500, 0.09, 0.12, 'sine'),
    breath: () => SCALE.slice(2, 8).forEach((f, i) => pluck(f, 0.14, i * 0.05)),
    watch: () => { pluck(SCALE[2], 0.16); pluck(SCALE[5], 0.16, 0.16); },
    boss: () => { tone(73, 69, 1.8, 0.34, 'sawtooth'); tone(110, 104, 1.8, 0.2, 'sawtooth', 0.1); },
    bossdown: () => { hiss(3000, 120, 1.1, 0.4); tone(110, 36, 1, 0.36, 'sawtooth'); },
    won: () => [0, 2, 4, 5, 7, 9].forEach((n, i) => pluck(SCALE[n], 0.2, 0.6 + i * 0.17)),
    lost: () => [5, 3, 1, 0].forEach((n, i) => pluck(SCALE[n], 0.16, i * 0.28)),
    choose: () => { pluck(SCALE[4], 0.16); pluck(SCALE[7], 0.14, 0.1); },
    page: () => hiss(1800, 900, 0.12, 0.1),
  };

  // A sparse, wandering tune: slow when the night is quiet, quicker when a boss is near
  function music() {
    if (!ctx || !on || !mood.playing) return;
    while (next < ctx.currentTime + 0.3) {
      const wait = mood.danger ? 0.29 : 0.62;
      if (Math.random() < (mood.danger ? 0.7 : 0.5)) {
        const n = Math.floor(Math.random() * 6);
        pluck(SCALE[n] * (mood.danger ? 0.5 : 1), mood.danger ? 0.1 : 0.06, Math.max(0, next - ctx.currentTime));
      }
      next += wait;
    }
  }

  return {
    wake,
    play: (name) => on && PLAY[name]?.(),
    setOn(v) {
      on = v;
      if (out) out.gain.value = v ? 0.6 : 0;
    },
    setMood(m) {
      mood = m;
      if (m.playing && ctx) {
        next = Math.max(next, ctx.currentTime + 0.05);
        timer ||= setInterval(music, 120);
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
  };
}

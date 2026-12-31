// All sound is made here: plucked strings for the world, breath and hiss for the ink.
const SCALE = [146.83, 174.61, 196, 220, 261.63, 293.66, 349.23, 392, 440, 523.25];

// Set by rendering every sound offline and reading its level: hits peak near -14 dB, and nothing clips
const LEVEL = 1.7;
const HISS = 3.2; // a band of noise is far quieter than a tone at the same setting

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
      limiter.threshold.value = -9;
      limiter.ratio.value = 12;
      out = ctx.createGain();
      out.gain.value = on ? LEVEL : 0;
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
    g.gain.setValueAtTime(gain * HISS, t);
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
    burn: () => { hiss(2600, 500, 0.28, 0.24); pluck(SCALE[4 + Math.floor(Math.random() * 5)], 0.12); },
    strike: () => { hiss(1500, 600, 0.12, 0.2); tone(260, 130, 0.12, 0.22); },
    bosshit: () => { hiss(3200, 300, 0.4, 0.34); tone(130, 55, 0.35, 0.34, 'sawtooth'); },
    hurt: () => { tone(330, 110, 0.45, 0.3, 'sawtooth'); hiss(1100, 300, 0.35, 0.2); },
    ember: () => pluck(SCALE[6 + Math.floor(Math.random() * 4)], 0.1),
    setdown: () => { tone(420, 210, 0.12, 0.3, 'sine'); tone(210, 160, 0.14, 0.2); },
    pull: () => { hiss(700, 3200, 0.26, 0.3); tone(240, 620, 0.2, 0.12, 'sine'); },
    flare: () => hiss(900, 4000, 0.4, 0.3),
    warn: () => { tone(330, 311, 0.22, 0.14, 'square'); tone(330, 311, 0.22, 0.14, 'square', 0.14); },
    stab: () => { hiss(4000, 700, 0.14, 0.34); tone(90, 50, 0.2, 0.3); },
    charge: () => { tone(110, 240, 0.7, 0.24, 'sawtooth'); hiss(300, 900, 0.6, 0.14); },
    crash: () => { hiss(900, 200, 0.6, 0.3); tone(190, 70, 0.5, 0.34, 'sawtooth'); },
    snap: () => { hiss(3000, 1200, 0.09, 0.3); tone(500, 160, 0.1, 0.2, 'square'); },
    bored: () => tone(262, 196, 0.35, 0.12, 'sine'),
    latch: () => tone(520, 250, 0.4, 0.14, 'sine'),
    drink: () => tone(300, 120, 0.3, 0.14, 'sine'),
    grab: () => { hiss(700, 250, 0.2, 0.14); tone(220, 150, 0.22, 0.14); },
    landed: () => [2, 4, 6, 9].forEach((n, i) => pluck(SCALE[n], 0.15, i * 0.09)),
    window: (d) => pluck(SCALE[2 + Math.min(7, d?.lit || 0)], 0.12),
    snuffed: () => { hiss(1600, 500, 0.18, 0.12); tone(300, 170, 0.18, 0.1, 'sine'); },
    scorching: () => [0, 0.16].forEach((at) => tone(620, 540, 0.12, 0.16, 'triangle', at)),
    bubble: () => { tone(150, 420, 0.22, 0.2); hiss(500, 1500, 0.2, 0.12); },
    unsealed: () => { hiss(500, 3000, 0.6, 0.2); [1, 4, 7].forEach((n, i) => pluck(SCALE[n], 0.15, i * 0.1)); },
    fall: () => { tone(520, 110, 0.8, 0.2, 'sine'); hiss(2200, 250, 0.8, 0.22); },
    fireout: () => { hiss(1400, 300, 0.45, 0.16); tone(330, 170, 0.3, 0.12, 'sine'); },
    post: () => { pluck(SCALE[5], 0.14); pluck(SCALE[8], 0.1, 0.09); },
    wind: () => hiss(300, 900, 2.4, 0.16),
    zap: () => tone(900, 1500, 0.12, 0.2, 'sine'),
    breath: () => SCALE.slice(2, 8).forEach((f, i) => pluck(f, 0.14, i * 0.05)),
    watch: () => { pluck(SCALE[2], 0.16); pluck(SCALE[5], 0.16, 0.16); },
    boss: () => { tone(110, 104, 1.8, 0.24, 'sawtooth'); tone(165, 155, 1.8, 0.16, 'sawtooth', 0.1); tone(220, 208, 1.6, 0.1, 'sawtooth', 0.2); },
    bossdown: () => { hiss(3000, 120, 1.1, 0.4); tone(110, 36, 1, 0.36, 'sawtooth'); },
    won: () => [0, 2, 4, 5, 7, 9].forEach((n, i) => pluck(SCALE[n], 0.2, 0.6 + i * 0.17)),
    lost: () => [5, 3, 1, 0].forEach((n, i) => pluck(SCALE[n], 0.16, i * 0.28)),
    choose: () => { pluck(SCALE[4], 0.16); pluck(SCALE[7], 0.14, 0.1); },
    page: () => hiss(1800, 900, 0.14, 0.22),
    ignite: () => { hiss(500, 2400, 0.5, 0.26); tone(160, 320, 0.3, 0.12, 'triangle'); },
    crackle: () => hiss(2600 + Math.random() * 1800, 1400, 0.05, 0.08),
    ash: () => hiss(900, 300, 0.4, 0.1),
    freed: () => [4, 6, 8, 9].forEach((n, i) => pluck(SCALE[n], 0.15, i * 0.1)),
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
    play: (name, d) => on && PLAY[name]?.(d),
    setOn(v) {
      on = v;
      if (out) out.gain.value = v ? LEVEL : 0;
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

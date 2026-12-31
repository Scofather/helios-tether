// A little sound, made on the spot: an engine rumble for burns, a tone for each planet passed.
export function createAudio() {
  let ac = null, out = null, on = false;
  function wake() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!ac && Context) {
      ac = new Context();
      out = ac.createDynamicsCompressor();
      out.connect(ac.destination);
    }
    ac?.resume?.();
  }
  function fade(peak, attack, length) {
    const g = ac.createGain(), t = ac.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    g.connect(out);
    return g;
  }
  return {
    get on() { return on; },
    toggle() { on = !on; if (on) { wake(); this.chime(2); } return on; },
    burn() {
      if (!on || !ac) return;
      const size = ac.sampleRate * 2.6, buffer = ac.createBuffer(1, size, ac.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0, last = 0; i < size; i++) { last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04; data[i] = last * 6; }
      const src = ac.createBufferSource(), low = ac.createBiquadFilter();
      src.buffer = buffer; low.type = 'lowpass'; low.frequency.value = 420;
      src.connect(low); low.connect(fade(0.7, 0.25, 2.5)); src.start();
    },
    chime(step) {
      if (!on || !ac) return;
      [0, 7, 12].forEach((n, i) => {
        const o = ac.createOscillator();
        o.type = 'triangle'; o.frequency.value = 330 * 2 ** ((step * 2 + n) / 12);
        o.connect(fade(0.16 / (i + 1), 0.02, 1.6 - i * 0.3)); o.start(); o.stop(ac.currentTime + 1.7);
      });
    },
  };
}

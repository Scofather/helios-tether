export function createAudioEngine(initialMuted = false) {
  let ctx = null;
  let masterComp = null;
  let masterGain = null;
  let musicGain = null;
  let musicDuckGain = null;
  let sfxGain = null;
  let muted = Boolean(initialMuted);
  let musicOff = false;
  let noiseBuffer = null;
  let musicVolume = 0.55;
  let sfxVolume = 0.78;
  let stepIndex = 0;
  let nextNoteTime = 0;
  let schedulerId = null;
  let musicState = { playing: false, zone: 'cold', isBoss: false };

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!ctx) {
      ctx = new AudioCtx();
      // Master safety limiter (-3 dB threshold) to prevent clipping summed voices
      masterComp = ctx.createDynamicsCompressor();
      masterComp.threshold.value = -6;
      masterComp.knee.value = 12;
      masterComp.ratio.value = 8;
      masterComp.attack.value = 0.003;
      masterComp.release.value = 0.18;

      masterGain = ctx.createGain();
      musicDuckGain = ctx.createGain();
      musicGain = ctx.createGain();
      sfxGain = ctx.createGain();

      // Bus layout: Music -> MusicDuck -> MasterGain -> Limiter -> Destination
      //             SFX ----------------> MasterGain
      musicGain.connect(musicDuckGain);
      musicDuckGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(masterComp);
      masterComp.connect(ctx.destination);

      applyVolumes();
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function applyVolumes() {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, now, 0.015);
    // Squared slider-to-gain curve (per audio-design skill)
    musicGain.gain.setTargetAtTime(musicOff ? 0 : musicVolume * musicVolume * 0.42, now, 0.02);
    sfxGain.gain.setTargetAtTime(sfxVolume * sfxVolume * 0.7, now, 0.02);
  }

  function duckMusic(depthDb = -9, releaseSec = 0.38) {
    if (!ctx || !musicDuckGain) return;
    const now = ctx.currentTime;
    const linear = Math.pow(10, depthDb / 20);
    musicDuckGain.gain.cancelScheduledValues(now);
    musicDuckGain.gain.setTargetAtTime(linear, now, 0.012);
    musicDuckGain.gain.setTargetAtTime(1.0, now + 0.08, releaseSec * 0.35);
  }

  function playTone({
    freq = 440,
    endFreq = null,
    type = 'triangle',
    duration = 0.12,
    gain = 0.18,
    pitchJitter = 0.05,
    bus = 'sfx',
    when = 0,
  }) {
    const audio = ensureContext();
    if (!audio || muted) return;

    const start = Math.max(audio.currentTime, when || audio.currentTime);
    const osc = audio.createOscillator();
    const env = audio.createGain();
    const jitter = pitchJitter > 0 ? 1 + (Math.random() * 2 - 1) * pitchJitter : 1;

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(24, freq * jitter), start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq * jitter), start + duration);
    }

    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain, start + Math.min(0.012, duration * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(env);
    env.connect(bus === 'music' ? musicGain : sfxGain);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  function playNoise({ duration = 0.15, gain = 0.16, filterFreq = 1400 }) {
    const audio = ensureContext();
    if (!audio || muted) return;

    if (!noiseBuffer) {
      // One second of noise, made once; each hit plays a random slice of it
      noiseBuffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }

    const src = audio.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.1;

    const env = audio.createGain();
    const now = audio.currentTime;
    env.gain.setValueAtTime(gain, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(sfxGain);
    src.start(now, Math.random() * Math.max(0, 1 - duration - 0.02));
    src.stop(now + duration + 0.02);
  }

  const later = (delay) => (ctx ? ctx.currentTime + delay : 0);

  let lastRefractAt = 0;
  function playTechnique(name) {
    if (!ensureContext()) return;
    if (name === 'refraction') {
      // Fires with nearly every shot, so keep it to a light glint now and then
      if (ctx.currentTime - lastRefractAt < 0.12) return;
      lastRefractAt = ctx.currentTime;
      playTone({ freq: 1320, endFreq: 1760, type: 'sine', duration: 0.06, gain: 0.06, pitchJitter: 0.04 });
    } else if (name === 'billiards' || name === 'crossfire') {
      playTone({ freq: 520, endFreq: 190, type: 'square', duration: 0.09, gain: 0.14, pitchJitter: 0.08 });
    } else if (name === 'shatter') {
      playNoise({ duration: 0.25, gain: 0.22, filterFreq: 4200 });
      playTone({ freq: 1800, endFreq: 700, type: 'triangle', duration: 0.18, gain: 0.14, pitchJitter: 0.05 });
    } else {
      // discharge, loop, supernova, flashover: a deep swell
      duckMusic(-8, 0.5);
      playTone({ freq: name === 'supernova' ? 110 : 170, endFreq: 44, type: 'sawtooth', duration: 0.45, gain: 0.28, pitchJitter: 0.02 });
      playNoise({ duration: 0.35, gain: 0.2, filterFreq: name === 'discharge' ? 2200 : 800 });
    }
  }

  function handleGameEvent(type, detail = {}) {
    if (muted) return;
    switch (type) {
      case 'cannon_fire': {
        const hi = detail.zone === 'overclock' || detail.zone === 'critical';
        playTone({
          freq: hi ? 640 : 510,
          endFreq: hi ? 210 : 175,
          type: hi ? 'sawtooth' : 'triangle',
          duration: 0.075,
          gain: 0.12,
          pitchJitter: 0.06,
        });
        break;
      }
      case 'overclock_enter':
        playTone({ freq: 440, endFreq: 880, type: 'sine', duration: 0.18, gain: 0.2, pitchJitter: 0 });
        break;
      case 'overheat_lockout':
        duckMusic(-8, 0.45);
        playTone({ freq: 240, endFreq: 85, type: 'sawtooth', duration: 0.36, gain: 0.26, pitchJitter: 0.02 });
        playNoise({ duration: 0.25, gain: 0.2, filterFreq: 750 });
        break;
      case 'heat_critical':
        for (const delay of [0, 0.12]) {
          playTone({ freq: 740, endFreq: 740, type: 'square', duration: 0.07, gain: 0.11, pitchJitter: 0, when: later(delay) });
        }
        break;
      case 'sniper_charge':
        playTone({ freq: 520, endFreq: 1500, type: 'sine', duration: 0.9, gain: 0.07, pitchJitter: 0.03 });
        break;
      case 'lunge_windup':
        playTone({ freq: 90, endFreq: 260, type: 'sawtooth', duration: 0.48, gain: 0.2, pitchJitter: 0 });
        break;
      case 'core_absorb':
        playTone({ freq: 300 + detail.charge * 60, endFreq: 380 + detail.charge * 60, type: 'sine', duration: 0.08, gain: 0.13, pitchJitter: 0 });
        break;
      case 'technique':
        playTechnique(detail.name);
        break;
      case 'pull_windup':
        duckMusic(-8, 0.6);
        playTone({ freq: 420, endFreq: 60, type: 'sine', duration: 0.7, gain: 0.24, pitchJitter: 0 });
        break;
      case 'ring_fire':
        playTone({ freq: 300, endFreq: 120, type: 'triangle', duration: 0.25, gain: 0.18, pitchJitter: 0.02 });
        break;
      case 'chain':
        playTone({ freq: 659.25, endFreq: 1318.5, type: 'triangle', duration: 0.2, gain: 0.18, pitchJitter: 0 });
        break;
      case 'beam_charge':
        duckMusic(-8, 0.6);
        playTone({ freq: 110, endFreq: 880, type: 'sawtooth', duration: 0.92, gain: 0.16, pitchJitter: 0 });
        break;
      case 'beam_fire':
        playTone({ freq: 160, endFreq: 95, type: 'sawtooth', duration: 1.5, gain: 0.22, pitchJitter: 0 });
        playNoise({ duration: 0.9, gain: 0.14, filterFreq: 1800 });
        break;
      case 'wave_start':
        if (detail.isBossWave) {
          duckMusic(-8, 0.6);
          for (const delay of [0, 0.28]) {
            playTone({ freq: 196, endFreq: 147, type: 'sawtooth', duration: 0.24, gain: 0.22, pitchJitter: 0, when: later(delay) });
          }
        } else {
          playTone({ freq: 330, endFreq: 440, type: 'triangle', duration: 0.16, gain: 0.13, pitchJitter: 0 });
        }
        break;
      case 'weapon_jammed':
        playTone({ freq: 130, endFreq: 110, type: 'square', duration: 0.06, gain: 0.1, pitchJitter: 0.02 });
        break;
      case 'dash':
        playTone({ freq: 300, endFreq: 760, type: 'sine', duration: 0.12, gain: 0.17, pitchJitter: 0.04 });
        playNoise({ duration: 0.09, gain: 0.1, filterFreq: 2400 });
        break;
      case 'core_anchor':
        playTone({ freq: 360, endFreq: 220, type: 'triangle', duration: 0.13, gain: 0.2, pitchJitter: 0.02 });
        break;
      case 'core_recall':
        playTone({ freq: 260, endFreq: 920, type: 'sawtooth', duration: 0.18, gain: 0.2, pitchJitter: 0.03 });
        break;
      case 'nova_vent':
        duckMusic(-10, 0.5);
        playTone({
          freq: detail.cryo ? 520 : 190,
          endFreq: detail.cryo ? 180 : 52,
          type: 'sawtooth',
          duration: 0.35,
          gain: 0.28,
          pitchJitter: 0.02,
        });
        playNoise({ duration: 0.28, gain: 0.24, filterFreq: detail.cryo ? 2600 : 950 });
        break;
      case 'tether_kill':
        playTone({ freq: 720, endFreq: 320, type: 'sawtooth', duration: 0.11, gain: 0.17, pitchJitter: 0.06 });
        break;
      case 'enemy_kill':
        playTone({ freq: 280, endFreq: 95, type: 'triangle', duration: 0.11, gain: 0.15, pitchJitter: 0.07 });
        break;
      case 'boss_kill':
        duckMusic(-12, 0.7);
        playTone({ freq: 220, endFreq: 45, type: 'sawtooth', duration: 0.55, gain: 0.32, pitchJitter: 0 });
        playNoise({ duration: 0.45, gain: 0.26, filterFreq: 680 });
        break;
      case 'shield_deflect':
        playTone({ freq: 980, endFreq: 1250, type: 'sine', duration: 0.055, gain: 0.09, pitchJitter: 0.05 });
        break;
      case 'projectile_vaporized':
        playTone({ freq: 880, endFreq: 1320, type: 'sine', duration: 0.07, gain: 0.12, pitchJitter: 0.05 });
        break;
      case 'plasma_arc':
        playTone({ freq: 1150, endFreq: 420, type: 'square', duration: 0.07, gain: 0.1, pitchJitter: 0.08 });
        break;
      case 'pickup_flux':
        playTone({ freq: 660, endFreq: 880, type: 'sine', duration: 0.06, gain: 0.08, pitchJitter: 0.05 });
        break;
      case 'level_up': {
        duckMusic(-7, 0.4);
        const audio = ensureContext();
        playTone({ freq: 440, endFreq: 554.37, type: 'triangle', duration: 0.14, gain: 0.2, pitchJitter: 0 });
        if (audio) {
          playTone({
            freq: 659.25,
            endFreq: 880,
            type: 'triangle',
            duration: 0.22,
            gain: 0.22,
            pitchJitter: 0,
            when: audio.currentTime + 0.09,
          });
        }
        break;
      }
      case 'training_step':
        playTone({ freq: 523.25, endFreq: 783.99, type: 'triangle', duration: 0.2, gain: 0.18, pitchJitter: 0 });
        break;
      case 'first_sight':
        playTone({ freq: 440, endFreq: 440, type: 'sine', duration: 0.12, gain: 0.1, pitchJitter: 0 });
        break;
      case 'contract':
        for (const [i, freq] of [523.25, 659.25, 783.99, 1046.5].entries()) {
          playTone({ freq, endFreq: freq, type: 'triangle', duration: 0.18, gain: 0.16, pitchJitter: 0, when: later(i * 0.09) });
        }
        break;
      case 'pact_offer':
        duckMusic(-10, 0.8);
        for (const [i, freq] of [220, 261.63, 311.13].entries()) {
          playTone({ freq, endFreq: freq, type: 'triangle', duration: 0.6, gain: 0.14, pitchJitter: 0, when: later(i * 0.12) });
        }
        break;
      case 'pact_chosen':
        playTone({ freq: detail.id ? 130 : 392, endFreq: detail.id ? 65 : 587.33, type: detail.id ? 'sawtooth' : 'sine', duration: 0.4, gain: 0.22, pitchJitter: 0 });
        break;
      case 'reroll':
        playTone({ freq: 392, endFreq: 587.33, type: 'triangle', duration: 0.12, gain: 0.15, pitchJitter: 0 });
        break;
      case 'upgrade_selected':
      case 'workshop_purchase':
        playTone({ freq: 523.25, endFreq: 783.99, type: 'sine', duration: 0.15, gain: 0.18, pitchJitter: 0 });
        break;
      case 'shield_hit':
        playTone({ freq: 420, endFreq: 210, type: 'sine', duration: 0.12, gain: 0.2, pitchJitter: 0.03 });
        break;
      case 'hull_hit':
        duckMusic(-6, 0.3);
        playTone({ freq: 150, endFreq: 58, type: 'sawtooth', duration: 0.2, gain: 0.26, pitchJitter: 0.03 });
        playNoise({ duration: 0.14, gain: 0.18, filterFreq: 600 });
        break;
      case 'game_over':
        duckMusic(-12, 0.8);
        playTone({ freq: 293.66, endFreq: 146.83, type: 'sawtooth', duration: 0.48, gain: 0.26, pitchJitter: 0 });
        break;
      default:
        break;
    }
  }

  // Adaptive 124 BPM synth pulse (layer 1: sub-bass groove; layer 2: overclock shimmer arp; layer 3: boss accent)
  // Four two-bar phrases (Am, F, C, G) so a ten-minute run doesn't sit on one bar
  const PHRASES = [
    { bass: [110, 110, 130.81, 110, 146.83, 130.81, 98, 98], arp: [440, 523.25, 659.25, 587.33, 659.25, 783.99, 659.25, 523.25] },
    { bass: [87.31, 87.31, 110, 87.31, 130.81, 110, 87.31, 98], arp: [440, 523.25, 698.46, 523.25, 698.46, 880, 698.46, 523.25] },
    { bass: [130.81, 130.81, 98, 130.81, 164.81, 130.81, 98, 98], arp: [392, 523.25, 659.25, 523.25, 659.25, 783.99, 659.25, 523.25] },
    { bass: [98, 98, 123.47, 98, 146.83, 123.47, 98, 98], arp: [392, 493.88, 587.33, 493.88, 587.33, 783.99, 587.33, 493.88] },
  ];
  const STEP_SEC = 60 / 124 / 2; // 8th notes at 124 BPM

  function scheduleMusic() {
    if (!ctx || muted || musicOff || !musicState.playing) return;
    while (nextNoteTime < ctx.currentTime + 0.16) {
      const idx = stepIndex % 8;
      const phrase = PHRASES[Math.floor(stepIndex / 16) % PHRASES.length];
      const bassFreq = musicState.isBoss ? PHRASES[0].bass[idx] * 0.89 : phrase.bass[idx];
      playTone({
        freq: bassFreq,
        endFreq: bassFreq * 0.98,
        type: musicState.isBoss ? 'sawtooth' : 'triangle',
        duration: STEP_SEC * 0.72,
        gain: 0.16,
        pitchJitter: 0,
        bus: 'music',
        when: nextNoteTime,
      });

      if (musicState.zone === 'overclock' || musicState.zone === 'critical') {
        playTone({
          freq: phrase.arp[idx],
          endFreq: phrase.arp[idx],
          type: 'sine',
          duration: STEP_SEC * 0.48,
          gain: musicState.zone === 'critical' ? 0.11 : 0.08,
          pitchJitter: 0,
          bus: 'music',
          when: nextNoteTime,
        });
      }

      nextNoteTime += STEP_SEC;
      stepIndex += 1;
    }
  }

  function syncMusicState({ playing, zone, isBoss }) {
    musicState.playing = Boolean(playing);
    musicState.zone = zone || 'cold';
    musicState.isBoss = Boolean(isBoss);

    if (musicState.playing && ctx && !muted) {
      if (nextNoteTime < ctx.currentTime) {
        nextNoteTime = ctx.currentTime + 0.03;
      }
      if (!schedulerId) {
        schedulerId = setInterval(scheduleMusic, 60);
      }
    } else if (schedulerId) {
      clearInterval(schedulerId);
      schedulerId = null;
    }
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (muted && schedulerId) {
      clearInterval(schedulerId);
      schedulerId = null;
    }
    applyVolumes();
    return muted;
  }

  function setMusicOff(off) {
    musicOff = Boolean(off);
    applyVolumes();
  }

  function unlock() {
    ensureContext();
  }

  return {
    unlock,
    handleGameEvent,
    syncMusicState,
    setMuted,
    setMusicOff,
    isMuted: () => muted,
  };
}

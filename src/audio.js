/* ------------------------------------------------------------------ */
/*  Procedural sound with the Web Audio API.                           */
/*  No audio files are loaded: every sound is built from oscillators   */
/*  and noise buffers at runtime.                                      */
/* ------------------------------------------------------------------ */

const MUTE_KEY = 'midnight-mile-muted';

function loadMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMuted(muted) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    /* storage can be blocked in private windows */
  }
}

export function createAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let engine = null;
  let skid = null;
  let rain = null;
  let muted = loadMuted();
  let engineOn = false;
  const stats = { clicks: 0, lowTones: 0, goTones: 0 };

  // Smoothed control values (target -> current) so the sound never clicks.
  const sm = { rpm: 0.95, load: 0, drift: 0, wet: 1 };

  function noiseSource() {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    src.start();
    return src;
  }

  function build() {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 20;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    master.connect(comp);
    comp.connect(ctx.destination);

    const len = Math.floor(ctx.sampleRate * 2);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    /* ---------------- engine: layered oscillators + low-pass --- */
    const engOut = ctx.createGain();
    engOut.gain.value = 0;
    engOut.connect(master);

    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = i / 511.5 - 1;
      curve[i] = Math.tanh(x * 2.4);
    }
    shaper.curve = curve;
    shaper.oversample = '2x';

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    lp.Q.value = 1.1;

    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    mix.connect(shaper);
    shaper.connect(lp);
    lp.connect(engOut);

    const mkOsc = (type, gain, detune = 0) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g);
      g.connect(mix);
      osc.start();
      return { osc };
    };

    engine = {
      out: engOut,
      lp,
      a: mkOsc('sawtooth', 0.55),
      b: mkOsc('square', 0.34, -8),
      c: mkOsc('sawtooth', 0.2, 9),
      sub: mkOsc('sine', 0.7),
    };

    /* ---------------- tire skid: band-passed noise + squeal -- */
    const skidOut = ctx.createGain();
    skidOut.gain.value = 0;
    skidOut.connect(master);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 950;
    bp.Q.value = 1.6;
    const n1 = noiseSource();
    n1.connect(bp);
    bp.connect(skidOut);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    hp.Q.value = 0.7;
    const n2g = ctx.createGain();
    n2g.gain.value = 0.45;
    const n2 = noiseSource();
    n2.connect(n2g);
    n2g.connect(hp);
    hp.connect(skidOut);

    const squeal = ctx.createOscillator();
    squeal.type = 'sawtooth';
    squeal.frequency.value = 560;
    const sqBand = ctx.createBiquadFilter();
    sqBand.type = 'bandpass';
    sqBand.frequency.value = 1100;
    sqBand.Q.value = 5;
    const sqGain = ctx.createGain();
    sqGain.gain.value = 0.45;
    squeal.connect(sqBand);
    sqBand.connect(sqGain);
    sqGain.connect(skidOut);
    squeal.start();

    // fast vibrato makes the squeal wobble like rubber on tarmac
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 31;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 26;
    lfo.connect(lfoGain);
    lfoGain.connect(squeal.frequency);
    lfo.start();

    skid = { out: skidOut, bp, hp, squeal };

    /* ---------------- rain: hiss + low rumble ---------------- */
    const rainOut = ctx.createGain();
    rainOut.gain.value = 0;
    rainOut.connect(master);

    const rHi = ctx.createBiquadFilter();
    rHi.type = 'highpass';
    rHi.frequency.value = 650;
    rHi.Q.value = 0.5;
    const rLo = ctx.createBiquadFilter();
    rLo.type = 'lowpass';
    rLo.frequency.value = 5600;
    const rn1 = noiseSource();
    rn1.connect(rHi);
    rHi.connect(rLo);
    rLo.connect(rainOut);

    const rLo2 = ctx.createBiquadFilter();
    rLo2.type = 'lowpass';
    rLo2.frequency.value = 380;
    const rn2 = noiseSource();
    rn2.connect(rLo2);
    rLo2.connect(rainOut);

    rain = { out: rainOut };
  }

  function t0() {
    return ctx ? ctx.currentTime : 0;
  }

  function ramp(param, value, tc = 0.05) {
    param.setTargetAtTime(value, t0(), tc);
  }

  function blip(freq, freqEnd, dur, vol, type = 'sine', delay = 0) {
    if (!ctx || muted) return;
    const start = t0() + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.04);
  }

  const api = {
    get ready() {
      return Boolean(ctx);
    },

    /** Must run inside a user gesture (click, tap or key press). */
    unlock() {
      if (!AC) return;
      if (!ctx) build();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    },

    isMuted() {
      return muted;
    },

    setMuted(v) {
      muted = Boolean(v);
      saveMuted(muted);
      if (master) ramp(master.gain, muted ? 0 : 0.8, 0.025);
    },

    toggleMuted() {
      api.setMuted(!muted);
      return muted;
    },

    /** Short UI click. */
    click() {
      stats.clicks++;
      if (!ctx) return;
      blip(720, 1180, 0.055, 0.09, 'triangle');
      blip(360, 520, 0.04, 0.045, 'sine');
    },

    /** Countdown beep; go=true plays the longer, higher GO tone. */
    countdownTone(go) {
      if (go) stats.goTones++;
      else stats.lowTones++;
      if (!ctx) return;
      if (go) {
        blip(880, 0, 0.5, 0.2, 'square');
        blip(1320, 0, 0.5, 0.09, 'sine');
      } else {
        blip(440, 0, 0.18, 0.18, 'square');
        blip(660, 0, 0.16, 0.07, 'sine');
      }
    },

    /**
     * Call once per frame.
     * p = { rpm, load, drift, wet, engineOn }
     */
    update(dt, p) {
      const step = Math.max(dt, 0.001);
      sm.rpm += ((p.rpm ?? 0.95) - sm.rpm) * (1 - Math.exp(-step * 9));
      sm.load += ((p.load ?? 0) - sm.load) * (1 - Math.exp(-step * 9));
      sm.drift += ((p.drift ?? 0) - sm.drift) * (1 - Math.exp(-step * 14));
      sm.wet += ((p.wet ?? 0) - sm.wet) * (1 - Math.exp(-step * 2.2));
      engineOn = Boolean(p.engineOn);
      if (!ctx) return;

      // engine
      const f = 34 + sm.rpm * 22;
      ramp(engine.a.osc.frequency, f, 0.035);
      ramp(engine.b.osc.frequency, f * 0.5, 0.035);
      ramp(engine.c.osc.frequency, f * 2.004, 0.035);
      ramp(engine.sub.osc.frequency, f * 0.5, 0.035);
      ramp(engine.lp.frequency, 240 + sm.rpm * 150 + sm.load * 1250, 0.04);
      ramp(engine.out.gain, engineOn ? 0.045 + sm.load * 0.13 + sm.rpm * 0.015 : 0, 0.05);

      // tire skid
      const sk = Math.pow(Math.max(0, Math.min(1, sm.drift)), 1.15);
      ramp(skid.out.gain, sk * 0.34, 0.03);
      ramp(skid.bp.frequency, 820 + sk * 700 + sm.rpm * 55, 0.05);
      ramp(skid.hp.frequency, 2400 + sk * 1400, 0.05);
      ramp(skid.squeal.detune, sk * 180, 0.06);

      // rain
      ramp(rain.out.gain, sm.wet * 0.085, 0.2);
    },

    /** Read-only view for debugging / checks. */
    _debug() {
      return {
        state: ctx ? ctx.state : 'none',
        muted,
        engineOn,
        sm: { ...sm },
        engineGain: engine ? engine.out.gain.value : 0,
        skidGain: skid ? skid.out.gain.value : 0,
        rainGain: rain ? rain.out.gain.value : 0,
        masterGain: master ? master.gain.value : 0,
        stats: { ...stats },
      };
    },
  };

  return api;
}

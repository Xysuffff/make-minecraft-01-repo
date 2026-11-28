// HOLLOWFALL — a tiny WebAudio synth. No files, no samples: every sound is an oscillator,
// a noise burst or both. The context is created on the first user gesture (browsers demand it)
// and every method no-ops safely before that, so the game can call audio from anywhere.

import { hashUnit } from './random.js';

export function createAudio() {
  let ctx = null;
  let master = null;
  let noise = null;
  let muted = false;
  let lastRumble = -1;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.3;
    master.connect(ctx.destination);
    noise = makeNoise(ctx, 1.2);
    return ctx;
  }

  function makeNoise(context, seconds) {
    const length = Math.floor(context.sampleRate * seconds);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    // A deterministic noise bed, built from the same hash the world uses.
    for (let i = 0; i < length; i++) {
      data[i] = hashUnit(i, 3, 77) * 2 - 1;
    }
    return buffer;
  }

  function gain(value) {
    const g = ctx.createGain();
    g.gain.value = value;
    g.connect(master);
    return g;
  }

  function tone(freq, opts = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const peak = opts.gain ?? 0.2;
    const dur = opts.dur ?? 0.2;
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (opts.to && opts.to !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t + dur);
    }
    const attack = opts.attack ?? 0.006;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(peak, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = env;
    if (opts.filter) {
      const filter = ctx.createBiquadFilter();
      filter.type = opts.filter;
      filter.frequency.setValueAtTime(opts.cutoff ?? 1200, t);
      if (opts.cutoffTo) filter.frequency.exponentialRampToValueAtTime(opts.cutoffTo, t + dur);
      filter.Q.value = opts.q ?? 1;
      env.connect(filter);
      node = filter;
    }
    osc.connect(env);
    node.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function hiss(opts = {}) {
    if (!ctx || !noise) return;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const dur = opts.dur ?? 0.2;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filter ?? 'bandpass';
    const f0 = Math.max(30, opts.from ?? 900);
    const f1 = Math.max(30, opts.to ?? f0);
    filter.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) filter.frequency.exponentialRampToValueAtTime(f1, t + dur);
    filter.Q.value = opts.q ?? 1.2;
    const env = ctx.createGain();
    const peak = opts.gain ?? 0.16;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(peak, t + (opts.attack ?? 0.008));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(env);
    env.connect(master);
    src.start(t, hashUnit(Math.floor(t * 1000), 1, 5) * 0.5);
    src.stop(t + dur + 0.03);
  }

  const api = {
    get ready() {
      return !!ctx;
    },
    get muted() {
      return muted;
    },
    unlock() {
      const context = ensure();
      if (context && context.state === 'suspended') context.resume().catch(() => {});
      return !!context;
    },
    setMuted(value) {
      muted = !!value;
      if (master) master.gain.value = muted ? 0 : 0.3;
    },
    toggleMuted() {
      api.setMuted(!muted);
      if (!muted) api.ui();
      return muted;
    },

    dig() {
      if (!ctx) return;
      tone(150, { type: 'sine', to: 62, dur: 0.11, gain: 0.26 });
      hiss({ dur: 0.08, from: 1400, to: 500, gain: 0.12, q: 0.8 });
    },
    place() {
      if (!ctx) return;
      tone(320, { type: 'triangle', to: 210, dur: 0.07, gain: 0.18 });
      hiss({ dur: 0.04, from: 2600, to: 1400, gain: 0.07, q: 2 });
    },
    empty() {
      if (!ctx) return;
      tone(140, { type: 'square', dur: 0.05, gain: 0.05 });
    },
    ui() {
      if (!ctx) return;
      tone(520, { type: 'triangle', to: 700, dur: 0.07, gain: 0.07 });
    },
    chime(step = 0) {
      if (!ctx) return;
      const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
      const base = notes[Math.min(notes.length - 1, Math.max(0, step))];
      tone(base, { type: 'triangle', dur: 0.55, gain: 0.2, attack: 0.01 });
      tone(base * 1.5, { type: 'sine', dur: 0.45, gain: 0.11, delay: 0.085 });
      tone(base * 2, { type: 'sine', dur: 0.7, gain: 0.05, delay: 0.02 });
      hiss({ dur: 0.25, from: 3200, to: 5200, gain: 0.02, q: 0.7 });
    },
    flip() {
      if (!ctx) return;
      hiss({ dur: 0.34, from: 260, to: 2400, gain: 0.16, q: 2.4, attack: 0.04 });
      tone(220, { type: 'sine', to: 440, dur: 0.34, gain: 0.06 });
      tone(440, { type: 'triangle', to: 660, dur: 0.28, gain: 0.04, delay: 0.04 });
    },
    snap() {
      if (!ctx) return;
      hiss({ dur: 0.26, from: 2200, to: 180, gain: 0.15, q: 1.4 });
      tone(120, { type: 'sine', to: 58, dur: 0.3, gain: 0.2 });
    },
    rumble(intensity = 1) {
      if (!ctx) return;
      const now = ctx.currentTime;
      if (now - lastRumble < 0.22) return;
      lastRumble = now;
      hiss({ dur: 0.42, from: 90, to: 60, gain: 0.1 * Math.min(1, intensity), filter: 'lowpass', q: 0.8 });
      tone(58, { type: 'sine', to: 44, dur: 0.5, gain: 0.08 * Math.min(1, intensity) });
    },
    fail() {
      if (!ctx) return;
      tone(196, { type: 'sawtooth', to: 58, dur: 0.85, gain: 0.16, filter: 'lowpass', cutoff: 900, cutoffTo: 180 });
      tone(98, { type: 'square', to: 40, dur: 0.9, gain: 0.08, delay: 0.05 });
      hiss({ dur: 0.7, from: 500, to: 80, gain: 0.1, filter: 'lowpass' });
    },
    dawn() {
      if (!ctx) return;
      const chord = [261.63, 329.63, 392.0, 523.25];
      chord.forEach((f, i) => {
        tone(f, { type: 'triangle', dur: 2.4, gain: 0.085, delay: i * 0.12, attack: 0.25 });
        tone(f * 2, { type: 'sine', dur: 2.0, gain: 0.03, delay: 0.3 + i * 0.1, attack: 0.3 });
      });
      hiss({ dur: 1.6, from: 1800, to: 4200, gain: 0.02, q: 0.6, attack: 0.4 });
    },
  };

  return api;
}

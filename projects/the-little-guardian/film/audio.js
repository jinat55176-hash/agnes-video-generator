// audio.js — the film's original score and sound design, synthesised in Web Audio.
//
// Nothing is sampled: pads, strings, harp, bells, timpani, choir, wind, rain, water,
// footsteps, thunder and the creature's voice are all generated live and scheduled
// against the film clock, so picture and sound stay locked when scrubbing.

import { clamp, rng, hash } from './core.js';
import { shotAt } from './shots.js';

/* --------------------------------------------------------------- pitch utils */

const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const midiOf = (n) => {
  const m = /^([A-G]#?)(-?\d)$/.exec(n);
  if (!m) return 60;
  return 12 * (parseInt(m[2], 10) + 1) + NOTE[m[1]];
};
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const T = (name) => hz(midiOf(name));

/* ------------------------------------------------------------- the moods */

const MOODS = {
  wonder: {
    bpm: 66,
    prog: [['D3', 'F3', 'A3', 'C4'], ['A#2', 'D3', 'F3', 'A3'], ['F2', 'A2', 'C3', 'E3'], ['C3', 'E3', 'G3', 'B3']],
    pad: 0.16, arp: 0.09, mel: 0.1, perc: 'none', bright: 0.5,
  },
  tender: {
    bpm: 62,
    prog: [['A#2', 'D3', 'F3', 'A3'], ['F2', 'A2', 'C3', 'F3'], ['C3', 'E3', 'G3', 'C4'], ['D3', 'F3', 'A3', 'C4']],
    pad: 0.18, arp: 0.08, mel: 0.12, perc: 'none', bright: 0.4,
  },
  joy: {
    bpm: 92,
    prog: [['F2', 'C3', 'F3', 'A3'], ['C3', 'G3', 'C4', 'E4'], ['D3', 'A3', 'D4', 'F4'], ['A#2', 'F3', 'A#3', 'D4']],
    pad: 0.1, arp: 0.11, mel: 0.13, perc: 'light', bright: 0.8,
  },
  danger: {
    bpm: 84,
    prog: [['D2', 'D3', 'F3', 'A3'], ['D2', 'D3', 'F3', 'G#3'], ['G2', 'D3', 'G3', 'A#3'], ['A2', 'E3', 'A3', 'C#4']],
    pad: 0.2, arp: 0.05, mel: 0.05, perc: 'heavy', bright: 0.25,
  },
  mystery: {
    bpm: 60,
    prog: [['A#1', 'F3', 'A3', 'C4'], ['F2', 'C4', 'E4', 'A4'], ['G2', 'D4', 'G4', 'B4'], ['E2', 'B3', 'E4', 'G#4']],
    pad: 0.2, arp: 0.1, mel: 0.08, perc: 'none', bright: 0.35,
  },
  awe: {
    bpm: 56,
    prog: [['D3', 'A3', 'D4', 'F4'], ['A#2', 'F3', 'A#3', 'D4'], ['F2', 'C3', 'F3', 'A3'], ['C3', 'G3', 'C4', 'E4']],
    pad: 0.24, arp: 0.09, mel: 0.14, perc: 'none', bright: 0.9,
  },
  triumph: {
    bpm: 88,
    prog: [['F2', 'F3', 'A3', 'C4'], ['C3', 'C4', 'E4', 'G4'], ['D3', 'D4', 'F4', 'A4'], ['A#2', 'A#3', 'D4', 'F4']],
    pad: 0.18, arp: 0.12, mel: 0.16, perc: 'full', bright: 1,
  },
  climax: {
    bpm: 92,
    prog: [['F2', 'F3', 'A3', 'C4'], ['D3', 'D4', 'F4', 'A4'], ['A#2', 'A#3', 'D4', 'F4'], ['C3', 'C4', 'E4', 'G4']],
    pad: 0.22, arp: 0.13, mel: 0.18, perc: 'full', bright: 1,
  },
  farewell: {
    bpm: 58,
    prog: [['D3', 'F3', 'A3', 'D4'], ['A#2', 'D3', 'F3', 'A3'], ['F2', 'A2', 'C3', 'F3'], ['A2', 'C3', 'E3', 'A3']],
    pad: 0.2, arp: 0.08, mel: 0.13, perc: 'none', bright: 0.55,
  },
  epilogue: {
    bpm: 54,
    prog: [['F2', 'C3', 'F3', 'A3'], ['A#2', 'F3', 'A#3', 'D4'], ['D3', 'A3', 'D4', 'F4'], ['C3', 'G3', 'C4', 'E4']],
    pad: 0.22, arp: 0.07, mel: 0.12, perc: 'none', bright: 0.7,
  },
};

/* ------------------------------------------------------------------ score */

export class Score {
  constructor(timeline) {
    this.tl = timeline;
    this.ctx = null;
    this.ready = false;
    this.volume = 0.8;
    this.lastFilm = -1;
    this.nextBeat = 0;
    this.cueIndex = 0;
    this.cues = [];
    this.muted = false;
    this.buildCues();
  }

  buildCues() {
    const cues = [];
    for (const shot of this.tl.shots) {
      if (shot.sfx) {
        for (const [u, name, opts] of shot.sfx) {
          cues.push({ t: shot.start + clamp(u) * shot.dur, name, opts: opts || {} });
        }
      }
      if (shot.steps) {
        const step = 1 / (shot.steps.rate || 1.6);
        for (let tt = 0.25; tt < shot.dur - 0.1; tt += step) {
          cues.push({ t: shot.start + tt, name: shot.steps.run ? 'stepRun' : 'step', opts: { gain: shot.steps.gain || 0.4 } });
        }
      }
    }
    cues.sort((a, b) => a.t - b.t);
    this.cues = cues;
  }

  async init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.knee.value = 18;
    this.comp.ratio.value = 3;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.3;
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);

    this.recordDest = ctx.createMediaStreamDestination();
    this.comp.connect(this.recordDest);

    // reverb
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeIR(3.1, 2.6);
    this.revGain = ctx.createGain();
    this.revGain.gain.value = 0.5;
    this.reverb.connect(this.revGain);
    this.revGain.connect(this.master);

    this.noiseBuf = this.makeNoise(3);
    this.buildBeds();
    this.ready = true;
  }

  makeNoise(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    const r = rng(99);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = r() * 2 - 1;
        last = last * 0.86 + white * 0.14;
        d[i] = last * 2.2;
      }
    }
    return buf;
  }

  makeIR(seconds, decay) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    const r = rng(7);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (r() * 2 - 1) * Math.pow(1 - t, decay) * (1 - t * 0.2);
      }
    }
    return buf;
  }

  /* -------------------------------------------------------------- beds */

  bedNoise({ type = 'bandpass', freq = 600, q = 1, lfo = null }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.value = freq;
    filt.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filt);
    filt.connect(gain);
    gain.connect(this.master);
    src.start();
    let lfoOsc = null;
    if (lfo) {
      lfoOsc = ctx.createOscillator();
      lfoOsc.frequency.value = lfo.rate || 0.15;
      const lg = ctx.createGain();
      lg.gain.value = lfo.depth || 200;
      lfoOsc.connect(lg);
      lg.connect(filt.frequency);
      lfoOsc.start();
    }
    return { gain, filt, src, lfoOsc };
  }

  buildBeds() {
    const ctx = this.ctx;
    this.beds = {
      wind: this.bedNoise({ type: 'bandpass', freq: 420, q: 0.7, lfo: { rate: 0.11, depth: 260 } }),
      rain: this.bedNoise({ type: 'highpass', freq: 2200, q: 0.6 }),
      water: this.bedNoise({ type: 'bandpass', freq: 1100, q: 1.2, lfo: { rate: 0.7, depth: 380 } }),
      birds: this.bedNoise({ type: 'bandpass', freq: 3600, q: 2.4, lfo: { rate: 0.9, depth: 600 } }),
    };
    // magical shimmer bed: two soft high sines with slow tremolo
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.value = 0;
    shimmerGain.connect(this.master);
    shimmerGain.connect(this.reverb);
    for (const f of [1760, 2640, 3520]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.012;
      const trem = ctx.createOscillator();
      trem.frequency.value = 0.17 + f * 0.00003;
      const tg = ctx.createGain();
      tg.gain.value = 0.01;
      trem.connect(tg);
      tg.connect(g.gain);
      o.connect(g);
      g.connect(shimmerGain);
      o.start();
      trem.start();
    }
    this.beds.magic = { gain: shimmerGain };
  }

  setBeds(targets) {
    const now = this.ctx.currentTime;
    const map = {
      wind: clamp(targets.wind == null ? 0.1 : targets.wind) * 0.16,
      rain: clamp(targets.rain == null ? 0 : targets.rain) * 0.13,
      water: clamp(targets.water == null ? 0 : targets.water) * 0.1,
      birds: clamp(targets.birds == null ? 0 : targets.birds) * 0.03,
      magic: clamp(targets.magic == null ? 0 : targets.magic) * 0.55,
    };
    for (const k of Object.keys(this.beds)) {
      const g = this.beds[k].gain;
      g.gain.setTargetAtTime(map[k] == null ? 0 : map[k], now, 0.5);
    }
  }

  setVolume(v) {
    this.volume = clamp(v);
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.1);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.08);
    return this.muted;
  }

  /* ------------------------------------------------------------ helpers */

  at(filmT) {
    return this.ctx.currentTime + (filmT - this.lastFilm);
  }

  env(gain, t, attack, decay, peak, sustain = 0.0001, hold = 0) {
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    if (hold > 0) gain.gain.setValueAtTime(Math.max(0.0002, peak), t + attack + hold);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + attack + hold + decay);
  }

  out(node, wet = 0.35) {
    node.connect(this.master);
    if (wet > 0) {
      const s = this.ctx.createGain();
      s.gain.value = wet;
      node.connect(s);
      s.connect(this.reverb);
    }
  }

  /* -------------------------------------------------------- instruments */

  pad(notes, t, dur, gain, bright = 0.5) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 700 + bright * 1800;
    filt.Q.value = 0.6;
    filt.connect(g);
    this.out(g, 0.45);
    for (const n of notes) {
      for (const det of [-6, 5]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = T(n);
        o.detune.value = det;
        const og = ctx.createGain();
        og.gain.value = 1 / (notes.length * 2.4);
        o.connect(og);
        og.connect(filt);
        o.start(t);
        o.stop(t + dur + 2.2);
      }
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(1.6, dur * 0.5));
    g.gain.setValueAtTime(Math.max(0.0002, gain), t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 1.9);
    // filter drift
    filt.frequency.setValueAtTime(600 + bright * 1200, t);
    filt.frequency.linearRampToValueAtTime(900 + bright * 2600, t + dur * 0.7);
  }

  pluck(note, t, gain, dur = 1.5) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = T(note);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = T(note) * 2.002;
    const g = ctx.createGain();
    const g2 = ctx.createGain();
    g2.gain.value = 0.3;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 3200;
    o.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(filt);
    const out = ctx.createGain();
    out.gain.value = 0.0001;
    filt.connect(out);
    this.out(out, 0.4);
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.008);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t);
    o2.start(t);
    o.stop(t + dur + 0.1);
    o2.stop(t + dur + 0.1);
  }

  bell(note, t, gain, dur = 3.2) {
    const ctx = this.ctx;
    const car = ctx.createOscillator();
    car.type = 'sine';
    car.frequency.value = T(note);
    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.value = T(note) * 2.01;
    const modG = ctx.createGain();
    modG.gain.value = T(note) * 0.9;
    mod.connect(modG);
    modG.connect(car.frequency);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    car.connect(g);
    this.out(g, 0.7);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    modG.gain.setValueAtTime(T(note) * 0.9, t);
    modG.gain.exponentialRampToValueAtTime(1, t + dur * 0.6);
    car.start(t);
    mod.start(t);
    car.stop(t + dur + 0.1);
    mod.stop(t + dur + 0.1);
  }

  timpani(t, gain = 0.3) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.5);
    const g = ctx.createGain();
    o.connect(g);
    this.out(g, 0.5);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    o.start(t);
    o.stop(t + 1.2);
    this.noiseHit(t, { dur: 0.25, freq: 300, type: 'lowpass', gain: gain * 0.5, wet: 0.5 });
  }

  noiseHit(t, o = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = o.type || 'bandpass';
    filt.frequency.value = o.freq || 1200;
    filt.Q.value = o.q || 1;
    const g = ctx.createGain();
    src.connect(filt);
    filt.connect(g);
    this.out(g, o.wet == null ? 0.3 : o.wet);
    const t0 = t + (o.delay || 0);
    const dur = o.dur || 0.2;
    const peak = Math.max(0.0002, o.gain == null ? 0.15 : o.gain);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + (o.attack || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.attack || 0.006) + dur);
    if (o.sweepTo) {
      filt.frequency.setValueAtTime(o.freq || 1200, t0);
      filt.frequency.exponentialRampToValueAtTime(o.sweepTo, t0 + dur);
    }
    src.start(t0);
    src.stop(t0 + dur + 0.1);
  }

  choir(notes, t, dur, gain) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.0001;
    this.out(out, 0.9);
    const formants = [700, 1180, 2600];
    for (const n of notes) {
      for (let i = 0; i < 3; i++) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = T(n);
        o.detune.value = (i - 1) * 9 + (Math.random() - 0.5) * 4;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = formants[i];
        f.Q.value = 6;
        const g = ctx.createGain();
        g.gain.value = 0.5 / (notes.length * 3);
        o.connect(f);
        f.connect(g);
        g.connect(out);
        o.start(t);
        o.stop(t + dur + 1.6);
      }
    }
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 1.5);
    out.gain.setValueAtTime(Math.max(0.0002, gain), t + dur * 0.75);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur + 1.4);
  }

  voice(t, { base = 780, dur = 0.16, up = 1.5, gain = 0.12, vibrato = 18 } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(base, t);
    o.frequency.exponentialRampToValueAtTime(base * up, t + dur * 0.6);
    o.frequency.exponentialRampToValueAtTime(base * (1 + (up - 1) * 0.35), t + dur);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 26;
    const lg = ctx.createGain();
    lg.gain.value = vibrato;
    lfo.connect(lg);
    lg.connect(o.frequency);
    const g = ctx.createGain();
    o.connect(g);
    this.out(g, 0.3);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t);
    lfo.start(t);
    o.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
  }

  /* ---------------------------------------------------------- sound fx */

  sfx(name, t, o = {}) {
    const g = o.gain == null ? 0.5 : o.gain;
    switch (name) {
      case 'step':
        this.noiseHit(t, { dur: 0.1, freq: 900, type: 'lowpass', gain: 0.1 * g, wet: 0.2 });
        this.noiseHit(t + 0.01, { dur: 0.06, freq: 260, type: 'lowpass', gain: 0.08 * g, wet: 0.1 });
        break;
      case 'stepRun':
        this.noiseHit(t, { dur: 0.08, freq: 1100, type: 'lowpass', gain: 0.13 * g, wet: 0.25 });
        this.noiseHit(t + 0.008, { dur: 0.05, freq: 300, type: 'lowpass', gain: 0.1 * g, wet: 0.1 });
        break;
      case 'land':
        this.noiseHit(t, { dur: 0.16, freq: 420, type: 'lowpass', gain: 0.16 * g, wet: 0.2 });
        break;
      case 'cloth':
        this.noiseHit(t, { dur: 0.12, freq: 1800, type: 'bandpass', q: 0.8, gain: 0.07 * g });
        break;
      case 'rustle':
        this.noiseHit(t, { dur: 0.3, freq: 3200, type: 'bandpass', q: 0.7, gain: 0.1 * g, wet: 0.2 });
        break;
      case 'splash':
        this.noiseHit(t, { dur: 0.26, freq: 1600, type: 'bandpass', q: 0.7, gain: 0.13 * g, sweepTo: 500, wet: 0.3 });
        break;
      case 'drip':
        this.voice(t, { base: 1500, up: 0.45, dur: 0.16, gain: 0.05 * g, vibrato: 4 });
        break;
      case 'bird': {
        const n = 2 + Math.floor(hash(t * 3.1) * 3);
        for (let i = 0; i < n; i++) {
          this.voice(t + i * 0.09, { base: 2200 + hash(t + i) * 1400, up: 1.35, dur: 0.07, gain: 0.028 * g, vibrato: 40 });
        }
        break;
      }
      case 'birdsSwell': {
        for (let i = 0; i < 9; i++) {
          this.voice(t + i * 0.17, { base: 2000 + hash(t + i) * 2200, up: 1.4, dur: 0.08, gain: 0.03 * g, vibrato: 45 });
        }
        break;
      }
      case 'chirp':
        this.voice(t, { base: 760 * (o.pitch || 1), up: 1.6, dur: 0.14, gain: 0.07 * g });
        break;
      case 'creature': {
        const p = o.pitch || 1;
        this.voice(t, { base: 820 * p, up: 1.45, dur: 0.15, gain: 0.11 * g });
        this.voice(t + 0.16, { base: 720 * p, up: 1.7, dur: 0.12, gain: 0.075 * g });
        break;
      }
      case 'giggle':
      case 'chuckle': {
        const n = name === 'giggle' ? 4 : 2;
        for (let i = 0; i < n; i++) {
          this.voice(t + i * 0.115, { base: 1180 - i * 70, up: 1.3, dur: 0.09, gain: 0.05 * g });
        }
        break;
      }
      case 'magic':
        this.bell('A5', t, 0.1 * g, 2.4);
        this.bell('E6', t + 0.09, 0.07 * g, 2.2);
        this.noiseHit(t, { dur: 0.5, freq: 5200, type: 'highpass', gain: 0.03 * g, wet: 0.8 });
        break;
      case 'sparkle':
        for (let i = 0; i < 6; i++) {
          this.bell(['D6', 'F6', 'A6', 'C7', 'E7', 'G6'][i], t + i * 0.055 + hash(t + i) * 0.03, 0.05 * g, 1.8);
        }
        break;
      case 'shimmer':
        for (let i = 0; i < 4; i++) this.bell(['A5', 'C6', 'E6', 'A6'][i], t + i * 0.1, 0.055 * g, 2.6);
        break;
      case 'chime':
        this.bell('D6', t, 0.13 * g, 4.2);
        this.bell('A5', t + 0.02, 0.09 * g, 4.4);
        this.bell('F6', t + 0.5, 0.07 * g, 3.6);
        break;
      case 'rune':
        this.timpani(t, 0.12 * g);
        this.bell('D4', t + 0.02, 0.09 * g, 3.4);
        this.noiseHit(t, { dur: 0.7, freq: 900, type: 'bandpass', q: 2, gain: 0.05 * g, wet: 0.7 });
        break;
      case 'touch':
        this.timpani(t, 0.1 * g);
        this.bell('A5', t + 0.03, 0.06 * g, 2.6);
        break;
      case 'boom':
        this.timpani(t, 0.32 * g);
        this.noiseHit(t, { dur: 1.6, freq: 180, type: 'lowpass', gain: 0.2 * g, wet: 0.6 });
        break;
      case 'choir':
        this.choir(['D4', 'F4', 'A4', 'D5'], t, 3.2, 0.28 * g);
        break;
      case 'thunder':
        this.noiseHit(t, { dur: 1.9, freq: 260, type: 'lowpass', gain: 0.3 * g, attack: 0.14, wet: 0.55 });
        this.noiseHit(t + 0.05, { dur: 2.4, freq: 90, type: 'lowpass', gain: 0.24 * g, attack: 0.3, wet: 0.5 });
        break;
      case 'flash':
        this.noiseHit(t, { dur: 0.06, freq: 5000, type: 'highpass', gain: 0.12 * g });
        break;
      case 'windgust':
        this.noiseHit(t, { dur: 1.2, freq: 300, type: 'bandpass', q: 0.6, gain: 0.16 * g, attack: 0.4, sweepTo: 1400, wet: 0.3 });
        break;
      case 'whoosh':
        this.noiseHit(t, { dur: 0.6, freq: 260, type: 'bandpass', q: 0.6, gain: 0.1 * g, attack: 0.2, sweepTo: 2200, wet: 0.4 });
        break;
      default:
        break;
    }
  }

  /* --------------------------------------------------------- scheduling */

  moodAt(filmT) {
    const { shot } = shotAt(this.tl.shots, filmT);
    return MOODS[shot.mood] || MOODS.wonder;
  }

  beatDur(filmT) {
    return 60 / this.moodAt(filmT).bpm;
  }

  scheduleBeat(t) {
    const mood = this.moodAt(t);
    const barDur = this.beatDur(t) * 4;
    const barIdx = Math.floor(t / barDur + 0.001);
    const beatInBar = Math.round((t % barDur) / this.beatDur(t));
    const chord = mood.prog[((barIdx % mood.prog.length) + mood.prog.length) % mood.prog.length];
    const at = this.at(t);
    const r = hash(barIdx * 17.3 + beatInBar * 3.7);

    if (beatInBar === 0) {
      this.pad(chord, at, barDur * 0.98, mood.pad, mood.bright);
      this.pluck(chord[0].replace(/\d/, (d) => String(Math.max(1, +d - 1))), at, 0.09, 2.4);
      if (mood.perc === 'heavy' || mood.perc === 'full') this.timpani(at, 0.11);
      if (mood.perc === 'full') this.timpani(at + this.beatDur(t) * 2, 0.07);
    }

    // arpeggio
    if (mood.arp > 0) {
      const idx = (Math.floor(t / this.beatDur(t)) + 1) % chord.length;
      const notes = [chord[idx], chord[(idx + 2) % chord.length]];
      notes.forEach((n, i) => this.pluck(n, at + i * this.beatDur(t) * 0.5, mood.arp * 0.55, 1.3));
    }

    // melody
    if (beatInBar === 0 || beatInBar === 2) {
      if (r > 0.35) {
        const melNote = chord[1 + Math.floor(r * (chord.length - 1))];
        this.bell(melNote, at + 0.01, mood.mel * 0.32, 2.8);
      }
    }
    if (mood.perc === 'full' || mood.perc === 'light') {
      // off-beat shaker
      this.noiseHit(at + this.beatDur(t) * 0.5, { dur: 0.07, freq: 7000, type: 'highpass', gain: mood.perc === 'full' ? 0.035 : 0.022, wet: 0.15 });
    }
    if (beatInBar === 0 && (mood.perc === 'light' || mood.perc === 'full')) {
      // soft kick
      const ctx = this.ctx;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(110, at);
      o.frequency.exponentialRampToValueAtTime(45, at + 0.16);
      const gg = ctx.createGain();
      o.connect(gg);
      this.out(gg, 0.1);
      gg.gain.setValueAtTime(0.0001, at);
      gg.gain.exponentialRampToValueAtTime(0.09, at + 0.01);
      gg.gain.exponentialRampToValueAtTime(0.0001, at + 0.28);
      o.start(at);
      o.stop(at + 0.3);
    }
  }

  /* -------------------------------------------------------------- clock */

  start(filmTime = 0) {
    if (!this.ready) return;
    this.ctx.resume();
    this.lastFilm = filmTime - 0.001;
    this.nextBeat = filmTime + 0.06;
    this.cueIndex = this.findCue(filmTime);
  }

  findCue(t) {
    let i = 0;
    while (i < this.cues.length && this.cues[i].t < t) i++;
    return i;
  }

  update(filmTime) {
    if (!this.ready || this.ctx.state !== 'running') return;
    if (this.lastFilm < 0) this.start(filmTime);
    const jumped = filmTime < this.lastFilm - 0.04 || filmTime > this.lastFilm + 0.45;
    if (jumped) {
      this.lastFilm = filmTime - 0.02;
      this.nextBeat = filmTime;
      this.cueIndex = this.findCue(filmTime);
    }
    const { shot } = shotAt(this.tl.shots, filmTime);
    this.setBeds(shot.audio || {});

    // one-shot cues up to 100ms ahead
    while (this.cueIndex < this.cues.length && this.cues[this.cueIndex].t <= filmTime + 0.1) {
      const c = this.cues[this.cueIndex];
      if (c.t >= filmTime - 0.05) {
        this.lastFilm = filmTime;
        const at = this.at(c.t);
        this.sfx(c.name, at, c.opts);
      }
      this.cueIndex++;
    }

    // music grid
    let guard = 0;
    while (this.nextBeat < filmTime + 0.8 && guard++ < 24) {
      this.lastFilm = filmTime;
      this.scheduleBeat(this.nextBeat);
      this.nextBeat += this.beatDur(this.nextBeat);
    }
    this.lastFilm = filmTime;
  }
}

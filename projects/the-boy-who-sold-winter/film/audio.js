// audio.js — the score. Written for the free track: everything here is synthesised from
// oscillators and one noise buffer, then rendered offline to a WAV by tools/render_score.mjs.
//
// The film is one cold night and one warm bed, so the score is two ideas:
//   * a slow low pad, A minor, that never quite resolves while the street is frozen
//   * a small plucked figure (a music box left out in the cold) that keeps trying
// and, at the moment her fever breaks, a bell in A major. Then the pluck, warmer.

const A2 = 110.0;
const SEMI = (n) => A2 * Math.pow(2, n / 12);

// the chords, one every four seconds, as scale steps from A2
const CHORDS = [
  [0, 7, 12], // Am
  [-3, 4, 9], // F
  [-5, 2, 7], // C/E-ish
  [-1, 6, 11], // G
  [0, 7, 12], // Am
  [-3, 4, 9], // F
  [-5, 2, 7], // C
  [-1, 6, 11], // G
  [5, 12, 17], // Dm — the fever
  [0, 7, 12], // Am
  [-3, 4, 9], // F
  [3, 10, 15], // A major hint, the last bar: warm
  [3, 10, 15],
  [0, 7, 12],
  [3, 10, 15],
];

// the pluck melody, [film seconds, scale step, gain]
const MELODY = [
  [1.4, 12, 0.5], [2.6, 10, 0.4], [4.2, 7, 0.45], [5.6, 12, 0.5],
  [7.0, 15, 0.45], [8.4, 12, 0.4], [10.0, 10, 0.45], [11.6, 12, 0.5],
  [13.0, 15, 0.42], [14.4, 14, 0.4], [16.0, 12, 0.46], [17.6, 10, 0.4],
  [19.2, 12, 0.5], [20.6, 15, 0.45], [22.2, 17, 0.42], [24.0, 15, 0.4],
  [25.6, 12, 0.5], [27.0, 10, 0.45], [28.6, 12, 0.45], [30.2, 7, 0.4],
  [32.0, 12, 0.42], [33.4, 14, 0.4],
  [36.0, 9, 0.4], [37.6, 12, 0.42], [39.2, 10, 0.4],
  [41.0, 7, 0.45], [42.6, 9, 0.42], [44.4, 12, 0.45],
  [46.0, 15, 0.44], [47.6, 17, 0.42], [49.4, 15, 0.42],
  [52.4, 19, 0.55], [54.2, 17, 0.45],
  [56.2, 15, 0.42], [57.6, 12, 0.4], [58.8, 15, 0.34],
];

export class Score {
  constructor(timeline) {
    this.tl = timeline;
    this.ctx = null;
    this.master = null;
    this.media = null;
    this.cues = [];
    this.volume = 0.85;
    this.lastFilm = -1;
    this.state = { wind: null, pad: null, padGain: null };
  }

  async init() {
    const Ctx = (typeof window !== 'undefined' && window.AudioContext) || null;
    this.ctx = Ctx ? new Ctx() : null;
    if (!this.ctx) return;
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.out = this.master;
    this.buildWind();
    this.buildPad();
    this.cues = MELODY.map(([t, step, gain]) => ({ t, step, gain }));
    this.ready = true;
  }

  buildWind() {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * 4);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.97 + white * 0.03;
      d[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 120;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    src.connect(lp);
    lp.connect(hp);
    hp.connect(g);
    g.connect(this.master);
    src.start(0);
    this.state.wind = { g };
  }

  buildPad() {
    const ctx = this.ctx;
    // three detuned saws through a soft low-pass: a string section far away
    const g = ctx.createGain();
    g.gain.value = 0.0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    lp.Q.value = 0.4;
    const oscs = [];
    for (const [mult, detune] of [[1, -6], [1, 5], [2, 3.5]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = A2 * mult;
      o.detune.value = detune;
      const og = ctx.createGain();
      og.gain.value = mult === 2 ? 0.14 : 0.26;
      o.connect(og);
      og.connect(lp);
      o.start(0);
      oscs.push(o);
    }
    lp.connect(g);
    g.connect(this.master);
    this.state.pad = { oscs, lp };
    this.state.padGain = g;
  }

  /** Schedule everything up to film time t. Called once a frame by the renderer. */
  update(t) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const at = (filmT) => ctx.currentTime + Math.max(0, filmT - this.lastFilm);

    // pad follows the chord of the moment
    const bar = Math.min(CHORDS.length - 1, Math.floor(t / 4));
    if (this.state.padBar !== bar) {
      this.state.padBar = bar;
      const chord = CHORDS[bar];
      const { oscs } = this.state.pad;
      const now = ctx.currentTime;
      oscs[0].frequency.setTargetAtTime(SEMI(chord[0]), now, 0.5);
      oscs[1].frequency.setTargetAtTime(SEMI(chord[1]), now, 0.5);
      oscs[2].frequency.setTargetAtTime(SEMI(chord[2]) * 2, now, 0.5);
      // the pad opens up in the ward, closes on the street
      const level = t < 34 ? 0.1 : t < 52 ? 0.14 : 0.11;
      this.state.padGain.gain.setTargetAtTime(level, now, 0.8);
    }

    // wind: colder at night, gone in the ward
    if (this.state.wind) {
      const inWard = t > 34.5 && t < 55;
      const target = inWard ? 0.012 : 0.055;
      this.state.wind.g.gain.setTargetAtTime(target, ctx.currentTime, 0.9);
    }

    while (this.cues.length && this.cues[0].t <= t) {
      const cue = this.cues.shift();
      this.pluck(at(cue.t), cue.step, cue.gain);
    }

    // the bell, once, the moment her fever breaks
    if (!this.rung && t >= 52.2) {
      this.rung = true;
      this.bell(at(52.2));
    }
    this.lastFilm = t;
  }

  pluck(when, step, gain = 0.4) {
    const ctx = this.ctx;
    const f = SEMI(step);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain * 0.5, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 1.9);
    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2.004;
    const g2 = ctx.createGain();
    g2.gain.value = 0.28;
    o1.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(this.master);
    o1.start(when);
    o2.start(when);
    o1.stop(when + 2.0);
    o2.stop(when + 2.0);
  }

  bell(when) {
    const ctx = this.ctx;
    const f = SEMI(19);
    for (const [mult, gain, decay] of [[1, 0.16, 5.5], [2.01, 0.07, 3.4], [3.02, 0.04, 2.2], [4.98, 0.02, 1.4]]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(gain, when + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
      o.connect(g);
      g.connect(this.master);
      o.start(when);
      o.stop(when + decay + 0.1);
    }
  }

  start() {}
  stop() {}
}

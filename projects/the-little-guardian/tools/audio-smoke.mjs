// tools/audio-smoke.mjs — drives the score through the whole film with a mocked
// Web Audio API and fails on the mistakes browsers actually throw on
// (non-positive exponential ramps, scheduling before 0, NaN frequencies).

const stats = { nodes: 0, oscillators: 0, ramps: 0 };
const errors = [];

class Param {
  constructor(v = 0, name = 'param') {
    this.value = v;
    this._name = name;
  }
  _checkTime(t) {
    if (!Number.isFinite(t)) errors.push(`${this._name}: non-finite time ${t}`);
    if (t < 0) errors.push(`${this._name}: negative time ${t}`);
  }
  setValueAtTime(v, t) {
    this._checkTime(t);
    if (!Number.isFinite(v)) errors.push(`${this._name}: setValueAtTime NaN`);
    return this;
  }
  linearRampToValueAtTime(v, t) {
    this._checkTime(t);
    if (!Number.isFinite(v)) errors.push(`${this._name}: linearRamp NaN`);
    return this;
  }
  exponentialRampToValueAtTime(v, t) {
    this._checkTime(t);
    stats.ramps++;
    if (!(v > 0)) errors.push(`${this._name}: exponentialRamp to ${v} (must be > 0)`);
    return this;
  }
  setTargetAtTime(v, t, tc) {
    this._checkTime(t);
    if (!Number.isFinite(v)) errors.push(`${this._name}: setTarget NaN`);
    return this;
  }
  cancelScheduledValues(t) {
    this._checkTime(t);
    return this;
  }
}

function node(extra = {}) {
  stats.nodes++;
  return {
    connect() {
      return arguments[0];
    },
    disconnect() {},
    ...extra,
  };
}

class AudioContextMock {
  constructor() {
    this.currentTime = 0;
    this.sampleRate = 48000;
    this.state = 'running';
    this.destination = node();
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  createGain() {
    return node({ gain: new Param(1, 'gain') });
  }
  createOscillator() {
    stats.oscillators++;
    return node({
      type: 'sine',
      frequency: new Param(440, 'osc.frequency'),
      detune: new Param(0, 'osc.detune'),
      start() {},
      stop() {},
    });
  }
  createBiquadFilter() {
    return node({ type: 'lowpass', frequency: new Param(350, 'filter.frequency'), Q: new Param(1, 'filter.Q'), gain: new Param(0, 'filter.gain') });
  }
  createBufferSource() {
    return node({ buffer: null, loop: false, start() {}, stop() {} });
  }
  createConvolver() {
    return node({ buffer: null });
  }
  createDynamicsCompressor() {
    return node({
      threshold: new Param(-24, 'thr'),
      knee: new Param(30, 'knee'),
      ratio: new Param(12, 'ratio'),
      attack: new Param(0.003, 'attack'),
      release: new Param(0.25, 'release'),
    });
  }
  createMediaStreamDestination() {
    return node({ stream: { getAudioTracks: () => [{ kind: 'audio' }] } });
  }
  createBuffer(ch, len, rate) {
    const data = [];
    for (let i = 0; i < ch; i++) data.push(new Float32Array(len));
    return {
      length: len,
      sampleRate: rate,
      numberOfChannels: ch,
      getChannelData: (i) => data[i],
    };
  }
}

globalThis.window = globalThis;
globalThis.AudioContext = AudioContextMock;
globalThis.MediaStream = class {};

const { Score } = await import('../film/audio.js');
const { FILM, buildTimeline } = await import('../film/shots.js');

const tl = buildTimeline(FILM);
const score = new Score(tl);
await score.init();

const step = 1 / 30;
let t = 0;
let ticks = 0;
while (t <= tl.duration + 0.001) {
  score.ctx.currentTime += step;
  score.update(t);
  t += step;
  ticks++;
}

// simulate a scrub backwards, then forwards again
score.update(20);
score.ctx.currentTime += 1;
score.update(21);
score.update(140);
score.ctx.currentTime += 1;
score.update(141);
score.setVolume(0.5);
score.toggleMute();
score.toggleMute();

console.log(`score ran ${ticks} ticks over ${tl.duration.toFixed(1)}s`);
console.log(`cues scheduled by the film: ${score.cues.length}`);
console.log(`audio nodes created: ${stats.nodes} (${stats.oscillators} oscillators, ${stats.ramps} exp ramps)`);
if (errors.length) {
  console.log(`PROBLEMS (${errors.length}):`);
  [...new Set(errors)].slice(0, 30).forEach((e) => console.log('  ' + e));
  process.exit(1);
}
console.log('audio OK');

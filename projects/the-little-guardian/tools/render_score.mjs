// tools/render_score.mjs
//
// Renders the film's score to a WAV file by running film/audio.js through an
// OfflineAudioContext. No browser, no sound card: the whole mix is computed offline.
//
//   cd projects/the-little-guardian
//   node tools/render_score.mjs            # -> score.wav  (48 kHz, 16-bit stereo)
//   node tools/render_score.mjs --gain 2.2 --out score-norm.wav
//
// Needs: npm i web-audio-engine
//
// How it works: Score schedules everything against film time, converting it with
//   at(filmT) = ctx.currentTime + (filmT - lastFilm)
// so if `currentTime` is pinned to the film clock while update() is stepped forward,
// the offline context receives exactly the events live playback would schedule.

import { writeFileSync } from 'node:fs';
import wae from 'web-audio-engine';
import { FILM, buildTimeline } from '../film/shots.js';
import { Score } from '../film/audio.js';

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 ? process.argv[i + 1] : d;
};

const SR = Number(arg('rate', 48000));
const GAIN = Number(arg('gain', 2.2)); // the film's master stage leaves headroom; this is makeup gain
const OUT = arg('out', 'score.wav');

const tl = buildTimeline(FILM);
const seconds = tl.duration;

const { OfflineAudioContext } = wae;
const ctx = new OfflineAudioContext(2, Math.ceil(SR * seconds), SR);

// Pin the clock, and make the context look like it is already playing.
let fake = 0;
Object.defineProperty(ctx, 'currentTime', { get: () => fake, configurable: true });
Object.defineProperty(ctx, 'state', { get: () => 'running', configurable: true });
ctx.resume = () => Promise.resolve();
ctx.suspend = () => Promise.resolve();
if (!ctx.createMediaStreamDestination) ctx.createMediaStreamDestination = () => ctx.createGain();

// film/audio.js constructs `new (window.AudioContext)()`; hand it our offline context.
globalThis.window = { AudioContext: function () { return ctx; } };

const score = new Score(tl);
await score.init();
score.start(0);

const t0 = Date.now();
const step = 1 / 30;
for (let t = 0; t < seconds; t += step) {
  fake = t;
  score.update(t);
}
fake = seconds;
console.log(`scheduled ${score.cues.length} cues in ${Date.now() - t0} ms`);

const r0 = Date.now();
const buffer = await ctx.startRendering();
console.log(`rendered ${seconds.toFixed(2)}s in ${((Date.now() - r0) / 1000).toFixed(1)}s`);

/* ---------------------------------------------------------------- write WAV */

const L = buffer.getChannelData(0);
const R = buffer.getChannelData(1);
const frames = L.length;
const data = Buffer.alloc(frames * 4); // 16-bit stereo
let peak = 0;
for (let i = 0; i < frames; i++) {
  for (let ch = 0; ch < 2; ch++) {
    let v = (ch ? R[i] : L[i]) * GAIN;
    if (v > 0.98) v = 0.98 - (v - 0.98) * 0.06; // gentle knee rather than a hard clip
    else if (v < -0.98) v = -0.98 + (v + 0.98) * 0.06;
    v = Math.max(-1, Math.min(1, v));
    if (Math.abs(v) > peak) peak = Math.abs(v);
    data.writeInt16LE(Math.round(v * 32767), (i * 2 + ch) * 2);
  }
}

const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + data.length, 4);
header.write('WAVE', 8);
header.write('fmt ', 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20); // PCM
header.writeUInt16LE(2, 22); // stereo
header.writeUInt32LE(SR, 24);
header.writeUInt32LE(SR * 4, 28);
header.writeUInt16LE(4, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(data.length, 40);

writeFileSync(OUT, Buffer.concat([header, data]));
console.log(`wrote ${OUT}  ${(data.length / 1e6).toFixed(1)} MB  peak ${peak.toFixed(3)}`);

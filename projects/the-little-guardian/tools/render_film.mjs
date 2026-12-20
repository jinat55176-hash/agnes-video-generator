// tools/render_film.mjs
//
// Renders the film to an H.264 MP4 without a browser: every frame is drawn with
// @napi-rs/canvas and piped straight into ffmpeg, so no PNG sequence ever touches disk.
//
//   cd projects/the-little-guardian
//   npm i @napi-rs/canvas @ffmpeg-installer/ffmpeg web-audio-engine
//   node tools/render_score.mjs                      # -> score.wav
//   node tools/render_film.mjs --audio score.wav     # -> the-little-guardian.mp4
//
// Options
//   --scale 1|0.75|0.6667   output size multiplier on 1920x1080 (default 1)
//   --crf 18                x264 quality; lower is bigger/better (default 20)
//   --preset medium         x264 speed/efficiency (default medium)
//   --audio score.wav       mux a soundtrack; omit for a silent render
//   --out film.mp4          output path
//   --from 60 --secs 10     render a single shot range, for checking a fix
//
// A full 1080p render takes roughly 12 minutes on one core; 720p takes about 6.

import { createCanvas, loadImage } from '@napi-rs/canvas';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import ffmpegPath from '@ffmpeg-installer/ffmpeg';
import { Director } from '../film/director.js';
import { FILM, buildTimeline } from '../film/shots.js';

const FPS = 30;
const VIDEO_W = 1920;
const VIDEO_H = 1080;

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 ? process.argv[i + 1] : d;
};

/* ------------------------------------------------ the small browser surface */

const unwrap = (a) => (a && a.__img ? a.__img : a);

// Canvas 2-D contexts are singletons per canvas, so patching on every getContext() call
// used to nest one wrapper per call — and post() calls it twice a frame. That survived
// until it did not: at frame ~4200 the wrapper chain overflowed the stack. Patch once.
function patched(canvas) {
  if (canvas.__patched) return canvas;
  canvas.__patched = true;
  const orig = canvas.getContext.bind(canvas);
  canvas.getContext = (type, opts) => {
    const ctx = orig(type, opts);
    if (!ctx.__wrapped) {
      const di = ctx.drawImage.bind(ctx);
      ctx.drawImage = (img, ...rest) => di(unwrap(img), ...rest);
      ctx.__wrapped = true;
    }
    return ctx;
  };
  return canvas;
}

globalThis.document = {
  createElement(tag) {
    if (tag === 'canvas') return patched(createCanvas(2, 2));
    return { style: {} };
  },
};

// Plates load through `new Image().src = ...`, exactly as in the browser.
globalThis.Image = class {
  constructor() {
    this.width = 0;
    this.height = 0;
  }
  set src(value) {
    loadImage(value)
      .then((img) => {
        this.__img = img;
        this.width = img.width;
        this.height = img.height;
        this.onload && this.onload();
      })
      .catch((err) => {
        console.error('plate failed:', value, err.message);
        this.onerror && this.onerror(err);
      });
  }
};

globalThis.window = globalThis;

/* ------------------------------------------------------- audio mastering */

/**
 * Two-pass EBU R128 loudness normalisation (linear mode, so the mix is gained, not
 * re-compressed). Pass 1 measures; pass 2 applies the measurement.
 * Returns the path to the mastered WAV, or the original if anything fails.
 */
function masterAudio(input) {
  const pass1 = spawnSync(
    ffmpegPath.path,
    [
      '-hide_banner', '-nostdin', '-i', input,
      '-af', `loudnorm=I=${LUFS}:TP=${TRUE_PEAK}:LRA=11:print_format=json`,
      '-f', 'null', '-',
    ],
    { encoding: 'utf-8' },
  );
  const log = `${pass1.stderr || ''}${pass1.stdout || ''}`;
  const block = log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1);
  let measured;
  try {
    measured = JSON.parse(block);
  } catch {
    console.warn('loudnorm: could not measure, muxing the raw mix');
    return input;
  }
  const out = input.replace(/\.(wav|f32)$/i, '') + `-mastered.wav`;
  const pass2 = spawnSync(
    ffmpegPath.path,
    [
      '-y', '-hide_banner', '-loglevel', 'error', '-i', input,
      '-af',
      `loudnorm=I=${LUFS}:TP=${TRUE_PEAK}:LRA=11:linear=true` +
        `:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}` +
        `:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}` +
        `:offset=${measured.target_offset}`,
      '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', out,
    ],
    { encoding: 'utf-8' },
  );
  if (pass2.status !== 0) {
    console.warn('loudnorm: pass 2 failed, muxing the raw mix');
    return input;
  }
  console.log(
    `audio mastered: ${measured.input_i} LUFS -> ${LUFS} LUFS, ` +
      `peak ${measured.input_tp} -> ${TRUE_PEAK} dBTP`,
  );
  return out;
}

/* ------------------------------------------------------------------- render */

const SCALE = Number(arg('scale', 1));
const CRF = arg('crf', '20');
const PRESET = arg('preset', 'medium');
const AUDIO = arg('audio', null);
const OUT = arg('out', 'the-little-guardian.mp4');
const LUFS = Number(arg('lufs', -16));
const TRUE_PEAK = Number(arg('true-peak', -1.5));
const STILLS = arg('stills', null); // "12,52,126" -> PNGs, no encode

const tl = buildTimeline(FILM);
const from = Number(arg('from', 0));
const secs = Number(arg('secs', tl.duration - from));

const audioInput = AUDIO ? masterAudio(AUDIO) : null;

const canvas = patched(createCanvas(VIDEO_W, VIDEO_H));
const director = new Director(canvas, tl, { quality: 1 });
director.plates.base = new URL('../assets/plates/', import.meta.url).href.replace('file://', '');
await director.load();
director.resize(SCALE);

if (STILLS) {
  const { writeFileSync } = await import('node:fs');
  const times = String(STILLS).split(',').map(Number).filter((n) => Number.isFinite(n));
  for (const t of times) {
    director.render(t);
    const file = `still-${t}.png`;
    writeFileSync(file, canvas.toBuffer('image/png'));
    console.log(`still ${t}s -> ${file}`);
  }
  process.exit(0);
}

const W = director.W;
const H = director.H;
console.log(`${W}x${H} @ ${FPS} fps · crf ${CRF} ${PRESET} · ${secs.toFixed(2)}s from ${from}s`);

const args = [
  '-y', '-hide_banner', '-loglevel', 'error',
  '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
  ...(AUDIO ? ['-i', audioInput] : []),
  '-c:v', 'libx264', '-preset', PRESET, '-crf', String(CRF), '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart',
  ...(AUDIO ? ['-c:a', 'aac', '-b:a', '192k', '-shortest'] : []),
  OUT,
];

const ff = spawn(ffmpegPath.path, args, { stdio: ['pipe', 'inherit', 'inherit'] });
ff.on('error', (err) => {
  console.error('could not start ffmpeg:', err.message);
  process.exit(1);
});

const total = Math.floor(secs * FPS);
const started = Date.now();

for (let i = 0; i < total; i++) {
  director.render(from + i / FPS);
  if (!ff.stdin.write(Buffer.from(canvas.data()))) await once(ff.stdin, 'drain');
  if (i % 300 === 0) {
    const elapsed = (Date.now() - started) / 1000;
    const eta = (elapsed / (i + 1)) * (total - i - 1);
    console.log(`frame ${i}/${total}  ${(elapsed / (i + 1)).toFixed(3)}s/frame  eta ${Math.round(eta)}s`);
  }
}

ff.stdin.end();
await once(ff, 'close');
console.log(`wrote ${OUT} — ${total} frames in ${((Date.now() - started) / 1000).toFixed(0)}s`);

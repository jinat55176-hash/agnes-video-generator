// tools/render.mjs — headless render of the whole film, or stills for checking.
//
//   node --experimental-default-type=module tools/render.mjs --out film.mp4
//   node --experimental-default-type=module tools/render.mjs --stills 3,12,40
//   --scale 0.5   half-size draft      --crf 17  quality (lower = bigger)

import { createCanvas, loadImage } from '@napi-rs/canvas';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import ffmpeg from '@ffmpeg-installer/ffmpeg';
import { Director } from '../film/director.js';
import { buildTimeline, FPS } from '../film/shots.js';

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 ? process.argv[i + 1] : d;
};

const W0 = 1920;
const H0 = 1080;
const SCALE = Number(arg('scale', 1));
const CRF = arg('crf', '17');
const PRESET = arg('preset', 'medium');
const OUT = arg('out', 'the-boy-who-sold-winter.mp4');
const STILLS = arg('stills', null);

// The browser surface the film expects: canvases, and Image for any bitmap.
const unwrap = (a) => (a && a.__img ? a.__img : a);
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
globalThis.Image = class {
  set src(v) {
    loadImage(v).then((img) => {
      this.__img = img;
      this.width = img.width;
      this.height = img.height;
      this.onload && this.onload();
    });
  }
};
globalThis.window = globalThis;

const tl = buildTimeline();
const canvas = patched(createCanvas(Math.round(W0 * SCALE), Math.round(H0 * SCALE)));
const director = new Director(canvas, tl, {});

if (STILLS) {
  for (const t of String(STILLS).split(',').map(Number)) {
    director.render(t);
    const f = `still-${t}.png`;
    writeFileSync(f, canvas.toBuffer('image/png'));
    console.log(`still ${t}s -> ${f}`);
  }
  process.exit(0);
}

const W = canvas.width;
const H = canvas.height;
const total = Math.floor(tl.duration * FPS);
console.log(`${W}x${H} @ ${FPS} fps · crf ${CRF} ${PRESET} · ${tl.duration.toFixed(2)}s · ${total} frames`);

const ff = spawn(
  ffmpeg.path,
  [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
    '-c:v', 'libx264', '-preset', PRESET, '-crf', String(CRF), '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', OUT,
  ],
  { stdio: ['pipe', 'inherit', 'inherit'] },
);
ff.on('error', (e) => {
  console.error('ffmpeg failed to start:', e.message);
  process.exit(1);
});

const ctx = canvas.getContext('2d');
const t0 = Date.now();
for (let f = 0; f < total; f++) {
  director.render(f / FPS);
  const buf = ctx.getImageData(0, 0, W, H).data;
  if (!ff.stdin.write(Buffer.from(buf.buffer))) await new Promise((r) => ff.stdin.once('drain', r));
  if (f % 150 === 0) {
    const el = (Date.now() - t0) / 1000;
    console.log(`frame ${f}/${total}  ${(el / Math.max(1, f)).toFixed(3)}s/frame  eta ${Math.round((total - f) * (el / Math.max(1, f)))}s`);
  }
}
ff.stdin.end();
ff.on('close', (code) => {
  console.log(`wrote ${OUT} — ${total} frames in ${((Date.now() - t0) / 1000).toFixed(0)}s (exit ${code})`);
});

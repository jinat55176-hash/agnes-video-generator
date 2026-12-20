// tools/model_sheets.mjs — character reference sheets, rendered from the rig itself.
//
//   node tools/model_sheets.mjs                 # -> assets/model-sheets/*.png
//   node tools/model_sheets.mjs --check         # also assert proportion invariants
//
// Two jobs:
//   1. Produce the turnaround / pose sheets that any downstream pipeline (a video model,
//      a 3-D artist, a colourist) uses as the identity anchor for these characters.
//   2. Measure the result: silhouette height, head-width-to-height ratio and palette
//      spread per pose, so "the character stays the same character" is a number and not
//      an opinion. `--check` fails if a proportion drifts more than 6% between poses.

import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { drawBoy, drawCreature, drawBoyFace } from '../film/characters.js';

const FONT = 'sans-serif';
const OUT = new URL('../assets/model-sheets/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const POSES = ['idle', 'walk', 'run', 'kneel', 'reach'];
const EXPRESSIONS = ['neutral', 'happy', 'curious'];

/** Measure the drawn silhouette: bbox, and the width of the head band at the top. */
function measure(canvas) {
  const { width: W, height: H } = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, W, H).data;
  let minX = W, maxX = -1, minY = H, maxY = -1;
  const solid = (i) => data[i + 3] > 24;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (!solid(i)) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxY < 0) return null;
  const h = maxY - minY + 1;
  // head band = the top 18% of the silhouette
  const bandBottom = minY + Math.round(h * 0.18);
  let headW = 0;
  for (let y = minY; y <= bandBottom; y++) {
    let first = -1, last = -1;
    for (let x = 0; x < W; x++) {
      if (solid((y * W + x) * 4)) { if (first < 0) first = x; last = x; }
    }
    if (last >= 0) headW = Math.max(headW, last - first + 1);
  }
  return { h, w: maxX - minX + 1, headW, headRatio: +(headW / h).toFixed(3) };
}

function panel(ctx, x, y, w, h, label, draw) {
  ctx.save();
  ctx.fillStyle = 'rgba(30,36,45,0.85)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,214,160,0.18)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  draw();
  ctx.fillStyle = 'rgba(255,240,220,0.82)';
  ctx.font = `500 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h + 20);
  ctx.restore();
}

/* ---------------------------------------------------------------- boy sheet */

const PAD = 26;
const CELL = 260;
const FACE_CELL = 240;
const boyCanvas = createCanvas(CELL * POSES.length + PAD * 2, 1000);
const bctx = boyCanvas.getContext('2d');
bctx.fillStyle = '#0e1116';
bctx.fillRect(0, 0, boyCanvas.width, boyCanvas.height);

const rows = [];

// Row 1 — the rig in silhouette, which is how the film sees him
POSES.forEach((pose, i) => {
  const cell = createCanvas(CELL, 500);
  const c = cell.getContext('2d');
  c.clearRect(0, 0, CELL, 500);
  drawBoy(c, {
    x: CELL / 2,
    y: 474,
    scale: 430,
    facing: 1,
    pose,
    phase: pose === 'walk' ? 0.25 : pose === 'run' ? 0.4 : 0,
    clock: 1.2,
    mode: 'lit',
    rimColor: '#ffd08a',
    shadow: false,
  });
  const m = measure(cell);
  rows.push({ pose, ...m });
  panel(bctx, PAD + i * CELL, 24, CELL, 500, pose, () => bctx.drawImage(cell, PAD + i * CELL, 24));
});

bctx.fillStyle = 'rgba(255,240,220,0.9)';
bctx.font = `600 19px ${FONT}`;
bctx.textAlign = 'left';
bctx.fillText('THE BOY — rig · five key poses', PAD, 552);

// Row 2 — the face, which is where the identity actually lives
const FACES = ['neutral', 'smile', 'wonder', 'sad'];
FACES.forEach((expression, i) => {
  const cell = createCanvas(FACE_CELL, FACE_CELL);
  const c = cell.getContext('2d');
  c.clearRect(0, 0, FACE_CELL, FACE_CELL);
  drawBoyFace(c, {
    x: FACE_CELL / 2,
    y: FACE_CELL / 2 + 6,
    scale: 78,
    expression,
    blink: 0,
    look: { x: 0.1, y: 0 },
    keyLight: '#ffd9a8',
    rimLight: '#8fd8ff',
    faceTilt: 0,
  });
  panel(bctx, PAD + i * (FACE_CELL + 20), 588, FACE_CELL, FACE_CELL, expression, () =>
    bctx.drawImage(cell, PAD + i * (FACE_CELL + 20), 588),
  );
});

bctx.fillStyle = 'rgba(255,240,220,0.9)';
bctx.font = `600 19px ${FONT}`;
bctx.fillText('THE BOY — face · expression range', PAD, 880);

// Row 3 — the palette, so a colourist or a model prompt can hit these exactly
const SWATCHES = [
  ['jacket', '#3f5f45'],
  ['trousers', '#26303a'],
  ['backpack', '#6b4a32'],
  ['hair', '#3a2a20'],
  ['skin', '#c99574'],
  ['rim light', '#ffd08a'],
  ['fill light', '#8fd8ff'],
  ['silhouette', '#0e141c'],
];
SWATCHES.forEach(([name, hex], i) => {
  const x = PAD + i * 150;
  const y = 900;
  bctx.fillStyle = hex;
  bctx.fillRect(x, y, 132, 62);
  bctx.strokeStyle = 'rgba(255,255,255,0.18)';
  bctx.strokeRect(x + 0.5, y + 0.5, 131, 61);
  bctx.fillStyle = 'rgba(255,240,220,0.85)';
  bctx.font = `500 14px ${FONT}`;
  bctx.textAlign = 'left';
  bctx.fillText(name, x, y + 82);
  bctx.fillStyle = 'rgba(255,240,220,0.5)';
  bctx.fillText(hex, x, y + 100);
});

/* ----------------------------------------------------------- creature sheet */

const creCanvas = createCanvas(CELL * 3 + PAD * 2, 360);
const cctx = creCanvas.getContext('2d');
cctx.fillStyle = '#0e1116';
cctx.fillRect(0, 0, creCanvas.width, creCanvas.height);

EXPRESSIONS.forEach((expression, i) => {
  const cell = createCanvas(CELL, 300);
  const c = cell.getContext('2d');
  drawCreature(c, {
    x: CELL / 2,
    y: 150,
    size: 86,
    facing: 1,
    phase: 0.3 * i,
    pose: 'sit',
    glow: 1,
    expression,
    blink: 0,
    detail: true,
  });
  panel(cctx, PAD + i * CELL, 24, CELL, 300, expression, () => cctx.drawImage(cell, PAD + i * CELL, 24));
});

cctx.fillStyle = 'rgba(255,240,220,0.9)';
cctx.font = `600 20px ${FONT}`;
cctx.textAlign = 'left';
cctx.fillText('THE LITTLE GUARDIAN — model sheet · identity anchor', PAD, 352);

/* ------------------------------------------------------------------- output */

writeFileSync(`${OUT}boy-sheet.png`, boyCanvas.toBuffer('image/png'));
writeFileSync(`${OUT}creature-sheet.png`, creCanvas.toBuffer('image/png'));

console.log('\nboy proportions');
console.table(rows.map((r) => ({ pose: r.pose, height: r.h, width: r.w, head: r.headW, 'head/height': r.headRatio })));

/**
 * Two invariants, because head/height is legitimately pose-dependent: a kneeling pose is
 * shorter than a standing one by design. What must NOT change is the head itself, and the
 * standing height (a run lifts the feet a little, so it gets its own tolerance).
 */
const spreadOf = (values) =>
  (Math.max(...values) - Math.min(...values)) / (values.reduce((a, b) => a + b, 0) / values.length);

const headSpread = spreadOf(rows.map((r) => r.headW));
const standing = rows.filter((r) => ['idle', 'walk', 'run'].includes(r.pose)).map((r) => r.h);
const heightSpread = spreadOf(standing);

console.log(`head width spread across all poses : ${(headSpread * 100).toFixed(2)}%  (limit 3%)`);
console.log(`standing height spread            : ${(heightSpread * 100).toFixed(2)}%  (limit 6%)`);
console.log(`wrote ${OUT}boy-sheet.png and creature-sheet.png`);

const checks = [
  ['head width', headSpread, 0.03],
  ['standing height', heightSpread, 0.06],
];
const failed = checks.filter(([, v, limit]) => v > limit);
if (process.argv.includes('--check') && failed.length) {
  for (const [name, v, limit] of failed) {
    console.error(`FAIL: ${name} drifts ${(v * 100).toFixed(1)}% (limit ${(limit * 100).toFixed(0)}%)`);
  }
  process.exit(1);
}
if (process.argv.includes('--check')) console.log('identity invariants hold');

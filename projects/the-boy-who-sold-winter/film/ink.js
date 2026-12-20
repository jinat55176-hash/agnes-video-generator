// ink.js — the drawing kit. Ink outline, one sun, everything in metres.
//
// The rules of the look, in one place:
//   * ink is #1c1511, never black
//   * an OUTER contour is thick (default 5 px at 1080p), an INNER detail line is thin
//     (default 1.8 px) — that difference is what reads as "drawn", not "vector"
//   * there is ONE sun, always from the left: every solid is filled with a left-to-right
//     ramp, warm on the sun side, cool in the shadow, and never has a second highlight
//   * the face carries one soft shadow on the side away from the sun and nothing else
//   * all dimensions are metres; a person is 1.2 m (a child) or 1.75 m (an adult),
//     a door is 2.1 m, a room is 2.6 m to the ceiling
//
// Any function that draws takes `s` = pixels per metre, so the same figure is correct in
// a close-up and in a wide.

import { clamp, rgba, shade, TAU } from './core.js';

export const INK = '#1c1511';
export const OUTER = 5;
export const INNER = 1.8;

export const PAL = {
  paper: '#efe7d6',
  paperShade: '#e2d7c1',
  ink: INK,
  inkSoft: '#5b4b3d',
  snow: '#e8eef2',
  snowShade: '#b9c8d4',
  milk: '#fbfaf5',
  milkShade: '#d9d6ca',
  glass: '#cfd8da',
  wood: '#b0885a',
  woodShade: '#8a6742',
  cloth: '#9aa7b0',
  clothShade: '#79858e',
  skin: '#f3e2cd',
  warm: '#d8964f',
  sun: '#ffe9bd',
  blue: '#7f9bb2',
  red: '#a8452f',
  green: '#6f7f5a',
};

/** A path builder is a function that receives the context and leaves a path current. */
export function ink(ctx, build, w = OUTER, colour = INK) {
  ctx.save();
  ctx.beginPath();
  build(ctx);
  ctx.lineWidth = w;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = colour;
  ctx.stroke();
  ctx.restore();
}

/**
 * Fill a shape, then light it with the one sun.
 * The ramp runs left → right: warm at 0, base in the middle, cool at 1. Because it is a
 * gradient inside the path, a shape never gets a second light source.
 *
 * opts: { fill, warm = 0.16, cool = 0.3, sun: '#ffe9bd', shade: '#9aa8b4', strength = 1 }
 */
export function sunify(ctx, build, x0, x1, opts = {}) {
  const fill = opts.fill || PAL.paper;
  const strength = opts.strength == null ? 1 : opts.strength;
  ctx.save();
  ctx.beginPath();
  build(ctx);
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, rgba(opts.sun || PAL.sun, (opts.warm == null ? 0.2 : opts.warm) * strength));
  g.addColorStop(0.45, rgba(fill, 0));
  g.addColorStop(1, rgba(opts.shade || '#9aa8b4', (opts.cool == null ? 0.32 : opts.cool) * strength));
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

/** sunify + ink in one call: the normal way to draw a solid. */
export function solid(ctx, build, x0, x1, opts = {}) {
  sunify(ctx, build, x0, x1, opts);
  ink(ctx, build, opts.w == null ? OUTER : opts.w, opts.ink || INK);
}

/** A soft shadow on the ground, thrown to the right (the sun is on the left). */
export function castShadow(ctx, x, y, w, h, a = 0.18) {
  ctx.save();
  ctx.globalAlpha = a;
  const g = ctx.createRadialGradient(x, y, 0, x, y, w);
  g.addColorStop(0, 'rgba(40,30,22,0.9)');
  g.addColorStop(1, 'rgba(40,30,22,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, w, h, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** The sun itself, when it is in frame: a disc, warm, top left, with a soft halo. */
export function sunDisc(ctx, x, y, r) {
  ctx.save();
  const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 3.2);
  g.addColorStop(0, 'rgba(255,233,189,0.55)');
  g.addColorStop(0.4, 'rgba(255,233,189,0.16)');
  g.addColorStop(1, 'rgba(255,233,189,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 3.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,240,205,0.85)';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** A thin inner line, for folds, seams, cracks, and anything the eye reads as detail. */
export function detail(ctx, build, w = INNER, colour = rgba(INK, 0.55)) {
  ink(ctx, build, w, colour);
}

/** Hatch a region with short parallel strokes — the cheapest way to say "shadow". */
export function hatch(ctx, x0, y0, x1, y1, step = 6, angle = -0.9, colour = rgba(INK, 0.22)) {
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let x = x0; x < x1; x += step) {
    const t = 2 + (x - x0) * 0.3;
    ctx.moveTo(x, y0);
    ctx.lineTo(x + Math.tan(angle) * (y1 - y0), y1);
  }
  ctx.stroke();
  ctx.restore();
}

/** Paper: base colour, a fibre pass, and a soft vignette. Called once per frame. */
export function paper(ctx, W, H, tile, tint) {
  ctx.fillStyle = tint || PAL.paper;
  ctx.fillRect(0, 0, W, H);
  if (tile) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    for (let x = 0; x < W; x += 256) for (let y = 0; y < H; y += 256) ctx.drawImage(tile, x, y);
    ctx.restore();
  }
  const g = ctx.createRadialGradient(W * 0.5, H * 0.46, H * 0.3, W * 0.5, H * 0.5, H * 1.0);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(48,34,22,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

export { clamp, shade, rgba };

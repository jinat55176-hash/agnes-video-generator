// core.js — math, easing, deterministic noise and small canvas helpers.
// Everything here is deterministic so the film can be scrubbed, paused and re-rendered
// frame-for-frame (important for the WebM export).

export const TAU = Math.PI * 2;

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, v) => (a === b ? 0 : clamp((v - a) / (b - a)));
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeIn = (t) => t * t * t;
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutBack = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
export const easeSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

export const EASES = { linear: (t) => t, inOut: easeInOut, out: easeOut, in: easeIn, smooth, outQuint: easeOutQuint, sine: easeSine };

/** Deterministic xorshift PRNG. */
export function rng(seed = 1) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Smooth 1-D value noise in 0..1. */
export function noise1(x) {
  const i = Math.floor(x);
  const f = x - i;
  return lerp(hash(i), hash(i + 1), f * f * (3 - 2 * f));
}

/** Fractal 1-D noise in 0..1. */
export function fbm1(x) {
  return noise1(x) * 0.56 + noise1(x * 2.13 + 17.3) * 0.29 + noise1(x * 4.71 + 41.9) * 0.15;
}

/** Signed noise in -1..1. */
export const snoise1 = (x) => fbm1(x) * 2 - 1;

/** Keyframe lookup. `list` is [[t, value], ...] with t in 0..1. Numbers interpolate, strings step. */
export function kf(list, t, ease = easeInOut) {
  if (!list || !list.length) return undefined;
  if (t <= list[0][0]) return list[0][1];
  const last = list[list.length - 1];
  if (t >= last[0]) return last[1];
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    const b = list[i + 1];
    if (t >= a[0] && t <= b[0]) {
      const p = inv(a[0], b[0], t);
      if (typeof a[1] === 'number' && typeof b[1] === 'number') return lerp(a[1], b[1], ease(p));
      return p < 1 ? a[1] : b[1];
    }
  }
  return last[1];
}

/* ------------------------------------------------------------------ colour */

export function hexToRgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba(hex, a = 1) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

export function mixHex(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const c = A.map((v, i) => Math.round(lerp(v, B[i], clamp(t))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/* --------------------------------------------------------------- canvas bits */

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export function ellipse(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU);
}

/** Soft radial light blob, additive by default. */
export function glow(ctx, x, y, r, color, alpha = 1, inner = 0) {
  if (r <= 0 || alpha <= 0) return;
  const g = ctx.createRadialGradient(x, y, r * inner, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.45, rgba(color, alpha * 0.32));
  g.addColorStop(1, rgba(color, 0));
  const prev = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = prev;
}

/** Grain tile: deterministic monochrome noise, tiled with 'overlay' for film texture. */
export function makeGrainTile(size, seed, strength = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const r = rng(seed);
  for (let i = 0; i < size * size; i++) {
    const v = 128 + (r() - 0.5) * 255 * strength;
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Format a second count as m:ss. */
export function timecode(t) {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

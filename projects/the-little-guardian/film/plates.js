// plates.js — background plate loading, cover-fit camera moves and defocus cache.

import { clamp, makeCanvas } from './core.js';

const PLATE_FILES = {
  forestWide: 'p01-forest-golden-wide.jpg',
  forestFloor: 'p02-forest-floor-detail.jpg',
  path: 'p03-forest-path.jpg',
  stream: 'p04-mossy-rocks-stream.jpg',
  stormSky: 'p05-storm-sky.jpg',
  stormForest: 'p06-storm-forest.jpg',
  fallenTree: 'p07-fallen-tree.jpg',
  caveMouth: 'p08-cave-mouth.jpg',
  cave: 'p09-cave-interior.jpg',
  symbol: 'p10-symbol-wall.jpg',
  ancientTree: 'p11-ancient-tree.png',
};

export class Plates {
  constructor(base = 'assets/plates/') {
    this.base = base;
    this.images = {};
    this.blurCache = new Map();
    this.filterOK = true;
  }

  async load(onProgress) {
    const keys = Object.keys(PLATE_FILES);
    let done = 0;
    await Promise.all(
      keys.map(
        (k) =>
          new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
              this.images[k] = img;
              done++;
              if (onProgress) onProgress(done / keys.length, k);
              resolve();
            };
            img.onerror = () => {
              done++;
              if (onProgress) onProgress(done / keys.length, k);
              resolve();
            };
            img.src = this.base + PLATE_FILES[k];
          })
      )
    );
    return this;
  }

  get(key) {
    return this.images[key] || null;
  }

  /** Cached defocused variant of a plate (used for emotional close-ups). */
  defocused(key, blurPx = 18) {
    const img = this.get(key);
    if (!img) return null;
    const q = Math.round(clamp(blurPx, 2, 60));
    const ck = `${key}:${q}`;
    if (this.blurCache.has(ck)) return this.blurCache.get(ck);
    const s = 0.5;
    const c = makeCanvas(img.width * s, img.height * s);
    const g = c.getContext('2d');
    if (this.filterOK) {
      try {
        g.filter = `blur(${q * s}px)`;
      } catch (e) {
        this.filterOK = false;
      }
    }
    g.drawImage(img, 0, 0, c.width, c.height);
    this.blurCache.set(ck, c);
    return c;
  }
}

const coverOf = (img, W, H) => Math.max(W / img.width, H / img.height);

/**
 * Draw a plate with a camera. cam: {x, y, zoom, rot}
 * x/y are frame-relative offsets (-1..1 ≈ one frame width / height).
 */
export function drawPlate(ctx, W, H, img, cam = {}) {
  if (!img) {
    ctx.fillStyle = '#05070a';
    ctx.fillRect(0, 0, W, H);
    return;
  }
  const zoom = cam.zoom || 1;
  const s = coverOf(img, W, H) * zoom;
  const dw = img.width * s;
  const dh = img.height * s;
  const dx = (W - dw) / 2 + (cam.x || 0) * W;
  const dy = (H - dh) / 2 + (cam.y || 0) * H;
  ctx.save();
  if (cam.rot) {
    ctx.translate(W / 2, H / 2);
    ctx.rotate(cam.rot);
    ctx.translate(-W / 2, -H / 2);
  }
  if (cam.alpha != null) ctx.globalAlpha = cam.alpha;
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

/** Map a normalized (0..1) plate coordinate to screen space under a camera. */
export function plateToScreen(W, H, img, cam, px, py) {
  if (!img) return { x: px * W, y: py * H };
  const zoom = cam.zoom || 1;
  const s = coverOf(img, W, H) * zoom;
  const dw = img.width * s;
  const dh = img.height * s;
  const dx = (W - dw) / 2 + (cam.x || 0) * W;
  const dy = (H - dh) / 2 + (cam.y || 0) * H;
  return { x: dx + px * dw, y: dy + py * dh };
}

/* --------------------------------------------------------------- grading */

export const GRADES = {
  golden: {
    shadows: '#1d2b3a', shadowA: 0.3, highlights: '#ffcf8a', highA: 0.2, sat: 1.12, contrast: 1.04, warm: 0.18,
  },
  warmSoft: {
    shadows: '#2a2230', shadowA: 0.24, highlights: '#ffd6a2', highA: 0.26, sat: 1.06, contrast: 1.02, warm: 0.24,
  },
  storm: {
    shadows: '#0b1722', shadowA: 0.46, highlights: '#9fc4e0', highA: 0.1, sat: 0.72, contrast: 1.12, warm: -0.16,
  },
  cave: {
    shadows: '#050d18', shadowA: 0.55, highlights: '#8fd6ff', highA: 0.12, sat: 0.85, contrast: 1.1, warm: -0.2,
  },
  magic: {
    shadows: '#0d1b2e', shadowA: 0.34, highlights: '#a8e6ff', highA: 0.18, sat: 1.16, contrast: 1.05, warm: 0.06,
  },
  rebirth: {
    shadows: '#122236', shadowA: 0.26, highlights: '#ffd79a', highA: 0.24, sat: 1.2, contrast: 1.03, warm: 0.16,
  },
  aerial: {
    shadows: '#08111f', shadowA: 0.4, highlights: '#ffd7a0', highA: 0.2, sat: 1.1, contrast: 1.06, warm: 0.1,
  },
};

export function applyGrade(ctx, W, H, grade, strength = 1) {
  if (!grade || strength <= 0) return;
  const g = typeof grade === 'string' ? GRADES[grade] || GRADES.golden : grade;
  ctx.save();
  // shadow lift
  ctx.globalCompositeOperation = 'soft-light';
  const vg = ctx.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0, g.highlights);
  vg.addColorStop(0.52, 'rgba(0,0,0,0)');
  vg.addColorStop(1, g.shadows);
  ctx.globalAlpha = (g.shadowA + g.highA) * 0.5 * strength;
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  // warm / cool cast
  if (g.warm) {
    ctx.globalAlpha = Math.abs(g.warm) * strength;
    ctx.fillStyle = g.warm > 0 ? '#ff8a3c' : '#3c8cff';
    ctx.globalCompositeOperation = g.warm > 0 ? 'overlay' : 'soft-light';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

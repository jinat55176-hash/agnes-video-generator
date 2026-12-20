// sim.js — makes the world move.
//
// The plates are paintings; a camera move alone leaves them frozen. This module draws a
// plate as a stack of thin horizontal bands, each displaced by its own phase of a slow
// travelling wave, which is how foliage, water and cloud actually behave on film:
//
//   forest  canopy sways, mid branches lag behind, the understorey shears fastest
//   water   the surface ripples at a higher frequency than the trees behind it
//   sky     cloud bands drift at a parallax-locked speed, slowest at the horizon
//   stone   almost still — caves do not breathe, but torchlight does
//
// Amplitudes are in device pixels at 1080p and scale with the frame, so a 720p render
// moves the same distance in screen terms.

import { TAU, clamp } from './core.js';

/** How each kind of place moves. Amp is in px at 1080p. */
const ENV = {
  forest: { amp: 3.4, freq: 0.19, gamma: 1.6, shear: 1.5, shearFreq: 0.62, drift: 0.8 },
  water: { amp: 2.2, freq: 0.34, gamma: 0.9, shear: 3.4, shearFreq: 1.15, drift: 1.6 },
  sky: { amp: 1.1, freq: 0.07, gamma: 0.4, shear: 0.4, shearFreq: 0.21, drift: 5.0 },
  stone: { amp: 0.5, freq: 0.11, gamma: 0.7, shear: 0.35, shearFreq: 0.44, drift: 0.3 },
};

/** Plate → environment kind. Anything unknown is treated as forest. */
const PLATE_KIND = {
  forestWide: 'forest',
  forestFloor: 'forest',
  path: 'forest',
  stream: 'water',
  stormSky: 'sky',
  stormForest: 'forest',
  fallenTree: 'forest',
  caveMouth: 'stone',
  cave: 'stone',
  symbol: 'stone',
  ancientTree: 'forest',
};

export function envKindOf(plate) {
  return PLATE_KIND[plate] || 'forest';
}

function coverOf(img, W, H) {
  return Math.max(W / img.width, H / img.height);
}

/**
 * Draw a plate with the world alive inside it.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} W frame width
 * @param {number} H frame height
 * @param {CanvasImageSource} img plate (a blurred variant is fine)
 * @param {object} cam { zoom, x, y, rot, alpha }
 * @param {object} opts { t seconds, kind, wind 0..2, bands }
 */
export function drawLivingPlate(ctx, W, H, img, cam = {}, opts = {}) {
  if (!img) {
    ctx.fillStyle = '#05070a';
    ctx.fillRect(0, 0, W, H);
    return;
  }
  const kind = opts.kind || 'forest';
  const env = ENV[kind] || ENV.forest;
  const t = opts.t || 0;
  const wind = opts.wind == null ? 1 : opts.wind;
  const scale = H / 1080;

  const zoom = cam.zoom || 1;
  const s = coverOf(img, W, H) * zoom;
  const dw = img.width * s;
  const dh = img.height * s;
  const dx = (W - dw) / 2 + (cam.x || 0) * W;
  const dy = (H - dh) / 2 + (cam.y || 0) * H;
  const px = img.width / dw; // how many source pixels per screen pixel

  ctx.save();
  if (cam.rot) {
    ctx.translate(W / 2, H / 2);
    ctx.rotate(cam.rot);
    ctx.translate(-W / 2, -H / 2);
  }
  if (cam.alpha != null) ctx.globalAlpha = cam.alpha;

  // Below ~1 px of movement the bands are pure overhead — draw the plate whole.
  const amp = env.amp * scale * wind;
  if (amp < 1.0) {
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
    return;
  }

  const bands = opts.bands || 56;
  const bandH = dh / bands;
  for (let i = 0; i < bands; i++) {
    const y0 = dy + i * bandH;
    // 0 at the top of the plate, 1 at the bottom
    const v = (i + 0.5) / bands;

    // Main sway: strongest in the canopy, fading towards the ground.
    const lift = Math.pow(1 - v, env.gamma) * 0.75 + 0.25;
    const phase = t * TAU * env.freq + v * 4.1;
    let off = Math.sin(phase) * amp * lift;
    off += Math.sin(phase * 0.47 + 1.7) * amp * lift * 0.45;

    // Understorey shear: grass and ferns behave faster and looser than trunks.
    if (v > 0.62) {
      const g = (v - 0.62) / 0.38;
      off += Math.sin(t * TAU * env.shearFreq + v * 11) * env.shear * scale * wind * g * g;
    }

    // Clouds drift laterally, and fastest at the top of frame.
    if (env.drift) {
      off += Math.sin(t * TAU * 0.021 + v * 1.4) * env.drift * scale * (1 - v) * wind;
    }

    const sy = clamp(i * bandH * px, 0, img.height - 1);
    const sh = Math.min(bandH * px + 1.5, img.height - sy);
    ctx.drawImage(
      img,
      0, sy, img.width, sh,
      dx + off, y0, dw, bandH + 1.2,
    );
  }

  ctx.restore();
}

/**
 * A single travelling wave used for the water highlights and the light flicker of the
 * creature's core — exposed so other layers can lean on the same motion.
 */
export function wave(t, freq, phase = 0) {
  return Math.sin(t * TAU * freq + phase);
}

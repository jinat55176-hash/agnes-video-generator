// camera.js — the camera is a physical object.
//
// Everything else in this project draws a world. This module is the piece of glass
// between the world and the audience, and it is deliberately imperfect:
//
//   * the operator is human — low-frequency drift, a weight shift, a small roll
//   * the lens breathes — the focal length wobbles a fraction of a percent
//   * the sensor is not ideal — lateral chromatic aberration, halation in the highlights
//   * the body is on a hinge — gate weave, exposure breathing
//
// None of it is a post filter you can switch off per shot: it is evaluated from the
// clock, so every frame is a slightly different photograph of the same moment. That is
// what makes a rendered shot read as "shot" rather than "drawn".

import { TAU, clamp, snoise1, makeCanvas } from './core.js';

/** How much a given camera body moves. Amounts are pixels at 1080p. */
const PROFILES = {
  tripod: { move: 0.7, rot: 0.0004, breath: 0.0007, freq: 0.085, weave: 0.18 },
  shoulder: { move: 2.1, rot: 0.0011, breath: 0.0013, freq: 0.125, weave: 0.3 },
  handheld: { move: 4.6, rot: 0.0034, breath: 0.0028, freq: 0.17, weave: 0.45 },
};

/** Smooth pseudo-noise: three octaves of a value-noise function, incommensurate. */
function smooth(t, seed) {
  return (
    snoise1(t + seed) * 0.6 +
    snoise1(t * 2.71 + seed * 3.1) * 0.27 +
    snoise1(t * 6.13 + seed * 5.7) * 0.13
  );
}

/**
 * Where the camera is at this instant, relative to the composed frame.
 * @returns {{dx:number, dy:number, rot:number, zoom:number, exposure:number}}
 *          dx/dy in pixels at 1080p, rot in radians, zoom as a multiplier.
 */
export function cameraPose(shot, local, u, t) {
  const p = PROFILES[shot.camera] || PROFILES.shoulder;
  const seed = shot.camSeed == null ? 11.3 : shot.camSeed;
  const f = p.freq;

  let dx = smooth(t * f, seed) * p.move + smooth(t * f * 0.31, seed + 4.2) * p.move * 0.9;
  let dy = smooth(t * f * 0.9, seed + 7.1) * p.move * 0.72 + smooth(t * f * 0.27, seed + 1.6) * p.move * 0.6;

  // A hard move (a run, a storm) shakes the operator loose.
  if (shot.shake) {
    const k = shot.shake;
    dx += smooth(t * 2.3, seed + 21) * 5.2 * k;
    dy += smooth(t * 2.7, seed + 33) * 4.4 * k;
  }

  const rot = smooth(t * f * 0.8, seed + 13) * p.rot;
  const zoom = 1 + smooth(t * f * 0.45, seed + 19) * p.breath;
  // Gate weave: the sub-pixel wobble of a film transport, at 24 Hz-ish.
  const weave = Math.sin(t * TAU * 23.7) * p.weave * 0.5 + Math.sin(t * TAU * 17.3 + 1) * p.weave * 0.5;
  const exposure = smooth(t * 0.21, seed + 41) * 0.012;

  return { dx, dy: dy + weave, rot, zoom, exposure };
}

/**
 * Run a draw callback with the camera transform applied. The transform includes a 2 %
 * overscan so a rotation or a shake can never expose the edge of the plate.
 */
export function withCamera(ctx, pose, W, H, draw) {
  const k = H / 1080;
  ctx.save();
  ctx.translate(W / 2 + pose.dx * k, H / 2 + pose.dy * k);
  ctx.rotate(pose.rot);
  ctx.scale(1.02 * pose.zoom, 1.02 * pose.zoom);
  ctx.translate(-W / 2, -H / 2);
  draw();
  ctx.restore();
}

/* ------------------------------------------------------------------ optics */

/**
 * Anamorphic streak: on a real lens the brightest practical in frame smears into a
 * horizontal line and a pair of ghosts on the opposite side of the axis. Cheap, and it
 * is the single most recognisable "this was photographed" cue in a dark frame.
 *
 * @param sources [{x,y,r,color,intensity}] — screen positions
 */
export function anamorphic(ctx, W, H, sources, strength = 1) {
  if (!sources.length || strength <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const s of sources) {
    const a = clamp(s.intensity == null ? 0.5 : s.intensity, 0, 1) * strength;
    if (a < 0.02) continue;
    const len = W * (0.32 + 0.28 * a);
    const th = Math.max(1.5, H * 0.0032);
    const g = ctx.createLinearGradient(s.x - len, s.y, s.x + len, s.y);
    g.addColorStop(0, 'rgba(120,170,255,0)');
    g.addColorStop(0.34, s.color ? s.color : 'rgba(190,220,255,0.55)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.66, s.color ? s.color : 'rgba(190,220,255,0.55)');
    g.addColorStop(1, 'rgba(120,170,255,0)');
    ctx.globalAlpha = 0.16 * a;
    ctx.fillStyle = g;
    ctx.fillRect(s.x - len, s.y - th, len * 2, th * 2);

    // ghosts, mirrored through the optical centre
    const gx = W - s.x;
    const gy = H - s.y;
    for (let i = 1; i <= 2; i++) {
      const rr = H * (0.02 + 0.016 * i);
      const cx = s.x + (gx - s.x) * (0.42 + 0.2 * i);
      const cy = s.y + (gy - s.y) * (0.42 + 0.2 * i);
      const gg = ctx.createRadialGradient(cx, cy, rr * 0.2, cx, cy, rr);
      gg.addColorStop(0, `rgba(150,200,255,${0.05 * a})`);
      gg.addColorStop(0.82, `rgba(110,160,240,${0.03 * a})`);
      gg.addColorStop(1, 'rgba(90,140,220,0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** A cheap copy of a canvas tinted to one channel (or any colour), for aberration. */
function tinted(canvas, colour) {
  let c = canvas.__tint;
  if (!c) {
    c = makeCanvas(canvas.width, canvas.height);
    canvas.__tint = c;
  }
  if (c.width !== canvas.width || c.height !== canvas.height) {
    c.width = canvas.width;
    c.height = canvas.height;
  }
  const x = c.getContext('2d');
  x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, c.width, c.height);
  x.drawImage(canvas, 0, 0);
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = colour;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

/**
 * Lens + sensor artefacts, applied to the finished frame.
 * @param frame  the canvas that holds the picture
 * @param bloom  a small, already-blurred copy of the frame (used for halation)
 */
export function lensArtifacts(ctx, frame, bloom, W, H, t, opts = {}) {
  const ca = opts.ca == null ? 1 : opts.ca;

  // ---- halation: highlights bleed warm, the way light scatters inside film
  if (bloom && ca > 0) {
    const warm = tinted(bloom, '#ff8a4a');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.11 * ca;
    ctx.drawImage(warm, 0, 0, W, H);
    ctx.restore();
  }

  // ---- lateral chromatic aberration: red and blue focus at slightly different scales
  if (frame && ca > 0) {
    const red = tinted(frame, '#ff2a2a');
    const blue = tinted(frame, '#2a4bff');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.055 * ca;
    const s1 = 1.0022;
    ctx.drawImage(red, (W - W * s1) / 2, (H - H * s1) / 2, W * s1, H * s1);
    ctx.globalAlpha = 0.05 * ca;
    const s2 = 1 / s1;
    ctx.drawImage(blue, (W - W * s2) / 2, (H - H * s2) / 2, W * s2, H * s2);
    ctx.restore();
  }

  // ---- exposure breathing: a real body's meter hunts by a percent or two
  if (opts.exposure) {
    ctx.save();
    ctx.fillStyle = opts.exposure > 0 ? `rgba(255,244,226,${opts.exposure})` : `rgba(0,0,0,${-opts.exposure})`;
    ctx.globalCompositeOperation = opts.exposure > 0 ? 'lighter' : 'source-over';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

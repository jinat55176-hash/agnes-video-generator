// particles.js — deterministic particle fields.
//
// Positions are a closed-form function of film time, so scrubbing backwards is exact
// and the exported video matches playback frame for frame.

import { TAU, clamp, lerp, rgba, glow, rng, snoise1, fbm1 } from './core.js';

const mod = (a, n) => ((a % n) + n) % n;

export class Field {
  constructor(kind, opts = {}) {
    this.kind = kind;
    this.count = opts.count || 60;
    this.seed = opts.seed || 1234;
    this.depth = opts.depth == null ? 1 : opts.depth;
    const r = rng(this.seed);
    this.p = [];
    for (let i = 0; i < this.count; i++) {
      this.p.push({
        x: r(),
        y: r(),
        z: 0.35 + r() * 0.9,
        vx: (r() - 0.5) * 2,
        vy: (r() - 0.5) * 2,
        s: r(),
        ph: r() * TAU,
        sp: 0.4 + r() * 1.3,
        spin: (r() - 0.5) * 3,
        hue: r(),
        life: r(),
        curl: 0.5 + r() * 2,
      });
    }
  }

  /** Draw the field. o: {t, w, h, cam:{x,y,zoom}, color, color2, alpha, scale, wind, src:{x,y}, spread} */
  draw(ctx, o) {
    const { t, w, h } = o;
    const cam = o.cam || { x: 0, y: 0, zoom: 1 };
    const par = o.parallax == null ? 0.35 : o.parallax;
    const alpha = o.alpha == null ? 1 : o.alpha;
    const scale = o.scale == null ? 1 : o.scale;
    const wind = o.wind || 0;
    const ox = -cam.x * w * par;
    const oy = -cam.y * h * par;

    ctx.save();
    ctx.globalCompositeOperation = o.blend || 'lighter';

    for (const q of this.p) {
      const depth = q.z * this.depth;
      let px;
      let py;
      let size;
      let a = alpha;

      if (this.kind === 'motes' || this.kind === 'dust') {
        px = mod(q.x + q.vx * 0.012 * t * q.sp + snoise1(q.ph + t * 0.06) * 0.02, 1);
        py = mod(q.y + q.vy * 0.009 * t * q.sp + snoise1(q.ph + 9 + t * 0.05) * 0.015, 1);
        size = (1.2 + q.s * (this.kind === 'dust' ? 2.6 : 6)) * scale * depth;
        const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(q.ph + t * q.sp * 1.4));
        a *= tw;
        const X = px * w + ox * depth + wind * t * 6 * depth;
        const Y = py * h + oy * depth;
        const g = ctx.createRadialGradient(X, Y, 0, X, Y, size);
        g.addColorStop(0, rgba(o.color || '#ffdca0', 0.9 * a));
        g.addColorStop(0.5, rgba(o.color || '#ffdca0', 0.25 * a));
        g.addColorStop(1, rgba(o.color || '#ffdca0', 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(X, Y, size, 0, TAU);
        ctx.fill();
      } else if (this.kind === 'fireflies') {
        const wob = snoise1(q.ph + t * 0.35 * q.sp);
        const wob2 = snoise1(q.ph + 21 + t * 0.28 * q.sp);
        px = mod(q.x + wob * 0.035 + q.vx * 0.004 * t, 1);
        py = mod(q.y + wob2 * 0.03 - t * 0.006 * q.sp, 1);
        const pulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(q.ph + t * q.sp * 1.9), 2.4);
        a *= pulse;
        size = (2.4 + q.s * 4.2) * scale * depth;
        const X = px * w + ox * depth;
        const Y = py * h + oy * depth;
        glow(ctx, X, Y * 1, size * 4.2, o.color || '#ffdf9a', 0.16 * a, 0);
        const g = ctx.createRadialGradient(X, Y, 0, X, Y, size);
        g.addColorStop(0, rgba('#fffbe8', 0.95 * a));
        g.addColorStop(0.42, rgba(o.color || '#ffd27a', 0.7 * a));
        g.addColorStop(1, rgba(o.color || '#ffb85c', 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(X, Y, size, 0, TAU);
        ctx.fill();
      } else if (this.kind === 'sparks') {
        const src = o.src || { x: 0.5, y: 0.5 };
        const life = mod(q.life + t * (0.13 + q.sp * 0.1), 1);
        const rise = life;
        const ang = q.ph + snoise1(q.ph + t * 0.5) * 0.9;
        px = src.x + Math.cos(ang) * (0.03 + life * 0.16 * q.curl) + snoise1(t * 0.4 + q.ph) * 0.02;
        py = src.y - rise * (0.18 + q.s * 0.3) + Math.sin(ang) * 0.02;
        a *= Math.sin(Math.PI * clamp(life)) * 1.1;
        size = (1.4 + q.s * 2.6) * scale * depth * (1 - life * 0.4);
        const X = px * w + ox * depth * 0.5;
        const Y = py * h + oy * depth * 0.5;
        const g = ctx.createRadialGradient(X, Y, 0, X, Y, size * 3);
        g.addColorStop(0, rgba('#fffdf0', 0.95 * a));
        g.addColorStop(0.35, rgba(o.color || '#ffcf7d', 0.6 * a));
        g.addColorStop(1, rgba(o.color2 || '#7fd3ff', 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(X, Y, size * 3, 0, TAU);
        ctx.fill();
      } else if (this.kind === 'leaves') {
        const fall = mod(q.y + t * (0.05 + q.sp * 0.055), 1.2) - 0.1;
        const swayX = snoise1(q.ph + t * 0.5 * q.sp) * (0.05 + q.s * 0.05);
        px = mod(q.x + swayX + wind * t * 0.16 * q.sp + q.vx * 0.02 * t, 1.1) - 0.05;
        py = fall;
        const rot = q.ph + t * q.spin * (1 + wind * 2) + snoise1(t * 0.8 + q.ph) * 2;
        const sz = (5 + q.s * 12) * scale * depth;
        const X = px * w + ox * depth + wind * 60 * depth;
        const Y = py * h + oy * depth;
        ctx.save();
        ctx.translate(X, Y);
        ctx.rotate(rot);
        ctx.scale(1, Math.abs(Math.cos(rot * 1.4)) * 0.7 + 0.3);
        ctx.fillStyle = rgba(o.color || '#d9a24a', (0.55 + q.s * 0.35) * alpha);
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.quadraticCurveTo(sz * 0.8, 0, 0, sz);
        ctx.quadraticCurveTo(-sz * 0.8, 0, 0, -sz);
        ctx.fill();
        ctx.strokeStyle = rgba('#5d3a1c', 0.35 * alpha);
        ctx.lineWidth = Math.max(0.6, sz * 0.08);
        ctx.beginPath();
        ctx.moveTo(0, -sz * 0.9);
        ctx.lineTo(0, sz * 0.9);
        ctx.stroke();
        ctx.restore();
      } else if (this.kind === 'rain') {
        const fall = mod(q.y + t * (1.3 + q.sp * 0.9), 1.05) - 0.02;
        px = mod(q.x + fall * 0.16 + wind * 0.1, 1.05) - 0.02;
        const len = (28 + q.s * 70) * scale * depth;
        const X = px * w + ox * depth;
        const Y = fall * h + oy * depth;
        ctx.strokeStyle = rgba(o.color || '#cfe3ff', (0.1 + q.s * 0.22) * alpha);
        ctx.lineWidth = (0.9 + q.s * 1.9) * scale * depth;
        ctx.beginPath();
        ctx.moveTo(X, Y);
        ctx.lineTo(X + len * 0.18, Y + len);
        ctx.stroke();
      } else if (this.kind === 'petals') {
        const rise = mod(q.y - t * (0.02 + q.sp * 0.03), 1.1) - 0.05;
        px = mod(q.x + snoise1(q.ph + t * 0.4) * 0.06, 1);
        const rot = q.ph + t * q.spin * 0.6;
        const sz = (2.6 + q.s * 4.6) * scale * depth;
        const X = px * w + ox * depth;
        const Y = rise * h + oy * depth;
        ctx.save();
        ctx.translate(X, Y);
        ctx.rotate(rot);
        ctx.scale(1, 0.5 + Math.abs(Math.cos(rot)) * 0.5);
        ctx.fillStyle = rgba(o.color || '#ffd9c8', (0.32 + q.s * 0.3) * alpha);
        ctx.beginPath();
        ctx.ellipse(0, 0, sz, sz * 0.66, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (this.kind === 'embers') {
        const life = mod(q.life + t * (0.08 + q.sp * 0.07), 1);
        px = mod(q.x + snoise1(q.ph + t * 0.7) * 0.05, 1);
        py = 1.02 - life * 0.95;
        a *= Math.sin(Math.PI * life);
        size = (1.6 + q.s * 3.4) * scale * depth;
        const X = px * w + ox * depth;
        const Y = py * h + oy * depth;
        glow(ctx, X, Y, size * 4, o.color || '#ffb45e', 0.5 * a, 0);
        ctx.fillStyle = rgba('#fff3d0', 0.8 * a);
        ctx.beginPath();
        ctx.arc(X, Y, size, 0, TAU);
        ctx.fill();
      } else if (this.kind === 'stars') {
        const tw = 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.sin(q.ph + t * q.sp * 0.9), 3);
        size = (0.8 + q.s * 2.2) * scale;
        const X = q.x * w + ox * 0.06;
        const Y = q.y * h * 0.62 + oy * 0.06;
        ctx.fillStyle = rgba(o.color || '#e8f2ff', tw * alpha);
        ctx.beginPath();
        ctx.arc(X, Y, size, 0, TAU);
        ctx.fill();
        if (q.s > 0.86) {
          glow(ctx, X, Y, size * 9, o.color2 || '#bcd8ff', 0.22 * tw * alpha, 0);
        }
      }
    }
    ctx.restore();
  }
}

/** Rising, expanding shockwave rings (used for the seal's activation). */
export function shockwaves(ctx, o) {
  const { x, y, t, color = '#8fd8ff', count = 3, maxR = 900, speed = 1.6, alpha = 1 } = o;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const p = clamp((t - i * 0.28) / speed);
    if (p <= 0 || p >= 1) continue;
    const r = maxR * Math.pow(p, 0.6);
    const a = (1 - p) * alpha * (0.85 - i * 0.18);
    ctx.strokeStyle = rgba(color, a * 0.8);
    ctx.lineWidth = (14 - i * 3) * (1 - p) + 2;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.72, 0, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', a * 0.35);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.985, r * 0.71, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

/** Rotating rune ring made of ticks and arcs. */
export function runeRing(ctx, o) {
  const { x, y, r, rot = 0, color = '#9ad8ff', alpha = 1, seg = 24, thickness = 2, radiusY = 1 } = o;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y);
  ctx.scale(1, radiusY);
  ctx.rotate(rot);
  // the ring is drawn three times at low alpha so it reads as light, not as a line
  for (const [w, a] of [[4.2, 0.16], [2.0, 0.3], [0.8, 0.55]]) {
    ctx.strokeStyle = rgba(color, a * alpha);
    ctx.lineWidth = thickness * w;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
  }
  ctx.strokeStyle = rgba(color, 0.3 * alpha);
  ctx.lineWidth = thickness * 0.6;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.82, 0, TAU);
  ctx.stroke();
  // broken arcs give the ring an organic, hand-carved feel
  for (let i = 0; i < 5; i++) {
    const a0 = rot * 0.6 + i * 1.28;
    ctx.strokeStyle = rgba(color, 0.5 * alpha);
    ctx.lineWidth = thickness * 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, r * (1.04 + 0.03 * Math.sin(i * 2.1)), a0, a0 + 0.55);
    ctx.stroke();
  }
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * TAU;
    const l = r * (i % 3 === 0 ? 0.16 : 0.08);
    ctx.strokeStyle = rgba(color, (i % 3 === 0 ? 0.9 : 0.5) * alpha);
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.lineTo(Math.cos(a) * (r + l), Math.sin(a) * (r + l));
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Volumetric light: a soft elliptical pool of haze rather than a hard-edged quad.
 * (Hard polygons read as flat overlays against the photographic plates.)
 */
export function godRay(ctx, o) {
  const { x, y, w, h, angle = 0, color = '#ffd9a0', alpha = 0.16, shimmer = 0 } = o;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1, h / w);
  const r = w * 0.62;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  const a = alpha * (1 + shimmer * 0.28);
  g.addColorStop(0, rgba(color, a));
  g.addColorStop(0.35, rgba(color, a * 0.55));
  g.addColorStop(0.68, rgba(color, a * 0.18));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

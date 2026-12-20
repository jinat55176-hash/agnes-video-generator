// props.js — the world. Everything in metres, everything lit from the left.
//
// Doorstep 2.1 m to the lintel, step 0.18 m high, doors 2.4 m apart
// Cart: bed 1.1 × 0.45 m, wheels 0.35 m radius, handle at 0.62 m
// Bottle 0.24 m tall, 0.07 m wide; a frozen plug is 0.19 m of solid milk
// Ward: 2.6 m to the ceiling, beds 1.9 m long and 0.55 m high, 0.9 m apart in depth

import { INK, OUTER, INNER, PAL, ink, detail, solid, sunify, castShadow } from './ink.js';
import { TAU, rgba, shade, kf } from './core.js';

/** Snow ground, drawn in WORLD metres so a pan never finds its edge. */
export function ground(ctx, s, W, H, y, opts = {}) {
  const night = opts.night || false;
  const x0 = -24 * s;
  const wW = (1920 / s + 48) * s; // always wider than the 1920 frame
  ctx.save();
  ctx.fillStyle = night ? '#c2cede' : PAL.snow;
  ctx.fillRect(x0, y * s, wW, H + 400);
  const g = ctx.createLinearGradient(0, y * s, 0, H + 200);
  g.addColorStop(0, night ? 'rgba(236,244,252,0.75)' : 'rgba(255,255,255,0.6)');
  g.addColorStop(1, night ? 'rgba(126,146,172,0.55)' : 'rgba(186,202,218,0.5)');
  ctx.fillStyle = g;
  ctx.fillRect(x0, y * s, wW, H + 400);
  // two drift lines, thin ink, so the snow has a surface
  for (let k = 0; k < 2; k++) {
    ink(ctx, (c) => {
      const yy = (y + 0.16 + k * 0.34) * s;
      c.moveTo(x0, yy);
      for (let x = x0; x <= x0 + wW; x += 55) c.lineTo(x, yy + Math.sin(x * 0.006 + k) * 5);
    }, INNER * 1.4, 'rgba(60,80,96,0.35)');
  }
  ink(ctx, (c) => {
    c.moveTo(x0, y * s + 3);
    for (let x = x0; x <= x0 + wW; x += 40) c.lineTo(x, y * s + 3 + Math.sin(x * 0.008) * 3.5);
  }, OUTER * 0.8);
  ctx.restore();
}

/** A sash window: 0.9 × 1.2 m, four panes, warm if lit. */
export function aWindow(ctx, x, y, s, o = {}) {
  const px = x * s;
  const py = y * s;
  const w = (o.w || 0.9) * s;
  const h = (o.h || 1.2) * s;
  const lit = o.lit;
  sunify(ctx, (c) => c.rect(px, py - h, w, h), px, px + w, {
    fill: lit ? '#ffe2ab' : '#8f9aa6',
    warm: lit ? 0.55 : 0.12,
    cool: lit ? 0.1 : 0.45,
    strength: lit ? 1.2 : 1,
  });
  ink(ctx, (c) => {
    c.rect(px, py - h, w, h);
    c.moveTo(px + w / 2, py - h);
    c.lineTo(px + w / 2, py);
    c.moveTo(px, py - h / 2);
    c.lineTo(px + w, py - h / 2);
  }, OUTER * 0.7);
  // a sill, and one line of grime under it
  ink(ctx, (c) => {
    c.moveTo(px - w * 0.08, py);
    c.lineTo(px + w * 1.08, py);
  }, INNER * 1.6);
}

/** A row of doorsteps seen from the street. Returns door positions in metres. */
export function facade(ctx, s, W, opts = {}) {
  const base = opts.y == null ? 4.2 : opts.y; // ground line, metres
  const doorH = 2.1;
  const stepH = 0.18;
  const gap = opts.gap || 2.4;
  const night = opts.night || false;
  const lit = opts.lit || []; // indices of doors with a light on
  const doors = [];
  const wallTop = base - doorH - 0.9;

  // wall
  ctx.save();
  // the wall runs well past both edges: a pan must never find the end of it
  sunify(ctx, (c) => c.rect(-8 * s, (wallTop - 6) * s, (W / s + 16) * s, (base - wallTop + 6) * s), 0, W, {
    fill: night ? '#6b7887' : '#e9dfcc',
    strength: night ? 1.5 : 1.1,
    cool: night ? 0.55 : 0.4,
  });
  ctx.restore();

  // clapboards: thin lines every 0.22 m, and a shadow line under the eaves
  ink(ctx, (c) => {
    const x0 = -8 * s;
    for (let yy = wallTop; yy < base; yy += 0.22) {
      c.moveTo(x0, yy * s);
      c.lineTo(x0 + (W / s + 16) * s, yy * s);
    }
  }, INNER, rgba(INK, 0.13));
  ink(ctx, (c) => {
    c.moveTo(-8 * s, wallTop * s);
    c.lineTo((W / s + 8) * s, wallTop * s);
  }, OUTER * 0.9);

  const n = Math.max(9, Math.ceil(((1920 / s) + gap) / gap) + 2);
  for (let i = 0; i < n; i++) {
    const x = (opts.x0 == null ? 0.6 : opts.x0) + i * gap;
    doors.push({ x, i });
    const dx = x * s;
    const w = 0.9 * s;
    const top = (base - doorH) * s;
    const h = doorH * s;

    // step
    solid(ctx, (c) => c.rect(dx - 0.14 * s, (base - stepH) * s, w + 0.28 * s, stepH * s), dx, dx + w, {
      fill: night ? '#8c99a6' : '#d8ccb6',
    });
    // doorway
    const isLit = lit.includes(i);
    solid(ctx, (c) => c.rect(dx, top, w, h), dx, dx + w, {
      fill: isLit ? '#f3d9a4' : night ? '#2b333d' : '#9a8b76',
      warm: isLit ? 0.5 : 0.1,
      cool: 0.2,
    });
    // panel lines (thin, inner)
    detail(ctx, (c) => {
      c.rect(dx + w * 0.2, top + h * 0.16, w * 0.6, h * 0.3);
      c.rect(dx + w * 0.2, top + h * 0.54, w * 0.6, h * 0.32);
    }, INNER * 1.2, rgba(INK, 0.4));
    // knob
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(dx + w * 0.82, top + h * 0.52, 2.2, 0, TAU);
    ctx.fill();
  }
  return doors;
}

/**
 * A milk bottle: 0.26 m tall, 0.075 m at the base, neck 0.028 m, a lip band at the top.
 * Frozen milk is white to the shoulder with a cracked surface; the glass catches the
 * sun on its left edge only.
 */
export function bottle(ctx, x, y, s, o = {}) {
  const px = x * s;
  const py = y * s;
  const w = 0.075 * s;
  const h = 0.26 * s;
  const neck = 0.014 * s;
  const bodyTop = py - h * 0.62;
  const neckBase = py - h * 0.78;

  const shape = (c) => {
    c.moveTo(px - w / 2, py);
    c.lineTo(px - w / 2, bodyTop);
    c.quadraticCurveTo(px - w * 0.46, neckBase, px - neck, neckBase - h * 0.02);
    c.lineTo(px - neck, py - h * 0.95);
    c.lineTo(px + neck, py - h * 0.95);
    c.lineTo(px + neck, neckBase - h * 0.02);
    c.quadraticCurveTo(px + w * 0.46, neckBase, px + w / 2, bodyTop);
    c.lineTo(px + w / 2, py);
    c.closePath();
  };

  ctx.save();
  castShadow(ctx, px + 0.02 * s, py + 1, 0.1 * s, 0.026 * s, 0.26);
  // glass
  sunify(ctx, shape, px - w / 2, px + w / 2, { fill: o.frozen ? PAL.milk : '#f2f4f1', cool: 0.3 });
  // the milk, frozen to a flat white plug that stops below the neck
  if (o.frozen) {
    ctx.save();
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = PAL.milk;
    ctx.beginPath();
    ctx.rect(px - w / 2, py - h * 0.66, w, h * 0.66);
    ctx.fill();
    ctx.restore();
    // the frozen surface, a slight dome with a crack through it
    ink(ctx, (c) => {
      c.moveTo(px - w / 2, py - h * 0.66);
      c.quadraticCurveTo(px, py - h * 0.7, px + w / 2, py - h * 0.66);
    }, INNER * 1.2, 'rgba(120,140,150,0.6)');
  }
  ink(ctx, shape, OUTER * 0.75);
  // lip band
  ink(ctx, (c) => {
    c.moveTo(px - neck * 1.5, py - h * 0.95);
    c.lineTo(px + neck * 1.5, py - h * 0.95);
  }, INNER * 1.6);
  // one highlight on the sun side of the glass
  ctx.save();
  ctx.beginPath();
  shape(ctx);
  ctx.clip();
  const g = ctx.createLinearGradient(px - w / 2, 0, px + w / 2, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.35, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(110,134,150,0.3)');
  ctx.fillStyle = g;
  ctx.fillRect(px - w / 2, py - h, w, h);
  ctx.restore();
  // the crack
  if (o.crack) {
    const k = o.crack;
    ctx.save();
    ctx.globalAlpha = Math.min(1, k * 1.4);
    ink(ctx, (c) => {
      c.moveTo(px - w / 2, py - h * 0.42);
      c.lineTo(px - w * 0.12, py - h * (0.42 + 0.16 * k));
      c.lineTo(px + w * 0.18, py - h * (0.36 + 0.26 * k));
      c.lineTo(px + w / 2, py - h * 0.52);
    }, INNER * 1.8, INK);
    ctx.restore();
  }
  ctx.restore();
}

/** A frozen block of milk: a small slab, white, with one cut face catching the sun. */
export function block(ctx, x, y, s, o = {}) {
  const px = x * s;
  const py = y * s;
  const w = (o.w || 0.16) * s;
  const h = (o.h || 0.1) * s;
  sunify(ctx, (c) => c.rect(px - w / 2, py - h, w, h), px - w / 2, px + w / 2, { fill: PAL.milk, cool: 0.5, warm: 0.1 });
  ink(ctx, (c) => c.rect(px - w / 2, py - h, w, h), OUTER * 0.8);
  ink(ctx, (c) => { c.moveTo(px - w / 2, py - h * 0.16); c.lineTo(px + w / 2, py - h * 0.16); }, INNER * 1.2, 'rgba(120,150,170,0.55)');
  detail(ctx, (c) => {
    c.moveTo(px - w * 0.2, py - h);
    c.lineTo(px - w * 0.1, py);
  }, INNER, 'rgba(140,160,172,0.55)');
}

/** The handcart. o.fill = how many blocks are stacked in it. */
export function cart(ctx, x, y, s, o = {}) {
  const px = x * s;
  const py = y * s;
  const bedW = 1.1 * s;
  const wheelR = 0.2 * s;     // a handcart wheel: 0.4 m across, top at 0.4 m
  const plankY = py - 2 * wheelR - 0.02 * s; // underside of the bed
  const plankH = 0.045 * s;
  const boardH = 0.17 * s;    // the low side board
  const handleY = 0.85 * s;

  ctx.save();
  castShadow(ctx, px + bedW * 0.15, py + 2, bedW * 0.7, wheelR * 0.3, 0.25);
  // wheels, behind the bed
  for (const wx of [px + bedW * 0.2, px + bedW * 0.78]) {
    sunify(ctx, (c) => c.arc(wx, py - wheelR, wheelR, 0, TAU), wx - wheelR, wx + wheelR, { fill: PAL.woodShade, cool: 0.3 });
    ink(ctx, (c) => c.arc(wx, py - wheelR, wheelR, 0, TAU), OUTER * 0.8);
    ink(ctx, (c) => c.arc(wx, py - wheelR, wheelR * 0.16, 0, TAU), INNER * 1.4, rgba(INK, 0.55));
    // four spokes, so a wheel reads as a wheel and not as a circle
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI + 0.3;
      ink(ctx, (c) => {
        c.moveTo(wx - Math.cos(a) * wheelR * 0.92, py - wheelR - Math.sin(a) * wheelR * 0.92);
        c.lineTo(wx + Math.cos(a) * wheelR * 0.92, py - wheelR + Math.sin(a) * wheelR * 0.92);
      }, INNER * 1.1, rgba(INK, 0.45));
    }
  }
  // the bed: a plank with a low board on the far side
  solid(ctx, (c) => c.rect(px, plankY, bedW, plankH), px, px + bedW, { fill: PAL.wood, cool: 0.28 });
  solid(ctx, (c) => {
    c.moveTo(px, plankY);
    c.lineTo(px, plankY - boardH);
    c.lineTo(px + bedW * 0.94, plankY - boardH);
    c.lineTo(px + bedW, plankY);
    c.closePath();
  }, px, px + bedW, { fill: PAL.woodShade, cool: 0.34 });
  detail(ctx, (c) => {
    c.moveTo(px + bedW * 0.06, plankY - boardH * 0.55);
    c.lineTo(px + bedW * 0.88, plankY - boardH * 0.55);
  }, INNER * 1.2, 'rgba(60,40,24,0.35)');
  // the shafts, angled down to his hands
  ink(ctx, (c) => {
    c.moveTo(px + bedW * 0.02, plankY + plankH * 0.2);
    c.lineTo(px - 0.3 * s, py - handleY);
  }, OUTER * 0.85);
  // the load
  for (let i = 0; i < (o.fill || 0); i++) {
    const bx = px + bedW * (0.12 + 0.1 * i) + (i % 2) * 0.008 * s;
    const by = plankY - (i % 2 ? 0.005 * s : 0);
    block(ctx, bx / s, by / s, s, { w: 0.13, h: 0.085 });
  }
  ctx.restore();
}

/** A hospital bed in profile. len 1.9 m, mattress top 0.55 m. */
export function bed(ctx, x, y, s, o = {}) {
  const px = x * s;
  const py = y * s;
  const len = 1.9 * s;
  const top = 0.55 * s;
  const hgt = 0.16 * s;
  ctx.save();
  castShadow(ctx, px + len * 0.5, py + 1, len * 0.55, top * 0.16, 0.2);
  // legs
  ink(ctx, (c) => {
    c.moveTo(px + len * 0.08, py);
    c.lineTo(px + len * 0.08, py - top + hgt);
    c.moveTo(px + len * 0.9, py);
    c.lineTo(px + len * 0.9, py - top + hgt);
  }, OUTER * 0.7);
  // frame + mattress
  solid(ctx, (c) => c.rect(px, py - top, len, hgt), px, px + len, { fill: '#e8e4da' });
  // head and foot rails
  ink(ctx, (c) => {
    c.moveTo(px + 0.02 * s, py - top - 0.34 * s);
    c.lineTo(px + 0.02 * s, py - top + hgt);
    c.moveTo(px + len - 0.02 * s, py - top - 0.26 * s);
    c.lineTo(px + len - 0.02 * s, py - top + hgt);
    c.moveTo(px + 0.02 * s, py - top - 0.34 * s);
    c.lineTo(px + 0.3 * s, py - top - 0.34 * s);
  }, OUTER * 0.8);
  // head rail detail
  detail(ctx, (c) => {
    c.moveTo(px + 0.02 * s, py - top - 0.17 * s);
    c.lineTo(px + 0.16 * s, py - top - 0.17 * s);
  }, INNER * 1.2);
  ctx.restore();
}

/** A window in a wall: four panes of light. */
export function windowPane(ctx, x, y, s, o = {}) {
  const px = x * s;
  const py = y * s;
  const w = (o.w || 0.9) * s;
  const h = (o.h || 1.2) * s;
  sunify(ctx, (c) => c.rect(px, py - h, w, h), px, px + w, {
    fill: o.lit === false ? '#c8d3da' : '#fff3d6',
    warm: o.lit === false ? 0.1 : 0.5,
  });
  ink(ctx, (c) => {
    c.rect(px, py - h, w, h);
    c.moveTo(px + w / 2, py - h);
    c.lineTo(px + w / 2, py);
    c.moveTo(px, py - h / 2);
    c.lineTo(px + w, py - h / 2);
  }, OUTER * 0.8);
}

export { kf, shade, rgba };

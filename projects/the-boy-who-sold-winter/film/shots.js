// shots.js — SHOT SECTION. The whole film is this file.
//
// 12 shots, 60.0 s. Each shot is a plain object with `dur`, a camera, and a `draw`
// function. Everything inside a shot is written in METRES.
//
//   s       pixels per metre at 1920 wide — this IS the distance to the subject
//           (a number = a locked lens; a [[u, s], ...] pair = a push-in or pull-back)
//   focus   the world-x the lens is pointed at, in metres
//   ground  where the ground line sits, as a fraction of frame height
//
// The street is built from one helper so every cut in it is the same street: wall at
// 0 m, ground at 0 m, doors 2.1 m tall and 0.9 m wide every 2.4 m, windows above them,
// steps 0.18 m high. The ward is the other helper: floor, back wall, four windows, six
// beds 1.9 m long at 1.55 m pitch.

import { TAU, clamp, kf, lerp, EASE, rgba, rng } from './core.js';
import { INK, PAL, ink, detail, solid, sunify, OUTER, INNER } from './ink.js';
import { drawStick } from './figures.js';
import { ground, facade, aWindow, bottle, block, cart, bed } from './props.js';

const FPS = 30;

/* --------------------------------------------------------------- the street */

/**
 * The street, drawn from the doors outward. `s` is px per metre, `G` the ground line in
 * metres. Returns the door x positions so a shot can put a bottle on a step.
 */
function street(api, o = {}) {
  const { ctx, s, G, W } = api;
  const night = !!o.night;
  ground(ctx, s, W, api.H, G, { night });
  const doors = facade(ctx, s, W, { y: G, night, lit: o.lit || [] });
  // a lit window above every third door — the only warm thing on the street at night
  for (let i = 0; i < 7; i++) {
    const d = doors[i];
    if (!d) continue;
    const lit = o.windows ? o.windows.includes(i) : false;
    aWindow(ctx, d.x + 0.05, G - 2.34, s, { w: 0.8, h: 1.0, lit });
  }
  return doors;
}

/* --------------------------------------------------------- the fever ward */

function ward(api, o = {}) {
  const { ctx, s, G, W, H } = api;
  // floor
  const fg = ctx.createLinearGradient(0, G * s, 0, H);
  fg.addColorStop(0, '#cfc5b0');
  fg.addColorStop(1, '#b9ae98');
  ctx.fillStyle = fg;
  ctx.fillRect(-20 * s, G * s, 60 * s, H);
  ink(ctx, (c) => { c.moveTo(-20 * s, G * s); c.lineTo(40 * s, G * s); }, OUTER * 0.9);
  // back wall to 2.6 m and the ceiling line
  sunify(ctx, (c) => c.rect(-20 * s, (G - 2.6) * s, 60 * s, 2.6 * s), -20 * s, 20 * s, {
    fill: '#e4dac6', cool: 0.3,
  });
  ink(ctx, (c) => { c.moveTo(-20 * s, (G - 2.6) * s); c.lineTo(40 * s, (G - 2.6) * s); }, OUTER * 0.85);
  // four windows, 1.2 m tall, on the back wall
  for (let i = 0; i < 4; i++) aWindow(ctx, 1.0 + i * 3.1, G - 0.5, s, { w: 0.9, h: 1.2, lit: true });
  // beds
  for (let i = 0; i < o.beds || 0; i++) {
    const bx = 0.9 + i * 1.55;
    bed(ctx, bx, G - 0.02, s);
    const px = bx + 0.22;
    // pillow
    sunify(ctx, (c) => {
      c.moveTo(px * s, (G - 0.62) * s);
      c.quadraticCurveTo((px + 0.02) * s, (G - 0.78) * s, (px + 0.16) * s, (G - 0.76) * s);
      c.lineTo((px + 0.34) * s, (G - 0.74) * s);
      c.quadraticCurveTo((px + 0.38) * s, (G - 0.64) * s, (px + 0.34) * s, (G - 0.6) * s);
      c.closePath();
    }, px * s, (px + 0.38) * s, { fill: '#f2ecdf', cool: 0.3 });
    // head on it
    sunify(ctx, (c) => c.arc((px + 0.17) * s, (G - 0.83) * s, 0.09 * s, 0, TAU), (px + 0.08) * s, (px + 0.26) * s, { fill: PAL.skin, cool: 0.26 });
    ink(ctx, (c) => c.arc((px + 0.17) * s, (G - 0.83) * s, 0.09 * s, 0, TAU), OUTER * 0.55);
    // hair on the pillow side
    sunify(ctx, (c) => {
      c.moveTo((px + 0.08) * s, (G - 0.84) * s);
      c.quadraticCurveTo((px + 0.09) * s, (G - 0.94) * s, (px + 0.2) * s, (G - 0.925) * s);
      c.quadraticCurveTo((px + 0.13) * s, (G - 0.9) * s, (px + 0.14) * s, (G - 0.84) * s);
      c.closePath();
    }, (px + 0.08) * s, (px + 0.22) * s, { fill: '#6a4f3a', cool: 0.3 });
    // the blanket, up over the chest
    sunify(ctx, (c) => {
      c.moveTo((px + 0.2) * s, (G - 0.62) * s);
      c.quadraticCurveTo((px + 0.5) * s, (G - 0.7) * s, (px + 0.8) * s, (G - 0.66) * s);
      c.quadraticCurveTo((px + 1.1) * s, (G - 0.62) * s, (px + 1.4) * s, (G - 0.6) * s);
      c.lineTo((px + 1.4) * s, (G - 0.55) * s);
      c.lineTo((px + 0.2) * s, (G - 0.55) * s);
      c.closePath();
    }, (px + 0.2) * s, (px + 1.4) * s, { fill: PAL.cloth, cool: 0.32 });
    ink(ctx, (c) => {
      c.moveTo((px + 0.2) * s, (G - 0.62) * s);
      c.quadraticCurveTo((px + 0.5) * s, (G - 0.7) * s, (px + 0.8) * s, (G - 0.66) * s);
      c.quadraticCurveTo((px + 1.1) * s, (G - 0.62) * s, (px + 1.4) * s, (G - 0.6) * s);
    }, OUTER * 0.6);
  }
}

/* ---------------------------------------------------------------- the shots */

export const SHOTS = [
  /* 1a ————————————————————— the coldest night, wide */
  {
    id: 's1-street', name: 'The coldest night in forty years', dur: 2.5,
    s: 190, focus: [[0, 3.3], [1, 3.6]], ground: 0.93, night: true,
    draw(api) {
      const { ctx, s, G } = api;
      const doors = street(api, { night: true, lit: [1], windows: [1] });
      for (let i = 0; i < 5; i++) if (doors[i]) bottle(ctx, doors[i].x + 0.45, G - 0.18, s, { frozen: true });
      snow(api, 34, 120, 0.4);
    },
  },

  /* 1b ————————————————————— it froze solid: the bottle cracks, close */
  {
    id: 's1-crack', name: 'It froze solid', dur: 3.0,
    s: [[0, 1150], [1, 1320]], anchor: [1.35, 0.32, 0.44, 0.52], ground: 0.9, night: true,
    draw(api) {
      const { ctx, s, G, local } = api;
      const doors = street(api, { night: true, lit: [], windows: [] });
      // snow banked against the step
      sunify(ctx, (c) => {
        c.moveTo(-8 * s, (G + 0.05) * s);
        c.quadraticCurveTo(1.2 * s, (G - 0.04) * s, 9 * s, (G + 0.05) * s);
        c.closePath();
      }, -8 * s, 9 * s, { fill: '#e4eef8', cool: 0.24, strength: 0.8 });
      const bx = doors[0].x + 0.45;
      const crack = clamp((local - 1.5) / 0.45);
      bottle(ctx, bx, G - 0.18, s, { frozen: true, crack });
      // frost crawling up the glass before it splits
      const fk = clamp(local / 1.5);
      ink(ctx, (c) => {
        c.moveTo((bx - 0.033) * s, (G - 0.3 - 0.06 * fk) * s);
        c.lineTo((bx - 0.05) * s, (G - 0.36 - 0.06 * fk) * s);
        c.lineTo((bx + 0.005) * s, (G - 0.4 - 0.05 * fk) * s);
        c.lineTo((bx + 0.03) * s, (G - 0.34 - 0.05 * fk) * s);
      }, INNER * 1.8, 'rgba(205,226,240,0.95)');
      const k = clamp((local - 1.9) / 1.0);
      if (k > 0) {
        for (let i = 0; i < 4; i++) {
          const a = -1.1 + i * 0.55;
          const px = bx + Math.cos(a) * 0.09 * k;
          const py = G - 0.32 + Math.sin(a) * 0.12 * k + k * k * 0.42;
          ctx.fillStyle = rgba(PAL.milk, 1 - k * 0.75);
          ctx.beginPath();
          ctx.arc(px * s, py * s, 3.6 * (1 - k * 0.3), 0, TAU);
          ctx.fill();
        }
      }
      snow(api, 20, 77, 0.32);
    },
  },

  /* 2 ————————————————————— the street pours it out */
  {
    id: 's2-pour', name: 'Everybody poured it out', dur: 5.5,
    s: [[0, 250], [1, 265]], focus: [[0, 3.6], [1, 4.1]], ground: 0.93,
    draw(api) {
      const { ctx, s, G, local } = api;
      const doors = street(api, { lit: [1], windows: [2] });

      // One neighbour, in metres: shoulder, elbow, wrist, a bottle tipping, and the
      // milk running out of it onto the step where it freezes into a pale mound.
      const woman = (x, t0, h) => {
        const t = clamp((local - t0) / 1.9);
        drawStick(ctx, { x, y: G - 0.18, h, s, facing: 1, pose: 'stand', clock: api.t });

        const shx = x + 0.02;
        const shy = G - 0.18 - h * 0.8;
        const elx = shx + 0.16;
        const ely = shy + 0.13;
        const ang = lerp(-0.1, -0.72, EASE.inOut(t)); // the forearm, lifting
        const wx = elx + Math.cos(ang) * 0.26;
        const wy = ely + Math.sin(ang) * 0.26;
        ink(ctx, (c) => {
          c.moveTo(shx * s, shy * s);
          c.lineTo(elx * s, ely * s);
          c.lineTo(wx * s, wy * s);
        }, OUTER * 0.95);

        // the bottle in her fist, tipping past horizontal as the milk goes
        const tip = lerp(0.08, 0.92, EASE.inOut(t));
        ctx.save();
        ctx.translate(wx * s, wy * s);
        ctx.rotate(tip);
        bottle(ctx, 0, 0, s, { frozen: t < 0.18 });
        ctx.restore();

        // the mouth of the bottle, in world metres, and the milk that leaves it
        const mouthX = wx + Math.sin(tip) * 0.28;
        const mouthY = wy - Math.cos(tip) * 0.28;
        const pour = clamp((t - 0.42) / 0.3);
        if (pour > 0) {
          const groundY = G - 0.18;
          ctx.save();
          ctx.globalAlpha = 0.92;
          ctx.fillStyle = 'rgba(250,250,244,0.95)';
          ctx.beginPath();
          ctx.moveTo((mouthX - 0.012) * s, mouthY * s);
          ctx.quadraticCurveTo((mouthX + 0.03) * s, ((mouthY + groundY) / 2) * s, (mouthX - 0.005) * s, groundY * s);
          ctx.lineTo((mouthX + 0.028) * s, groundY * s);
          ctx.quadraticCurveTo((mouthX + 0.06) * s, ((mouthY + groundY) / 2) * s, (mouthX + 0.012) * s, mouthY * s);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          // the mound it freezes into
          const grow = clamp((t - 0.5) / 1.2);
          const mr = 0.1 + 0.07 * grow;
          sunify(ctx, (c) => {
            c.moveTo((mouthX - mr) * s, groundY * s);
            c.quadraticCurveTo(mouthX * s, (groundY - 0.075 - 0.02 * grow) * s, (mouthX + mr) * s, groundY * s);
            c.closePath();
          }, (mouthX - mr) * s, (mouthX + mr) * s, { fill: '#f4f6f4', cool: 0.42 });
          ink(ctx, (c) => {
            c.moveTo((mouthX - mr) * s, groundY * s);
            c.quadraticCurveTo(mouthX * s, (groundY - 0.075 - 0.02 * grow) * s, (mouthX + mr) * s, groundY * s);
          }, OUTER * 0.8);
        }
      };

      woman(doors[1].x + 0.62, 0.1, 1.72);
      woman(doors[2].x + 0.6, 1.4, 1.68);
      // plugs already frozen in the gutter
      block(ctx, doors[2].x + 0.42, G - 0.02, s, { w: 0.13, h: 0.08 });
      block(ctx, doors[3].x + 0.44, G - 0.03, s, { w: 0.12, h: 0.07 });
      snow(api, 14, 41, 0.22);
    },
  },

  /* 3 ————————————————————— Tom, twelve, and a cart */
  {
    id: 's3-tom', name: 'Tom was twelve and he had a cart', dur: 7.0,
    s: 265, focus: [[0, 2.9], [0.55, 3.6], [1, 3.6]], ground: 0.93,
    draw(api) {
      const { ctx, s, G, local } = api;
      const doors = street(api, { lit: [1], windows: [1, 3] });
      const walk = clamp((local - 0.5) / 4.3);
      const x = lerp(0.4, 3.1, EASE.out(walk));
      const stopped = clamp((local - 5.0) / 0.7);
      cart(ctx, x + 0.62, G - 0.02, s, { fill: 0 });
      drawStick(ctx, {
        x: x + 0.06, y: G - 0.02, h: 1.2, s, facing: 1,
        pose: stopped > 0.35 ? 'stand' : 'push',
        phase: (local * 0.62) % 1, clock: api.t,
      });
      if (stopped > 0.2) {
        // the plug in the gutter that makes him stop dead
        block(ctx, x + 2.1, G - 0.02, s, { w: 0.15, h: 0.09 });
        for (let i = 0; i < 3; i++) {
          const k = (local * 0.5 + i * 0.33) % 1;
          ctx.save();
          ctx.globalAlpha = 0.3 * (1 - k);
          ctx.fillStyle = '#fdfbf5';
          ctx.beginPath();
          ctx.arc((x + 0.2) * s + k * 30, (G - 1.22) * s - k * 18, 6 + k * 10, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }
      void doors;
    },
  },

  /* 4 ————————————————————— he prised it out and stacked it */
  {
    id: 's4-hands', name: 'He stacked it', dur: 7.0,
    s: 520, anchor: [5.95, 0.9, 0.44, 0.5], ground: 0.94,
    draw(api) {
      const { ctx, s, G, local } = api;
      const doors = street(api, { lit: [1], windows: [1] });
      const bx = 5.55;           // the bottle on the step
      const cx = 6.55;           // the cart
      const cartTop = G - 0.48;  // top of the cart bed
      bottle(ctx, bx, G - 0.18, s, { frozen: true });
      cart(ctx, cx, G - 0.02, s, { fill: 0 });

      // two blocks go in, one after the other: 3.2 s each, the last one holds
      const cyc = 3.2;
      const n = Math.min(2, Math.floor(local / cyc));
      const k = clamp((local - n * cyc) / cyc);
      const placed = clamp((local - 2.4) / 0.9);
      fill(ctx, cx, G - 0.02, s, (n + clamp((k - 0.82) / 0.16)) * 0.42 + placed * 0.25);

      // Tom, standing over it
      drawStick(ctx, { x: 5.35, y: G - 0.02, h: 1.2, s, facing: 1, pose: 'stand', phase: 0, clock: api.t });
      const shx = 5.42;
      const shy = G - 1.02;

      // the hand's path: down to the plug, up, across, and into the cart
      const reach = EASE.inOut(clamp(k / 0.42));
      const lift = EASE.inOut(clamp((k - 0.42) / 0.34));
      const carry = EASE.inOut(clamp((k - 0.62) / 0.3));
      let hx = lerp(shx + 0.3, bx + 0.02, reach);
      let hy = lerp(shy + 0.24, G - 0.26, reach);
      hx = lerp(hx, bx + 0.06, lift * 0.4);
      hy = lerp(hy, G - 0.66, lift);
      hx = lerp(hx, cx - 0.16, carry);
      hy = lerp(hy, cartTop - 0.1, carry);
      const open = 1 - clamp((k - 0.74) / 0.1) * 0.8;

      // the block: in the bottle until he takes it, then in his hand, then on the stack
      const plugK = clamp(k / 0.44);
      if (plugK < 1) block(ctx, bx, G - 0.2, s, { w: 0.13, h: 0.085 });
      if (plugK >= 0.9 && k < 0.86) block(ctx, hx + 0.01, hy + 0.03, s, { w: 0.13, h: 0.085 });

      armIK(ctx, shx, shy, hx, hy, s, 0.28, 0.3, 1);
      handAt(ctx, hx, hy, s, Math.atan2(hy - shy, hx - shx), open);
      snow(api, 10, 55, 0.16);
    },
  },

  /* 5 ————————————————————— the most popular boy in the street */
  {
    id: 's5-sale', name: 'Everyone knew what he was selling', dur: 7.0,
    s: [[0, 235], [1, 250]], focus: [[0, 4.6], [1, 4.9]], ground: 0.94,
    draw(api) {
      const { ctx, s, G, local } = api;
      const doors = street(api, { lit: [2], windows: [0, 2] });
      const cx = doors[2] ? doors[2].x + 0.2 : 5.0;
      cart(ctx, cx, G - 0.02, s, { fill: 0 });
      fill(ctx, cx, G - 0.02, s, 0.4);
      drawStick(ctx, { x: cx - 0.5, y: G - 0.02, h: 1.2, s, facing: 1, pose: 'stand', phase: 0, clock: api.t, blush: 0.25 });
      const kids = [
        { x: cx + 1.5, h: 1.05, ph: 0.2, hop: 1.1 },
        { x: cx + 2.1, h: 0.95, ph: 0.55, hop: 0.8 },
        { x: cx + 2.6, h: 1.1, ph: 0.85, hop: 0.5 },
      ];
      for (const kid of kids) {
        const hop = Math.abs(Math.sin((local * kid.hop + kid.ph) * Math.PI * 1.3));
        drawStick(ctx, { x: kid.x, y: G - 0.02 - hop * 0.08, h: kid.h, s, facing: -1, pose: 'stand', phase: 0, clock: api.t });
        if (kid.ph === 0.55) block(ctx, kid.x - 0.12, G - kid.h * 0.82 - hop * 0.08, s, { w: 0.09, h: 0.06 });
      }
      // the cap of coins on the cart's edge
      cap(ctx, cx + 0.36, G - 0.62, s, 0.11);
      snow(api, 26, 91, 0.3);
    },
  },

  /* 6 ————————————————————— nobody took a penny */
  {
    id: 's6-cap', name: 'Everyone was wrong', dur: 3.0,
    s: 1500, anchor: [5.06, 0.34, 0.5, 0.5], ground: 0.86,
    draw(api) {
      const { ctx, s, G, local } = api;
      // the street is behind him, pale in the afternoon
      street(api, { lit: [1], windows: [0, 1, 2] });
      // the cart's bed in the foreground, a plank with a rim
      solid(ctx, (c) => c.rect(-2 * s, (G - 0.3) * s, 12 * s, 1.2 * s), -2 * s, 10 * s, { fill: PAL.wood, cool: 0.3 });
      ink(ctx, (c) => { c.moveTo(-2 * s, (G - 0.3) * s); c.lineTo(10 * s, (G - 0.3) * s); }, OUTER);
      // two grain lines, so the plank reads as wood and not as a wall
      for (let k = 0; k < 2; k++) {
        detail(ctx, (c) => {
          c.moveTo(-2 * s, (G - 0.3 + 0.16 + k * 0.15) * s);
          c.lineTo(10 * s, (G - 0.3 + 0.15 + k * 0.15) * s);
        }, INNER * 1.4, 'rgba(90,60,34,0.4)');
      }
      cap(ctx, 5.06, G - 0.3, s, 0.22);
      // a hand comes in from the top of the frame, hovers over the coins, and leaves
      // without taking one: a wrist, a palm, three fingers, nothing else
      const inK = clamp((local - 0.55) / 0.6);
      const outK = clamp((local - 1.75) / 0.9);
      if (inK > 0 && outK < 1) {
        const hx = lerp(5.34, 5.12, EASE.out(inK)) + outK * 0.35;
        const hy = lerp(G - 0.72, G - 0.46, EASE.out(inK)) - outK * 0.5;
        ink(ctx, (c) => { c.moveTo((hx + 0.1) * s, (hy - 0.34) * s); c.lineTo(hx * s, (hy - 0.02) * s); }, OUTER * 0.9);
        handAt(ctx, hx, hy, s, 1.35, 0.65 + 0.35 * outK);
      }
    },
  },

  /* 7a ———————————————————— the fever ward */
  {
    id: 's7-ward', name: 'The fever ward had no ice', dur: 5.0,
    s: 210, focus: [[0, 6.2], [1, 5.9]], ground: 0.9,
    draw(api) {
      const { ctx, s, G, local } = api;
      ward(api, { beds: 6 });
      // the nurse, pointing down the room
      drawStick(ctx, { x: 5.75, y: G - 0.02, h: 1.75, s, facing: -1, pose: 'point', phase: 0, clock: api.t });
      sunify(ctx, (c) => {
        c.moveTo(5.86 * s, (G - 1.28) * s);
        c.lineTo(6.1 * s, (G - 1.28) * s);
        c.lineTo(6.16 * s, (G - 0.66) * s);
        c.lineTo(5.8 * s, (G - 0.66) * s);
        c.closePath();
      }, 5.78 * s, 6.18 * s, { fill: '#f6f2e8', cool: 0.22 });
      ink(ctx, (c) => {
        c.moveTo(5.86 * s, (G - 1.28) * s);
        c.lineTo(6.1 * s, (G - 1.28) * s);
        c.lineTo(6.16 * s, (G - 0.66) * s);
        c.lineTo(5.8 * s, (G - 0.66) * s);
        c.closePath();
      }, OUTER * 0.7);
      // Tom comes in with the cart
      const enter = clamp((local - 0.3) / 3.0);
      const tx = lerp(9.4, 6.9, EASE.out(enter));
      cart(ctx, tx + 0.62, G - 0.02, s, { fill: 0 });
      fill(ctx, tx + 0.62, G - 0.02, s, 0.85);
      drawStick(ctx, { x: tx, y: G - 0.02, h: 1.2, s, facing: -1, pose: enter < 0.97 ? 'push' : 'stand', phase: (local * 0.5) % 1, clock: api.t });
    },
  },

  /* 7b ———————————————————— the fourth bed */
  {
    id: 's7-fourth', name: 'A girl in the fourth bed', dur: 5.0,
    s: 400, focus: [[0, 7.15], [1, 7.0]], ground: 0.9,
    draw(api) {
      const { ctx, s, G, local } = api;
      ward(api, { beds: 0 });
      bed(ctx, 5.6, G - 0.02, s);
      aWindow(ctx, 6.2, G - 0.5, s, { w: 0.9, h: 1.2, lit: true });
      const px = 5.9;
      // the girl under a grey blanket, head on the pillow
      sunify(ctx, (c) => {
        c.moveTo(px * s, (G - 0.7) * s);
        c.quadraticCurveTo((px + 0.55) * s, (G - 0.82) * s, (px + 1.35) * s, (G - 0.7) * s);
        c.lineTo((px + 1.35) * s, (G - 0.66) * s);
        c.lineTo(px * s, (G - 0.66) * s);
        c.closePath();
      }, px * s, (px + 1.35) * s, { fill: PAL.cloth, cool: 0.3 });
      ink(ctx, (c) => {
        c.moveTo(px * s, (G - 0.7) * s);
        c.quadraticCurveTo((px + 0.55) * s, (G - 0.82) * s, (px + 1.35) * s, (G - 0.7) * s);
      }, OUTER * 0.7);
      sunify(ctx, (c) => c.arc((px + 0.1) * s, (G - 0.78) * s, 0.09 * s, 0, TAU), (px + 0.01) * s, (px + 0.19) * s, { fill: PAL.skin, cool: 0.24 });
      ink(ctx, (c) => c.arc((px + 0.1) * s, (G - 0.78) * s, 0.09 * s, 0, TAU), OUTER * 0.65);
      ctx.save();
      ctx.globalAlpha = 0.45 + 0.2 * Math.sin(local * 2.2);
      ctx.fillStyle = PAL.red;
      ctx.beginPath();
      ctx.ellipse((px + 0.15) * s, (G - 0.75) * s, 0.032 * s, 0.02 * s, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      // Tom at the rail
      drawStick(ctx, { x: 7.0, y: G - 0.02, h: 1.2, s, facing: -1, pose: 'stand', phase: 0, clock: api.t });
      // the cart against the bed
      cart(ctx, 7.9, G - 0.02, s, { fill: 0 });
      fill(ctx, 7.9, G - 0.02, s, 0.6);
    },
  },

  /* 8 ————————————————————— every block went to that bed */
  {
    id: 's8-blocks', name: 'Every block went to that bed', dur: 6.0,
    s: 1400, anchorX: [[0, 7.72], [1, 7.86]], anchorY: 0.5, anchorScreen: 0.5, ground: 0.95,
    draw(api) {
      const { ctx, s, G, local } = api;
      ward(api, { beds: 0 });
      // the girl's blanket fills the back of the frame, its top edge a soft curve
      sunify(ctx, (c) => {
        c.moveTo(-2 * s, (G + 0.2) * s);
        c.quadraticCurveTo(3 * s, (G - 1.06) * s, 12 * s, (G - 0.72) * s);
        c.lineTo(12 * s, (G + 0.2) * s);
        c.closePath();
      }, -2 * s, 12 * s, { fill: PAL.cloth, cool: 0.42, warm: 0.14 });
      ink(ctx, (c) => {
        c.moveTo(-2 * s, (G + 0.2) * s);
        c.quadraticCurveTo(3 * s, (G - 1.06) * s, 12 * s, (G - 0.72) * s);
      }, OUTER);
      // the bed's foot rail, with its uprights, across the frame
      ink(ctx, (c) => {
        c.moveTo(-2 * s, (G - 0.52) * s); c.lineTo(12 * s, (G - 0.52) * s);
        c.moveTo(-2 * s, (G - 0.45) * s); c.lineTo(12 * s, (G - 0.45) * s);
      }, OUTER * 0.95);
      for (let i = 0; i < 6; i++) {
        ink(ctx, (c) => {
          c.moveTo((-0.4 + i * 0.42) * s, (G - 0.52) * s);
          c.lineTo((-0.4 + i * 0.42) * s, (G - 0.45) * s);
        }, INNER * 1.5, 'rgba(28,21,17,0.5)');
      }
      // five blocks of frozen milk on the rail, thawing into slow runnels
      for (let i = 0; i < 5; i++) {
        const bx = 7.62 + i * 0.16;
        block(ctx, bx, G - 0.45, s, { w: 0.14, h: 0.1 });
        // a droplet, sliding down the rail
        const fall = ((local * 0.55 + i * 0.23) % 1);
        const dy = G - 0.44 + fall * 0.3;
        ctx.save();
        ctx.globalAlpha = 1 - fall * 0.85;
        ctx.fillStyle = 'rgba(232,242,248,0.9)';
        ctx.beginPath();
        ctx.ellipse(bx * s, dy * s, 0.012 * s, 0.018 * s, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
        detail(ctx, (c) => {
          c.moveTo(bx * s, (G - 0.44) * s);
          c.lineTo(bx * s, dy * s);
        }, INNER * 1.3, 'rgba(226,238,246,0.55)');
      }
      // the cap of coins on the floor, untouched
            cap(ctx, 7.25, G - 0.02, s, 0.16);
    },
  },

  /* 9 ————————————————————— her fever broke */
  {
    id: 's9-breaks', name: 'Her fever broke', dur: 4.0,
    s: [[0, 2330], [1, 2620]], anchor: [7.28, 0.71, 0.5, 0.44], ground: 0.96,
    draw(api) {
      const { ctx, s, G, local } = api;
      const breath = Math.sin(local * 1.9) * 0.012;
      // the blanket, a soft hill across the bottom
      sunify(ctx, (c) => {
        c.moveTo(-3 * s, (G + 0.6) * s);
        c.quadraticCurveTo(3 * s, (G - 0.72 + breath) * s, 9 * s, (G - 0.46) * s);
        c.lineTo(9 * s, (G + 0.6) * s);
        c.closePath();
      }, -3 * s, 9 * s, { fill: '#8a97a2', cool: 0.34, warm: 0.16 });
      ink(ctx, (c) => {
        c.moveTo(-3 * s, (G + 0.6) * s);
        c.quadraticCurveTo(3 * s, (G - 0.72 + breath) * s, 9 * s, (G - 0.46) * s);
      }, OUTER * 0.9);
      // one fold, running to the foot of the bed
      detail(ctx, (c) => {
        c.moveTo(6.9 * s, (G - 0.5) * s);
        c.quadraticCurveTo(7.15 * s, (G - 0.2) * s, 7.05 * s, (G + 0.2) * s);
      }, INNER * 1.7, 'rgba(48,60,70,0.45)');
      // the pillow, then her head resting on it
      const hx = 7.35;
      const hy = G - 0.7 + breath * 0.5;
      sunify(ctx, (c) => {
        c.moveTo((hx - 0.44) * s, (G - 0.5) * s);
        c.quadraticCurveTo((hx - 0.42) * s, (G - 0.7) * s, (hx - 0.16) * s, (G - 0.68) * s);
        c.lineTo((hx + 0.3) * s, (G - 0.68) * s);
        c.quadraticCurveTo((hx + 0.4) * s, (G - 0.52) * s, (hx + 0.36) * s, (G - 0.48) * s);
        c.closePath();
      }, (hx - 0.44) * s, (hx + 0.36) * s, { fill: '#f4efe2', cool: 0.34 });
      ink(ctx, (c) => {
        c.moveTo((hx - 0.44) * s, (G - 0.5) * s);
        c.quadraticCurveTo((hx - 0.42) * s, (G - 0.7) * s, (hx - 0.16) * s, (G - 0.68) * s);
        c.lineTo((hx + 0.3) * s, (G - 0.68) * s);
        c.quadraticCurveTo((hx + 0.4) * s, (G - 0.52) * s, (hx + 0.36) * s, (G - 0.48) * s);
        c.closePath();
      }, OUTER * 0.7);
      sunify(ctx, (c) => c.arc(hx * s, hy * s, 0.115 * s, 0, TAU), (hx - 0.115) * s, (hx + 0.115) * s, { fill: PAL.skin, cool: 0.24 });
      ink(ctx, (c) => c.arc(hx * s, hy * s, 0.115 * s, 0, TAU), OUTER * 0.9);
      // the flush drains over the shot
      const flush = clamp(1 - local / 3.0);
      ctx.save();
      ctx.globalAlpha = 0.18 + 0.4 * flush;
      ctx.fillStyle = PAL.red;
      ctx.beginPath();
      ctx.ellipse((hx + 0.045) * s, (hy + 0.045) * s, 0.03 * s, 0.019 * s, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      // hair, a dark mass at the back of her head
      sunify(ctx, (c) => {
        c.moveTo((hx - 0.12) * s, (hy + 0.02) * s);
        c.quadraticCurveTo((hx - 0.14) * s, (hy - 0.12) * s, (hx - 0.02) * s, (hy - 0.115) * s);
        c.quadraticCurveTo((hx + 0.06) * s, (hy - 0.1) * s, (hx + 0.02) * s, (hy - 0.02) * s);
        c.closePath();
      }, (hx - 0.14) * s, (hx + 0.05) * s, { fill: '#5a4030', cool: 0.3, warm: 0.12 });
      // one damp strand, curling back onto her temple
      ink(ctx, (c) => {
        c.moveTo((hx + 0.02) * s, (hy - 0.07) * s);
        c.quadraticCurveTo((hx + 0.075) * s, (hy - 0.1) * s, (hx + 0.055) * s, (hy - 0.035) * s);
      }, INNER * 1.5, INK);
      // the eye opens
      const open = clamp((local - 1.5) / 1.0);
      // the lid: closed it is a line, open it is a curve over a dark iris
      ink(ctx, (c) => {
        c.moveTo((hx + 0.03) * s, (hy - 0.012) * s);
        c.quadraticCurveTo((hx + 0.065) * s, (hy - 0.012 - 0.022 * open) * s, (hx + 0.1) * s, (hy - 0.012) * s);
      }, INNER * 1.9, INK);
      if (open > 0.15) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, open * 1.4);
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.ellipse((hx + 0.066) * s, (hy - 0.004) * s, 0.013 * s, 0.014 * s, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      // her hand on the blanket opens
      const ho = clamp((local - 0.8) / 1.2);
      const wx = 5.55 + 0.2 * ho;
      ink(ctx, (c) => {
        c.moveTo(5.2 * s, (G - 0.2 - 0.04 * ho) * s);
        c.lineTo(wx * s, (G - 0.26 - 0.03 * ho) * s);
      }, OUTER * 0.85);
      for (let f = 0; f < 3; f++) {
        ink(ctx, (c) => {
          c.moveTo(wx * s, (G - 0.26 - 0.03 * ho) * s);
          c.lineTo((wx + 0.035) * s, (G - 0.27 - 0.02 * f - 0.03 * ho) * s);
        }, INNER * 1.4, INK);
      }
    },
  },

  /* 10 ————————————————————— and the next night */
  {
    id: 's10-next', name: 'And the next night', dur: 5.0,
    s: 200, focus: [[0, 2.9], [1, 3.2]], ground: 0.87, night: true,
    draw(api) {
      const { ctx, s, G, local } = api;
      const doors = street(api, { night: true, lit: [], windows: [] });
      for (let i = 0; i < 5; i++) {
        const d = doors[i];
        if (!d) continue;
        const t0 = 0.15 + i * 0.35;
        const t = clamp((local - t0) / 0.8);
        if (t <= 0) continue;
        // a wedge of light out of the doorway
        const fade = Math.min(1, t * 2) * (1 - clamp((local - t0 - 1.3) / 0.9));
        ctx.save();
        ctx.globalAlpha = 0.55 * fade;
        const g = ctx.createLinearGradient(d.x * s, 0, (d.x + 1.8) * s, 0);
        g.addColorStop(0, 'rgba(255,214,150,0.85)');
        g.addColorStop(1, 'rgba(255,214,150,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(d.x * s, (G - 2.0) * s);
        ctx.lineTo((d.x + 0.9) * s, (G - 2.0) * s);
        ctx.lineTo((d.x + 2.4) * s, G * s);
        ctx.lineTo(d.x * s, G * s);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        const bt = clamp((local - t0 - 0.3) / 0.5);
        if (bt > 0) bottle(ctx, d.x + 0.45, G - 0.18 - (1 - bt) * 0.14, s, { frozen: true });
      }
      // three neighbours, out in their coats, setting a bottle on every step
      // a neighbour in front of each lit doorway, standing in the wedge of light
      const people = [
        { x: doors[1] ? doors[1].x + 1.15 : 3.6, h: 1.62, at: 0.9 },
        { x: doors[2] ? doors[2].x + 1.1 : 6.0, h: 1.7, at: 1.6 },
        { x: doors[3] ? doors[3].x + 1.12 : 8.4, h: 1.55, at: 2.4 },
      ];
      for (const p of people) {
        const k = clamp((local - p.at) / 1.1);
        if (k <= 0) continue;
        // warm light behind them, so they read as people and not as black shapes
        const g = ctx.createRadialGradient(p.x * s, (G - 1.0) * s, 0, p.x * s, (G - 1.0) * s, 1.15 * s);
        g.addColorStop(0, 'rgba(255,214,150,0.34)');
        g.addColorStop(1, 'rgba(255,214,150,0)');
        ctx.fillStyle = g;
        ctx.fillRect(p.x * s - 1.2 * s, (G - 2.2) * s, 2.4 * s, 2.2 * s);
        drawStick(ctx, {
          x: p.x, y: G - 0.02, h: p.h, s, facing: -1,
          pose: k < 1 ? 'reach' : 'stand', phase: 0, clock: api.t,
        });
      }
      // his cart at the end of the street, half full, nobody in sight to sell to
      cart(ctx, 8.55, G - 0.02, s, { fill: 0 });
      fill(ctx, 8.55, G - 0.02, s, clamp((local - 3.2) / 1.8) * 0.6);
      snow(api, 26, 133, 0.34);
    },
  },
];

/* ------------------------------------------------------------------ helpers */

/** Thin snow drifting through frame. Deterministic, so re-renders match. */
function snow(api, n, seed, alpha = 0.35) {
  const { ctx, s, local } = api;
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = ((r() * 16 + local * 0.4 + i * 0.13) % 16) - 1.5;
    const y = ((r() * 6.5 + local * 0.7) % 6.5) - 0.6;
    ctx.fillStyle = `rgba(252,254,255,${Math.min(0.95, alpha + 0.35 * r())})`;
    ctx.beginPath();
    ctx.arc(x * s, y * s, 1.8 + r() * 2.4, 0, TAU);
    ctx.fill();
  }
}

/** A cap of coins. `w` is the half-width in metres. */
function cap(ctx, x, y, s, w, o = {}) {
  const px = x * s;
  const py = y * s;
  const r = w * s;
  // the purse: a leather dome with a stitched rim
  sunify(ctx, (c) => {
    c.moveTo(px - r, py);
    c.bezierCurveTo(px - r, py - r * 0.86, px + r, py - r * 0.86, px + r, py);
    c.closePath();
  }, px - r, px + r, { fill: o.fill || '#b98a52', cool: 0.42, warm: 0.26 });
  ink(ctx, (c) => {
    c.moveTo(px - r, py);
    c.bezierCurveTo(px - r, py - r * 0.86, px + r, py - r * 0.86, px + r, py);
  }, OUTER * 0.9);
  detail(ctx, (c) => {
    c.moveTo(px - r, py);
    c.lineTo(px + r, py);
  }, INNER * 1.3, 'rgba(60,40,26,0.55)');
  // coins resting in the mouth of the purse
  for (let i = 0; i < 7; i++) {
    const cx = px - r * 0.62 + (i % 4) * r * 0.42;
    const cy = py - r * 0.16 - Math.floor(i / 4) * r * 0.2 - (i % 2) * r * 0.03;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 0.15, r * 0.07, 0, 0, TAU);
    ctx.fillStyle = '#e8c37a';
    ctx.fill();
    ink(ctx, (c) => c.ellipse(cx, cy, r * 0.15, r * 0.07, 0, 0, TAU), INNER * 1.2, 'rgba(70,48,28,0.75)');
    detail(ctx, (c) => { c.moveTo(cx - r * 0.06, cy); c.lineTo(cx + r * 0.06, cy); }, INNER, 'rgba(90,62,34,0.6)');
  }
}

/** A hand in profile: palm, thumb, three fingers. Ang in radians, 0 = pointing right. */
function handAt(ctx, x, y, s, ang, open = 1) {
  ctx.save();
  ctx.translate(x * s, y * s);
  ctx.rotate(ang);
  sunify(ctx, (c) => c.ellipse(0, 0, 0.032 * s, 0.026 * s, 0, 0, TAU), -0.032 * s, 0.032 * s, { fill: PAL.skin, cool: 0.24 });
  ink(ctx, (c) => c.ellipse(0, 0, 0.032 * s, 0.026 * s, 0, 0, TAU), OUTER * 0.55);
  // thumb, tucked under
  ink(ctx, (c) => { c.moveTo(-0.005 * s, 0.018 * s); c.lineTo((0.012 + 0.012 * open) * s, 0.03 * s); }, INNER * 1.5, INK);
  for (let f = 0; f < 3; f++) {
    const y0 = (-0.013 + f * 0.013) * s;
    ink(ctx, (c) => {
      c.moveTo(0.012 * s, y0);
      c.lineTo((0.028 + 0.012 * open) * s, (y0 + (f - 1) * 0.004 * s));
    }, INNER * 1.4, INK);
  }
  ctx.restore();
}

/**
 * A two-bone arm, solved. Shoulder (sx, sy) to wrist (wx, wy) in metres; the elbow is
 * placed by the circle intersection that keeps it on the outside of the body.
 */
function armIK(ctx, sx, sy, wx, wy, s, l1 = 0.28, l2 = 0.3, flip = 1, w = OUTER * 0.95) {
  const dx = wx - sx;
  const dy = wy - sy;
  const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 1e-4);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const ux = dx / (d || 1);
  const uy = dy / (d || 1);
  const ex = sx + ux * a - uy * h * flip;
  const ey = sy + uy * a + ux * h * flip;
  ink(ctx, (c) => {
    c.moveTo(sx * s, sy * s);
    c.lineTo(ex * s, ey * s);
    c.lineTo(wx * s, wy * s);
  }, w);
  return { ex, ey };
}

/** Stack blocks in the cart bed; k 0..1. */
function fill(ctx, cx, cartY, s, k) {
  const n = Math.round(clamp(k) * 12);
  const bedTop = cartY - 0.575; // the board's top edge: wheels 0.2 m + plank + 0.17 m board
  for (let i = 0; i < n; i++) {
    block(ctx, cx + 0.14 + (i % 6) * 0.13, bedTop - Math.floor(i / 6) * 0.09, s, { w: 0.12, h: 0.08 });
  }
}

/* ----------------------------------------------------------------- timeline */

export function buildTimeline(shots = SHOTS) {
  const tl = { shots: [], duration: 0, fps: FPS };
  let t = 0;
  for (const sh of shots) {
    tl.shots.push({ ...sh, t0: t, t1: t + sh.dur });
    t += sh.dur;
  }
  tl.duration = t;
  return tl;
}

export function shotAt(t, timeline) {
  const tl = timeline || buildTimeline();
  const time = clamp(t, 0, tl.duration - 1e-4);
  for (let i = 0; i < tl.shots.length; i++) {
    const sh = tl.shots[i];
    if (time < sh.t1 || i === tl.shots.length - 1) {
      const local = time - sh.t0;
      return { shot: sh, local, u: clamp(local / sh.dur), index: i };
    }
  }
  return { shot: tl.shots[0], local: 0, u: 0, index: 0 };
}

export { FPS };

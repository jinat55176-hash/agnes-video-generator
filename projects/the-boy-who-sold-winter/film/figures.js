// figures.js — the people. Stick figures, in metres, drawn in profile.
//
// A person is 1.2 m (Tom, a boy of twelve), 1.1 m (his sister), 1.75 m (the nurse).
// The rig is simple on purpose: head, spine, two arms, two legs, and a knee that bends.
// Anything walking left or right is drawn in PROFILE, and the far leg and far arm are
// drawn thinner and lighter so the two sides never merge into one stick.

import { INK, OUTER, INNER, PAL, ink, detail } from './ink.js';
import { TAU, clamp, lerp } from './core.js';

/** Body lengths in metres for a 1.2 m child; scaled by h/1.2 for anyone else. */
const P = {
  headR: 0.085,
  neck: 1.08,
  shoulder: 1.0,
  hip: 0.58,
  knee: 0.3,
  ankle: 0.04,
  upperArm: 0.2,
  foreArm: 0.19,
  thigh: 0.28,
  shin: 0.27,
  foot: 0.1,
};

function rig(pose, phase, clock) {
  const p = phase * TAU;
  const breathe = Math.sin(clock * 1.6) * 0.004;
  let thighN = 0.06, thighF = -0.07, shinN = -0.05, shinF = -0.03;
  let armN = 0.08, armF = -0.08, foreN = 0.12, foreF = 0.1;
  let lean = 0, hipY = -P.hip, hipX = 0, headTilt = 0;

  if (pose === 'walk' || pose === 'run' || pose === 'push') {
    const run = pose === 'run';
    const sw = run ? 0.72 : 0.46;
    lean = run ? 0.17 : 0.05;
    thighN = sw * Math.sin(p);
    thighF = sw * Math.sin(p + Math.PI);
    shinN = -Math.max(0, Math.sin(p + 1.0)) * (run ? 1.2 : 0.72);
    shinF = -Math.max(0, Math.sin(p + 1.0 + Math.PI)) * (run ? 1.2 : 0.72);
    const bob = (run ? 0.016 : 0.008) * (1 - Math.cos(2 * p)) * 0.5;
    hipY = -P.hip + bob;
    hipX = 0.008 * Math.sin(p * 0.5 + 0.4);
    armN = -thighN * 0.85;
    armF = -thighF * 0.85;
    foreN = 0.22 + 0.1 * Math.sin(p);
    foreF = 0.2 + 0.1 * Math.sin(p + Math.PI);
  }
  if (pose === 'push') {
    // both hands out in front, on a cart handle at 0.62 m
    lean = 0.26;
    armN = 1.15; foreN = 0.15;
    armF = 1.05; foreF = 0.2;
    thighN = 0.34 * Math.sin(p); thighF = 0.34 * Math.sin(p + Math.PI);
    shinN = -0.5 - 0.2 * Math.sin(p);
    shinF = -0.5 - 0.2 * Math.sin(p + Math.PI);
    hipY = -P.hip + 0.02;
  } else if (pose === 'stand' || pose === 'idle') {
    thighN = 0.08; thighF = -0.09;
    armN = 0.12 + breathe; armF = -0.1 - breathe;
    foreN = 0.16; foreF = 0.14;
    hipY = -P.hip + breathe;
  } else if (pose === 'carry') {
    lean = 0.05;
    armN = 0.95; foreN = 1.35;
    armF = 0.85; foreF = 1.3;
    thighN = 0.06; thighF = -0.06;
  } else if (pose === 'kneel') {
    lean = 0.2; hipY = -0.34;
    thighN = 0.15; shinN = -2.2;
    thighF = 1.45; shinF = -2.0;
    armN = 0.7; foreN = 0.25;
    armF = 0.5; foreF = 0.4;
  } else if (pose === 'sit') {
    lean = 0.1; hipY = -0.26;
    thighN = 1.5; shinN = -1.5;
    thighF = 1.35; shinF = -1.35;
    armN = 0.5; foreN = 0.6;
    armF = 0.4; foreF = 0.55;
  } else if (pose === 'reach') {
    lean = 0.12;
    thighN = 0.2; thighF = -1.0; shinF = -0.2;
    armN = 1.5; foreN = 0.15;
    armF = 1.3; foreF = 0.2;
    hipY = -P.hip + 0.01;
  } else if (pose === 'point') {
    armN = 1.4; foreN = 0.05;
    armF = -0.1; foreF = 0.15;
    headTilt = 0.06;
  } else if (pose === 'lie') {
    lean = 0; hipY = -0.1;
    thighN = 0.5; shinN = 0.1;
    thighF = 0.55; shinF = 0.05;
    armN = 0.15; foreN = 0.1;
    armF = -0.1; foreF = 0.1;
  }

  const hip = { x: hipX, y: hipY };
  const shoulder = { x: hip.x + lean * 0.28, y: hipY + (P.hip - P.shoulder) * Math.cos(lean) };
  const neck = { x: shoulder.x + lean * 0.03, y: P.neck * -1 + P.shoulder - P.shoulder };
  const head = {
    x: shoulder.x + lean * 0.06 + 0.012 + headTilt,
    y: shoulder.y - (P.neck - P.shoulder) * 1.0,
  };
  const kneeN = { x: hip.x + Math.sin(thighN) * P.thigh, y: hip.y + Math.cos(thighN) * P.thigh };
  const ankleN = { x: kneeN.x + Math.sin(thighN + shinN) * P.shin, y: kneeN.y + Math.cos(thighN + shinN) * P.shin };
  const kneeF = { x: hip.x + Math.sin(thighF) * P.thigh, y: hip.y + Math.cos(thighF) * P.thigh };
  const ankleF = { x: kneeF.x + Math.sin(thighF + shinF) * P.shin, y: kneeF.y + Math.cos(thighF + shinF) * P.shin };
  const elbowN = { x: shoulder.x + Math.sin(armN) * P.upperArm, y: shoulder.y + Math.cos(armN) * P.upperArm };
  const handN = { x: elbowN.x + Math.sin(armN + foreN) * P.foreArm, y: elbowN.y + Math.cos(armN + foreN) * P.foreArm };
  const elbowF = { x: shoulder.x + Math.sin(armF) * P.upperArm, y: shoulder.y + Math.cos(armF) * P.upperArm };
  const handF = { x: elbowF.x + Math.sin(armF + foreF) * P.foreArm, y: elbowF.y + Math.cos(armF + foreF) * P.foreArm };

  return { hip, shoulder, head, kneeN, ankleN, kneeF, ankleF, elbowN, handN, elbowF, handF, lean, phase, footN: 0.4 * Math.sin(p + 0.5), footF: 0.4 * Math.sin(p + 0.5 + Math.PI) };
}

/**
 * A stick person.
 * o: { x, y (feet, metres), h (metres), s (px per metre), facing ±1, pose, phase (0..1),
 *      clock, weight (line width multiplier), blush, look:{x,y}, eyes:false }
 */
export function drawStick(ctx, o) {
  const s = o.s;
  const h = o.h == null ? 1.2 : o.h;
  const k = h / 1.2;
  const facing = o.facing === -1 ? -1 : 1;
  const r = rig(o.pose || 'stand', o.phase || 0, o.clock || 0);

  ctx.save();
  ctx.translate(o.x * s, o.y * s);
  ctx.scale(facing * s * k, s * k);
  const lw = (w) => w / (s * k); // keep ink thickness constant on screen

  // ground shadow, thrown right of the feet
  ctx.save();
  ctx.globalAlpha = 0.2;
  const sg = ctx.createRadialGradient(0.02, 0, 0, 0.02, 0, 0.34);
  sg.addColorStop(0, 'rgba(46,34,24,0.85)');
  sg.addColorStop(1, 'rgba(46,34,24,0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.ellipse(0.03, 0.005, 0.34, 0.075, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  const leg = (knee, ankle, foot, far) => {
    ink(ctx, (c) => {
      c.moveTo(r.hip.x, r.hip.y);
      c.lineTo(knee.x, knee.y);
      c.lineTo(ankle.x, ankle.y);
    }, lw(far ? OUTER * 0.72 : OUTER), far ? PAL.inkSoft : INK);
    // foot: drawn in profile, toe leading
    ink(ctx, (c) => {
      c.moveTo(ankle.x - 0.03, ankle.y + 0.03);
      c.lineTo(ankle.x + 0.075, ankle.y + 0.03 + foot * 0.05);
      c.lineTo(ankle.x + 0.085, ankle.y + 0.055 + foot * 0.05);
    }, lw(far ? INNER * 1.3 : INNER * 1.6), far ? PAL.inkSoft : INK);
  };
  const arm = (elbow, hand, far) => {
    ink(ctx, (c) => {
      c.moveTo(r.shoulder.x, r.shoulder.y);
      c.lineTo(elbow.x, elbow.y);
      c.lineTo(hand.x, hand.y);
    }, lw(far ? OUTER * 0.72 : OUTER), far ? PAL.inkSoft : INK);
  };

  // far side first
  arm(r.elbowF, r.handF, true);
  leg(r.kneeF, r.ankleF, r.footF, true);

  // spine
  ink(ctx, (c) => {
    c.moveTo(r.hip.x, r.hip.y);
    c.quadraticCurveTo(
      (r.hip.x + r.shoulder.x) / 2 + r.lean * 0.06, (r.hip.y + r.shoulder.y) / 2,
      r.shoulder.x, r.shoulder.y,
    );
  }, lw(OUTER), INK);

  // head: a circle with one soft shadow on the side away from the sun
  const hx = r.head.x;
  const hy = r.head.y - P.headR * 0.6;
  const R = P.headR;
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, hy, R, 0, TAU);
  const hg = ctx.createLinearGradient(hx - R, 0, hx + R, 0);
  hg.addColorStop(0, PAL.skin);
  hg.addColorStop(0.55, PAL.skin);
  hg.addColorStop(1, '#cbb49f');
  ctx.fillStyle = hg;
  ctx.fill();
  ctx.restore();
  ink(ctx, (c) => c.arc(hx, hy, R, 0, TAU), lw(OUTER), INK);

  // the one soft face shadow: a crescent on the far side of the sun
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, hy, R, 0, TAU);
  ctx.clip();
  const fg = ctx.createLinearGradient(hx + R * 0.15, 0, hx + R, 0);
  fg.addColorStop(0, 'rgba(120,96,78,0)');
  fg.addColorStop(1, 'rgba(120,96,78,0.4)');
  ctx.fillStyle = fg;
  ctx.fillRect(hx - R, hy - R, R * 2.6, R * 2);
  ctx.restore();

  if (o.eyes !== false) {
    // profile: one eye, near the front of the head
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(hx + R * 0.34, hy - R * 0.02, R * 0.11, 0, TAU);
    ctx.fill();
    // brow, thinner: the difference between a thick contour and a thin detail line
    ink(ctx, (c) => {
      c.moveTo(hx + R * 0.12, hy - R * 0.34);
      c.lineTo(hx + R * 0.5, hy - R * 0.3);
    }, lw(INNER), INK);
    // nose and mouth in profile
    ink(ctx, (c) => {
      c.moveTo(hx + R * 0.97, hy + R * 0.02);
      c.lineTo(hx + R * 1.1, hy + R * 0.12);
      c.lineTo(hx + R * 0.94, hy + R * 0.16);
    }, lw(INNER * 1.1), INK);
    if (o.mouth !== false) {
      ink(ctx, (c) => {
        c.moveTo(hx + R * 0.62, hy + R * 0.5);
        c.lineTo(hx + R * 0.86, hy + R * 0.48);
      }, lw(INNER), INK);
    }
  }
  // hair: two strokes over the crown
  ink(ctx, (c) => {
    c.arc(hx, hy, R * 0.98, Math.PI * 1.12, Math.PI * 1.62);
  }, lw(INNER * 1.6), INK);

  if (o.blush) {
    ctx.save();
    ctx.globalAlpha = o.blush;
    ctx.fillStyle = PAL.red;
    ctx.beginPath();
    ctx.ellipse(hx + R * 0.45, hy + R * 0.28, R * 0.32, R * 0.18, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // near side last
  leg(r.kneeN, r.ankleN, r.footN, false);
  arm(r.elbowN, r.handN, false);

  ctx.restore();
  return { ...r, handScreen: { x: o.x + r.handN.x * k * facing, y: o.y + r.handN.y * k } };
}

export { P as BODY };

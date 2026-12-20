// characters.js — procedural character animation.
//
// Two rigs:
//   drawBoy      — full-body rig with FK walk / run cycles plus authored poses.
//                  Rendered as a backlit silhouette with rim light (the film's look),
//                  or in "lit" mode for close-ups.
//   drawCreature — the little guardian: a glowing fuzz-ball with ears, tail, paws and
//                  big blue eyes. It is the light source of most night shots.
//
// Every function is a pure function of its parameters, so any frame can be rendered
// at any time (scrubbing / exporting).

import { TAU, clamp, lerp, rgba, glow, ellipse, snoise1 } from './core.js';

const DARK = '#07090d';
const DARK_SOFT = '#0d1118';

/* ------------------------------------------------------------------ helpers */

function strokeLimb(ctx, a, b, w, mode, style) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineWidth = mode === 'rim' ? w + style.rimW : mode === 'feather' ? w + style.feather : w;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function fillPath(ctx, build, mode, style, w = 0) {
  ctx.beginPath();
  build(ctx);
  if (mode === 'rim') {
    ctx.lineWidth = style.rimW;
    ctx.stroke();
  } else if (mode === 'feather') {
    ctx.lineWidth = style.feather;
    ctx.stroke();
  } else {
    ctx.fill();
    if (w > 0) { ctx.lineWidth = w; ctx.stroke(); }
  }
}

function paintBoth(ctx, style, fn) {
  ctx.save();
  ctx.strokeStyle = style.rim;
  ctx.fillStyle = style.rim;
  ctx.shadowColor = style.rim;
  ctx.shadowBlur = style.rimBlur;
  fn(ctx, 'rim');
  ctx.restore();
  // soft edge: a wide, translucent pass under the crisp silhouette reads as a
  // slightly defocused edge, which helps the figure sit inside the photographic plate
  ctx.save();
  ctx.strokeStyle = style.body;
  ctx.fillStyle = style.body;
  ctx.globalAlpha = 0.45;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = style.feather;
  fn(ctx, 'feather');
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = style.body;
  ctx.fillStyle = style.body;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  fn(ctx, 'body');
  ctx.restore();
}

/* --------------------------------------------------------------- boy rig */

const P = {
  ankle: 0.028,
  knee: 0.235,
  hip: 0.46,
  waist: 0.555,
  shoulder: 0.735,
  neck: 0.775,
  headY: 0.855,
  headR: 0.086,
  upperArm: 0.135,
  foreArm: 0.125,
  thigh: 0.225,
  shin: 0.208,
};

function fkLeg(origin, thighA, shinA) {
  const knee = {
    x: origin.x + Math.sin(thighA) * P.thigh,
    y: origin.y + Math.cos(thighA) * P.thigh,
  };
  const ankle = {
    x: knee.x + Math.sin(thighA + shinA) * P.shin,
    y: knee.y + Math.cos(thighA + shinA) * P.shin,
  };
  return { knee, ankle };
}

function fkArm(origin, upperA, foreA) {
  const elbow = {
    x: origin.x + Math.sin(upperA) * P.upperArm,
    y: origin.y + Math.cos(upperA) * P.upperArm,
  };
  const wrist = {
    x: elbow.x + Math.sin(upperA + foreA) * P.foreArm,
    y: elbow.y + Math.cos(upperA + foreA) * P.foreArm,
  };
  return { elbow, wrist };
}

/**
 * Resolve the rig for a pose.
 * pose: stand | walk | run | kneel | reach | crouch | jump | idle | hold
 * phase: cycle phase 0..1 (walk/run)
 */
function rig(pose, phase, clock = 0) {
  const p = phase * TAU;
  const breathe = Math.sin(clock * 1.7) * 0.004;
  let lean = 0;
  let bob = 0;
  let thighN = 0.06, thighF = -0.06, shinN = -0.06, shinF = -0.02;
  let armN = 0.05, armF = -0.05, foreN = 0.15, foreF = 0.12;
  let hipY = -P.hip;
  let hipX = 0;
  let footNear = 0;
  let footFar = 0;

  if (pose === 'walk' || pose === 'run') {
    const run = pose === 'run';
    const sw = run ? 0.78 : 0.5;
    lean = run ? 0.2 : 0.05;
    thighN = sw * Math.sin(p);
    thighF = sw * Math.sin(p + Math.PI);
    const kneeAmt = run ? 1.15 : 0.72;
    shinN = -Math.max(0, Math.sin(p + 0.9)) * kneeAmt;
    shinF = -Math.max(0, Math.sin(p + 0.9 + Math.PI)) * kneeAmt;
    bob = run ? 0.022 * (1 - Math.cos(2 * p)) * 0.5 + 0.012 : 0.009 * (1 - Math.cos(2 * p)) * 0.5;
    armN = -thighN * (run ? 1.05 : 0.8);
    armF = -thighF * (run ? 1.05 : 0.8);
    foreN = run ? 0.95 + 0.25 * Math.sin(p) : 0.3 + 0.14 * Math.sin(p);
    foreF = run ? 0.95 + 0.25 * Math.sin(p + Math.PI) : 0.3 + 0.14 * Math.sin(p + Math.PI);
    hipY = -P.hip + bob;
    // Heel strike, roll through, toe-off. Without this the feet are two sliding ovals
    // and the whole walk reads as a puppet gliding along the ground.
    footNear = 0.42 * Math.sin(p + 0.55);
    footFar = 0.42 * Math.sin(p + 0.55 + Math.PI);
    hipX = 0.012 * Math.sin(p * 0.5 + 0.4);
  } else if (pose === 'idle' || pose === 'stand') {
    thighN = 0.09; thighF = -0.1;
    armN = 0.17 + breathe; armF = -0.12 - breathe;
    foreN = 0.22; foreF = 0.16;
    hipY = -P.hip + breathe;
  } else if (pose === 'kneel' || pose === 'reach' || pose === 'hold') {
    lean = 0.26;
    hipY = -0.3;
    hipX = -0.03;
    // one knee down, the other up: reads unmistakably as kneeling in silhouette
    thighN = 0.12; shinN = -2.3;
    thighF = 1.42; shinF = -1.8;
    armN = pose === 'hold' ? 0.9 : 0.72;
    foreN = pose === 'hold' ? 0.55 : 0.2;
    armF = pose === 'reach' ? 0.62 : 0.2;
    foreF = pose === 'reach' ? 0.34 : 0.5;
  } else if (pose === 'sit') {
    // Sitting on the ground with his knees up: hips low, thighs forward, feet flat.
    lean = 0.16;
    hipY = -0.2;
    hipX = -0.02;
    thighN = 1.5; shinN = -1.52;
    thighF = 1.34; shinF = -1.4;
    armN = 0.62; foreN = 0.66;
    armF = 0.5; foreF = 0.6;
  } else if (pose === 'rise') {
    // Half-way up: weight over the feet, hands pushing off the knees.
    lean = 0.34;
    hipY = -0.34;
    hipX = 0.01;
    thighN = 1.05; shinN = -1.2;
    thighF = 0.9; shinF = -1.05;
    armN = 0.42; foreN = 0.5;
    armF = 0.3; foreF = 0.44;
  } else if (pose === 'crouch') {
    lean = 0.3;
    hipY = -0.34;
    thighN = 1.5; shinN = -1.7;
    thighF = 1.35; shinF = -1.55;
    armN = 0.35; foreN = 0.7;
    armF = 0.5; foreF = 0.6;
  } else if (pose === 'jump') {
    lean = 0.12;
    hipY = -P.hip - 0.01;
    thighN = 1.15; shinN = -1.5;
    thighF = 0.5; shinF = -1.2;
    armN = -0.7; foreN = 0.35;
    armF = -0.5; foreF = 0.4;
  }

  const hip = { x: hipX, y: hipY };
  const shoulder = { x: hip.x + lean * 0.2, y: hipY - (P.shoulder - P.hip) * Math.cos(lean * 0.5) };
  const neck = { x: shoulder.x + lean * 0.03, y: shoulder.y - (P.neck - P.shoulder) };
  const head = { x: shoulder.x + lean * 0.075 + 0.012, y: shoulder.y - (P.headY - P.shoulder) };

  const near = fkLeg(hip, thighN, shinN);
  const far = fkLeg(hip, thighF, shinF);
  const armNear = fkArm(shoulder, armN, foreN);
  const armFar = fkArm(shoulder, armF, foreF);

  return { hip, shoulder, neck, head, near, far, armNear, armFar, lean, phase, footNear, footFar };
}

const BOY_STYLE = {
  body: DARK,
  rim: '#ffc98a',
  rimW: 2.4,
  rimBlur: 14,
};

function hairPath(ctx, cx, cy, r, tuft = 1) {
  ctx.beginPath();
  ctx.moveTo(cx - r * 1.1, cy + r * 0.3);
  // back of the skull
  ctx.bezierCurveTo(cx - r * 1.28, cy - r * 0.8, cx - r * 0.5, cy - r * 1.42, cx + r * 0.18, cy - r * 1.3);
  // messy tufts along the crown
  ctx.lineTo(cx + r * 0.34, cy - r * 1.48);
  ctx.lineTo(cx + r * 0.5, cy - r * 1.22);
  ctx.bezierCurveTo(cx + r * 0.86, cy - r * 1.2, cx + r * 1.12, cy - r * 0.86, cx + r * 1.14, cy - r * 0.42);
  // fringe: three sharp locks over the brow
  ctx.lineTo(cx + r * 1.34, cy - r * 0.5);
  ctx.lineTo(cx + r * 1.12, cy - r * 0.16);
  ctx.lineTo(cx + r * 1.24, cy + r * 0.04);
  ctx.lineTo(cx + r * 0.94, cy + r * 0.02);
  ctx.quadraticCurveTo(cx + r * 0.86, cy + r * 0.22, cx + r * 0.66, cy + r * 0.22);
  ctx.quadraticCurveTo(cx + r * 0.42, cy - r * 0.02, cx + r * 0.14, cy + r * 0.16);
  ctx.quadraticCurveTo(cx - r * 0.34, cy + r * 0.12, cx - r * 0.62, cy + r * 0.3);
  ctx.quadraticCurveTo(cx - r * 0.88, cy + r * 0.44, cx - r * 1.1, cy + r * 0.3);
  ctx.closePath();
}

/** Hair for the lit renderer: the fringe stops above the brow, so the eye is not buried. */
function hairPathSide(ctx, cx, cy, r) {
  ctx.beginPath();
  ctx.moveTo(cx - r * 1.06, cy + r * 0.34);
  ctx.bezierCurveTo(cx - r * 1.24, cy - r * 0.72, cx - r * 0.46, cy - r * 1.34, cx + r * 0.2, cy - r * 1.26);
  ctx.lineTo(cx + r * 0.36, cy - r * 1.44);
  ctx.lineTo(cx + r * 0.52, cy - r * 1.18);
  ctx.bezierCurveTo(cx + r * 0.9, cy - r * 1.12, cx + r * 1.16, cy - r * 0.8, cx + r * 1.18, cy - r * 0.46);
  // fringe: swept across the brow and cut off above the eye
  ctx.lineTo(cx + r * 1.3, cy - r * 0.42);
  ctx.lineTo(cx + r * 1.04, cy - r * 0.3);
  ctx.quadraticCurveTo(cx + r * 0.7, cy - r * 0.46, cx + r * 0.42, cy - r * 0.3);
  ctx.quadraticCurveTo(cx + r * 0.1, cy - r * 0.18, cx - r * 0.2, cy - r * 0.32);
  ctx.quadraticCurveTo(cx - r * 0.6, cy - r * 0.44, cx - r * 0.72, cy + r * 0.14);
  ctx.quadraticCurveTo(cx - r * 0.9, cy + r * 0.4, cx - r * 1.06, cy + r * 0.34);
  ctx.closePath();
}

/**
 * Full-body boy.
 * o: { x, y, scale, facing, pose, phase, clock, mode:'sil'|'lit', rimColor, backlight,
 *      spill:{x,y,r,color,a}, alpha, hairSeed }
 * x,y = feet position in pixels; scale = body height in pixels.
 */
/* ------------------------------------------------------- boy: costume */

// The boy is no longer painted as a black cut-out. He has a costume, and the costume
// is lit: a warm key from the upper front, a cool sky fill from behind, and a shadow
// side that keeps its hue instead of going to black. Cel-shaded in three passes —
// base colour, shadow half-plane (multiply), key half-plane (lighter) — which is how a
// stylised character is lit in 2-D animation, and it survives being 120 px tall.
const PAL = {
  top: ['#243449', '#131d29'], // jacket: slate blue, shadow keeps the blue
  bottom: ['#3a2b1c', '#1a1209'], // trousers
  shoe: ['#241a14', '#0e0a08'],
  skin: ['#c88f66', '#8a5334'],
  hair: ['#241710', '#100a07'],
  pack: ['#54402c', '#2a1f14'],
  scarf: ['#9c4a28', '#54250f'],
};

/** Geometry as a list of paint-able parts, so one path set can be filled, shaded,
 *  stroked as a rim, or flattened into a silhouette. Each part: { mat, stroke?, w?, build } */
function boyGeometry(r) {
  const hx = r.head.x;
  const hy = r.head.y;
  const hr = P.headR;
  const out = [];
  const limb = (a, b, w, mat) =>
    out.push({ mat, stroke: true, w, cap: 'round', build: (c) => { c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); } });
  const solid = (mat, build) => out.push({ mat, build });

  // far side first: it is behind everything else
  limb(r.shoulder, r.armFar.elbow, 0.05, 'top');
  limb(r.armFar.elbow, r.armFar.wrist, 0.042, 'top');
  limb(r.hip, r.far.knee, 0.078, 'bottom');
  limb(r.far.knee, r.far.ankle, 0.06, 'bottom');
  for (const part of out) part.far = true;
  solid('pack', (c) => {
    c.beginPath();
    c.moveTo(r.shoulder.x - 0.075, r.shoulder.y - 0.01);
    c.bezierCurveTo(r.shoulder.x - 0.16, r.shoulder.y + 0.02, r.shoulder.x - 0.17, r.hip.y - 0.06, r.shoulder.x - 0.09, r.hip.y - 0.03);
    c.lineTo(r.shoulder.x - 0.02, r.hip.y - 0.04);
    c.lineTo(r.shoulder.x + 0.005, r.shoulder.y - 0.02);
    c.closePath();
  });
  // torso
  solid('top', (c) => {
    c.beginPath();
    c.moveTo(r.shoulder.x + 0.052, r.shoulder.y - 0.018);
    c.bezierCurveTo(r.shoulder.x + 0.088, r.shoulder.y + 0.07, r.hip.x + 0.07, r.hip.y - 0.1, r.hip.x + 0.074, r.hip.y + 0.03);
    c.bezierCurveTo(r.hip.x + 0.06, r.hip.y + 0.075, r.hip.x - 0.06, r.hip.y + 0.078, r.hip.x - 0.07, r.hip.y + 0.028);
    c.bezierCurveTo(r.hip.x - 0.075, r.hip.y - 0.1, r.shoulder.x - 0.062, r.shoulder.y + 0.03, r.shoulder.x - 0.046, r.shoulder.y - 0.026);
    c.closePath();
  });
  // scarf at the throat: a spot of warm colour that separates head from jacket
  solid('scarf', (c) => {
    c.beginPath();
    c.ellipse(r.neck.x + 0.002, r.neck.y + 0.028, 0.05, 0.022, 0, 0, TAU);
  });
  // neck
  solid('skin', (c) => {
    c.beginPath();
    c.moveTo(r.neck.x - 0.03, r.neck.y + 0.02);
    c.lineTo(r.neck.x + 0.032, r.neck.y + 0.02);
    c.lineTo(hx + 0.03, hy + hr * 0.62);
    c.lineTo(hx - 0.034, hy + hr * 0.62);
    c.closePath();
  });
  // head
  solid('skin', (c) => {
    c.beginPath();
    c.moveTo(hx - hr * 0.95, hy - hr * 0.1);
    c.bezierCurveTo(hx - hr * 0.98, hy - hr * 0.95, hx + hr * 0.35, hy - hr * 1.18, hx + hr * 0.72, hy - hr * 0.62);
    c.bezierCurveTo(hx + hr * 0.96, hy - hr * 0.24, hx + hr * 0.92, hy + hr * 0.28, hx + hr * 0.62, hy + hr * 0.62);
    c.bezierCurveTo(hx + hr * 0.34, hy + hr * 0.95, hx - hr * 0.3, hy + hr * 0.92, hx - hr * 0.62, hy + hr * 0.56);
    c.bezierCurveTo(hx - hr * 0.9, hy + hr * 0.28, hx - hr * 0.98, hy + hr * 0.18, hx - hr * 0.95, hy - hr * 0.1);
    c.closePath();
  });
  // nose
  solid('skin', (c) => {
    c.beginPath();
    c.moveTo(hx + hr * 0.86, hy - hr * 0.12);
    c.quadraticCurveTo(hx + hr * 1.13, hy + hr * 0.12, hx + hr * 0.86, hy + hr * 0.3);
    c.closePath();
  });
  // ear (silhouette only: in lit mode the hair covers it)
  solid('skin', (c) => {
    c.beginPath();
    c.ellipse(hx - hr * 0.78, hy + hr * 0.08, hr * 0.16, hr * 0.2, -0.12, 0, TAU);
  });
  out[out.length - 1].ear = true;
  // hair
  solid('hair', (c) => hairPath(c, hx, hy, hr, 1));
  // near leg
  limb(r.hip, r.near.knee, 0.085, 'bottom');
  limb(r.near.knee, r.near.ankle, 0.065, 'bottom');
  // shoes follow the foot angle, so a walk has a heel strike and a toe-off
  const foot = (a, w, h, ang) => {
    out.push({
      mat: 'shoe',
      build: (c) => {
        c.beginPath();
        c.ellipse(a.x + 0.028, a.y + 0.008, w, h, ang, 0, TAU);
      },
    });
  };
  foot(r.near.ankle, 0.055, 0.027, r.footNear || 0);
  foot(r.far.ankle, 0.05, 0.025, r.footFar || 0);
  out[out.length - 1].far = true;
  // near arm over the torso
  limb(r.shoulder, r.armNear.elbow, 0.055, 'top');
  limb(r.armNear.elbow, r.armNear.wrist, 0.045, 'skin');
  // hand
  solid('skin', (c) => {
    const w = r.armNear.wrist;
    c.beginPath();
    c.ellipse(w.x + 0.008, w.y + 0.01, 0.026, 0.023, 0.2, 0, TAU);
  });
  return out;
}

function paintPart(ctx, part, colour) {
  if (part.stroke) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = part.w;
    ctx.lineCap = part.cap || 'butt';
    part.build(ctx);
    ctx.stroke();
  } else {
    ctx.fillStyle = colour;
    part.build(ctx);
    ctx.fill();
  }
}

/** Everything inside a rotated half-plane. Used for the lit side and the shadow side. */
function clipHalf(ctx, cx, cy, angle, flip) {
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.rect(-4, flip ? 0 : -4.5, 8, 4.5);
  ctx.clip();
  // undo the transform, keep the clip: the clip is committed in device space
  ctx.rotate(-angle);
  ctx.translate(-cx, -cy);
}

/**
 * Side profile face for medium shots: at 300+ px tall the head is a hundred pixels
 * across and a blank oval reads as a mannequin. Eyes, brow, mouth and cheek are drawn
 * in local head units and follow the facing direction of the rig.
 */
function drawSideFace(ctx, r, o, hr) {
  const hx = r.head.x;
  const hy = r.head.y;
  const detail = o.detail !== false;
  const look = o.look || { x: 0.5, y: 0 };
  const blink = clamp(o.blink || 0);
  const ex = hx + hr * (0.46 + ((look.x || 0.5) - 0.5) * 0.16);
  const ey = hy - hr * 0.02 + (look.y || 0) * hr * 0.1;
  const eo = Math.max(0.1, 1 - blink * 0.92);

  if (!detail) {
    ctx.fillStyle = 'rgba(30,18,12,0.8)';
    ctx.beginPath();
    ctx.ellipse(ex, ey, hr * 0.11, hr * 0.08 * eo, 0, 0, TAU);
    ctx.fill();
    return;
  }

  // brow
  ctx.strokeStyle = 'rgba(48,28,18,0.92)';
  ctx.lineWidth = hr * 0.085;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ex - hr * 0.21, ey - hr * 0.31);
  ctx.quadraticCurveTo(ex + hr * 0.04, ey - hr * 0.4, ex + hr * 0.27, ey - hr * 0.32);
  ctx.stroke();

  // eye
  if (eo > 0.22) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ex, ey, hr * 0.2, hr * 0.125 * eo, 0, 0, TAU);
    ctx.fillStyle = 'rgba(250,241,232,0.96)';
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = '#4a3220';
    ctx.beginPath();
    ctx.arc(ex + hr * 0.055, ey, hr * 0.088, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(18,10,6,0.85)';
    ctx.beginPath();
    ctx.arc(ex + hr * 0.055, ey, hr * 0.042, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(ex + hr * 0.095, ey - hr * 0.042, hr * 0.03, 0, TAU);
    ctx.fill();
    ctx.restore();
    // lid and lashes
    ctx.strokeStyle = 'rgba(36,20,12,0.92)';
    ctx.lineWidth = hr * 0.055;
    ctx.beginPath();
    ctx.ellipse(ex, ey, hr * 0.2, hr * 0.13 * eo, 0, Math.PI * 1.02, Math.PI * 1.98);
    ctx.stroke();
    ctx.lineWidth = hr * 0.035;
    ctx.beginPath();
    ctx.moveTo(ex + hr * 0.17, ey - hr * 0.07);
    ctx.lineTo(ex + hr * 0.25, ey - hr * 0.13);
    ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(36,20,12,0.9)';
    ctx.lineWidth = hr * 0.05;
    ctx.beginPath();
    ctx.moveTo(ex - hr * 0.17, ey);
    ctx.quadraticCurveTo(ex, ey + hr * 0.035, ex + hr * 0.17, ey);
    ctx.stroke();
  }

  // cheek
  const cb = ctx.createRadialGradient(hx + hr * 0.46, hy + hr * 0.38, 0, hx + hr * 0.46, hy + hr * 0.38, hr * 0.46);
  cb.addColorStop(0, 'rgba(214,106,76,0.26)');
  cb.addColorStop(1, 'rgba(214,106,76,0)');
  ctx.fillStyle = cb;
  ctx.beginPath();
  ctx.arc(hx + hr * 0.46, hy + hr * 0.38, hr * 0.46, 0, TAU);
  ctx.fill();

  // nose: shadow on the underside, highlight on the ridge
  ctx.fillStyle = 'rgba(146,76,50,0.4)';
  ctx.beginPath();
  ctx.moveTo(hx + hr * 0.84, hy + hr * 0.02);
  ctx.quadraticCurveTo(hx + hr * 1.02, hy + hr * 0.18, hx + hr * 0.86, hy + hr * 0.29);
  ctx.quadraticCurveTo(hx + hr * 0.9, hy + hr * 0.15, hx + hr * 0.84, hy + hr * 0.02);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,232,206,0.5)';
  ctx.beginPath();
  ctx.ellipse(hx + hr * 0.93, hy + hr * 0.08, hr * 0.05, hr * 0.11, 0.2, 0, TAU);
  ctx.fill();

  // mouth
  ctx.strokeStyle = 'rgba(128,54,40,0.85)';
  ctx.lineWidth = hr * 0.055;
  const mx = hx + hr * 0.68;
  const my = hy + hr * 0.52;
  ctx.beginPath();
  ctx.moveTo(mx - hr * 0.13, my - hr * 0.005);
  ctx.quadraticCurveTo(mx, my + hr * 0.08, mx + hr * 0.13, my - hr * 0.01);
  ctx.stroke();

}

export function drawBoy(ctx, o) {
  const H = o.scale;
  const facing = o.facing === -1 ? -1 : 1;
  const mode = o.mode === 'sil' ? 'sil' : 'lit';
  const r = rig(o.pose || 'stand', o.phase || 0, o.clock || 0);
  // The rig draws in body-length units (context scaled by H), so anything that must
  // land at a fixed pixel size on screen is divided back through H.
  const px = (v) => v / Math.max(1, H);
  const style = {
    ...BOY_STYLE,
    rim: o.rimColor || BOY_STYLE.rim,
    rimW: px(Math.max(1.3, H * 0.0045)),
    rimBlur: px(Math.max(7, H * 0.028)),
    feather: px(Math.max(2.2, H * 0.009)),
  };

  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.scale(facing * H, H);
  if (o.alpha != null) ctx.globalAlpha *= o.alpha;

  // He has to stand on the ground, not hover over it: a contact patch under the feet
  // and a long cast shadow thrown away from the key light.
  if (o.shadow !== false) {
    ctx.save();
    ctx.globalAlpha = 0.62;
    const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.26);
    sg.addColorStop(0, 'rgba(0,0,0,0.75)');
    sg.addColorStop(0.55, 'rgba(0,0,0,0.3)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.save();
    ctx.scale(1, 0.26);
    ctx.beginPath();
    ctx.arc(0, 0, 0.26, 0, TAU);
    ctx.fill();
    ctx.restore();

    // cast shadow: low sun throws it forward and to the side
    const dir = o.shadowDir == null ? 1 : o.shadowDir;
    const len = 0.52 * (o.shadowLen == null ? 1 : o.shadowLen);
    const cg = ctx.createLinearGradient(0, 0, dir * len, 0.02);
    cg.addColorStop(0, 'rgba(0,0,0,0.4)');
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(0, -0.012);
    ctx.quadraticCurveTo(dir * len * 0.5, 0.03, dir * len, 0.045);
    ctx.quadraticCurveTo(dir * len * 0.55, 0.055, 0, 0.014);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const geo = boyGeometry(r);

  if (mode === 'sil') {
    const hx = r.head.x;
    const hy = r.head.y;
    if (o.backlight === true) {
      const bx = (hx + r.hip.x) / 2;
      const by = (hy + r.hip.y) / 2;
      glow(ctx, bx, by, 0.62, o.rimColor || '#ffb469', 0.16, 0.25);
    }
    const bodyGrad = ctx.createLinearGradient(0, -1, 0, 0.02);
    bodyGrad.addColorStop(0, '#1b2430');
    bodyGrad.addColorStop(0.42, '#0e141c');
    bodyGrad.addColorStop(1, '#04060a');
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = px(12);
    // soft defocused edge under the crisp silhouette
    ctx.save();
    ctx.strokeStyle = bodyGrad;
    ctx.fillStyle = bodyGrad;
    ctx.globalAlpha = 0.45;
    for (const part of geo) paintPart(ctx, { ...part, w: part.stroke ? part.w + style.feather : part.w }, bodyGrad);
    ctx.restore();
    for (const part of geo) paintPart(ctx, part, bodyGrad);
    ctx.restore();
  } else {
    const hr = P.headR;
    const key = o.rimColor || '#ffc98a';
    const off = 2.4 / Math.max(1, H); // rim width in screen pixels, back in local units

    // Light geometry in local units: a warm key from the upper front, a cool sky behind.
    const L = { x: 0.62, y: -0.78 };
    const span = 1.15;
    const gx0 = r.hip.x - L.x * span;
    const gy0 = r.head.y - L.y * span;
    const gx1 = r.hip.x + L.x * span;
    const gy1 = r.head.y + L.y * span;

    const shade = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
    shade.addColorStop(0, 'rgba(74,88,116,0.95)');
    shade.addColorStop(0.4, 'rgba(146,158,180,0.9)');
    shade.addColorStop(0.78, 'rgba(226,230,240,1)');
    shade.addColorStop(1, 'rgba(255,255,255,1)');

    const litG = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
    litG.addColorStop(0, 'rgba(255,214,160,0)');
    litG.addColorStop(0.5, 'rgba(255,208,152,0.10)');
    litG.addColorStop(1, 'rgba(255,198,140,0.22)');

    const bounceG = ctx.createLinearGradient(0, -0.26, 0, 0.03);
    bounceG.addColorStop(0, 'rgba(255,190,120,0)');
    bounceG.addColorStop(1, 'rgba(255,166,92,0.06)');

    const expo = o.exposure == null ? 1 : o.exposure;

    const spillG = o.spill
      ? (() => {
          const g = ctx.createLinearGradient(0.1, 0.06, -0.14, -0.36);
          g.addColorStop(0, o.spill.color || '#ffd08a');
          g.addColorStop(1, 'rgba(255,190,120,0)');
          return g;
        })()
      : null;

    // Each part is shaded as it is painted, in painter order. Shading every part in a
    // separate global pass drags light through the parts in front of it — a limb that
    // is hidden behind the torso must not glow through it.
    for (const part of geo) {
      if (part.ear) continue;
      // rim: the part, nudged up-and-forward in the light colour, behind itself. Limbs
      // are skipped — a round-capped stroke plus an offset rim draws a bright circle at
      // the joint, which reads as a doll's knee.
      if (!part.stroke) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.translate(off * 0.5, -off);
        paintPart(ctx, part, key);
        ctx.restore();
      }

      if (part.mat === 'hair') {
        ctx.fillStyle = PAL.hair[0];
        hairPathSide(ctx, r.head.x, r.head.y, P.headR);
        ctx.fill();
      } else {
        paintPart(ctx, part, PAL[part.mat][0]);
      }

      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      paintPart(ctx, part, shade);
      if (part.far) {
        ctx.globalAlpha = 0.5;
        paintPart(ctx, part, '#93a0b8');
        ctx.globalAlpha = 1;
      }
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      paintPart(ctx, part, litG);
      if (o.bounce !== false) paintPart(ctx, part, bounceG);
      if (spillG) {
        ctx.globalAlpha = o.spill.a == null ? 0.3 : o.spill.a;
        paintPart(ctx, part, spillG);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    // exposure: contre-jour means the subject is darker than the background, and a
    // figure that ignores that always looks pasted on
    if (expo !== 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      const e = Math.round(clamp(expo, 0, 1) * 255);
      for (const part of geo) {
        if (part.ear) continue;
        paintPart(ctx, part, `rgb(${e},${e},${e})`);
      }
      ctx.restore();
    }

    // scene tone: the whole figure picks up the colour of the light around it, which is
    // what keeps a lit model from looking pasted onto the plate
    if (o.tone) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = o.tone.a == null ? 0.35 : o.tone.a;
      for (const part of geo) {
        if (part.ear) continue;
        paintPart(ctx, part, o.tone.color || '#ffe2b8');
      }
      ctx.restore();
    }

    // the fold at the waist, over everything, so the jacket meets the trousers
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const ao = ctx.createRadialGradient(r.hip.x, r.hip.y - 0.05, 0, r.hip.x, r.hip.y - 0.05, 0.19);
    ao.addColorStop(0, 'rgba(158,168,190,0.8)');
    ao.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = ao;
    ctx.beginPath();
    ctx.ellipse(r.hip.x, r.hip.y - 0.05, 0.19, 0.12, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    if (H > 150) drawSideFace(ctx, r, { ...o, detail: H > 230 }, hr);
  }

  ctx.restore();
  return r;
}

/* --------------------------------------------------- boy face (close-up) */

const EXPR = {
  smile: { eye: 0.9, brow: 0.0, browTilt: 0.12, mouth: 0.7, open: 0.1, squint: 0.12 },
  grin: { eye: 0.62, brow: 0.05, browTilt: 0.2, mouth: 0.95, open: 0.34, squint: 0.42 },
  wonder: { eye: 1.1, brow: 0.16, browTilt: -0.05, mouth: 0.2, open: 0.22, squint: 0 },
  awe: { eye: 1.16, brow: 0.22, browTilt: -0.1, mouth: 0.28, open: 0.3, squint: 0 },
  sad: { eye: 0.78, brow: 0.0, browTilt: 0.5, mouth: -0.5, open: 0.04, squint: 0.18 },
  curious: { eye: 1.0, brow: 0.12, browTilt: 0.16, mouth: 0.22, open: 0.06, squint: 0.06 },
  fear: { eye: 1.14, brow: 0.2, browTilt: 0.34, mouth: -0.24, open: 0.28, squint: 0 },
};

/**
 * Close-up portrait, modelled in light rather than outlined: a warm key from the
 * upper left, a cool fill from the creature, deep occlusion shadows, a backlight rim.
 * Local unit space: head radius = 1.
 * o: { x, y, scale(=head radius px), look:{x,y}, blink, expression, keyLight, rimLight,
 *      fillLight, faceTilt, tears }
 */
export function drawBoyFace(ctx, o) {
  const R = o.scale;
  const e = EXPR[o.expression] || EXPR.smile;
  const blink = clamp(o.blink || 0);
  const look = o.look || { x: 0, y: 0 };
  const rim = o.rimLight || '#ffb066';
  const fill = o.fillLight || '#5f8fc9';

  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(o.faceTilt || 0);
  ctx.scale(R, R);

  const head = () => {
    ctx.beginPath();
    ctx.moveTo(-0.9, -0.2);
    ctx.bezierCurveTo(-0.92, -1.0, -0.4, -1.22, 0.02, -1.22);
    ctx.bezierCurveTo(0.44, -1.22, 0.89, -0.98, 0.89, -0.18);
    ctx.bezierCurveTo(0.89, 0.42, 0.72, 0.76, 0.44, 0.98);
    ctx.bezierCurveTo(0.24, 1.12, -0.02, 1.14, -0.24, 1.03);
    ctx.bezierCurveTo(-0.58, 0.84, -0.89, 0.44, -0.9, -0.2);
    ctx.closePath();
  };

  const neckG = ctx.createLinearGradient(-0.3, 0.5, 0.35, 1.15);
  neckG.addColorStop(0, '#b9835f');
  neckG.addColorStop(0.5, '#8d5c42');
  neckG.addColorStop(1, '#4d3226');
  ctx.fillStyle = neckG;
  ctx.beginPath();
  ctx.moveTo(-0.33, 0.46);
  ctx.quadraticCurveTo(-0.4, 1.1, -0.52, 1.46);
  ctx.lineTo(0.54, 1.5);
  ctx.quadraticCurveTo(0.4, 1.08, 0.33, 0.46);
  ctx.closePath();
  ctx.fill();
  // shadow under the jaw on the neck (an ellipse inside the neck, not a rectangle)
  let g = ctx.createRadialGradient(0.02, 0.72, 0.04, 0.02, 0.86, 0.62);
  g.addColorStop(0, 'rgba(28,16,12,0.7)');
  g.addColorStop(0.6, 'rgba(28,16,12,0.3)');
  g.addColorStop(1, 'rgba(28,16,12,0)');
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-0.32, 0.48);
  ctx.quadraticCurveTo(-0.36, 1.0, -0.44, 1.3);
  ctx.lineTo(0.46, 1.32);
  ctx.quadraticCurveTo(0.34, 0.98, 0.32, 0.48);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = g;
  ctx.fillRect(-0.5, 0.45, 1.0, 0.95);
  ctx.restore();


  /* ---------------- neck + shoulders (kept dark: the light is on the face) */
  // The body runs off the bottom of the frame: a close-up is a person, not a bust on a
  // plinth, and a visible bottom edge reads as exactly that.
  const shoulder = ctx.createLinearGradient(0, 1.2, 0, 4.6);
  shoulder.addColorStop(0, '#3b3f4b');
  shoulder.addColorStop(0.45, '#23262f');
  shoulder.addColorStop(1, '#0d0f14');
  ctx.fillStyle = shoulder;
  ctx.beginPath();
  ctx.moveTo(-6.6, 7.2);
  ctx.lineTo(-4.2, 2.45);
  ctx.quadraticCurveTo(-3.3, 1.72, -1.3, 1.36);
  ctx.quadraticCurveTo(-0.9, 1.3, -0.62, 1.34);
  ctx.lineTo(0.52, 1.38);
  ctx.quadraticCurveTo(1.0, 1.34, 1.4, 1.42);
  ctx.quadraticCurveTo(3.2, 1.8, 4.0, 2.5);
  ctx.lineTo(6.4, 7.2);
  ctx.closePath();
  ctx.fill();
  // the top plane of the shoulders catches the key, the sides fall away
  const shLight = ctx.createLinearGradient(0, 0.9, 0, 2.6);
  shLight.addColorStop(0, 'rgba(255,198,146,0.34)');
  shLight.addColorStop(1, 'rgba(255,206,156,0)');
  ctx.fillStyle = shLight;
  ctx.beginPath();
  ctx.moveTo(-6.6, 4.2);
  ctx.lineTo(-4.2, 2.45);
  ctx.quadraticCurveTo(-3.3, 1.72, -1.3, 1.36);
  ctx.quadraticCurveTo(-0.9, 1.3, -0.62, 1.34);
  ctx.lineTo(0.52, 1.38);
  ctx.quadraticCurveTo(1.0, 1.34, 1.4, 1.42);
  ctx.quadraticCurveTo(3.2, 1.8, 4.0, 2.5);
  ctx.lineTo(6.4, 4.2);
  ctx.closePath();
  ctx.fill();
  // raised hood/collar behind the neck
  ctx.fillStyle = 'rgba(24,32,46,0.9)';
  ctx.beginPath();
  ctx.moveTo(-0.74, 1.0);
  ctx.bezierCurveTo(-0.5, 0.66, 0.46, 0.62, 0.78, 1.02);
  ctx.bezierCurveTo(0.42, 0.86, -0.34, 0.86, -0.74, 1.0);
  ctx.fill();
  // jacket seam shouldering into the frame
  ctx.strokeStyle = 'rgba(120,138,164,0.16)';
  ctx.lineWidth = 0.02;
  ctx.beginPath();
  ctx.moveTo(-0.9, 1.24);
  ctx.quadraticCurveTo(-0.3, 1.06, 0.2, 1.12);
  ctx.stroke();
  // collar edge catching light
  ctx.strokeStyle = 'rgba(190,150,110,0.4)';
  ctx.lineWidth = 0.035;
  ctx.beginPath();
  ctx.moveTo(-0.62, 0.95);
  ctx.quadraticCurveTo(-0.05, 1.3, 0.55, 0.98);
  ctx.stroke();

  /* ------------------------------------------------ face, clipped to the head */
  ctx.save();
  head();
  ctx.clip();

  // base skin: warm in the light, cool and dark in the shadow
  const base = ctx.createLinearGradient(-0.9, -1.1, 0.9, 1.0);
  base.addColorStop(0, '#f0c49b');
  base.addColorStop(0.4, '#dda87f');
  base.addColorStop(0.72, '#9e6c4f');
  base.addColorStop(1, '#5b3a2b');
  ctx.fillStyle = base;
  ctx.fillRect(-2.2, -2.2, 4.4, 4.6);

  // key light (upper left, warm)
  g = ctx.createRadialGradient(-0.42, -0.52, 0.04, -0.36, -0.4, 1.25);
  g.addColorStop(0, 'rgba(255,238,208,0.85)');
  g.addColorStop(0.42, 'rgba(255,220,180,0.18)');
  g.addColorStop(1, 'rgba(255,210,170,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-2.2, -2.2, 4.4, 4.6);

  // cool fill from the creature (lower right)
  g = ctx.createRadialGradient(0.75, 0.55, 0.02, 0.45, 0.4, 1.35);
  g.addColorStop(0, 'rgba(150,205,255,0.22)');
  g.addColorStop(0.5, 'rgba(120,175,235,0.08)');
  g.addColorStop(1, 'rgba(120,175,235,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-2.2, -2.2, 4.4, 4.6);

  // form shadow down the right side
  g = ctx.createLinearGradient(0.1, -0.3, 1.1, 0.4);
  g.addColorStop(0, 'rgba(46,24,18,0)');
  g.addColorStop(0.55, 'rgba(46,24,18,0.38)');
  g.addColorStop(1, 'rgba(30,16,12,0.72)');
  ctx.fillStyle = g;
  ctx.fillRect(-2.2, -2.2, 4.4, 4.6);

  // temple + brow shadow band
  g = ctx.createLinearGradient(0, -0.62, 0, -0.06);
  g.addColorStop(0, 'rgba(44,22,16,0)');
  g.addColorStop(0.45, 'rgba(44,22,16,0.42)');
  g.addColorStop(1, 'rgba(44,22,16,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-2.2, -1.1, 4.4, 1.35);

  // cheek warmth / blush
  for (const [sx, sa] of [[-0.58, 0.3], [0.6, 0.16]]) {
    g = ctx.createRadialGradient(sx, 0.3, 0.01, sx, 0.3, 0.4);
    g.addColorStop(0, `rgba(206,88,72,${sa})`);
    g.addColorStop(1, 'rgba(206,88,72,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, 0.3, 0.4, 0, TAU);
    ctx.fill();
  }

  // ================================================================ eyes
  const eyeY = -0.08;
  const eyeX = 0.355;
  const eyeW = 0.225;
  const eyeH = 0.175 * clamp(e.eye * (1 - blink * 0.97), 0.03, 1.6);
  const gazeX = look.x * 0.07;
  const gazeY = look.y * 0.05;

  for (const side of [-1, 1]) {
    const cx = side * eyeX;
    ctx.save();

    // socket: soft occlusion so the eye sits in the skull
    g = ctx.createRadialGradient(cx, eyeY - 0.01, 0.02, cx, eyeY - 0.01, 0.4);
    g.addColorStop(0, 'rgba(52,26,18,0.5)');
    g.addColorStop(0.6, 'rgba(52,26,18,0.18)');
    g.addColorStop(1, 'rgba(52,26,18,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, eyeY - 0.01, 0.4, 0, TAU);
    ctx.fill();

    // eye opening
    const eyePath = () => {
      ctx.beginPath();
      ctx.moveTo(cx - eyeW, eyeY + 0.015);
      ctx.bezierCurveTo(cx - eyeW * 0.5, eyeY - eyeH * 1.45, cx + eyeW * 0.45, eyeY - eyeH * 1.4, cx + eyeW, eyeY + 0.005);
      ctx.bezierCurveTo(cx + eyeW * 0.5, eyeY + eyeH * 1.15, cx - eyeW * 0.45, eyeY + eyeH * 1.2, cx - eyeW, eyeY + 0.015);
      ctx.closePath();
    };

    eyePath();
    ctx.save();
    ctx.clip();
    // sclera: never pure white — it picks up the room
    const sc = ctx.createLinearGradient(cx, eyeY - 0.14, cx, eyeY + 0.14);
    sc.addColorStop(0, '#c9b7ac');
    sc.addColorStop(0.45, '#efe3d6');
    sc.addColorStop(1, '#d3c0b1');
    ctx.fillStyle = sc;
    ctx.fillRect(cx - eyeW, eyeY - 0.3, eyeW * 2, 0.6);

    // lid shadow across the top of the eyeball
    g = ctx.createLinearGradient(0, eyeY - 0.2, 0, eyeY + 0.04);
    g.addColorStop(0, 'rgba(38,20,14,0.72)');
    g.addColorStop(1, 'rgba(38,20,14,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - eyeW, eyeY - 0.22, eyeW * 2, 0.28);

    // iris + pupil
    const ix = cx + gazeX;
    const iy = eyeY + 0.008 + gazeY;
    const ir = 0.098;
    const ig = ctx.createRadialGradient(ix - 0.035, iy - 0.035, 0.008, ix, iy, ir);
    ig.addColorStop(0, '#a8814f');
    ig.addColorStop(0.45, '#6d4a28');
    ig.addColorStop(0.82, '#3a2413');
    ig.addColorStop(1, '#1c1109');
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.arc(ix, iy, ir, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#0e0805';
    ctx.beginPath();
    ctx.arc(ix, iy + 0.004, ir * 0.46, 0, TAU);
    ctx.fill();
    // catchlights: the warm key and the cold fill
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(ix - ir * 0.4, iy - ir * 0.4, ir * 0.26, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(190,225,255,0.55)';
    ctx.beginPath();
    ctx.arc(ix + ir * 0.42, iy + ir * 0.34, ir * 0.13, 0, TAU);
    ctx.fill();
    // shadow cast by the upper lid
    g = ctx.createLinearGradient(0, eyeY - 0.09, 0, eyeY - 0.01);
    g.addColorStop(0, 'rgba(30,16,10,0.55)');
    g.addColorStop(1, 'rgba(30,16,10,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - eyeW, eyeY - 0.1, eyeW * 2, 0.1);
    ctx.restore();

    // upper lid: a thick soft line, thickest at the outer corner
    ctx.strokeStyle = 'rgba(42,24,16,0.92)';
    ctx.lineWidth = 0.028;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - eyeW * 1.02, eyeY + 0.02);
    ctx.bezierCurveTo(cx - eyeW * 0.5, eyeY - eyeH * 1.5, cx + eyeW * 0.45, eyeY - eyeH * 1.45, cx + eyeW * 1.02, eyeY + 0.008);
    ctx.stroke();
    // lash shadow on the eyeball just under the lid
    ctx.strokeStyle = 'rgba(60,34,22,0.3)';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(cx - eyeW * 0.9, eyeY - eyeH * 0.5);
    ctx.quadraticCurveTo(cx, eyeY - eyeH * 1.1, cx + eyeW * 0.9, eyeY - eyeH * 0.45);
    ctx.stroke();
    // outer lashes
    ctx.strokeStyle = 'rgba(38,22,14,0.7)';
    ctx.lineWidth = 0.014;
    for (let i = 0; i < 3; i++) {
      const t = i / 2;
      ctx.beginPath();
      ctx.moveTo(cx + side * eyeW * (0.92 + t * 0.03), eyeY - eyeH * (0.5 + t * 0.35));
      ctx.lineTo(cx + side * eyeW * (1.16 + t * 0.06), eyeY - eyeH * (1.02 + t * 0.5));
      ctx.stroke();
    }
    // lower lid light + soft shadow beneath the eye
    ctx.strokeStyle = 'rgba(255,226,190,0.28)';
    ctx.lineWidth = 0.018;
    ctx.beginPath();
    ctx.moveTo(cx - eyeW * 0.85, eyeY + eyeH * 0.95);
    ctx.quadraticCurveTo(cx, eyeY + eyeH * 1.25, cx + eyeW * 0.85, eyeY + eyeH * 0.9);
    ctx.stroke();
    // the shadow under the eye is a soft pocket, not a rectangle: this fillRect sits
    // outside the eye clip and was drawing four hard corners onto the cheek
    g = ctx.createRadialGradient(cx, eyeY + eyeH * 1.15, 0.01, cx, eyeY + eyeH * 1.15, 0.24);
    g.addColorStop(0, 'rgba(48,26,20,0.3)');
    g.addColorStop(0.6, 'rgba(48,26,20,0.12)');
    g.addColorStop(1, 'rgba(48,26,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, eyeY + eyeH * 1.15, 0.24, 0.12, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // ================================================================ brows
  for (const side of [-1, 1]) {
    const tilt = side === -1 ? e.browTilt : -e.browTilt * 0.7;
    ctx.save();
    ctx.translate(side * eyeX, -0.42 - e.brow * 0.1);
    ctx.rotate(side * tilt * 0.42);
    const bg = ctx.createLinearGradient(-0.24, 0, 0.24, 0);
    bg.addColorStop(0, 'rgba(48,28,18,0.35)');
    bg.addColorStop(0.5, 'rgba(56,32,20,0.9)');
    bg.addColorStop(1, 'rgba(48,28,18,0.5)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(-0.24, 0.05);
    ctx.bezierCurveTo(-0.08, -0.07, 0.1, -0.08, 0.25, 0.0);
    ctx.bezierCurveTo(0.1, 0.012, -0.08, 0.03, -0.24, 0.05);
    ctx.fill();
    ctx.restore();
  }

  // ================================================================ nose
  const nx = 0.045 + look.x * 0.03;
  // shadow on the far side of the nose
  g = ctx.createLinearGradient(nx + 0.02, 0, nx + 0.2, 0.2);
  g.addColorStop(0, 'rgba(94,52,36,0.5)');
  g.addColorStop(1, 'rgba(94,52,36,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(nx + 0.02, -0.04);
  ctx.quadraticCurveTo(nx + 0.19, 0.16, nx + 0.05, 0.31);
  ctx.quadraticCurveTo(nx + 0.02, 0.16, nx + 0.02, -0.04);
  ctx.fill();
  // tip highlight
  g = ctx.createRadialGradient(nx - 0.03, 0.24, 0.005, nx - 0.03, 0.24, 0.13);
  g.addColorStop(0, 'rgba(255,236,206,0.6)');
  g.addColorStop(1, 'rgba(255,236,206,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(nx - 0.03, 0.24, 0.13, 0, TAU);
  ctx.fill();
  // nostrils
  ctx.fillStyle = 'rgba(58,30,22,0.55)';
  ctx.beginPath();
  ctx.ellipse(nx - 0.085, 0.33, 0.026, 0.015, -0.45, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(nx + 0.06, 0.335, 0.024, 0.013, 0.45, 0, TAU);
  ctx.fill();

  // ================================================================ mouth
  const my = 0.615;
  const mw = 0.2;
  const curve = e.mouth * 0.1;
  ctx.save();
  // philtrum shadow
  g = ctx.createLinearGradient(0, my - 0.16, 0, my);
  g.addColorStop(0, 'rgba(80,42,32,0.28)');
  g.addColorStop(1, 'rgba(80,42,32,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-0.06, my - 0.16, 0.12, 0.16);

  if (e.open > 0.12) {
    // parted lips: dark mouth interior, a hint of teeth only when grinning
    ctx.fillStyle = 'rgba(56,22,20,0.92)';
    ctx.beginPath();
    ctx.moveTo(-mw, my);
    ctx.quadraticCurveTo(0, my + curve * 1.7, mw, my);
    ctx.quadraticCurveTo(0, my + curve * 1.2 + 0.06 + e.open * 0.14, -mw, my);
    ctx.closePath();
    ctx.fill();
    if (e.mouth > 0.5) {
      ctx.fillStyle = 'rgba(238,228,214,0.82)';
      ctx.beginPath();
      ctx.moveTo(-mw * 0.78, my + 0.004);
      ctx.quadraticCurveTo(0, my + curve * 1.4, mw * 0.78, my);
      ctx.quadraticCurveTo(0, my - 0.045, -mw * 0.78, my + 0.004);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(150,66,66,0.45)';
    ctx.beginPath();
    ctx.ellipse(0, my + curve * 0.8 + 0.075 + e.open * 0.05, 0.075, 0.028, 0, 0, TAU);
    ctx.fill();
    // lower lip
    ctx.fillStyle = 'rgba(255,196,168,0.22)';
    ctx.beginPath();
    ctx.ellipse(0.005, my + 0.115 + e.open * 0.05, 0.115, 0.03, 0, 0, TAU);
    ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(84,38,30,0.8)';
    ctx.lineWidth = 0.032;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-mw, my);
    ctx.quadraticCurveTo(0, my + curve * 1.9, mw, my - 0.004);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,200,172,0.2)';
    ctx.beginPath();
    ctx.ellipse(0, my + 0.075, 0.1, 0.026, 0, 0, TAU);
    ctx.fill();
  }
  // corners
  ctx.fillStyle = 'rgba(70,32,26,0.4)';
  ctx.beginPath();
  ctx.arc(-mw, my + 0.006, 0.016, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(mw, my + 0.002, 0.016, 0, TAU);
  ctx.fill();
  ctx.restore();

  // ================================================================ hair
  const hairBase = ctx.createLinearGradient(-0.7, -1.3, 0.6, 0.1);
  hairBase.addColorStop(0, '#4a3020');
  hairBase.addColorStop(0.4, '#2b1a10');
  hairBase.addColorStop(1, '#150d08');
  ctx.fillStyle = hairBase;
  ctx.beginPath();
  ctx.moveTo(-1.02, 0.02);
  ctx.bezierCurveTo(-1.14, -0.86, -0.6, -1.24, 0.0, -1.25);
  ctx.bezierCurveTo(0.6, -1.25, 1.04, -0.9, 1.0, -0.16);
  // fringe: irregular locks rather than a smooth cap
  ctx.bezierCurveTo(0.95, -0.3, 0.9, -0.44, 0.74, -0.42);
  ctx.bezierCurveTo(0.82, -0.24, 0.66, -0.14, 0.5, -0.3);
  ctx.bezierCurveTo(0.46, -0.1, 0.26, -0.02, 0.14, -0.24);
  ctx.bezierCurveTo(0.04, -0.02, -0.2, 0.0, -0.28, -0.24);
  ctx.bezierCurveTo(-0.44, -0.06, -0.68, -0.12, -0.76, -0.32);
  ctx.bezierCurveTo(-0.92, -0.2, -0.99, -0.08, -1.02, 0.02);
  ctx.closePath();
  ctx.fill();

  // hairline shadow on the forehead
  g = ctx.createLinearGradient(0, -1.2, 0, -0.15);
  g.addColorStop(0, 'rgba(20,10,6,0.55)');
  g.addColorStop(1, 'rgba(20,10,6,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-1.0, -1.2, 2.0, 1.05);

  // lit strands
  ctx.lineCap = 'round';
  const strands = [
    [-0.86, -0.5, -0.72, -1.05, 0.3],
    [-0.6, -0.44, -0.4, -1.16, 0.24],
    [-0.2, -0.4, 0.1, -1.2, 0.2],
    [0.24, -0.4, 0.56, -1.06, 0.16],
    [0.62, -0.36, 0.86, -0.86, 0.12],
  ];
  for (const [x0, y0, x1, y1, a] of strands) {
    const lg = ctx.createLinearGradient(x0, y0, x1, y1);
    lg.addColorStop(0, `rgba(188,138,92,${a})`);
    lg.addColorStop(1, 'rgba(188,138,92,0)');
    ctx.strokeStyle = lg;
    ctx.lineWidth = 0.022;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2 + 0.06, (y0 + y1) / 2, x1, y1);
    ctx.stroke();
  }

  // warm rim light: a thin edge on the lit side only. A wide additive stroke here reads
  // as a halo and makes the crown look bald, so it is kept narrow and off the hair.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const rimG = ctx.createLinearGradient(-0.95, -0.2, 0.95, -0.55);
  rimG.addColorStop(0, rgba(rim, 0.0));
  rimG.addColorStop(0.45, rgba(rim, 0.16));
  rimG.addColorStop(0.78, rgba(rim, 0.42));
  rimG.addColorStop(1, rgba(rim, 0.0));
  ctx.strokeStyle = rimG;
  ctx.lineWidth = 0.034;
  head();
  ctx.stroke();
  ctx.restore();

  ctx.restore(); // end head clip

  // ================================================================ ear
  ctx.save();
  const earG = ctx.createLinearGradient(0.82, -0.16, 1.02, 0.3);
  earG.addColorStop(0, '#c08f6a');
  earG.addColorStop(0.6, '#96674a');
  earG.addColorStop(1, '#5c3a2a');
  ctx.fillStyle = earG;
  // shadow the ear casts on the cheek, so it sits in the skull instead of on it
  ctx.fillStyle = 'rgba(48,26,18,0.5)';
  ctx.beginPath();
  ctx.ellipse(0.86, 0.1, 0.09, 0.16, 0.14, 0, TAU);
  ctx.fill();
  ctx.fillStyle = earG;
  ctx.beginPath();
  ctx.ellipse(0.92, 0.07, 0.112, 0.168, 0.16, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(58,34,24,0.42)';
  ctx.lineWidth = 0.018;
  ctx.beginPath();
  ctx.ellipse(0.925, 0.075, 0.052, 0.09, 0.16, 0, TAU);
  ctx.stroke();
  // cartilage highlight along the outer rim
  ctx.strokeStyle = 'rgba(226,178,138,0.5)';
  ctx.lineWidth = 0.014;
  ctx.beginPath();
  ctx.ellipse(0.925, 0.075, 0.084, 0.13, 0.16, -1.5, 0.4);
  ctx.stroke();
  // rim on the ear
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = rgba(rim, 0.35);
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  ctx.ellipse(0.92, 0.07, 0.112, 0.168, 0.16, -0.8, 0.9);
  ctx.stroke();
  ctx.restore();

  // cheek / jaw occlusion near the neck
  ctx.save();
  head();
  ctx.clip();
  g = ctx.createLinearGradient(0, 0.72, 0, 1.05);
  g.addColorStop(0, 'rgba(30,16,12,0)');
  g.addColorStop(1, 'rgba(30,16,12,0.6)');
  ctx.fillStyle = g;
  ctx.fillRect(-1.1, 0.7, 2.2, 0.4);
  ctx.restore();

  if (o.tears) {
    ctx.fillStyle = 'rgba(206,232,255,0.65)';
    for (const sx of [-0.52, 0.56]) {
      ctx.beginPath();
      ctx.ellipse(sx, 0.2, 0.04, 0.085, 0, 0, TAU);
      ctx.fill();
    }
  }

  ctx.restore();
}

/* ---------------------------------------------------------- the creature */

/**
 * o: { x, y, size(=body radius px), facing, phase, pose:'sit'|'stand'|'leap'|'reach'|'scared',
 *      glow 0..1, blink 0..1, expression:'curious'|'happy'|'scared'|'sad'|'sleep', detail:boolean }
 * Returns the approximate head position for particle emission.
 */
export function drawCreature(ctx, o) {
  const s = o.size;
  const facing = o.facing === -1 ? -1 : 1;
  const glowAmt = o.glow == null ? 1 : o.glow;
  const p = (o.phase || 0) * TAU;
  const pose = o.pose || 'sit';
  const blink = clamp(o.blink || 0);
  const detail = o.detail !== false;
  const bob = Math.sin(p) * s * (pose === 'leap' ? 0.02 : 0.03);
  const squash = pose === 'leap' ? 0.92 : 1 + Math.sin(p) * 0.03;

  ctx.save();
  ctx.translate(o.x, o.y + bob);
  ctx.scale(facing, 1);

  // ambient halo
  if (glowAmt > 0.01) {
    glow(ctx, 0, -s * 0.15, s * (3.2 + Math.sin(p * 0.8) * 0.2), '#ffbf6b', 0.16 * glowAmt, 0);
    glow(ctx, 0, -s * 0.1, s * 1.5, '#fff2cf', 0.3 * glowAmt, 0.05);
  }

  // tail
  const tailSway = Math.sin(p * 0.9) * 0.4;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const spread = (i / 6 - 0.5) * 0.55;
    ctx.strokeStyle = rgba(i % 2 ? '#ffe6b4' : '#ffd08a', (0.5 + 0.3 * glowAmt) * (1 - Math.abs(spread)));
    ctx.lineWidth = s * (0.16 - Math.abs(spread) * 0.1);
    ctx.beginPath();
    ctx.moveTo(-s * 0.62, -s * 0.1);
    ctx.quadraticCurveTo(
      -s * (1.05 + Math.abs(spread) * 0.2),
      -s * (0.45 + spread) + tailSway * s * 0.18,
      -s * (1.32 + Math.abs(spread) * 0.3),
      -s * (0.86 + spread * 1.5 + tailSway * 0.35)
    );
    ctx.stroke();
  }
  ctx.restore();

  // back paws
  ctx.fillStyle = rgba('#ffe7b8', 0.95);
  for (const [px, py, pr] of [[-s * 0.32, s * 0.72, s * 0.28], [s * 0.3, s * 0.74, s * 0.26]]) {
    ctx.beginPath();
    ctx.ellipse(px, py, pr, pr * 0.8, 0, 0, TAU);
    ctx.fill();
  }

  // body
  const bodyGrad = ctx.createRadialGradient(-s * 0.25, -s * 0.45, s * 0.05, 0, 0, s * 1.15);
  bodyGrad.addColorStop(0, '#fffdf3');
  bodyGrad.addColorStop(0.35, '#fff0c4');
  bodyGrad.addColorStop(0.72, '#ffd083');
  bodyGrad.addColorStop(1, '#ff9f45');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.94, s * (0.98 / squash), 0, 0, TAU);
  ctx.fill();

  // fuzz
  if (detail) {
    const n = 52;
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.sin(p + i * 0.7) * 0.02;
      const len = s * (1.02 + 0.1 * snoise1(i * 0.9 + p * 0.4));
      ctx.strokeStyle = rgba(i % 3 ? '#fff6da' : '#ffd997', (0.28 + 0.22 * glowAmt) * (1 - 0.4 * (i % 2)));
      ctx.lineWidth = s * 0.045;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * s * 0.86, Math.sin(a) * s * 0.88);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len * 0.96);
      ctx.stroke();
    }
  }

  // ears
  const earTilt = pose === 'scared' ? 0.55 : 0.2 + Math.sin(p * 0.6) * 0.06;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * s * 0.4, -s * 0.72);
    ctx.rotate(side * (0.42 + earTilt * 0.5));
    const eg = ctx.createLinearGradient(0, -s * 0.9, 0, 0);
    eg.addColorStop(0, '#fff8dd');
    eg.addColorStop(1, '#ffc775');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.moveTo(-s * 0.22, 0);
    ctx.quadraticCurveTo(-s * 0.3, -s * 0.85, 0, -s * 0.98);
    ctx.quadraticCurveTo(s * 0.3, -s * 0.8, s * 0.22, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgba('#ff9a86', 0.55);
    ctx.beginPath();
    ctx.moveTo(-s * 0.1, -s * 0.06);
    ctx.quadraticCurveTo(-s * 0.14, -s * 0.66, 0, -s * 0.78);
    ctx.quadraticCurveTo(s * 0.14, -s * 0.62, s * 0.1, -s * 0.06);
    ctx.closePath();
    ctx.fill();
    // ear tip glow
    glow(ctx, 0, -s * 0.95, s * 0.4, '#ffe9a8', 0.5 * glowAmt, 0);
    ctx.restore();
  }

  // face
  const expr = o.expression || 'curious';
  const eyeOpen = expr === 'sleep' ? 0.05 : expr === 'happy' ? 0.55 : 1;
  const eyeH = s * 0.32 * eyeOpen * (1 - blink * 0.97);
  const eyeY = -s * 0.12;
  for (const side of [-1, 1]) {
    const ex = side * s * 0.33 + s * 0.03;
    // eye socket
    ctx.fillStyle = 'rgba(255,214,150,0.55)';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, s * 0.27, s * 0.3, 0, 0, TAU);
    ctx.fill();
    // eye
    ctx.fillStyle = '#221a1f';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, s * 0.215, Math.max(0.01, eyeH), 0, 0, TAU);
    ctx.fill();
    // iris
    const ig2 = ctx.createRadialGradient(ex - s * 0.05, eyeY - s * 0.06, 0, ex, eyeY, s * 0.19);
    ig2.addColorStop(0, '#8fb8ff');
    ig2.addColorStop(0.55, '#3f68cf');
    ig2.addColorStop(1, '#16224e');
    ctx.fillStyle = ig2;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY + s * 0.015, s * 0.15, Math.max(0.01, eyeH * 0.8), 0, 0, TAU);
    ctx.fill();
    if (eyeOpen > 0.3 && blink < 0.6) {
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.ellipse(ex - s * 0.06, eyeY - s * 0.09, s * 0.075, s * 0.085, -0.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(ex + s * 0.06, eyeY + s * 0.08, s * 0.032, s * 0.035, 0, 0, TAU);
      ctx.fill();
    }
  }

  // nose + mouth
  ctx.fillStyle = 'rgba(255,150,150,0.85)';
  ctx.beginPath();
  ctx.moveTo(-s * 0.05, s * 0.16);
  ctx.lineTo(s * 0.05, s * 0.16);
  ctx.lineTo(0, s * 0.24);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(150,90,60,0.75)';
  ctx.lineWidth = s * 0.045;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (expr === 'happy') {
    ctx.moveTo(-s * 0.13, s * 0.29);
    ctx.quadraticCurveTo(0, s * 0.44, s * 0.13, s * 0.29);
  } else if (expr === 'scared' || expr === 'sad') {
    ctx.moveTo(-s * 0.12, s * 0.36);
    ctx.quadraticCurveTo(0, s * 0.24, s * 0.12, s * 0.36);
  } else {
    ctx.moveTo(-s * 0.09, s * 0.31);
    ctx.quadraticCurveTo(0, s * 0.36, s * 0.09, s * 0.31);
  }
  ctx.stroke();

  // front paws reaching
  if (pose === 'reach' || pose === 'leap') {
    ctx.fillStyle = '#fff2cc';
    for (const [px, py] of [[s * 0.62, s * 0.12], [s * 0.72, s * 0.36]]) {
      ctx.beginPath();
      ctx.ellipse(px, py, s * 0.2, s * 0.17, -0.3, 0, TAU);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#fff2cc';
    for (const [px, py] of [[s * 0.5, s * 0.55], [s * 0.22, s * 0.62]]) {
      ctx.beginPath();
      ctx.ellipse(px, py, s * 0.19, s * 0.16, 0, 0, TAU);
      ctx.fill();
    }
  }

  // glow core
  if (glowAmt > 0.01) {
    glow(ctx, 0, s * 0.05, s * 0.85, '#fff6d8', 0.32 * glowAmt, 0);
  }

  ctx.restore();
  return { x: o.x, y: o.y + bob - s * 0.1 };
}

export { rig as _rig };

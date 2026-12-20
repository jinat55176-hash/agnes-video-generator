// tools/smoke.mjs — renders every frame of the film against a mocked 2-D canvas.
//
// Catches runtime errors, NaN geometry and missing assets across all 28 shots without
// a browser. Run from the project folder:
//   node --experimental-default-type=module tools/smoke.mjs
//
// (Node without the flag treats .js as CommonJS; the flag makes the film modules load
// as ES modules, exactly as the browser does.)

const bad = [];
function chk(name, args) {
  for (const a of args) {
    if (a === undefined || a === null || (typeof a === 'number' && !Number.isFinite(a))) {
      if (bad.length < 25) bad.push(`${name}(${args.join(',')})`);
      return;
    }
  }
}

function makeCtx() {
  const gradient = () => ({ addColorStop() {} });
  const ctx = {
    canvas: null,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    shadowColor: 'transparent',
    shadowBlur: 0,
    filter: 'none',
    font: '10px serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
  };
  const noArg = ['save', 'restore', 'beginPath', 'closePath', 'fill', 'stroke', 'clip'];
  for (const m of noArg) ctx[m] = () => {};
  const numArgs = ['translate', 'scale', 'rotate', 'moveTo', 'lineTo', 'fillRect', 'clearRect', 'rect', 'arc', 'ellipse', 'quadraticCurveTo', 'bezierCurveTo', 'setTransform', 'drawImage', 'fillText', 'strokeText', 'setLineDash'];
  for (const m of numArgs) {
    ctx[m] = (...a) => chk(m, a.filter((x) => typeof x === 'number'));
  }
  ctx.createLinearGradient = (...a) => {
    chk('createLinearGradient', a);
    return gradient();
  };
  ctx.createRadialGradient = (...a) => {
    chk('createRadialGradient', a);
    return gradient();
  };
  ctx.createPattern = () => null;
  ctx.measureText = (t) => ({ width: String(t).length * 8 });
  ctx.createImageData = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
  ctx.getImageData = (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
  ctx.putImageData = () => {};
  return ctx;
}

function makeCanvas(w = 300, h = 150) {
  const c = {
    width: w,
    height: h,
    getContext: () => {
      if (!c._ctx) {
        c._ctx = makeCtx();
        c._ctx.canvas = c;
      }
      return c._ctx;
    },
  };
  return c;
}

globalThis.document = { createElement: (tag) => (tag === 'canvas' ? makeCanvas() : { style: {} }) };
globalThis.Image = class {
  constructor() {
    this.width = 1920;
    this.height = 1080;
    this.onload = null;
    this.onerror = null;
  }
  set src(v) {
    this._src = v;
    setTimeout(() => this.onload && this.onload(), 0);
  }
  get src() {
    return this._src;
  }
};
globalThis.window = globalThis;
globalThis.performance = globalThis.performance || { now: () => Date.now() };

const { Director } = await import('../film/director.js');
const { FILM, buildTimeline } = await import('../film/shots.js');

const tl = buildTimeline(FILM);
const canvas = makeCanvas(1920, 1080);
const director = new Director(canvas, tl, { quality: 0.5 }); // 960x540 for speed
director.plates.images = {
  forestWide: { width: 1672, height: 941 },
  forestFloor: { width: 1672, height: 941 },
  path: { width: 1672, height: 941 },
  stream: { width: 1672, height: 941 },
  stormSky: { width: 1672, height: 941 },
  stormForest: { width: 1672, height: 941 },
  fallenTree: { width: 1672, height: 941 },
  caveMouth: { width: 1672, height: 941 },
  cave: { width: 1672, height: 941 },
  symbol: { width: 1672, height: 941 },
  ancientTree: { width: 1568, height: 883 },
};

let frames = 0;
const step = 1 / 30;
let t = 0;
const t0 = Date.now();
while (t <= tl.duration + 0.001) {
  director.render(t);
  frames++;
  t += step;
}
const ms = Date.now() - t0;

// sanity: every shot has a plate or is procedural, and cast items resolve
const problems = [];
for (const s of tl.shots) {
  if (!s.plate && !s.procedural) problems.push(`${s.id}: no plate`);
  for (const c of s.cast || []) {
    if (!['boy', 'creature', 'face'].includes(c.who)) problems.push(`${s.id}: unknown cast ${c.who}`);
    if (c.attachTo == null && (c.x == null || c.y == null)) problems.push(`${s.id}: cast missing position`);
    if (c.s == null) problems.push(`${s.id}: cast missing size`);
  }
}

console.log(`rendered ${frames} frames in ${ms}ms  (${(ms / frames).toFixed(1)}ms/frame, mocked)`);
console.log(`duration: ${tl.duration.toFixed(2)}s over ${tl.shots.length} shots`);
console.log(`shots per scene:`, tl.shots.reduce((acc, s) => ((acc[s.scene] = (acc[s.scene] || 0) + 1), acc), {}));
if (bad.length) {
  console.log('NON-FINITE GEOMETRY (first 25):');
  bad.forEach((b) => console.log('  ' + b));
}
if (problems.length) {
  console.log('SHOT PROBLEMS:');
  problems.forEach((p) => console.log('  ' + p));
}
process.exit(bad.length || problems.length ? 1 : 0);

// core.js — the small maths every other file stands on.
//
// Nothing here draws. Easing, deterministic noise (so any frame can be re-rendered
// identically), colour helpers, a seeded RNG and canvas factories.

export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, v) => (b === a ? 0 : clamp((v - a) / (b - a)));

export const EASE = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  in: (t) => t * t * t,
  outBack: (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2),
};

/** Keyframe track: [[t, value], ...] with t normalised 0..1, eased between keys. */
export function kf(keys, u, ease = EASE.inOut) {
  if (!keys || !keys.length) return 0;
  if (typeof keys[0] === 'number') return keys[0];
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (u <= keys[i][0]) {
      const [t0, v0] = keys[i - 1];
      const [t1, v1] = keys[i];
      const e = typeof v1 === 'string' ? (u < (t0 + t1) / 2 ? 0 : 1) : ease((u - t0) / (t1 - t0 || 1));
      if (typeof v0 === 'string') return e < 0.5 ? v0 : v1;
      return lerp(v0, v1, e);
    }
  }
  return keys[keys.length - 1][1];
}

/** Seeded RNG — the same seed always gives the same dots in the same places. */
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/** Smooth 1-D value noise in [-1, 1]: three incommensurate sines, cheap and stable. */
export function snoise1(t, seed = 0) {
  return (
    Math.sin(t * 1.0 + seed) * 0.55 +
    Math.sin(t * 2.31 + seed * 2.7) * 0.3 +
    Math.sin(t * 5.17 + seed * 4.1) * 0.15
  );
}

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
export function shade(hex, k) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => clamp(Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k), 0, 255);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Paper fibre: a tile of dots and short strokes, used at low alpha over the frame. */
export function makePaperTile(size, seed) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const r = rng(seed);
  g.clearRect(0, 0, size, size);
  for (let i = 0; i < size * 2.2; i++) {
    const x = r() * size;
    const y = r() * size;
    const l = 1 + r() * 2.4;
    g.strokeStyle = `rgba(60,44,30,${0.02 + r() * 0.05})`;
    g.lineWidth = 0.7 + r() * 0.6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * l * 2, y + (r() - 0.5) * l);
    g.stroke();
  }
  for (let i = 0; i < size * 1.2; i++) {
    g.fillStyle = `rgba(255,252,244,${0.03 + r() * 0.05})`;
    g.beginPath();
    g.arc(r() * size, r() * size, 0.6 + r() * 1.4, 0, TAU);
    g.fill();
  }
  return c;
}

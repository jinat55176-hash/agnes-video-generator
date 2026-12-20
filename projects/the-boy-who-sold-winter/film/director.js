// director.js — the camera. Takes a frame time and paints one picture.
//
// It owns three things and nothing else: the paper, the camera (a pan and a small
// handheld drift), and handing each SHOT its metres-per-pixel. Everything the shot draws
// is in metres and is drawn through that transform.

import { TAU, clamp, kf, snoise1, makePaperTile, rgba, EASE } from './core.js';
import { paper, PAL } from './ink.js';
import { buildTimeline, shotAt } from './shots.js';

export class Director {
  constructor(canvas, timeline, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.tl = timeline || buildTimeline();
    this.opts = opts;
    this.W = canvas.width;
    this.H = canvas.height;
    this.paperTile = makePaperTile(256, 7);
    this.time = 0;
  }

  /** Camera drift: a tripod breathes, a hand-held shot trembles. Seconds, not frames. */
  drift(shot, local) {
    const t = this.time;
    const amp = shot.camera === 'handheld' ? 3.2 : shot.camera === 'locked' ? 0.5 : 1.3;
    return {
      x: snoise1(t * 0.31, 3.1) * amp + snoise1(t * 1.7, 8.3) * amp * 0.25,
      y: snoise1(t * 0.27, 5.7) * amp * 0.6,
      rot: snoise1(t * 0.19, 9.4) * 0.0009,
      zoom: 1 + snoise1(t * 0.13, 2.2) * 0.0016,
    };
  }

  render(time) {
    const { shot, local, u, index } = shotAt(time, this.tl);
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    this.time = time;

    paper(ctx, W, H, this.paperTile, shot.night ? '#c9d3de' : PAL.paper);

    // s may be a keyframe pair: that is a push-in or a pull-back, in metres-per-pixel.
    // The ground line is fixed once, from the opening scale, so a zoom pivots on the
    // ground and never floats the world up and down.
    // Every shot is authored for a 1920-wide frame, so the framing is identical at any
    // output size: pixels-per-metre is scaled with the canvas, and the ground line —
    // a world coordinate — is derived once from the opening scale.
    const resK = W / 1920;
    const s0 = (Array.isArray(shot.s) ? shot.s[0][1] : shot.s) * resK;
    const groundF = shot.ground == null ? 0.74 : shot.ground;
    const G = (H * groundF) / s0;
    const s = (Array.isArray(shot.s) ? kf(shot.s, u, EASE.inOut) : shot.s) * resK;
    const panX = kf(shot.pan || [[0, 0], [1, 0]], u, (t) => t) + kf(shot.focus || [[0, 0], [1, 0]], u, EASE.inOut);
    const d = this.drift(shot, local);

    // A close-up is composed around a point, not around the ground: `anchor` puts a world
    // point (x metres, metres above the ground) at a given place in the frame. Without
    // it, a lens this long throws the subject out of the top of the picture.
    const anc = shot.anchor || [panX, 0, 0.5, groundF];
    const anchorX = shot.anchorX ? kf(shot.anchorX, u, EASE.inOut) : Array.isArray(anc[0]) ? kf(anc[0], u, EASE.inOut) : anc[0];
    const anchorY = G - (shot.anchorY !== undefined ? shot.anchorY : anc[1]);
    const screenX = (shot.anchorScreen !== undefined ? 0.5 : anc[2] === undefined ? 0.5 : anc[2]) * W;
    const screenY = (shot.anchorScreen !== undefined ? shot.anchorScreen : anc[3] === undefined ? 0.5 : anc[3]) * H;

    ctx.save();
    ctx.translate(screenX + d.x, screenY + d.y);
    ctx.rotate(d.rot);
    ctx.scale(d.zoom, d.zoom);
    ctx.translate(-anchorX * s, -anchorY * s);

    const api = { ctx, W, H, s, G, t: time, local, u, shot, index };
    shot.draw(api);

    ctx.restore();

    // night grade: cool the whole frame, crush the corners a little more
    if (shot.night) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = 'rgba(120,146,190,0.26)';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // fade in and out of the film
    const fin = clamp(time / 0.7);
    const fout = clamp((this.tl.duration - time) / 0.8);
    const a = Math.min(fin, fout);
    if (a < 1) {
      ctx.fillStyle = `rgba(20,16,12,${1 - a})`;
      ctx.fillRect(0, 0, W, H);
    }
    return { shot, local, u, index };
  }
}

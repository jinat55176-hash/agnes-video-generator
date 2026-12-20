// director.js — turns the shot list into frames.
//
// render(t) is deterministic: given the same time it always produces the same frame
// (camera, cast, VFX, grade, grain, titles). Playback, scrubbing and the WebM export
// all go through this single function.

import { TAU, clamp, lerp, kf, EASES, rgba, glow, makeCanvas, makeGrainTile, snoise1, easeInOut } from './core.js';
import { Plates, drawPlate, applyGrade } from './plates.js';
import { drawLivingPlate, envKindOf } from './sim.js';
import { drawBoy, drawCreature, drawBoyFace } from './characters.js';
import { Field, shockwaves, runeRing, godRay } from './particles.js';
import { shotAt } from './shots.js';
import { cameraPose, withCamera, anamorphic, lensArtifacts } from './camera.js';

const num = (v, u) => (typeof v === 'number' ? v : v == null ? 0 : kf(v, u));
const numE = (v, u, ease) => (typeof v === 'number' ? v : v == null ? 0 : kf(v, u, ease));
const str = (v, u) => (typeof v === 'string' ? v : v == null ? undefined : kf(v, u));

function blinkAt(list, local, seed = 0) {
  let b = 0;
  if (list && list.length) {
    for (const t of list) {
      const d = Math.abs(local - t);
      b = Math.max(b, clamp(1 - d / 0.11));
    }
  }
  // A person blinks every two seconds or so whether or not the script says so. Held
  // close-ups are the shots that look dead without it, and it is also the only thing
  // that puts real motion in a locked, defocused frame.
  const period = 2.15 + (seed % 7) * 0.11;
  const phase = (local - seed * 1.7) % period;
  if (phase >= 0 && phase < 0.13) b = Math.max(b, clamp(1 - Math.abs(phase - 0.06) / 0.065));
  return b;
}

/** Small involuntary eye movement. Nobody holds a gaze perfectly still. */
function lookDrift(t, base) {
  const l = base || { x: 0, y: 0 };
  return {
    x: (l.x || 0) + Math.sin(t * 1.27) * 0.05 + Math.sin(t * 3.31 + 1.1) * 0.022,
    y: (l.y || 0) + Math.sin(t * 0.93 + 2.1) * 0.03 + Math.sin(t * 2.63) * 0.014,
  };
}

/** Ambient tint the figure picks up from the light in the shot. */
const TONE = {
  golden: { color: '#ffe0b0', a: 0.34 },
  warmSoft: { color: '#ffdfc4', a: 0.3 },
  dusk: { color: '#b98a86', a: 0.34 },
  storm: { color: '#8fa4c4', a: 0.42 },
  cave: { color: '#7fa6d0', a: 0.44 },
  night: { color: '#6f8dc0', a: 0.5 },
  magic: { color: '#a8d4ff', a: 0.34 },
  rebirth: { color: '#ffd8a8', a: 0.32 },
  aerial: { color: '#ffd2a0', a: 0.3 },
  neutral: { color: '#ffffff', a: 0 },
};

/** How much the figure is pulled down against the background, per grade. */
const EXPOSURE = {
  golden: 0.9,
  warmSoft: 0.9,
  rebirth: 0.88,
  aerial: 0.9,
  storm: 1.0,
  cave: 1.05,
  magic: 1.0,
  night: 1.05,
};

const RIM = {
  1: '#ffc98a',
  2: '#ffd39a',
  3: '#9fc4e0',
  4: '#9fd6ff',
  5: '#ffd79a',
  6: '#ffcf96',
};

export class Director {
  constructor(canvas, timeline, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.tl = timeline;
    this.plates = new Plates(opts.plateBase || 'assets/plates/');
    this.quality = opts.quality || 1;
    this.W = 1920;
    this.H = 1080;
    this.time = 0;
    this.fields = new Map();
    this.grain = [];
    this.resize(this.quality);
  }

  async load(onProgress) {
    await this.plates.load(onProgress);
    return this;
  }

  resize(scale = this.quality) {
    this.quality = scale;
    this.W = Math.round(1920 * scale);
    this.H = Math.round(1080 * scale);
    this.canvas.width = this.W;
    this.canvas.height = this.H;
    this.bufA = makeCanvas(this.W, this.H);
    this.bufB = makeCanvas(this.W, this.H);
    this.bloom = makeCanvas(this.W / 4, this.H / 4);
    this.bloom2 = makeCanvas(this.W / 8, this.H / 8);
    this.grain = [makeGrainTile(256, 7), makeGrainTile(256, 21), makeGrainTile(256, 55)];
    this.vignette = null;
    this.fields.clear();
  }

  /* ------------------------------------------------------------- camera */

  evalCam(shot, u, local) {
    const c = shot.cam || {};
    const a = c.a || {};
    const b = c.b || a;
    const e = (EASES[c.ease] || EASES.inOut)(clamp(u));
    let x = lerp(a.x || 0, b.x || 0, e);
    let y = lerp(a.y || 0, b.y || 0, e);
    const zoom = lerp(a.zoom || 1, b.zoom || 1, e);
    const shake = c.shake || 0;
    if (shake > 0.001) {
      x += snoise1(local * 6.3 + 3.1) * 0.0022 * shake;
      y += snoise1(local * 7.7 + 11.7) * 0.0022 * shake;
    }
    if (c.bob) y += Math.sin(local * 7.4) * 0.0035 * c.bob;
    return { x, y, zoom };
  }

  /**
   * map a frame-normalised point through the camera.
   * Cast is authored directly for the final frame (so a close-up is composed, not
   * inferred): the camera only shifts it slightly for parallax, it does not scale it.
   */
  toScreen(cam, nx, ny) {
    return {
      x: nx * this.W + cam.x * this.W * 0.45 + (cam.zoom - 1) * this.W * 0.06 * (nx - 0.5),
      y: ny * this.H + cam.y * this.H * 0.45 + (cam.zoom - 1) * this.H * 0.06 * (ny - 0.5),
    };
  }

  /* -------------------------------------------------------------- fields */

  fieldsFor(shot) {
    if (this.fields.has(shot.id)) return this.fields.get(shot.id);
    const list = (shot.fields || []).map((spec, i) => ({ spec, field: new Field(spec.kind, { count: spec.count, seed: spec.seed }) }));
    this.fields.set(shot.id, list);
    return list;
  }

  /* --------------------------------------------------------------- shots */

  renderShot(ctx, shot, local, u) {
    const W = this.W;
    const H = this.H;
    const cam = this.evalCam(shot, u, local);
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    // The operator. Everything below is a photograph taken through a real lens: the
    // whole world — plate, light, cast, particles — moves with the camera, and only the
    // post pass (grain, vignette, titles) sits outside it.
    const pose = cameraPose(shot, local, u, this.time);
    this.pose = pose;
    this.cam = cam;
    ctx.save();
    {
      const k = H / 1080;
      ctx.translate(W / 2 + pose.dx * k, H / 2 + pose.dy * k);
      ctx.rotate(pose.rot);
      ctx.scale(1.02 * pose.zoom, 1.02 * pose.zoom);
      ctx.translate(-W / 2, -H / 2);
    }

    // ---- background
    if (shot.plate) {
      const img = shot.defocus ? this.plates.defocused(shot.plate, shot.defocus) : this.plates.get(shot.plate);
      // The world moves: canopy sway, water ripple, cloud drift. Close-ups get a
      // damped version so a defocused plate does not swim under a held face.
      const wind = (shot.wind == null ? 1 : shot.wind) * (shot.defocus ? 0.45 : 1);
      drawLivingPlate(ctx, W, H, img, cam, {
        t: this.time,
        kind: shot.env || envKindOf(shot.plate),
        wind,
      });
    }

    // ---- practical lights: a glow with no visible source (a fire behind ferns,
    // a seal about to wake, the tree's heart). Sits on the plate, under the cast.
    if (shot.lights) {
      for (const L of shot.lights) {
        const pos = this.toScreen(cam, L.x, L.y);
        const pulse = L.pulse ? 0.78 + 0.22 * Math.sin(this.time * TAU * L.pulse + (L.phase || 0)) : 1;
        const ramp = L.keys ? kf(L.keys, u) : 1;
        const r = H * (L.r || 0.12) * (L.grow ? 1 + L.grow * u : 1);
        glow(ctx, pos.x, pos.y, r, L.color || '#ffd9a0', (L.alpha || 0.5) * pulse * ramp, 0.02);
        if (L.core) glow(ctx, pos.x, pos.y, r * 0.34, L.coreColor || '#fff6e0', (L.alpha || 0.5) * 1.4 * pulse * ramp, 0.0);
      }
    }

    // ---- god rays
    if (shot.rays) {
      for (const r of shot.rays) {
        const p = this.toScreen(cam, r.x, r.y);
        godRay(ctx, {
          x: p.x,
          y: p.y - H * 0.1,
          w: W * r.w,
          h: H * r.h,
          angle: r.angle || 0,
          color: r.color || '#ffe0b0',
          alpha: r.alpha == null ? 0.12 : r.alpha,
          shimmer: r.shimmer ? Math.sin(this.time * 0.7) * 0.5 : 0,
        });
      }
    }

    const fields = this.fieldsFor(shot);
    const srcOf = (spec) => {
      if (!spec.src) return { x: 0.5, y: 0.5 };
      const p = this.toScreen(cam, spec.src.x, spec.src.y);
      return { x: p.x / W, y: p.y / H };
    };

    // fields behind the cast
    for (const { spec, field } of fields) {
      if (spec.kind === 'motes' || spec.kind === 'stars' || spec.kind === 'dust') {
        field.draw(ctx, {
          t: this.time,
          w: W,
          h: H,
          cam,
          color: spec.color,
          color2: spec.color2,
          alpha: spec.alpha == null ? 1 : spec.alpha,
          scale: spec.scale || 1,
          depth: spec.depth || 1,
          parallax: spec.parallax == null ? 0.35 : spec.parallax,
          wind: spec.wind || 0,
          src: srcOf(spec),
        });
      }
    }

    // ---- cast
    const rimColor = shot.rimColor || RIM[shot.scene] || '#ffc98a';
    const cast = shot.cast || [];

    // resolve positions first: a creature may be attached to the boy (shoulder, arms)
    const resolved = [];
    const boySlots = [];
    for (const item of cast) {
      const nx = num(item.x, u);
      const ny = numE(item.y, u);
      const s = num(item.s, u);
      const facing = item.facing === -1 ? -1 : 1;
      const p = this.toScreen(cam, nx, ny);
      const entry = { item, p, s, facing };
      if (item.who === 'boy') boySlots.push({ p, h: s * this.H, facing });
      resolved.push(entry);
    }
    for (const e of resolved) {
      const a = e.item.attachTo;
      if (a != null && boySlots[a]) {
        const b = boySlots[a];
        const dx = num(e.item.dx == null ? 0.04 : e.item.dx, u) * b.facing;
        const dy = num(e.item.dy == null ? 0.7 : e.item.dy, u);
        e.p = { x: b.p.x + dx * b.h, y: b.p.y - dy * b.h };
        e.attached = true;
      }
    }

    let creatureScreen = null;
    for (const e of resolved) if (e.item.who === 'creature') creatureScreen = e.p;

    for (const { item, p, facing } of resolved) {
      const s = num(item.s, u);
      if (item.who === 'boy') {
        const phase = item.phaseRate ? (local * item.phaseRate + (item.phaseOffset || 0)) % 1 : item.phase || 0;
        const dx = creatureScreen ? Math.abs(creatureScreen.x - p.x) : 9999;
        drawBoy(ctx, {
          x: p.x,
          y: p.y,
          scale: s * this.H,
          facing,
          pose: str(item.pose, u) || 'stand',
          phase,
          clock: this.time,
          mode: item.mode || 'sil',
          rimColor: item.rimColor || rimColor,
          alpha: item.alpha == null ? 1 : num(item.alpha, u),
          shadow: item.shadow !== false,
          backlight: item.backlight === true,
          tone: item.tone === null ? null : item.tone || TONE[shot.grade] || null,
          exposure: item.exposure != null ? num(item.exposure, u) : EXPOSURE[shot.grade] == null ? 1 : EXPOSURE[shot.grade],
          bounce: shot.grade !== 'cave' && shot.grade !== 'night',
          shadowDir: item.shadowDir == null ? facing : item.shadowDir,
          spill: creatureScreen && dx < this.H * 0.9 && s > 0.22 ? { r: 0.55, color: '#ffd08a', a: 0.34 } : null,
        });
      } else if (item.who === 'creature') {
        const glow = num(item.glow == null ? 1 : item.glow, u);
        const expr = str(item.expression, u) || 'curious';
        ctx.save();
        if (item.alpha != null) ctx.globalAlpha = num(item.alpha, u);
        drawCreature(ctx, {
          x: p.x,
          y: p.y,
          size: s * this.H,
          facing,
          phase: (local * (item.phaseRate || 0.8)) % 1,
          pose: str(item.pose, u) || 'sit',
          glow,
          blink: blinkAt(item.blinks, local, this.time * 0.7),
          expression: expr,
          detail: s * this.H > 26,
        });
        ctx.restore();
      } else if (item.who === 'face') {
        // A held close-up still breathes. Without this the frame is a photograph for a
        // second at a time, which is exactly what "frozen character" looks like.
        const breath = Math.sin(this.time * TAU * 0.29);
        const sway = Math.sin(this.time * TAU * 0.17 + 1.1);
        ctx.save();
        ctx.translate(p.x + sway * s * this.H * 0.004, p.y - breath * s * this.H * 0.006);
        ctx.scale(1 + breath * 0.004, 1 + breath * 0.005);
        ctx.translate(-p.x, -p.y);
        drawBoyFace(ctx, {
          x: p.x,
          y: p.y,
          scale: s * this.H,
          look: item.look || { x: 0, y: 0 },
          blink: blinkAt(item.blinks, local, this.time),
          expression: str(item.expression, u) || 'smile',
          keyLight: item.keyLight,
          rimLight: item.rimLight || rimColor,
          fillLight: item.fillLight,
          faceTilt: item.tilt || 0,
          tears: item.tears,
        });
        ctx.restore();
      }
    }

    // fields in front of the cast
    for (const { spec, field } of fields) {
      if (spec.kind === 'motes' || spec.kind === 'stars' || spec.kind === 'dust') continue;
      field.draw(ctx, {
        t: this.time,
        w: W,
        h: H,
        cam,
        color: spec.color,
        color2: spec.color2,
        alpha: spec.alpha == null ? 1 : spec.alpha,
        scale: spec.scale || 1,
        depth: spec.depth || 1,
        parallax: spec.kind === 'sparks' || spec.kind === 'rain' ? 0.12 : spec.parallax == null ? 0.45 : spec.parallax,
        wind: spec.wind || 0,
        src: srcOf(spec),
      });
    }

    // ---- magical VFX
    if (shot.runes) {
      for (const r of shot.runes) {
        const p = this.toScreen(cam, r.x, r.y);
        const on = clamp((u - (r.from || 0)) / 0.35);
        if (on > 0) {
          runeRing(ctx, {
            x: p.x,
            y: p.y,
            r: W * r.r * 0.5,
            rot: this.time * 0.25,
            color: r.color || '#8fd8ff',
            alpha: on * (0.55 + 0.15 * Math.sin(this.time * 2)),
            seg: 28,
            thickness: Math.max(1.2, W * 0.0012),
          });
          runeRing(ctx, {
            x: p.x,
            y: p.y,
            r: W * r.r * 0.72,
            rot: -this.time * 0.17,
            color: r.color2 || '#ffd9a0',
            alpha: on * 0.3,
            seg: 16,
            thickness: Math.max(1, W * 0.0008),
          });
        }
      }
    }

    if (shot.burst) {
      const b = shot.burst;
      const p = this.toScreen(cam, b.x, b.y);
      const bt = u - b.at;
      if (bt > 0) {
        const k = clamp(bt / 0.25);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, W * 0.7 * k);
        g.addColorStop(0, rgba('#ffffff', 0.9 * (1 - clamp(bt / 1.2))));
        g.addColorStop(0.25, rgba(b.color || '#a8e4ff', 0.5 * (1 - clamp(bt / 1.6))));
        g.addColorStop(1, rgba(b.color2 || '#ffd79a', 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
        shockwaves(ctx, {
          x: p.x,
          y: p.y,
          t: bt,
          color: b.color || '#a8e4ff',
          count: 4,
          maxR: W * 0.55,
          speed: 1.7,
          alpha: 0.9,
        });
      }
    }

    if (shot.bloom) {
      const b = shot.bloom;
      const bt = u - b.at;
      if (bt > 0) {
        const p = this.toScreen(cam, b.x, b.y);
        this.drawBloomWave(ctx, p, bt, b, cam);
      }
    }

    // ---- per-shot exposure / colour
    applyGrade(ctx, W, H, shot.grade, 1);

    // close-ups: hold the contrast around the subject instead of letting the
    // defocused plate flatten it
    if (shot.defocus) {
      ctx.save();
      const g = ctx.createRadialGradient(W * 0.5, H * 0.46, H * 0.18, W * 0.5, H * 0.46, H * 0.85);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(4,6,10,0.34)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    ctx.restore(); // camera
    ctx.restore();
  }

  drawBloomWave(ctx, origin, bt, spec, cam) {
    const W = this.W;
    const H = this.H;
    const n = spec.count || 80;
    const spread = clamp(bt / 1.6);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU * 3.7 + i * 0.61;
      const rad = Math.pow((i % 17) / 17, 0.6) * W * 0.55 * spread;
      const x = origin.x + Math.cos(a) * rad * 1.25;
      const y = origin.y + Math.sin(a) * rad * 0.42 + Math.sin(bt * 1.4 + i) * 6;
      const life = clamp(bt * 1.4 - (i % 11) * 0.04);
      if (life <= 0) continue;
      const size = (3 + (i % 5) * 2.4) * (1.6 - life * 0.4);
      const col = i % 3 === 0 ? spec.color2 || '#ffd9a0' : spec.color || '#b8f0a8';
      const g = ctx.createRadialGradient(x, y, 0, x, y, size * 4);
      g.addColorStop(0, rgba('#ffffff', 0.55 * life));
      g.addColorStop(0.3, rgba(col, 0.5 * life));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, size * 4, 0, TAU);
      ctx.fill();
      // petal shape
      ctx.fillStyle = rgba(col, 0.32 * life);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + bt * 0.6);
      ctx.beginPath();
      ctx.ellipse(0, 0, size, size * 0.5, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /* ---------------------------------------------------------------- post */

  post(ctx, shot, local, u) {
    const W = this.W;
    const H = this.H;

    // ---- bloom
    const bw = this.bloom.width;
    const bh = this.bloom.height;
    const bctx = this.bloom.getContext('2d');
    bctx.globalCompositeOperation = 'source-over';
    bctx.clearRect(0, 0, bw, bh);
    bctx.drawImage(this.canvas, 0, 0, bw, bh);
    const b2 = this.bloom2.getContext('2d');
    b2.clearRect(0, 0, this.bloom2.width, this.bloom2.height);
    try {
      b2.filter = 'blur(4px)';
    } catch (e) {
      /* ignore */
    }
    b2.drawImage(this.bloom, 0, 0, this.bloom2.width, this.bloom2.height);
    try {
      b2.filter = 'none';
    } catch (e) {
      /* ignore */
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16;
    ctx.drawImage(this.bloom2, 0, 0, W, H);
    ctx.globalAlpha = 0.07;
    ctx.drawImage(this.bloom, 0, 0, W, H);
    ctx.restore();

    // ---- vignette
    if (!this.vignette) {
      const g = ctx.createRadialGradient(W / 2, H * 0.48, H * 0.25, W / 2, H * 0.5, H * 0.95);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.65, 'rgba(0,0,0,0.18)');
      g.addColorStop(1, 'rgba(0,0,0,0.62)');
      this.vignette = g;
    }
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = this.vignette;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // ---- grain (two layers, animated)
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = 0.055;
    const tile = this.grain[Math.floor(this.time * 24) % this.grain.length];
    const ox = Math.floor((this.time * 977) % 256);
    const oy = Math.floor((this.time * 613) % 256);
    for (let x = -ox; x < W; x += 256) for (let y = -oy; y < H; y += 256) ctx.drawImage(tile, x, y);
    ctx.globalAlpha = 0.03;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.restore();

    // ---- the lens itself: halation in the highlights, lateral colour fringing at the
    // edge of the frame, and a meter that never sits perfectly still
    const pose = this.pose || { exposure: 0 };
    lensArtifacts(ctx, this.canvas, this.bloom, W, H, this.time, {
      ca: shot.ca == null ? 1 : shot.ca,
      exposure: pose.exposure,
    });

    // ---- anamorphic streak from the brightest practical in frame
    if (shot.lights && shot.lights.length && shot.anamorphic !== false) {
      const k = H / 1080;
      const src = shot.lights
        .filter((L) => (L.streak == null ? (L.alpha || 0.5) >= 0.4 : L.streak))
        .map((L) => {
          const p = this.toScreen(this.cam || {}, L.x, L.y);
          const pulse = L.pulse ? 0.8 + 0.2 * Math.sin(this.time * TAU * L.pulse + (L.phase || 0)) : 1;
          return {
            x: p.x + (pose.dx || 0) * k,
            y: p.y + (pose.dy || 0) * k,
            color: L.streakColor || 'rgba(200,225,255,0.55)',
            intensity: Math.min(1, (L.alpha || 0.5) * 1.4 * pulse),
          };
        });
      anamorphic(ctx, W, H, src, 1);
    }

    // ---- flash
    if (shot.flash) {
      const a = num(shot.flash, u);
      if (a > 0.001) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = rgba('#ffffff', a);
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }
    return;
  }

  /* -------------------------------------------------------------- titles */

  tracked(ctx, text, cx, cy, size, spacing, style = {}) {
    const weight = style.weight || '400';
    const family = style.family || 'Georgia, "Times New Roman", serif';
    ctx.font = `${weight} ${size}px ${family}`;
    const chars = [...text];
    let total = 0;
    for (const ch of chars) total += ctx.measureText(ch).width + spacing;
    total -= spacing;
    let x = cx - total / 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (const ch of chars) {
      ctx.fillText(ch, x, cy);
      x += ctx.measureText(ch).width + spacing;
    }
    return total;
  }

  /* Width of a tracked string, without drawing it. */
  measureTracked(ctx, text, size, spacing, style = {}) {
    ctx.font = `${style.weight || '400'} ${size}px ${style.family || 'Georgia, "Times New Roman", serif'}`;
    const chars = [...text];
    let total = 0;
    for (const ch of chars) total += ctx.measureText(ch).width + spacing;
    return total - spacing;
  }

  /* Soft dark halo behind card text so it survives bright plates. */
  cardScrim(ctx, cx, cy, w, h, alpha) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(6,8,12,${alpha})`);
    g.addColorStop(0.55, `rgba(6,8,12,${alpha * 0.72})`);
    g.addColorStop(1, 'rgba(6,8,12,0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(w, h);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  cards(ctx, shot, local, u) {
    const cards = shot.cards;
    if (!cards) return;
    const W = this.W;
    const H = this.H;
    ctx.save();
    for (const c of cards) {
      if (local < c.t0 || local > c.t1) continue;
      const inP = clamp((local - c.t0) / (c.style === 'title' ? 1.6 : 1.1));
      const outP = clamp((c.t1 - local) / 0.9);
      const a = Math.min(inP, outP);
      if (a <= 0.001) continue;
      const ease = easeInOut(a);
      const cy = c.style === 'subtitle' ? H * 0.585 : H * 0.5;
      const family = c.style === 'title' ? undefined : 'Helvetica Neue, Arial, sans-serif';
      const size = c.style === 'title' ? H * 0.082 : c.style === 'subtitle' ? H * 0.019 : H * 0.016;
      const spacing = c.style === 'title' ? H * 0.026 : c.style === 'subtitle' ? H * 0.016 : H * 0.013;
      const text = c.style === 'subtitle' ? c.text.toUpperCase() : c.text;
      const tw = this.measureTracked(ctx, text, size, spacing, { family });

      // legibility: soft dark halo first, sized to the line
      ctx.globalAlpha = 1;
      this.cardScrim(
        ctx, W / 2, cy,
        Math.max(tw * 0.62, H * 0.14), Math.max(size * 2.4, H * 0.045),
        (c.style === 'title' ? 0.46 : c.style === 'credit' ? 0.56 : 0.34) * ease,
      );

      ctx.globalAlpha = ease;
      ctx.shadowColor = 'rgba(4,6,10,0.72)';
      ctx.shadowBlur = size * 1.0;
      ctx.shadowOffsetY = size * 0.02;
      ctx.fillStyle = c.style === 'subtitle' ? 'rgba(255,248,232,0.86)' : 'rgba(255,250,238,0.97)';
      this.tracked(ctx, text, W / 2, cy, size, spacing, { weight: c.style === 'title' ? '400' : '500', family });

      // faint warm bloom pass so the light source still feels like it touches the type
      ctx.shadowColor = 'rgba(255,206,150,0.4)';
      ctx.shadowBlur = size * 1.5;
      ctx.globalAlpha = ease * 0.5;
      this.tracked(ctx, text, W / 2, cy, size, spacing, { weight: c.style === 'title' ? '400' : '500', family });
      ctx.shadowOffsetY = 0;
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  /* --------------------------------------------------------------- frame */

  render(time) {
    this.time = clamp(time, 0, this.tl.duration);
    const { shot, local, u, index } = shotAt(this.tl.shots, this.time);
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;

    const tr = shot.transIn || { type: 'dissolve', dur: 0.6 };
    const prev = index > 0 ? this.tl.shots[index - 1] : null;
    const inTrans = prev && local < tr.dur;

    if (inTrans && tr.type !== 'fade') {
      const pa = this.bufA.getContext('2d');
      this.renderShot(pa, prev, prev.dur, 1);
      ctx.globalAlpha = 1;
      ctx.drawImage(this.bufA, 0, 0);

      const pb = this.bufB.getContext('2d');
      this.renderShot(pb, shot, local, u);
      const k = tr.type === 'flash' ? Math.min(1, clamp(local / (tr.dur * 0.5))) : easeInOut(clamp(local / tr.dur));
      ctx.globalAlpha = k;
      ctx.drawImage(this.bufB, 0, 0);
      ctx.globalAlpha = 1;

      if (tr.type === 'flash') {
        const fa = clamp(1 - local / (tr.dur * 1.4)) * 0.75;
        if (fa > 0.001) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = rgba('#dfefff', fa);
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
        }
      }
    } else {
      const pa = this.bufA.getContext('2d');
      this.renderShot(pa, shot, local, u);
      ctx.globalAlpha = 1;
      ctx.drawImage(this.bufA, 0, 0);
    }

    // opening / closing fades
    if (index === 0 && tr.dur) {
      const a = 1 - clamp(local / tr.dur);
      if (a > 0.001) {
        ctx.fillStyle = rgba('#000000', a);
        ctx.fillRect(0, 0, W, H);
      }
    }
    if (shot.fadeOut) {
      const a = clamp((local - (shot.dur - shot.fadeOut)) / shot.fadeOut);
      if (a > 0.001) {
        ctx.fillStyle = rgba('#000000', Math.pow(a, 1.4));
        ctx.fillRect(0, 0, W, H);
      }
    }
    if (index === this.tl.shots.length - 1) {
      const end = this.tl.duration - this.time;
      if (end < 0.05) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, W, H);
      }
    }

    this.post(ctx, shot, local, u);
    this.cards(ctx, shot, local, u);
    return { shot, local, u, index };
  }
}

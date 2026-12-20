# MY KIT NOTES — the parts you keep

Everything here is free-track: `@napi-rs/canvas` for drawing, `@ffmpeg-installer` for
encoding, `web-audio-engine` for the score. No API key, no paid service, no GPU.

```
projects/the-boy-who-sold-winter/
  film/core.js      easing, kf(), rng(), snoise1(), rgba(), makePaperTile()
  film/ink.js       INK, OUTER, INNER, PAL, sunify(), solid(), ink(), detail(), paper()
  film/figures.js   drawStick({x,y,h,s,facing,pose,phase,clock})
  film/props.js     ground, facade, aWindow, bottle, block, cart, bed
  film/shots.js     street(), ward(), handAt(), armIK(), fill(), cap(), snow(), SHOTS
  film/director.js  the camera: one frame of film from one time
  film/audio.js     the score, scheduled against film time
  tools/render.mjs  stills or the whole film
  tools/render_score.mjs  score.wav
```

## The contract, function by function

| function | what it needs | what it gives you |
|---|---|---|
| `ink(ctx, build, w, colour)` | a path builder | a clean stroked line, `OUTER` 5 px outer / `INNER` 1.8 px detail at 1920 |
| `detail(ctx, build, w, colour)` | same | a soft inner line for folds, cracks, seams |
| `sunify(ctx, build, x0, x1, {fill, warm, cool, sun, shade, strength})` | a path, and **the x range of the shape in pixels** | ONE light from the left: warm on the left edge, shade on the right. Never call it twice on one shape |
| `solid(...)` | path + range | `sunify` + `ink` in one call |
| `drawStick(ctx, {x, y, h, s, facing, pose, phase, clock})` | feet position in metres, height in metres, px per metre | a person in profile; `pose` is one of `stand walk run push carry kneel sit reach point lie`; `phase` 0..1 is the walk cycle |
| `ground(ctx, s, W, H, G, {night})` | ground line in **metres** | snow field with the seam solved in world units |
| `facade(ctx, s, W, {y, night, lit})` | ground y in metres | wall + doors every 2.4 m, returns door x positions |
| `aWindow(ctx, x, y, s, {w, h, lit})` | x, y = **bottom-left** in metres | a six-pane window |
| `bottle(ctx, x, y, s, {frozen})` | x, y = base, in metres | 0.26 m bottle; `frozen` gives the plug and the crack |
| `block(ctx, x, y, s, {w, h})` | x, y = **bottom centre** | a block of frozen milk |
| `cart(ctx, x, y, s, {fill})` | x, y = ground under the front of the bed | 1.1 m handcart, 0.4 m wheels, shafts to 0.85 m |
| `bed(ctx, x, y, s)` | x, y = ground at the head | 1.9 m ward bed, mattress top 0.55 m |
| `cap(ctx, x, y, s, w)` | x, y = where the purse sits | leather purse with coins (shot 6) |
| `handAt(ctx, x, y, s, ang, open)` | wrist in metres, angle, openness | a hand: palm, thumb, three fingers |
| `armIK(ctx, sx, sy, wx, wy, s, l1, l2, flip)` | shoulder and wrist in metres | a solved two-bone arm, elbow placed for you |

## The camera (director.js)

```
s        pixels per metre at 1920 wide — this IS the lens. 190 = wide street,
         250 = medium, 520 = a boy and his cart, 1400 = an insert, 2400 = a face.
         [[0, a], [1, b]] = a push-in or pull-back over the shot.
focus    world x the lens points at, in metres. [[0,a],[1,b]] pans.
ground   the ground line as a fraction of frame height (0.87–0.96 here).
anchor   for close-ups: [x, metres above ground, screen x 0..1, screen y 0..1]
         puts that world point exactly there. Without it a long lens throws the
         subject out of the top of the frame.
anchorX  a keyframed anchor x, [[0, a], [1, b]]; anchorY and anchorScreen give the
         other two numbers when x is keyframed.
```

The camera also breathes: `drift()` adds ±1.3 px of tripod noise and 0.0009 rad of roll,
so no two frames are identical. `freezedetect` on the delivered film: 0 runs.

## Traps that cost time (do not repeat them)

1. **Resolution dependence.** Anything that loops `W / s` changes the set dressing when
   `--scale` changes. Lay the world out from a fixed 1920-wide frame: `resK = W / 1920`
   and multiply every `s` by it. All of `shots.js` obeys this.
2. **A `kf()` pair is a list of pairs.** `kf([[0, 7.72], [1, 7.86]], u)` is a keyframe;
   `kf([0, 7.72], u)` is not, and silently returns 0 — which moved a whole close-up to
   x = 0 and hid five blocks off the right edge of the frame.
3. **`sunify`'s `fill` must be a hex colour.** `rgba(fill, 0)` inside the gradient cannot
   parse `'rgba(…)'`, and the failure is `rgba(NaN,186,NaN,0)` — a stack trace that points
   at the gradient, not at you.
4. **Zooming by `s` alone** while translating by `G * s` at a fixed `H / 2` pushes the
   horizon off frame. Anchor the camera on the ground line, or use `anchor`.
5. **A handcart bed is shallow.** 0.2 m deep, 0.4 m wheels, bed top at 0.4 m. A 0.45 m bed
   reads as a dumpster, and blocks stacked above the board float.
6. **Pale ice on a pale wall is invisible.** Put a colour behind it (a blanket) and give
   the block a shaded bottom edge; then the block reads as a block.
7. **Night grade + black lines = silhouette.** If a character stands on a dark door at
   night, put a warm light behind them or they read as a shadow.
8. **`node --check` passing means nothing.** Always render a still and look at it before
   saying a shot works.

## Honest status of this kit

Working: renderer, camera, 12 shots, props, figures, score, narration mix, QC.
Weak: faces have no mouth or eyebrows; the ward's other patients do not move; nobody's
hands touch an object exactly (the contact is approximated by a drawn overlap); the sale
never shows a coin changing hands in close-up.
Next, if you continue: a proper head rig (brow, lid, mouth, jaw), a hand that can grip
(thumb opposed), and a `castShadow` pass under every foot.

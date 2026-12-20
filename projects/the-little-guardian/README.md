# THE LITTLE GUARDIAN

A 3:09 animated short film — rendered live in the browser, in real time, from code.

**Open the player:** `index.html` (served from this folder) → press **Play with sound**.

```bash
# from the repository root
python3 -m http.server 4173 --bind 0.0.0.0 --directory projects/the-little-guardian
# then open http://localhost:4173
```

---

## Watch it as a video file

The player is the film, but you can also produce a plain MP4 — no browser, no screen
recording. Every frame is drawn headlessly with `@napi-rs/canvas` and piped into ffmpeg,
and the score is rendered offline through an `OfflineAudioContext`:

```bash
cd projects/the-little-guardian
npm i @napi-rs/canvas @ffmpeg-installer/ffmpeg web-audio-engine

node tools/render_score.mjs                                   # -> score.wav (48 kHz stereo)
node tools/render_film.mjs --audio score.wav --crf 18          # -> the-little-guardian.mp4
```

That produces **1920×1080, 30 fps, H.264 + AAC, 3 min 09 s**, with the score mixed in and
lip-synced by construction — picture and sound come from the same timeline.

Roughly 13 minutes for a full 1080p render on one core, about 6 at 720p
(`--scale 0.6667`). Use `--from 88 --secs 6` to re-render a single shot while fixing it.
The delivery copy in the Drive folder (`THE-LITTLE-GUARDIAN_final.mp4`, 85.6 MB) was
encoded from a crf 16 master at 3.4 Mbps two-pass so it stays inside a 100 MB upload
limit. `python3 tools/qc.py <file> --reference <master> --lufs -16` re-checks it.

---

## What this is

A complete, wordless, six-scene short film about a boy who finds a small injured
magical creature in an enchanted forest, nurses it back to trust, is chased into a cave
by a storm, and watches the creature wake a sleeping world.

Every frame comes from `film/director.js` — a deterministic renderer that composes, at
30 fps and 1920×1080:

| Layer | What's actually happening |
| --- | --- |
| **Backgrounds** | 11 painted plates, moved by a virtual camera (push-in, track, pull-back, orbit-ish drift, handheld shake) with cached defocus for close-ups |
| **Characters** | A rigged boy (FK walk/run cycles, authored kneel/reach/crouch poses, backlit silhouette with rim light and soft edges) and a procedurally drawn creature (fur, ears, tail, blinking, glowing core) |
| **Performance** | 28 shots with keyframed blocking; the creature can be *attached* to the boy's shoulder or arms so it rides with him through a walk cycle |
| **VFX** | 8 deterministic particle systems (motes, fireflies, sparks, leaves, petals, rain, embers, rain), god-haze, shockwaves, rune rings, bloom waves, animated grades |
| **Post** | Bloom, teal/orange grade per scene, vignette, animated film grain, flashes, title cards |
| **Sound** | An original score and full sound design synthesised in Web Audio: pads, harp plucks, bells, timpani, choir, wind, rain, water, footsteps, thunder, creature vocalisations — 159 cues locked to the picture |

The film can be scrubbed in either direction and re-rendered frame-exactly, because
every element is a pure function of time. That is also what makes the **⏺ Export**
button possible: it records the real-time playback (canvas + audio) to
`the-little-guardian.webm`.

## Playing it

| Control | |
| --- | --- |
| **Space** | play / pause |
| **← →** | seek ±2 s |
| **F** | fullscreen |
| **M** | mute |
| **H** | hide the interface |
| **⏺ Export** | record the whole film to a `.webm` file (real time, ≈3:09) |
| **1080p / 810p / 594p** | render resolution — drop a step if motion stutters |

The film also downgrades itself to 810p automatically if frames start costing more than
~26 ms.

## Honest framing

This is a **fully animated previsualisation** — the kind of cut a director signs off
before a shot goes to final rendering. The environments are painted plates; the
characters are animated silhouettes rather than rendered 3-D meshes; the score is
synthesised rather than recorded.

It is *not* a photoreal 3-D CG render, and nothing here pretends to be. What it does
have is real motion — characters rigged and keyframed, a living world: canopy sway,
water ripple and cloud drift driven by `film/sim.js` — and, since the camera pass, a
photographic surface: an operator, a lens and a sensor in `film/camera.js`. The boy is
lit rather than silhouetted, so he reads as a person at every scale instead of a black
cut-out. Plus real timing, real sound sync and a finished edit that passes a quality gate. `GENERATION_GUIDE.md`
takes this exact edit and turns each shot into a generation-ready brief for a true 3-D
pipeline — including this repository's own Agnes Video Generator.

## Layout

```
projects/the-little-guardian/
├── index.html               player shell + interface
├── film/
│   ├── app.js               transport, quality, recording, clock
│   ├── director.js          shot → pixels (camera, cast, VFX, post, titles)
│   ├── shots.js             the edit: 29 shots, keyframed blocking, camera bodies, sound cues
│   ├── characters.js        boy rig (lit + silhouette), close-up portrait, the creature
│   ├── camera.js            operator drift, gate weave, aberration, halation, anamorphic
│   ├── particles.js         particle fields, shockwaves, rune rings, haze
│   ├── plates.js            plate loading, camera-fitted drawing, defocus, grades
│   ├── audio.js             score + sound design (Web Audio)
│   └── core.js              easing, deterministic noise, colour, canvas helpers
├── assets/plates/           11 background plates
├── assets/refs/             the three concept frames the film was built from
├── tools/smoke.mjs          renders every frame against a mocked canvas
├── tools/audio-smoke.mjs    drives the score through the film, catches WebAudio misuse
├── tools/story_lint.mjs     narrative + camera-grammar rules, fails the build
├── tools/qc.py              post-export quality gate (black/freeze/motion/loudness/coverage)
├── tools/render_film.mjs    headless frame → MP4 renderer with loudness mastering
├── tools/render_score.mjs   offline score renderer → WAV
├── tools/model_sheets.mjs   character sheets + proportion invariants
├── tools/submit_film.py     submits the shot package to this repo's generator
├── tools/build_generation_package.mjs   rebuilds shots.generation.json from the edit
├── assets/model-sheets/     the two identity anchors (boy, creature)
├── PRODUCTION_BIBLE.md      story, characters, visual language, full shot list
├── GENERATION_GUIDE.md      how to render the real 3-D version
└── shots.generation.json    machine-readable generation package
```

## Verification

```bash
cd projects/the-little-guardian

# before rendering: does every frame draw, and does the cut behave like a story?
node --experimental-default-type=module tools/smoke.mjs         # all 5,691 frames
node --experimental-default-type=module tools/audio-smoke.mjs   # every cue
node --experimental-default-type=module tools/story_lint.mjs    # hook, pacing, camera grammar
node --experimental-default-type=module tools/model_sheets.mjs --check   # identity invariants

# after rendering: is the file actually good?
python3 tools/qc.py out/film.mp4 --reference out/master.mp4
```

The smoke tests catch runtime errors, non-finite geometry and invalid Web Audio ramps
across the whole timeline — the two classes of bug that would otherwise only appear once
a scene was reached during playback.

## Credits

Direction, animation system, score and sound design: built for this repository.
Background plates: generated for this production. The three concept frames in
`assets/refs/` are the user's original references and remain the source of the film's
look.

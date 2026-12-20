# Rendering the real 3-D version

The film in `index.html` is a finished edit: 28 shots, exact timings, sound locked to
picture. This document turns that edit into a production package so the same film can be
rendered for real — either in a 3-D DCC or through this repository's own Agnes Video
Generator.

Three files do the work:

| File | What it is |
| --- | --- |
| `shots.generation.json` | The machine-readable package: one brief per shot, with prompt, camera, plate, duration and continuity note |
| `tools/build_generation_package.mjs` | Rebuilds the package from the edit, so it can never drift from `film/shots.js` |
| `tools/submit_film.py` | Submits every shot to a running generator, polls, and writes the ffmpeg concat list |

---

## 1. Why the edit is the right starting point

A generated shot is only as good as the decision behind it: where the camera is, how long
the beat lasts, what the sound does. Those decisions are already made and timed here. So
the pipeline never guesses — it receives, per shot:

- **the action**, written as animation direction (what moves, in what order, at what speed)
- **the cast**, with the character bible text appended verbatim, every time
- **the camera**, as a physical move ("rising crane", "handheld track", "locked two-shot")
- **a first frame**, the matching painted plate — which fixes composition, palette and
  light direction before the model renders a pixel
- **the exact duration** from the edit

That is the whole consistency strategy: fixed text for the characters, fixed images for
the world, fixed lengths for the cut.

## 2. Rebuild the package

```bash
cd projects/the-little-guardian
node --experimental-default-type=module tools/build_generation_package.mjs
```

Output: `shots.generation.json`, `189.5 s`, 28 shots, `16:9`. Each entry looks like:

```json
{
  "id": "s1-hand",
  "scene": 1,
  "duration": 8,
  "mode": "i2v",
  "first_frame": "assets/plates/p02-forest-floor-detail.jpg",
  "prompt": "The boy kneels to the creature\u2019s height and slowly offers an open hand … The boy: 13 years old, messy brown hair … The creature: fist-sized … Locked two-shot at ground level … Premium cinematic 3D animation …",
  "camera": "Locked two-shot at ground level, very shallow depth of field, warm backlight.",
  "continuity": "Scene 1 · The Offered Hand. Keep the boy and creature identical to their character plates."
}
```

## 3. Render through this repository's generator

```bash
# repository root
./start.sh                      # serves the UI on http://localhost:8765

# the shot package
cd projects/the-little-guardian
python3 tools/submit_film.py --dry-run          # inspect what would be sent
python3 tools/submit_film.py --scene 1          # render scene 1
python3 tools/submit_film.py --scene 2 --scene 3
python3 tools/submit_film.py                    # everything, one shot at a time
```

The submitter posts multipart to `POST /api/tasks/simple`, with:

| form field | value |
| --- | --- |
| `prompt` | the shot brief |
| `mode` | `i2v` when the shot has a plate, `t2v` otherwise |
| `first_frame_image` | `assets/plates/…` |
| `duration` | the shot length, clamped to 4–12 s |
| `video_width` / `video_height` | `1280` × `720` (16:9) |
| `system_prompt` | the continuity note |

Individual shots can be sent by hand:

```bash
curl -X POST http://localhost:8765/api/tasks/simple \
  -F 'prompt=The boy kneels to the creature’s height and slowly offers an open hand …' \
  -F 'mode=i2v' -F 'duration=8' -F 'video_width=1280' -F 'video_height=720' \
  -F 'first_frame_image=@assets/plates/p02-forest-floor-detail.jpg' \
  -F 'system_prompt=The boy: 13, messy brown hair, green adventure jacket … The creature: warm-white glowing fur, blue eyes …'
```

Every task is polled until `completed`; the finished clips land in
`render_manifest.json`, and `concat.txt` is written for assembly:

```bash
ffmpeg -f concat -safe 0 -i concat.txt -c copy ../the-little-guardian-3d.mp4
```

## 4. Keeping the characters identical

Generated video drifts. These controls keep it planted, in order of strength:

1. **Character plates first.** Before rendering any shot with a character, generate two
   "model sheets" — a front/side/three-quarter turnaround of the boy and of the creature
   on a neutral background — and feed them as reference images on every single shot.
2. **Chain the action.** For a shot that continues the previous one (e.g. `s2-leap` →
   `s2-walk`), use the previous clip's **last frame** as this shot's first frame. The cut
   then joins two genuinely continuous performances.
3. **Fixed wardrobe words.** The briefs never paraphrase the costume ("green adventure
   jacket with hood", not "jacket" one shot and "coat" the next). Word choice is a
   conditioning signal; keep it byte-identical.
4. **One seed per scene.** Reuse the scene's seed across its shots so lighting and grain
   stay of a piece.
5. **Reject on sight.** If a clip's creature has the wrong eye colour, regenerate rather
   than grade it — colour matching hides it in one shot and breaks the film everywhere
   else.

## 5. Assembly and finishing

| Step | Why |
| --- | --- |
| Trim each clip to its exact edit length | generated clips drift from the requested duration |
| Upscale 1280×720 → 1920×1080 | delivery spec; the film's camera moves tolerate a 1.5× upscale well |
| Conform to 24 fps | the model's native cadence; retiming to 30 adds nothing |
| Grade to the scene keys in `PRODUCTION_BIBLE.md` §5 | keeps the six scenes in one palette family |
| Composite the creature's glow additively where it lights the boy | generated passes rarely carry practical light between characters |
| Drop in the score and sound design from `film/audio.js` | 159 cues already locked to these frame timings |
| Titles last | set `THE LITTLE GUARDIAN` in the record, not in a generator |

The sound is the part worth keeping wholesale: render it offline from the existing
`Score` (it is deterministic given the timeline), or re-record the same cue sheet with an
ensemble.

## 6. Shot-by-shot notes

Everything below is in `shots.generation.json`; this is the director's margin comment.

**Scene 1.** Hold the discovery. `s1-hand` is the longest non-musical shot in the film
(8 s) and its whole content is *waiting* — do not let a model hurry the paw into the
hand. Generate extra takes and pick the slowest.

**Scene 2.** Physical comedy lives in the hops: every jump needs a wind-up and a settle.
`s2-walk` is 9 s of two characters walking in profile — the hardest shot in the film to
keep stable, so generate it early and iterate while the pipeline is fresh.

**Scene 3.** Cut on motion, never on stillness; the storm should feel like it is pushing
the camera. Generate the rain as a separate pass and composite it — models that render
their own rain tend to freeze it.

**Scene 4.** The only sequence lit by its own subject. Ask for *darkness*: the prompt
should read as a black frame with a point of light, and the glow should arrive as a slow
ramp across the shot, not from frame one.

**Scene 5.** The bloom is a wave, not a switch: light climbs the trunk first, then flowers
open outward, then fireflies rise. Give each beat room — 8.5 s is enough for three.

**Scene 6.** `s6-farewell` is the emotional close: two seconds of held stillness before the
paw touches the hand, two after. `s6-ascent` and `s6-title` are the only shots with no
characters, which makes them the safest to generate and the easiest to over-do — keep the
camera slow and let the light carry them.

## 7. Where this repo helps beyond video

The same generator can produce stills for the model sheets, the character turnarounds and
the storyboard pass, because they are all image tasks under the same API. Render the
plates the film already uses as *style references* for those, and the whole package stays
in one visual family.

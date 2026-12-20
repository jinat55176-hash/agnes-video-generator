# THE LITTLE GUARDIAN — Production Bible

> Fantasy · Adventure · Emotional · 3 min 09 s · 16:9 · no dialogue

---

## 1. Logline

A boy exploring an old forest finds a small, injured magical creature. He earns its
trust, loses his way in a storm, and discovers that the creature is the last keeper of
the forest — one touch from it can wake a sleeping world.

## 2. Synopsis

**Scene 1 — The Discovery.** Golden hour. The camera falls through enormous trees and
finds a thirteen-year-old boy walking a path. A sound stops him. Behind the ferns, curled
in the hollow of a root, is a creature the size of a fist, glowing faintly and shaking.
He kneels, offers an open hand, and waits. The creature reaches back.

**Scene 2 — The Friendship.** It rides his shoulder, dives into his backpack, hops
stepping stones across a stream and bats at falling leaves. For a minute the film is
simply happy.

**Scene 3 — The Danger.** The sky turns. Wind bends the trees, rain erases the path, and
a fallen giant blocks the way. The creature's light dims with fear. The boy picks it up
and runs for a cave.

**Scene 4 — The Secret.** In the dark, the creature begins to glow. Its light finds a
carved seal on the cave wall. It touches the stone, and the cave floods with blue and
gold.

**Scene 5 — The Final Adventure.** The seal was a door. At the heart of the forest stands
an ancient tree; the creature runs to it, and the world answers — light climbs the trunk,
flowers open in waves, fireflies rise in their thousands.

**Scene 6 — Farewell.** The creature returns, presses a paw to the boy's hand, and runs
back into the light. The camera rises over the forest, and the film ends on the world it
saved.

## 3. Themes

- **Trust is offered, not taken.** The boy never grabs the creature. He waits with an
  open hand — the film's longest hold is on that wait.
- **Small things keep the world alive.** The creature is never powerful in scale, only in
  consequence.
- **The world does not need saving from outside.** Nothing is defeated; something is
  awakened.

## 4. Character bible

### The Boy — 13

| | |
| --- | --- |
| Build | Lean, slightly gangly, head a touch large for the body |
| Hair | Messy brown, uneven tufts, fringe broken into locks |
| Wardrobe | Green adventure jacket with a raised hood, dark trousers, small backpack, boots |
| Face | Wide-set brown eyes, soft jaw, quick expressions |
| Movement | Walks with a slight forward lean; runs with high knees and short strides |

**Performance rules.** He looks before he moves. He kneels to the creature's height, never
looms over it. His hands are always open when he is near it. He does not cry, and he does
not celebrate loudly — his biggest reaction is a held breath, then a smile.

### The Little Creature

| | |
| --- | --- |
| Size | ~25 cm; fist-sized body, big head |
| Surface | Warm white fur that emits its own light; the light *is* its mood |
| Eyes | Large, blue, wet highlights, slow blinks |
| Features | Two glowing ears, four tiny paws, a feathery plume tail |
| Voice | Two-note glissando chirps; higher when happy, lower when frightened |

**Performance rules.** Its glow is the emotional thermometer: 1.0 in safety, 0.3 in fear,
flickering when unsure. Its ears fold back when scared. It never moves in straight
lines — every hop has a wind-up and a settle.

## 5. Visual language

### Palette by scene

| Scene | Key | Shadow | Signature |
| --- | --- | --- | --- |
| 1 Discovery | amber, honey | deep teal | light shafts, pollen |
| 2 Friendship | gold, leaf green | cool moss | dappled path, falling leaves |
| 3 Danger | slate blue, iron | near-black | horizontal rain, whipping debris |
| 4 Secret | cyan, bone white | black-blue | sources of light inside frame |
| 5 Awakening | emerald, gold | soft violet | bloom waves, firefly storms |
| 6 Farewell | warm twilight | indigo | rising camera, stars |

### Lighting logic

The boy is **a lit character, not a silhouette**. He carries a costume — slate jacket,
brown trousers, the pack — and is painted with four passes in painter order: base colour
per material, a multiply shading ramp behind the light axis, a warm key ramp in front of
it, and a one-pixel rim sliver on the light contour. A ground bounce warms the lower legs,
the creature's glow spills onto his near side, and each shot's grade tints him so he sits
inside the light rather than on top of it. Exposure is per-grade: in contre-jour he is
darker than the ground he walks on, which is what stops him looking pasted on.

Silhouette mode still exists (`mode: 'sil'`) for a shot that genuinely wants one, but it
is no longer the default — the earlier cut used it everywhere and the boy read as a black
cut-out.

### On the shoulder of an operator

`film/camera.js` gives every shot a body and a lens. Three profiles: `tripod` (a locked
wide), `shoulder` (the default) and `handheld` (storms, runs). Each drifts at low
frequency, has a weight shift, reads a gate weave at 24 Hz, breathes its focal length by a
tenth of a percent, hunts exposure by a percent, and puts warm halation, lateral colour
fringing and an anamorphic streak on the brightest practical in frame. None of it is a
filter over the finished shot: the whole world is drawn through the transform, so the
plate, the cast and the particles all move together.

### Camera grammar

| Move | Used for |
| --- | --- |
| Falling push-in through the canopy | arrival in a new world |
| Lateral track with the walk cycle | companionship, travelling |
| Slow push into a face | decision, recognition |
| Handheld shake + frame bob | storm, running |
| Tilt up / pull back | scale — the tree, the cave |
| Rising crane | release, ending |

Depth of field is used as punctuation: every emotional close-up sits on a heavily
defocused plate; every wide is sharp.

### The rules of this cut

1. **No dialogue, no narration, no on-screen text except the two title cards.**
2. **Every shot must contain life** — a particle field, a sway, a blink, a breath.
3. **Cut on motion**, never on a static frame.
4. **The creature is always the brightest thing in frame** (except the seal's activation).
5. **Sound arrives before picture** in Scene 3: we hear the storm a beat before we see it.

## 6. Shot list

29 shots · 189.7 s · running times are exact and match `film/shots.js`.

| # | id | Scene | Shot | Time | len | Background | Cast | Camera | Sound |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `s0-hollow` | 1 | Something Alive | 0:00.0 | 2.8 | forest floor, heavy defocus | — (a light behind the ferns) | slow push, hand-held | wind, a shimmer, a single low tone |
| 2 | `s1-open` | 1 | The Enchanted Forest | 0:02.8 | 5.4 | forest wide (golden) | — | falling push-in through canopy | wind, birds, title card |
| 3 | `s1-walk` | 1 | The Boy | 0:08.2 | 7.5 | forest path | boy (walk) | lateral track | footsteps, leaves |
| 4 | `s1-listen` | 1 | A Sound | 0:15.7 | 5.0 | path, defocused | boy (close-up) | slow push | a distant chirp, then silence |
| 5 | `s1-bush` | 1 | Behind the Ferns | 0:20.7 | 4.5 | forest floor | — | push into the hollow | rustle, faint magic |
| 6 | `s1-reveal` | 1 | Discovery | 0:25.2 | 6.5 | forest floor | creature (frightened) | push + settle | two nervous chirps |
| 7 | `s1-hand` | 1 | The Offered Hand | 0:31.7 | 8.0 | forest floor, defocused | boy (kneel → reach) + creature | locked two-shot | cloth, a chirp, shimmer |
| 8 | `s1-eyes` | 1 | Trust | 0:39.7 | 5.5 | bokeh | creature (close-up) | micro push | soft vocalisation |
| 9 | `s2-leap` | 2 | Onto the Shoulder | 0:45.2 | 5.5 | path, defocused | boy (walk) + creature (leap) | medium, follows | leap, landing, a laugh |
| 10 | `s2-walk` | 2 | Two Travellers | 0:50.7 | 9.0 | forest path | boy + creature (shoulder → backpack) | long lateral track | footsteps, birds, chatter |
| 11 | `s2-stream` | 2 | The Stepping Stones | 0:59.7 | 7.0 | stream | creature (hops) + boy (bg) | low, slow drift | water, splashes |
| 12 | `s2-leaf` | 2 | Falling Leaves | 1:06.7 | 6.0 | forest wide, defocused | creature (plays) + boy (bg) | medium | leaves, giggles |
| 12 | `s2-twoShot` | 2 | Friends | 1:11.5 | 5.0 | bokeh | boy (close-up) + creature | locked | fireflies, soft chime |
| 14 | `s3-storm` | 3 | The Storm | 1:17.7 | 6.0 | storm sky over canopy | — | tilt up | distant thunder, rising wind |
| 15 | `s3-run` | 3 | Run | 1:23.7 | 6.0 | storm forest | boy (run) + creature (carried) | handheld track | rain, footsteps, thunder |
| 16 | `s3-blocked` | 3 | Blocked | 1:29.7 | 5.0 | fallen tree | boy (stops) + creature (dimming) | low angle, shake | wind, a frightened cry |
| 17 | `s3-cave` | 3 | The Cave | 1:34.7 | 7.5 | cave mouth | boy (run) + creature | tracking right | rain, lightning crack |
| 18 | `s4-dark` | 4 | The Secret | 1:42.2 | 6.5 | cave interior | boy (kneel) + creature (glows up) | slow push | drips, growing shimmer |
| 19 | `s4-symbol` | 4 | The Sign | 1:48.7 | 5.5 | carved wall | creature | push in | a low bell, stone |
| 20 | `s4-touch` | 4 | Awakening | 1:54.2 | 7.0 | carved wall | creature (touches) | pull back | touch, boom, choir, rings |
| 21 | `s4-awe` | 4 | Wonder | 2:01.2 | 6.5 | cave, defocused | boy (close-up) | locked | shimmer, held breath |
| 22 | `s5-reveal` | 5 | The Ancient Tree | 2:07.7 | 7.5 | ancient tree | boy + creature (small, foreground) | tilt up / pull back | birds, low choir |
| 23 | `s5-run` | 5 | Run to the Tree | 2:15.2 | 6.0 | ancient tree | creature (runs) + boy | low track | footsteps, calls |
| 24 | `s5-bloom` | 5 | The Forest Wakes | 2:21.2 | 8.5 | ancient tree | boy + creature (tiny) | slow pull back | bloom, fireflies, full choir |
| 25 | `s5-joy` | 5 | Joy | 2:29.7 | 6.5 | forest wide, defocused | boy (close-up) + creature | locked | laugh, chime |
| 26 | `s6-farewell` | 6 | Farewell | 2:36.2 | 9.0 | forest floor, defocused | boy (kneel) + creature | locked, slow drift | touch, soft vocalisation |
| 27 | `s6-runaway` | 6 | Into the Light | 2:45.2 | 6.5 | forest wide | creature runs off + boy | slow pull back | running paws, shimmer |
| 28 | `s6-ascent` | 6 | The Magical World | 2:51.7 | 10.0 | ancient tree | — | rising crane | choir, bloom, chime |
| 29 | `s6-title` | 6 | Title | 3:01.7 | 8.0 | twilight sky over forest | — | slow drift | final boom, chime, fade |

## 7. Sound

### Score

Original, modal, in D minor / F major, ~66 bpm, never louder than the picture.

| Scene | Mood | Texture |
| --- | --- | --- |
| 1 | *wonder* | sustained pads, harp arpeggios, single bell melody |
| 2 | *joy* | pizzicato plucks, off-beat shaker, soft kick |
| 3 | *danger* | low string pedal, timpani, dissonant minor second, storm bed |
| 4 | *mystery → awe* | glassy bells, choir entering from below, rising fifths |
| 5 | *triumph / climax* | full pad stack, timpani on the bar, choir + bells |
| 6 | *farewell / epilogue* | theme returns in the harp, thinning to a single sustained chord |

### Sound design

- **Beds** (continuous, cross-faded per shot): wind, rain, stream, distant birds, magical
  shimmer.
- **Cues** (159 of them, locked to frame): footsteps (walk and run variants), landings,
  cloth, rustle, splash, drip, thunder, wind gusts, whoosh, bird calls, creature voice,
  sparkle/shimmer/chime/rune/touch/boom, choir swell.
- **Sync points**: the storm is heard 1.2 s before the sky is revealed; the seal's boom
  lands exactly on the paw contact; the title card lands on a single low boom.

## 8. What changes in a full 3-D production

| This cut | Full production |
| --- | --- |
| Painted plates | Modelled forest sets, scanned quixel foliage, volumetric fog volumes |
| Silhouette rig | Rigged, skinned character with facial blendshapes and cloth sim |
| 2-D particle sprites | Niagara/Emitter GPU particles with collision |
| Procedural score | Recorded 40-piece ensemble, mixed to 5.1 |
| Real-time render | Path-traced at 24 fps, 4096 px, then graded in ACES |

`GENERATION_GUIDE.md` converts every shot above into a brief a generative 3-D pipeline —
including this repository's own Agnes Video Generator — can execute directly.

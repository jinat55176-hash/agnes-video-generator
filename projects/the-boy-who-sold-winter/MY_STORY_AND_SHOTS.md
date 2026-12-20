# THE BOY WHO SOLD WINTER — story and shots

**60.0 s · 1920×1080 · 30 fps · 1800 frames · 12 shots**
Every number here is in metres or in pixels-per-metre at a 1920-wide frame, because the
camera is described in metres, not in "bigger / smaller".

---

## 1. The story (approved before anything was built)

| # | Beat | Narration (the line that plays over it) |
|---|------|------------------------------------------|
| 1 | The coldest night in years | "It was the coldest night anyone in the street could remember." |
| 2 | A bottle of milk freezes on the step | — |
| 3 | Every house pours its milk out into the cold | "Every door poured its milk onto the step, and the milk froze where it stood." |
| 4 | Tom, twelve, with a handcart and nothing in it | "Tom was twelve. He had a cart, and nothing in it." |
| 5 | He breaks the frozen milk out and stacks it | "He stacked the frozen blocks in the cart, like bricks." |
| 6 | He sells the blocks as ice cream | "Then he sold them, one by one, as ice cream. And the street that had laughed at him queued in the cold." |
| 7 | "Everyone was wrong" — the coin cap untouched | "Everyone was wrong. Tom's coin cap stayed untouched." |
| 8 | The fever ward at the end of the street | "But the fever ward at the end of the street had no ice at all." |
| 9 | The fourth bed is his sister | "The fourth bed was his sister." |
| 10 | Every block goes to that bed | "He carried every block to that bed, and set them round her." |
| 11 | Her fever breaks before dawn | "Her fever broke before dawn." |
| 12 | Next night the whole street puts its milk out early | "And the next night, the whole street put its milk out early." |

**Honesty note.** This is an invented story, not a true one. It is not adapted from a named
source and I have no citation for it; it is written for this film. Do not present it as a
real event.

---

## 2. The shot table (this is the file `film/shots.js`, shot for shot)

`s` is pixels per metre at 1920 wide — that number *is* the distance to the subject.
A pair `[[u, s], …]` is a push-in or pull-back over the shot's own time `u` 0→1.
`ground` is where the ground line sits as a fraction of frame height.
`anchor` is for close-ups: it puts a world point (x metres, metres above the ground) at a
point in the frame, because a lens this long throws a ground-anchored subject out of frame.

| # | id | dur | s (px/m) | camera | ground | what happens |
|---|----|-----|----------|--------|--------|--------------|
| 1 | `s1-street` | 2.5 s | 190 | focus drifts 3.3 → 3.6 m | 0.93 | night street, snow, one lit window |
| 2 | `s1-crack` | 3.0 s | 1150 → 1320 | anchor: bottle at (1.35 m, 0.32 m) | 0.90 | the milk freezes solid in the bottle, it cracks |
| 3 | `s2-pour` | 5.5 s | 250 → 265 | focus 3.6 → 4.1 m | 0.93 | two neighbours tip bottles, milk runs, freezes into mounds |
| 4 | `s3-tom` | 7.0 s | 265 | focus 3.6 m | 0.93 | Tom walks in with the cart, stops, looks down the street |
| 5 | `s4-hands` | 7.0 s | 520 | anchor: his chest at (5.95 m, 0.9 m) | 0.94 | he lifts frozen plugs from the bottle and stacks them in the cart |
| 6 | `s5-sale` | 7.0 s | 235 → 250 | focus 4.6 → 4.9 m | 0.94 | three customers queue at the cart and hand over coins |
| 7 | `s6-cap` | 3.0 s | 1500 | anchor: purse at (5.06 m, 0.36 m) | 0.86 | a hand hovers over the coin purse and leaves without taking one |
| 8 | `s7-ward` | 5.0 s | 210 | focus 6.2 → 5.9 m | 0.90 | the fever ward: six beds, a nurse, Tom arriving with the cart |
| 9 | `s7-fourth` | 5.0 s | 400 | focus 7.15 → 7.0 m | 0.90 | the fourth bed, his sister under a grey blanket |
| 10 | `s8-blocks` | 6.0 s | 1400 | anchorX 7.72 → 7.86 m, 0.5 m up | 0.95 | five blocks melt on the bed rail, drips fall |
| 11 | `s9-breaks` | 4.0 s | 2330 → 2620 | anchor: her face at (7.28 m, 0.71 m) | 0.96 | her breath, then her eye opens |
| 12 | `s10-next` | 5.0 s | 200 | focus 2.9 → 3.2 m | 0.87 | night again: every door, a bottle on every step, neighbours in the light |

Sum: 2.5 + 3.0 + 5.5 + 7.0 + 7.0 + 7.0 + 3.0 + 5.0 + 5.0 + 6.0 + 4.0 + 5.0 = **60.0 s**.

---

## 3. The metre canon (every shot is built from these numbers)

| thing | size |
|-------|------|
| ground line | y = 0 |
| wall face | x = 0, doors every 2.4 m |
| door | 2.1 m tall × 0.9 m wide, first at x = 0.6 m |
| step | 0.18 m tall, 0.06 m proud of the wall |
| window | 0.9 × 1.2 m, 2.34 m up (floor to sill) |
| child (Tom) | 1.2 m |
| sister | 1.1 m (lying: head 0.23 m across) |
| adult (nurse, neighbours) | 1.55–1.75 m |
| milk bottle | 0.26 m tall, 0.075 m base, 0.028 m neck |
| frozen block | 0.13 × 0.085 m |
| handcart | bed 1.1 m, wheels 0.4 m across, shafts to 0.85 m |
| ward ceiling | 2.6 m |
| ward bed | 1.9 m long, mattress top 0.55 m, at 1.55 m pitch |

---

## 4. What is genuinely animated, and what is not

Animated (checked frame by frame, 30 fps, nothing frozen for longer than 1.2 s anywhere in
the film — `freezedetect` finds 0 runs):

* snow: two independent drifts, both parallaxed, 26 particles a frame
* the camera: every shot has a breathing tripod drift (`snoise1`, ±1.3 px) and a push-in or
  pan; no shot is a still
* the people: walk cycles with a bending knee in profile, arm IK (two-bone, solved), a
  hand with a thumb and three fingers, poses `stand / walk / run / push / carry / kneel /
  sit / reach / point / lie`
* the milk: pours as a ribbon from the tipped bottle mouth, lands, and freezes into a mound
  that grows; drips fall from the blocks on the rail and fade
* the sister: she breathes (the blanket and her head move 0.012 m twice a second), her blush
  drains, her eyelid opens over the shot
* the day/night grade, the fade in and the fade out

Not animated (honest list): the ice-cream sale has no money changing hands in close-up
(the coins are on the purse, not in a hand); the ward's other patients do not move; Tom's
face does not act — he has no eyebrows or mouth, only a dot eye; the sheets do not fold.

---

## 5. How it was built, and how to rebuild it

```
cd projects/the-boy-who-sold-winter
node --experimental-default-type=module tools/render.mjs --scale 1 --crf 17 --preset slow --out film-video.mp4
node tools/render_score.mjs                     # -> score.wav, 60.00 s, 48 kHz stereo
# narration: narration/n01..n10.mp3, placed at 0.4 / 5.7 / 11.4 / 18.4 / 25.2 / 32.0 /
#            37.0 / 40.6 / 45.6 / 52.3 s, mixed with the score, normalised to −16 LUFS
```

Checks that were run on the delivered file: duration 60.000 s, 1920×1080, 30 fps,
H.264 High + AAC 48 kHz stereo, −16.0 LUFS integrated, −4.6 dBTP, `freezedetect`
(−60 dB, 1.2 s) = 0 runs.

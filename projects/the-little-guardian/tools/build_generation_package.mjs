// tools/build_generation_package.mjs
//
// Merges the edit (film/shots.js) with authored 3-D generation briefs and writes
// shots.generation.json — the package you feed to a video model to render the film
// for real. Run from the project folder:
//
//   node --experimental-default-type=module tools/build_generation_package.mjs

import { writeFileSync } from 'node:fs';
import { FILM, buildTimeline } from '../film/shots.js';

const BOY = 'The boy: 13 years old, messy brown hair, green adventure jacket with hood, dark trousers, small backpack, expressive eyes.';
const CREATURE = 'The creature: fist-sized magical animal, warm-white self-luminous fur, large expressive blue eyes, two small glowing ears, fluffy feathery tail, tiny paws, drifting glowing particles.';
const STYLE =
  'Premium cinematic 3D animation, stylized realism, physically based lighting, volumetric atmosphere, filmic colour grade, shallow depth of field, 16:9, no text, no watermark, no dialogue.';

/** Per-shot generation briefs. `cast` decides which character blocks get appended. */
const BRIEFS = {
  's0-hollow': {
    cast: [],
    action:
      'A hidden light in the undergrowth: ferns and moss in soft focus, a warm glow pulsing behind them, sparks drifting up out of the leaves. Nothing is revealed — only that something alive is hiding there.',
    camera: 'Slow push in through the ferns, very shallow depth of field.',
    audio: 'Wind, a faint shimmer, one low tone.',
  },
  's1-open': {
    cast: [],
    action:
      'Aerial camera falls slowly through an enchanted old-growth forest at golden hour, passing between enormous mossy trunks, thick light shafts, drifting pollen, a distant waterfall lost in mist. Nothing but forest and light — the world before the story.',
    camera: 'Steadicam descent through the canopy, gentle downward drift, ending in a low gliding push forward.',
    audio: 'Forest ambience, distant birds, soft wind.',
  },
  's1-walk': {
    cast: ['boy'],
    action:
      'A boy walks alone along a sunlit forest path, ferns and blue flowers crowding the edges, leaves drifting down around him. He moves with an easy, curious rhythm, occasionally glancing up into the canopy.',
    camera: 'Low tracking shot moving with him, shallow depth of field, path receding behind.',
    audio: 'Footsteps on dry leaves, birds, wind.',
  },
  's1-listen': {
    cast: ['boy'],
    action:
      'Medium close-up of the boy stopping mid-step, head turning slightly, eyes searching off-screen. A faint strange sound has caught him: his brow lifts, he holds his breath, blinks.',
    camera: 'Locked-off close-up, very shallow focus, warm bokeh forest background.',
    audio: 'Everything drops away except one distant, unplaceable chirp.',
  },
  's1-bush': {
    cast: [],
    action:
      'A slow push into a hollow beneath a mossy root, ferns crowding the entrance. Beneath the leaves something gives off a faint warm glow; a few sparks drift up between the fronds.',
    camera: 'Slow dolly in, focus racking from foreground ferns to the hollow.',
    audio: 'Rustle of leaves, a faint magical shimmer.',
  },
  's1-reveal': {
    cast: ['creature'],
    action:
      'Inside the hollow, a tiny glowing creature lies curled among the leaves, frightened. It looks up nervously, ears folded back, its glow pulsing weakly. Magical particles lift off its fur.',
    camera: 'Slow push in to a medium close-up, shallow focus.',
    audio: 'Two small, nervous vocalisations, breath, forest hush.',
  },
  's1-hand': {
    cast: ['boy', 'creature'],
    action:
      'The boy kneels to the creature\u2019s height and slowly offers an open hand, palm up, holding still. The creature stares, then hesitantly reaches one tiny paw toward his fingers. Neither of them moves quickly.',
    camera: 'Locked two-shot at ground level, very shallow depth of field, warm backlight.',
    audio: 'Cloth, a soft questioning chirp, held silence.',
  },
  's1-eyes': {
    cast: ['creature'],
    action:
      'Extreme close-up of the creature\u2019s face filling the frame: huge blue eyes blinking slowly, ears lifting, its glow brightening as fear turns into curiosity. Sparks drift between camera and subject.',
    camera: 'Macro close-up, breathing focus, heavy bokeh.',
    audio: 'Soft vocalisation, delicate shimmer.',
  },
  's2-leap': {
    cast: ['boy', 'creature'],
    action:
      'The creature leaps from the ground onto the boy\u2019s shoulder in one springy arc; he half-turns, surprised, then smiles as it settles against his neck, proud of itself.',
    camera: 'Medium shot following the arc of the jump, then settling on the two of them.',
    audio: 'A springy hop, a landing, a small laugh.',
  },
  's2-walk': {
    cast: ['boy', 'creature'],
    action:
      'The boy walks on along the path with the creature riding his shoulder; it leans out to look at everything, then hops down into his backpack and pops its head back out. Leaves spiral down around them.',
    camera: 'Long lateral tracking shot, both characters in profile, forest sliding past.',
    audio: 'Footsteps, birds, a happy chirp.',
  },
  's2-stream': {
    cast: ['creature', 'boy'],
    action:
      'The creature hops from mossy stone to mossy stone across a clear forest stream, each landing a small triumph; the boy watches from the bank in the background, blurred.',
    camera: 'Low angle at water level, drifting slowly, water in the foreground.',
    audio: 'Stream, small splashes, delighted squeaks.',
  },
  's2-leaf': {
    cast: ['creature', 'boy'],
    action:
      'The creature bats at a falling leaf, misses, tumbles, tries again and finally catches it, holding it up like a prize. The boy laughs behind it.',
    camera: 'Medium close-up, shallow focus, leaves falling through the light.',
    audio: 'Leaves, a giggle, a triumphant chirp.',
  },
  's2-twoShot': {
    cast: ['boy', 'creature'],
    action:
      'Close two-shot: the boy\u2019s face smiling at the creature on his shoulder, the creature smiling back, fireflies drifting between them.',
    camera: 'Locked close-up, shallow focus, warm bokeh.',
    audio: 'Soft chime, fireflies, quiet breathing.',
  },
  's3-storm': {
    cast: [],
    action:
      'The sky above the forest turns: towering storm clouds roll in and swallow the last of the sunset, birds scatter, wind begins to tear at the canopy.',
    camera: 'Slow tilt up from the treetops into the clouds.',
    audio: 'Distant thunder, wind rising, birds fleeing.',
  },
  's3-run': {
    cast: ['boy', 'creature'],
    action:
      'The boy runs through the storm-battered forest clutching the creature against his chest; rain sheets sideways, leaves and debris fly past, trees bend.',
    camera: 'Handheld tracking shot running with him, frame shaking, rain streaking the lens.',
    audio: 'Rain, running footsteps, thunder.',
  },
  's3-blocked': {
    cast: ['boy', 'creature'],
    action:
      'A huge fallen tree blocks the path. The boy skids to a stop, breathing hard; in his arms the creature\u2019s glow dims with fear.',
    camera: 'Low angle, pushing in on the obstacle, handheld.',
    audio: 'Wind, rain, a frightened cry.',
  },
  's3-cave': {
    cast: ['boy', 'creature'],
    action:
      'The boy runs the last metres through the storm and ducks into a cave mouth in a rock face, rain whipping behind him; darkness swallows them.',
    camera: 'Tracking shot moving right with him into the cave.',
    audio: 'Rain, a lightning crack, footsteps into echo.',
  },
  's4-dark': {
    cast: ['boy', 'creature'],
    action:
      'Inside the dark cave the boy kneels and sets the creature down. It begins to glow — softly at first, then brighter — and thousands of tiny particles drift up and fill the cavern with light.',
    camera: 'Slow push in, dark surrounds, light expanding from the creature.',
    audio: 'Water drips, a rising shimmer.',
  },
  's4-symbol': {
    cast: ['creature'],
    action:
      'The creature\u2019s light reveals an ancient carved seal on the cave wall: interlocking rings, leaf runes and spirals. The creature stares at it, ears lifting.',
    camera: 'Slow push toward the carving, light grazing the stone.',
    audio: 'A low bell, stone, a whisper of magic.',
  },
  's4-touch': {
    cast: ['creature'],
    action:
      'The creature reaches up and presses its paw to the centre of the seal. Light floods out of the stone — blue and gold — racing along the carving, flinging rings of light across the cave.',
    camera: 'Push in on the touch, then pull back as the light expands.',
    audio: 'A touch, a deep boom, choir, ringing light.',
  },
  's4-awe': {
    cast: ['boy'],
    action:
      'Close-up of the boy\u2019s face lit from below by blue and gold light, eyes wide, mouth slightly open, wonder winning over fear.',
    camera: 'Locked close-up, light moving across his face.',
    audio: 'Shimmer, held breath.',
  },
  's5-reveal': {
    cast: ['boy', 'creature'],
    action:
      'The camera reveals a colossal ancient tree at the heart of the forest, its canopy glowing from within, roots forming an arch at its base. The boy and creature stand tiny in the foreground, looking up.',
    camera: 'Low-angle tilt up and slow pull back to show the scale.',
    audio: 'Birds returning, a low choir.',
  },
  's5-run': {
    cast: ['creature', 'boy'],
    action:
      'The creature jumps down and runs toward the ancient tree, faster and faster, while the boy follows at a walk, unable to keep up.',
    camera: 'Low tracking shot running with the creature.',
    audio: 'Paws on moss, footsteps, excited calls.',
  },
  's5-bloom': {
    cast: ['boy', 'creature'],
    action:
      'The tree wakes: light climbs the trunk, flowers bloom outward across the forest floor in waves, trees glow from within and thousands of fireflies rise into the air. The whole world comes alive.',
    camera: 'Slow pull back and up, everything moving, light everywhere.',
    audio: 'Bloom, fireflies, full choir and bells.',
  },
  's5-joy': {
    cast: ['boy', 'creature'],
    action:
      'Close-up of the boy laughing, warm light on his face, the glowing creature beside him, fireflies crossing the frame.',
    camera: 'Locked close-up, shallow focus, warm bloom.',
    audio: 'A laugh, a chime.',
  },
  's6-farewell': {
    cast: ['boy', 'creature'],
    action:
      'The boy kneels; the creature comes to him, hesitates, then gently presses its paw against his open hand. They look at each other. No one rushes.',
    camera: 'Locked two-shot at ground level, very shallow focus, warm bokeh.',
    audio: 'A soft touch, one quiet vocalisation, forest hush.',
  },
  's6-runaway': {
    cast: ['creature', 'boy'],
    action:
      'The creature turns and runs back into the glowing forest, growing smaller, its light blurring into the fireflies; the boy stands watching, hand still raised.',
    camera: 'Slow pull back as the creature recedes into light.',
    audio: 'Running paws fading, shimmer.',
  },
  's6-ascent': {
    cast: [],
    action:
      'The camera rises over the ancient tree as the forest glows beneath it, fireflies and petals lifting into the sky, the tree shrinking into a sea of light.',
    camera: 'Rising crane shot, continuous upward movement.',
    audio: 'Choir, bloom, a single chime.',
  },
  's6-title': {
    cast: [],
    action:
      'Wide twilight shot above the awakened forest: the last warm light on the horizon, violet clouds, fireflies rising past the lens. Title card territory — hold, then fade to black.',
    camera: 'Very slow drift, almost still.',
    audio: 'Final boom, chime, fade to silence.',
  },
};

const tl = buildTimeline(FILM);
const shots = tl.shots.map((s) => {
  const brief = BRIEFS[s.id];
  if (!brief) throw new Error(`missing brief for ${s.id}`);
  const castBlocks = brief.cast.map((c) => (c === 'boy' ? BOY : CREATURE)).join(' ');
  return {
    id: s.id,
    scene: s.scene,
    name: s.name,
    start: Math.round(s.start * 100) / 100,
    duration: s.dur,
    mode: brief.cast.length ? 'i2v' : 't2v',
    first_frame: s.plate ? `assets/plates/${plateFile(s.plate)}` : null,
    prompt: [brief.action, castBlocks, brief.camera, STYLE].filter(Boolean).join(' '),
    camera: brief.camera,
    audio_note: brief.audio,
    continuity: `Scene ${s.scene} · ${s.name}. Keep the boy and creature identical to their character plates.`,
  };
});

function plateFile(key) {
  const map = {
    forestWide: 'p01-forest-golden-wide.jpg',
    forestFloor: 'p02-forest-floor-detail.jpg',
    path: 'p03-forest-path.jpg',
    stream: 'p04-mossy-rocks-stream.jpg',
    stormSky: 'p05-storm-sky.jpg',
    stormForest: 'p06-storm-forest.jpg',
    fallenTree: 'p07-fallen-tree.jpg',
    caveMouth: 'p08-cave-mouth.jpg',
    cave: 'p09-cave-interior.jpg',
    symbol: 'p10-symbol-wall.jpg',
    ancientTree: 'p11-ancient-tree.png',
  };
  return map[key] || '';
}

const pkg = {
  film: 'The Little Guardian',
  version: 1,
  aspect_ratio: '16:9',
  resolution: '1280x720 (Agnes Video 2.5 Flash) — upscale to 1920x1080 for delivery',
  fps: 24,
  total_duration: Math.round(tl.duration * 100) / 100,
  character_plates: {
    boy: BOY,
    creature: CREATURE,
    note: 'Feed these as reference images on every shot that has a character; attach the previous shot\'s last frame as first_frame for continuous action.',
  },
  style: STYLE,
  shots,
};

writeFileSync(new URL('../shots.generation.json', import.meta.url), JSON.stringify(pkg, null, 2));
console.log(`wrote shots.generation.json — ${shots.length} shots, ${pkg.total_duration}s`);

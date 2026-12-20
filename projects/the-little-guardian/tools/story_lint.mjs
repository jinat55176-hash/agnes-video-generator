// tools/story_lint.mjs — the film's narrative and camera grammar, checked like code.
//
//   cd projects/the-little-guardian
//   node tools/story_lint.mjs
//
// Everything here is derived from the edit itself (film/shots.js), so it cannot drift
// out of sync with the film. It fails the build when the cut stops behaving like a story:
//
//   hook          something must pull the audience in within the first 5 seconds
//   pacing        no shot shorter than 1.5s, none longer than 11s
//   scenes        all six scenes present, each carrying at least one character beat
//   mood         each scene must change emotional register at least once
//   camera        no move type repeated more than 3 times running; no two fades in a row
//   continuity    every shot must connect to the next (no orphaned plate or cast)

import { FILM, buildTimeline, SCENES } from '../film/shots.js';

const tl = buildTimeline(FILM);
const shots = tl.shots;

const problems = [];
const notes = [];
const fail = (rule, msg) => problems.push({ rule, msg });
const note = (rule, msg) => notes.push({ rule, msg });

/* ------------------------------------------------------------- classification */

function moveOf(shot) {
  const a = shot.cam?.a || {};
  const b = shot.cam?.b || {};
  const dz = (b.zoom ?? 1) - (a.zoom ?? 1);
  const dx = (b.x ?? 0) - (a.x ?? 0);
  const dy = (b.y ?? 0) - (a.y ?? 0);
  const shake = shot.cam?.shake ? ' (handheld)' : '';
  if (Math.abs(dz) > 0.02 && Math.abs(dz) >= Math.abs(dx) * 2) return (dz > 0 ? 'push-in' : 'pull-back') + shake;
  if (Math.abs(dx) > 0.02 && Math.abs(dx) >= Math.abs(dy)) return 'track' + shake;
  if (Math.abs(dy) > 0.02) return (dy > 0 ? 'crane-down' : 'crane-up') + shake;
  return 'locked' + shake;
}

/* ------------------------------------------------------------------- 1. hook */

const HOOK_LIMIT = 5.0;
const firstHook = shots.find((s) => (s.cast || []).length || (s.lights || []).length || (s.cast || []).some((c) => c.attachTo));
if (!firstHook) {
  fail('hook', 'no shot in the film carries a character or a practical light');
} else if (firstHook.start > HOOK_LIMIT) {
  fail('hook', `nothing hooks the audience until ${firstHook.start.toFixed(2)}s (limit ${HOOK_LIMIT}s)`);
} else {
  note('hook', `first attractor "${firstHook.id}" at ${firstHook.start.toFixed(2)}s`);
}

/* ----------------------------------------------------------------- 2. pacing */

for (const s of shots) {
  if (s.dur < 1.5) fail('pacing', `${s.id} is ${s.dur}s — too short to read`);
  if (s.dur > 11) fail('pacing', `${s.id} is ${s.dur}s — the audience will feel the pause`);
}
const avg = tl.duration / shots.length;
note('pacing', `${shots.length} shots, average ${avg.toFixed(2)}s, longest ${Math.max(...shots.map((s) => s.dur)).toFixed(1)}s`);

/* ----------------------------------------------------------------- 3. scenes */

for (const sc of SCENES) {
  const set = shots.filter((s) => s.scene === sc.n);
  if (!set.length) {
    fail('scenes', `scene ${sc.n} has no shots`);
    continue;
  }
  const hasCast = set.some((s) => (s.cast || []).length);
  if (!hasCast) fail('scenes', `scene ${sc.n} has no character beat — nobody wants anything`);
  const moods = new Set(set.map((s) => s.mood || 'none'));
  if (moods.size < 2) fail('scenes', `scene ${sc.n} stays in one emotional register (${[...moods].join(', ')})`);
  note('scenes', `scene ${sc.n}: ${set.length} shots, ${moods.size} moods (${[...moods].join(', ')})`);
}

/* ----------------------------------------------------------------- 4. camera */

let run = 1;
for (let i = 1; i < shots.length; i++) {
  const prev = moveOf(shots[i - 1]).replace(' (handheld)', '');
  const cur = moveOf(shots[i]).replace(' (handheld)', '');
  run = cur === prev ? run + 1 : 1;
  if (run > 3) {
    fail('camera', `${shots[i - 2].id} → ${shots[i].id} repeat "${cur}" ${run} times running`);
    run = 1;
  }
}

let fades = 0;
for (const s of shots) {
  fades = s.transIn?.type === 'fade' ? fades + 1 : 0;
  if (fades > 1) {
    fail('camera', `${s.id} is the second fade-to-black in a row — transitions must vary`);
    fades = 0;
  }
}

/* ------------------------------------------------------------- 5. continuity */

for (let i = 0; i < shots.length; i++) {
  const s = shots[i];
  const next = shots[i + 1];
  if (!s.plate) fail('continuity', `${s.id} has no plate — the frame would be black`);
  if (next && s.grade && next.grade && s.grade === next.grade && s.mood === next.mood && s.plate === next.plate) {
    fail('continuity', `${s.id} and ${next.id} are the same plate, grade and mood — indistinguishable cuts`);
  }
  if (s.defocus && (s.cast || []).some((c) => c.who === 'face') && s.defocus > 26) {
    note('continuity', `${s.id} defocus ${s.defocus}px under a face — check the eyes still read`);
  }
}

/* ------------------------------------------------------------------- report */

const kinds = new Map();
for (const s of shots) kinds.set(moveOf(s), (kinds.get(moveOf(s)) || 0) + 1);

console.log(`\nSTORY LINT — ${shots.length} shots, ${tl.duration.toFixed(2)}s\n`);
for (const k of [...kinds.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(k[1]).padStart(3)}  ${k[0]}`);
}
console.log('');
for (const n of notes) console.log(`  ok    ${n.rule}: ${n.msg}`);
for (const p of problems) console.log(`  FAIL  ${p.rule}: ${p.msg}`);

if (problems.length) {
  console.log(`\n${problems.length} problem(s)\n`);
  process.exit(1);
}
console.log('\nall narrative and camera rules pass\n');

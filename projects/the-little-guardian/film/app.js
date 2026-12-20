// app.js — player chrome: film clock, transport, quality, recording.

import { Director } from './director.js';
import { FILM, buildTimeline, SCENES, shotAt } from './shots.js';
import { Score } from './audio.js';
import { timecode, clamp } from './core.js';

const tl = buildTimeline(FILM);
const canvas = document.getElementById('film');
const director = new Director(canvas, tl, { quality: 1 });
const score = new Score(tl);

const el = (id) => document.getElementById(id);
const poster = el('poster');
const hud = el('hud');
const loading = el('loading');
const loadBar = el('loadBar');
const loadLabel = el('loadLabel');
const playPause = el('playPause');
const timeLabel = el('timeLabel');
const tc = el('tc');
const fill = el('fill');
const knob = el('knob');
const scrub = el('scrub');
const sceneLabel = el('sceneLabel');
const toastEl = el('toast');

let time = 0;
let playing = false;
let started = false;
let needsRender = true;
let recording = false;
let recorder = null;
let chunks = [];
let lastTs = 0;
let frameTimes = [];
let autoQualityTried = false;
let toastTimer = 0;

/* ------------------------------------------------------------------ boot */

(async function boot() {
  el('subline').textContent = `Scene 1 – 6 · ${timecode(tl.duration)}`;
  try {
    await director.load((p, key) => {
      loadBar.style.width = `${Math.round(p * 100)}%`;
      if (key) loadLabel.textContent = 'Preparing the forest';
    });
  } catch (e) {
    loadLabel.textContent = 'Could not load the plates';
  }
  buildTicks();
  director.render(0);
  updateUI();
  loading.classList.add('done');
  requestAnimationFrame(loop);
})();

function buildTicks() {
  const ticks = el('ticks');
  const seen = new Set();
  for (const s of tl.shots) {
    if (seen.has(s.scene)) continue;
    seen.add(s.scene);
    const d = document.createElement('div');
    d.className = 'tick';
    d.style.left = `${(s.start / tl.duration) * 100}%`;
    ticks.appendChild(d);
  }
}

/* ----------------------------------------------------------------- clock */

function loop(ts) {
  const dt = lastTs ? Math.min(0.12, (ts - lastTs) / 1000) : 0;
  lastTs = ts;

  if (playing) {
    time += dt;
    if (time >= tl.duration) {
      time = tl.duration;
      pause();
      if (recording) stopRecording();
    }
    needsRender = true;
  }

  if (needsRender) {
    const t0 = performance.now();
    director.render(time);
    const cost = performance.now() - t0;
    if (playing && !recording && !autoQualityTried) {
      frameTimes.push(cost);
      if (frameTimes.length > 90) {
        const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
        frameTimes = [];
        if (avg > 26 && director.quality > 0.6) {
          autoQualityTried = true;
          el('quality').value = '0.75';
          director.resize(0.75);
          toast('Switched to 810p to keep motion smooth');
        }
      }
    }
    needsRender = false;
  }

  if (started) score.update(time);
  updateUI();
  requestAnimationFrame(loop);
}

function updateUI() {
  const p = tl.duration ? time / tl.duration : 0;
  fill.style.width = `${p * 100}%`;
  knob.style.left = `${p * 100}%`;
  const label = `${timecode(time)} / ${timecode(tl.duration)}`;
  timeLabel.textContent = label;
  tc.textContent = label;
  const { shot } = shotAt(tl.shots, time);
  const scene = SCENES.find((s) => s.n === shot.scene);
  const name = scene ? `Scene ${scene.n} · ${scene.title}` : '';
  if (sceneLabel.textContent !== name) sceneLabel.textContent = name;
  if (updatingScrub) updatingScrub = false;
}

/* ------------------------------------------------------------- transport */

async function play() {
  if (!started) {
    started = true;
    poster.classList.add('hidden');
    await score.init();
    score.start(time);
  } else {
    score.start(time);
  }
  if (time >= tl.duration - 0.05) time = 0;
  playing = true;
  lastTs = 0;
  playPause.textContent = '❚❚';
  showHud();
}

function pause() {
  playing = false;
  playPause.textContent = '▶';
  showHud();
}

function toggle() {
  if (playing) pause();
  else play();
}

function seek(t, silent) {
  time = clamp(t, 0, tl.duration);
  needsRender = true;
  if (started && !silent) score.update(time);
  updateUI();
}

let updatingScrub = false;
let dragging = false;

function seekFromEvent(ev) {
  const r = scrub.getBoundingClientRect();
  const x = clamp((ev.clientX - r.left) / r.width);
  seek(x * tl.duration);
}

scrub.addEventListener('pointerdown', (e) => {
  dragging = true;
  scrub.setPointerCapture(e.pointerId);
  seekFromEvent(e);
});
scrub.addEventListener('pointermove', (e) => {
  if (dragging) seekFromEvent(e);
});
scrub.addEventListener('pointerup', (e) => {
  dragging = false;
  try {
    scrub.releasePointerCapture(e.pointerId);
  } catch (err) {
    /* noop */
  }
});

playPause.addEventListener('click', toggle);
el('restart').addEventListener('click', () => {
  seek(0);
  if (!playing) play();
});
el('play').addEventListener('click', () => {
  seek(0);
  play();
});

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') {
    e.preventDefault();
    toggle();
  } else if (e.code === 'ArrowRight') {
    seek(time + 2);
  } else if (e.code === 'ArrowLeft') {
    seek(time - 2);
  } else if (e.code === 'KeyF') {
    toggleFull();
  } else if (e.code === 'KeyH') {
    hud.classList.toggle('idle');
  } else if (e.code === 'KeyM') {
    toggleSound();
  }
});

el('full').addEventListener('click', toggleFull);
function toggleFull() {
  const frame = el('frame');
  if (!document.fullscreenElement) {
    (frame.requestFullscreen || frame.webkitRequestFullscreen || (() => {})).call(frame);
  } else {
    document.exitFullscreen();
  }
}

/* ----------------------------------------------------------------- audio */

let soundOn = true;
el('vol').addEventListener('input', (e) => {
  score.setVolume(e.target.value / 100);
  if (e.target.value === '0') {
    soundOn = false;
    el('sound').textContent = '♪ OFF';
  } else {
    soundOn = true;
    el('sound').textContent = '♪ ON';
  }
});

function toggleSound() {
  if (!started) return;
  soundOn = !soundOn;
  score.toggleMute();
  el('sound').textContent = soundOn ? '♪ ON' : '♪ OFF';
}
el('sound').addEventListener('click', toggleSound);

/* --------------------------------------------------------------- quality */

el('quality').addEventListener('change', (e) => {
  const q = parseFloat(e.target.value) || 1;
  director.resize(q);
  needsRender = true;
});

/* ------------------------------------------------------------- recording */

el('export').addEventListener('click', () => {
  if (recording) {
    stopRecording();
    return;
  }
  startRecording();
});

async function startRecording() {
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
    toast('This browser cannot record — try Chrome or Edge');
    return;
  }
  if (!started) {
    started = true;
    poster.classList.add('hidden');
    await score.init();
  }
  await score.init();
  const stream = canvas.captureStream(30);
  try {
    score.recordDest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  } catch (e) {
    /* silent film if audio capture is blocked */
  }
  const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mime = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  try {
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 9_000_000 });
  } catch (e) {
    toast('Recording is not supported here');
    return;
  }
  chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size) chunks.push(e.data);
  };
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: 'video/webm' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'the-little-guardian.webm';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 20000);
    toast(`Saved the-little-guardian.webm (${(blob.size / 1e6).toFixed(1)} MB)`);
    recording = false;
    el('recBadge').classList.remove('on');
    el('export').textContent = '⏺ Export';
  };
  seek(0);
  await play();
  recorder.start(500);
  recording = true;
  el('recBadge').classList.add('on');
  el('export').textContent = '■ Stop';
  toast('Recording the film in real time — ' + timecode(tl.duration) + ' to go');
}

function stopRecording() {
  if (recorder && recording) {
    recorder.stop();
    pause();
  }
  recording = false;
  el('recBadge').classList.remove('on');
  el('export').textContent = '⏺ Export';
}

/* ------------------------------------------------------------------- hud */

let hudTimer = 0;
function showHud() {
  hud.classList.remove('idle');
  clearTimeout(hudTimer);
  hudTimer = setTimeout(() => {
    if (playing) hud.classList.add('idle');
  }, 2600);
}
document.addEventListener('pointermove', showHud);
document.addEventListener('pointerdown', showHud);

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 4200);
}

// expose for debugging / automation
window.littleGuardian = { director, score, seek, play, pause, timeline: tl, get time() { return time; } };

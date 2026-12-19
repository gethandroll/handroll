import { handroll } from '/_handroll/client.js';
import * as THREE from '/_handroll/lib/three@0.187.0/index.js';
import RAPIER from '/_handroll/lib/rapier3d@0.21.0/index.js';
import { createLoop } from '/_handroll/lib/loop@1.0.0/index.js';
import { drag, keys } from '/_handroll/lib/pointer@1.0.0/index.js';
import { LEVELS, createSim } from './sim.js';
import { createScene3D } from './scene3d.js';
import { createFlat } from './flat.js';

const $ = (s) => document.querySelector(s);
const coarse = matchMedia('(pointer: coarse)').matches;
const canvas = $('#game');
const menu = $('#menu'), hud = $('#hud'), won = $('#won'), paused = $('#paused'), loading = $('#loading');

// ---------- settings kept on this device ----------
function loadPrefs() {
  const base = { controls: coarse ? 'tilt' : 'drag', sound: true };
  try { return { ...base, ...JSON.parse(localStorage.getItem('sinkhole') || '{}') }; } catch { return base; }
}
const prefs = loadPrefs();
function savePrefs() { try { localStorage.setItem('sinkhole', JSON.stringify(prefs)); } catch { /* private browsing: lasts until the app closes */ } }

// ---------- sound ----------
let actx = null, roll = null;
function wakeAudio() {
  try {
    if (!actx) {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      // The rolling rumble: looped noise through a low filter, louder and brighter the faster the marble rolls.
      const buf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) { last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04; d[i] = last * 3.5; }
      const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
      const filter = actx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 300;
      const gain = actx.createGain(); gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(actx.destination);
      src.start();
      roll = { filter, gain };
    }
    if (actx.state !== 'running') actx.resume().catch(() => {});
  } catch { /* no audio here: the game plays silent */ }
}
function tone(f0, f1, dur, type, vol, delay = 0) {
  if (!prefs.sound || !actx) return;
  const t = actx.currentTime + delay;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(actx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function knock(power) {
  if (!prefs.sound || !actx) return;
  const t = actx.currentTime;
  const len = Math.floor(actx.sampleRate * 0.05);
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = actx.createBufferSource(); src.buffer = buf;
  const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + power * 900; f.Q.value = 2;
  const g = actx.createGain(); g.gain.value = 0.15 + power * 0.5;
  src.connect(f).connect(g).connect(actx.destination);
  src.start(t);
  tone(160 + power * 80, 90, 0.08, 'sine', 0.05 + power * 0.12);
}
const SOUND = {
  fall: () => { tone(420, 70, 0.45, 'sine', 0.18); tone(900, 200, 0.2, 'triangle', 0.05); },
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, 0.28, 'triangle', 0.12, i * 0.09)); },
};
function setRoll(s) {
  if (!roll) return;
  const on = prefs.sound && s && s.state === 'play' && s.rolling && game.mode === 'play';
  const v = on ? Math.min(0.5, s.speed * 0.09) : 0;
  const t = actx.currentTime;
  roll.gain.gain.setTargetAtTime(v, t, 0.05);
  roll.filter.frequency.setTargetAtTime(180 + s.speed * 140, t, 0.05);
}

// ---------- records: one `clear` per level won ----------
let clears = [];
let loaded = false;
async function loadClears() {
  try {
    const all = [];
    let cursor = null;
    for (let i = 0; i < 10; i++) {
      const res = await handroll.records.list({ kind: 'clear', cursor, limit: 100 });
      all.push(...res.records.map((r) => r.data));
      cursor = res.cursor;
      if (!cursor) break;
    }
    clears = all;
    loaded = true;
    renderMenu();
  } catch { /* offline on a first load: the menu shows no bests until the next change */ }
}
const bestOf = (lv) => clears.filter((c) => c.level === lv).reduce((m, c) => Math.min(m, c.ms), Infinity);
const cleared = (lv) => clears.some((c) => c.level === lv);
const unlocked = (lv) => lv === 0 || cleared(lv - 1);
function fmt(ms) {
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), t = Math.floor((ms % 1000) / 100);
  return `${m}:${String(s).padStart(2, '0')}.${t}`;
}

// ---------- the view ----------
let view = null;
let flat = false;
function bars() {
  const probe = getComputedStyle($('#safe'));
  const top = parseFloat(probe.paddingTop) || 0, bottom = parseFloat(probe.paddingBottom) || 0;
  return { top: top + 72, bottom: bottom + 34 };
}
function resize() {
  if (!view) return;
  const { top, bottom } = bars();
  view.resize(innerWidth, innerHeight, top, bottom);
}

// ---------- the game ----------
const game = { mode: 'loading', sim: null, level: 0, flash: 0 };

function loadLevel(i) {
  game.sim?.free();
  game.level = i;
  game.sim = createSim(RAPIER, THREE, i);
  view.setLevel(game.sim.level);
  $('#lvl').textContent = `${i + 1} · ${LEVELS[i].name}`;
  game.flash = 0;
}

async function startLevel(i) {
  wakeAudio();
  if (prefs.controls === 'tilt' && coarse) {
    const ok = await enableTilt();
    if (!ok) { prefs.controls = 'drag'; savePrefs(); renderMenu(); say('Tilt is not available, so drag to tilt the table.'); }
  }
  loadLevel(i);
  menu.hidden = true; won.hidden = true; paused.hidden = true; hud.hidden = false;
  $('#recenter').hidden = !(prefs.controls === 'tilt' && tiltOn);
  game.mode = 'play';
  recenter();
  clearInput();
}

function showMenu() {
  game.mode = 'menu';
  menu.hidden = false; won.hidden = true; paused.hidden = true; hud.hidden = true;
  clearInput();
  renderMenu();
}

function pause() {
  if (game.mode !== 'play') return;
  game.mode = 'paused';
  paused.hidden = false;
  clearInput();
}
function resume() {
  if (game.mode !== 'paused') return;
  wakeAudio();
  paused.hidden = true;
  game.mode = 'play';
  recenter();
}

function onWin() {
  const s = game.sim;
  const ms = s.ms(), falls = s.falls, lv = game.level;
  const prev = bestOf(lv);
  $('#won-title').textContent = lv === LEVELS.length - 1 ? 'All six cleared!' : 'Sunk it!';
  $('#won-time').textContent = fmt(ms);
  $('#won-best').hidden = !(ms < prev && prev !== Infinity);
  $('#won-detail').textContent = `${falls === 0 ? 'No falls' : falls === 1 ? '1 fall' : `${falls} falls`} · best ${fmt(Math.min(ms, prev))}`;
  $('#next').hidden = lv >= LEVELS.length - 1;
  $('#saved').textContent = '';
  clears.push({ level: lv, ms, falls });
  hud.hidden = true;
  won.hidden = false;
  game.mode = 'won';
  ($('#next').hidden ? $('#retry') : $('#next')).focus({ preventScroll: true });
  handroll.records.create('clear', { level: lv, ms, falls })
    .then((res) => { if (res?.queued) $('#saved').textContent = 'Saved on this phone, syncs when you are back online.'; })
    .catch((e) => { $('#saved').textContent = `Time not saved: ${e.message || e}`; });
}

// The rules step 120 times a second whatever the screen's rate; the drawing blends between the last two steps.
function step() {
  const s = game.sim;
  if (!s || (game.mode !== 'play' && game.mode !== 'won')) return;
  const [ix, iy] = game.mode === 'play' ? readInput() : [0, 0];
  s.step(ix, iy);
  for (const e of s.events) {
    if (e.type === 'knock') knock(e.power);
    else if (e.type === 'fall') SOUND.fall();
    else if (e.type === 'win') { SOUND.win(); game.flash = 1; }
  }
  s.events.length = 0;
  game.flash = Math.max(0, game.flash - 0.01);
  // The marble drops out of sight before the result shows.
  if (game.mode === 'play' && s.state === 'won' && s.stateT > 0.9) onWin();
}
let shown = { clock: '', falls: -1 };
function draw(alpha) {
  const s = game.sim;
  if (!s || !view) return;
  const clock = fmt(s.ms());
  if (clock !== shown.clock) $('#clock').textContent = shown.clock = clock;
  if (s.falls !== shown.falls) $('#falls').textContent = shown.falls = s.falls;
  setRoll(s);
  view.draw(s, alpha, performance.now() / 1000, game.flash);
}
// Hiding the page stops the loop and pauses a level; showing it again draws the pause screen.
const loop = createLoop(step, draw, { onHide: pause });
document.addEventListener('visibilitychange', () => { if (!document.hidden && view) loop.start(); });

// ---------- input ----------
const held = keys();
let pull = null; // the finger's drag from where it landed, {dx, dy}, while it is down in a level
let tiltOn = false, tiltRaw = null, tilt0 = { x: 0, y: 0 };
const stick = $('#stick'), knob = $('#knob');

function clearInput() { pull = null; stick.hidden = true; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PULL = 70; // pixels of drag for a full tilt

// One tilt from -1 to 1 each way: a finger on the screen wins over the keys, and the keys over the phone's tilt.
const anyHeld = (...codes) => codes.some((c) => held.held(c));
function readInput() {
  if (pull) return [clamp(pull.dx / PULL, -1, 1), clamp(-pull.dy / PULL, -1, 1)];
  const kx = (anyHeld('ArrowRight', 'KeyD') ? 1 : 0) - (anyHeld('ArrowLeft', 'KeyA') ? 1 : 0);
  const ky = (anyHeld('ArrowUp', 'KeyW') ? 1 : 0) - (anyHeld('ArrowDown', 'KeyS') ? 1 : 0);
  if (kx || ky) return [kx, ky];
  if (prefs.controls === 'tilt' && tiltRaw) {
    const curve = (v) => { const a = Math.abs(v); return a < 0.04 ? 0 : Math.sign(v) * Math.min(1, (a - 0.04) / 0.96); };
    return [curve((tiltRaw.x - tilt0.x) / 16), curve((tilt0.y - tiltRaw.y) / 16)];
  }
  return [0, 0];
}

const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
addEventListener('keydown', (e) => {
  if (ARROWS.has(e.code) && game.mode === 'play') { e.preventDefault(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { if (game.mode === 'play') pause(); else if (game.mode === 'paused') resume(); }
  else if (e.code === 'KeyR' && game.mode === 'play') restart();
});

// Drag anywhere: the farther the finger goes from where it landed, the steeper the table tilts that way.
drag(canvas, {
  start(p) {
    if (game.mode !== 'play') return;
    wakeAudio();
    pull = { dx: 0, dy: 0 };
    stick.hidden = false;
    stick.style.setProperty('--x', `${p.x}px`);
    stick.style.setProperty('--y', `${p.y}px`);
    knob.style.setProperty('--dx', '0px'); knob.style.setProperty('--dy', '0px');
  },
  move(p) {
    if (!pull) return;
    pull = { dx: p.dx, dy: p.dy };
    const dx = clamp(p.dx, -PULL, PULL), dy = clamp(p.dy, -PULL, PULL);
    knob.style.setProperty('--dx', `${dx * 0.55}px`); knob.style.setProperty('--dy', `${dy * 0.55}px`);
  },
  end: clearInput,
});

// The phone's tilt, read as the screen is held: x across it, y along it, in degrees.
function onOrientation(e) {
  if (e.beta == null || e.gamma == null) return;
  const angle = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
  let x, y;
  if (angle === 90) { x = e.beta; y = -e.gamma; }
  else if (angle === -90 || angle === 270) { x = -e.beta; y = e.gamma; }
  else if (angle === 180) { x = -e.gamma; y = -e.beta; }
  else { x = e.gamma; y = e.beta; }
  tiltRaw = { x, y };
  if (game.needCenter) recenter();
}
// iOS shares the tilt only once the person allows it, and asks only from a tap.
async function enableTilt() {
  if (tiltOn) return true;
  const DOE = window.DeviceOrientationEvent;
  if (!DOE) return false;
  if (typeof DOE.requestPermission === 'function') {
    try { if ((await DOE.requestPermission()) !== 'granted') return false; } catch { return false; }
  }
  addEventListener('deviceorientation', onOrientation);
  tiltOn = true;
  return true;
}
// However the phone is held when a level starts counts as level.
function recenter() {
  if (!tiltRaw) { game.needCenter = true; return; }
  game.needCenter = false;
  tilt0 = { x: clamp(tiltRaw.x, -15, 15), y: tiltRaw.y };
}

function restart() {
  if (!game.sim) return;
  game.sim.restart();
  game.flash = 0;
  paused.hidden = true; won.hidden = true; hud.hidden = false;
  game.mode = 'play';
  recenter();
}

// ---------- menu ----------
function say(text) { $('#status').textContent = text; }
function firstOpen() { for (let i = 0; i < LEVELS.length; i++) if (!cleared(i)) return i; return 0; }
function renderMenu() {
  $('#play').textContent = clears.length ? 'Continue' : 'Play';
  $('#empty').hidden = !loaded || clears.length > 0;
  $('#controls').hidden = !coarse;
  $('#controls').textContent = `Controls: ${prefs.controls === 'tilt' ? 'Tilt' : 'Drag'}`;
  $('#sound').textContent = `Sound: ${prefs.sound ? 'On' : 'Off'}`;
  $('#help').textContent = !coarse
    ? 'Arrow keys or WASD tilt the table. You can also drag on it. Roll the marble into the green hole and miss the red ones.'
    : prefs.controls === 'tilt'
      ? 'Tilt your phone to tilt the table, or drag on it. Roll the marble into the green hole and miss the red ones.'
      : 'Drag on the screen to tilt the table. Roll the marble into the green hole and miss the red ones.';
  const grid = $('#levels');
  grid.replaceChildren(...LEVELS.map((lv, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'level';
    const open = unlocked(i);
    b.disabled = !open;
    // Read aloud as "Level 1, First drop, Not cleared": the words and commas a screen shows no need are for screen readers only.
    const span = (cls, text) => { const el = document.createElement('span'); el.className = cls; el.textContent = text; return el; };
    const n = span('n', ''); n.append(span('sr', 'Level '), String(i + 1), span('sr', ','));
    const name = span('name', lv.name); name.append(span('sr', ','));
    const bt = bestOf(i);
    const best = span('best', !open ? 'Locked' : bt === Infinity ? (loaded ? 'Not cleared' : ' ') : fmt(bt));
    b.append(n, name, best);
    if (bt !== Infinity) b.classList.add('done');
    b.addEventListener('click', () => startLevel(i));
    return b;
  }));
}
$('#play').addEventListener('click', () => startLevel(firstOpen()));
$('#controls').addEventListener('click', () => { prefs.controls = prefs.controls === 'tilt' ? 'drag' : 'tilt'; savePrefs(); renderMenu(); });
$('#sound').addEventListener('click', () => { prefs.sound = !prefs.sound; savePrefs(); renderMenu(); });
$('#pause').addEventListener('click', pause);
$('#recenter').addEventListener('click', () => { recenter(); say('Level set to how you hold the phone now.'); setTimeout(() => say(''), 1800); });
$('#resume').addEventListener('click', resume);
$('#restart').addEventListener('click', restart);
$('#retry').addEventListener('click', restart);
$('#next').addEventListener('click', () => startLevel(Math.min(LEVELS.length - 1, game.level + 1)));
for (const id of ['#quit', '#home']) $(id).addEventListener('click', showMenu);
addEventListener('resize', resize);
screen.orientation?.addEventListener?.('change', () => setTimeout(resize, 100));

handroll.on('change', loadClears);
handroll.on('update-ready', () => { $('#update').hidden = false; });
$('#reload').addEventListener('click', () => handroll.applyUpdate());
handroll.on('write-failed', (e) => { $('#saved').textContent = `Time not saved: ${e.message}`; });
handroll.on('auth-required', () => { $('#saved').textContent = 'Open the app from Handroll again to save times.'; });

// ---------- start ----------
async function boot() {
  renderMenu();
  loadClears();
  try {
    await RAPIER.init();
  } catch (e) {
    $('#loading-text').textContent = `The physics could not start on this device: ${e.message || e}`;
    return;
  }
  try {
    view = createScene3D(THREE, canvas, { onLost: pause, onRestored: resize });
  } catch {
    // No WebGL here: the same table, drawn flat.
    flat = true;
    view = createFlat(THREE, canvas);
  }
  document.body.dataset.view = flat ? 'flat' : '3d';
  resize();
  loadLevel(0);
  loading.hidden = true;
  game.mode = 'menu';
  menu.hidden = false;
  // Read by the end-to-end spec, which checks the marble is in view and not hidden behind a wall on every frame.
  window.sinkhole = { view, game };
  loop.start();
}
boot();

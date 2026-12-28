import { handroll } from '/_handroll/client.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import { createGame } from './game.js';

const $ = (s) => document.querySelector(s);
// A touch screen steers by tilt or by holding one side of it; a mouse and keyboard steer with the keys.
const coarse = matchMedia('(pointer: coarse)').matches;

// How to steer and whether to play sound are kept on this device, not as records.
function loadPrefs() {
  try { return { controls: coarse ? 'tilt' : 'touch', sound: true, ...JSON.parse(localStorage.getItem('huskyhop') || '{}') }; }
  catch { return { controls: coarse ? 'tilt' : 'touch', sound: true }; }
}
function savePrefs() { try { localStorage.setItem('huskyhop', JSON.stringify(prefs)); } catch { /* storage refused, as in private browsing: the choice lasts until the app closes */ } }
const prefs = loadPrefs();

// ---------- sound ----------
// Each sound is one tone made on the spot, sliding from one pitch to another: [from Hz, to Hz, seconds, wave, volume].
let actx = null;
const SFX = {
  jump: [420, 760, 0.11, 'sine', 0.07],
  spring: [300, 1300, 0.32, 'triangle', 0.12],
  treat: [980, 1560, 0.09, 'sine', 0.09],
  stomp: [260, 90, 0.16, 'square', 0.06],
  crunch: [180, 60, 0.12, 'sawtooth', 0.05],
  fall: [700, 90, 0.8, 'triangle', 0.12],
  jet: [110, 520, 1.2, 'sawtooth', 0.05],
};
function playSound(name) {
  if (!prefs.sound || !actx) return;
  const cfg = SFX[name];
  if (!cfg) return;
  const [f0, f1, dur, type, vol] = cfg;
  const t = actx.currentTime;
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(actx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
// A browser lets a page make sound only after a tap or a key press, so the audio starts with a run. It is woken again on
// resume: after a switch to another app an iPhone leaves it 'interrupted', which is neither running nor suspended.
function wakeAudio() {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state !== 'running') actx.resume().catch(() => {}); // refused: the game plays silent
  } catch { /* no audio here: the game plays silent */ }
}

// ---------- game ----------
const hud = $('#hud'), scoreEl = $('#score'), treatEl = $('#treat-count');
const menu = $('#menu'), over = $('#over'), paused = $('#paused');

const game = createGame($('#game'), {
  onScore(score, treats) { scoreEl.textContent = score; treatEl.textContent = treats; },
  onDie() { try { navigator.vibrate?.(120); } catch { /* not every device can vibrate */ } },
  onGameOver: gameOver,
  sound: playSound,
});

// ---------- input ----------
const keys = { left: false, right: false };
const touches = new Map();
let tilt = 0;

// The game takes one steer, from -1 (full left) to 1 (full right). A finger on the screen wins over the keys, and the
// keys over tilt.
function pushInput() {
  let touch = 0;
  for (const side of touches.values()) touch += side;
  let v;
  if (touch) v = Math.sign(touch);
  else if (keys.left || keys.right) v = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  else v = prefs.controls === 'tilt' ? tilt : 0;
  game.setInput(v);
}

// The arrows or A and D steer, and Escape or P pauses. Space or Enter starts a run from the menu, unless a button has
// the focus and takes the key itself.
addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'a', 'A'].includes(e.key)) keys.left = true;
  else if (['ArrowRight', 'd', 'D'].includes(e.key)) keys.right = true;
  else if ((e.key === ' ' || e.key === 'Enter') && !menu.hidden && document.activeElement === document.body) startRun();
  else if (e.key === 'Escape' || e.key === 'p') togglePause();
  else return;
  pushInput();
});
addEventListener('keyup', (e) => {
  if (['ArrowLeft', 'a', 'A'].includes(e.key)) keys.left = false;
  else if (['ArrowRight', 'd', 'D'].includes(e.key)) keys.right = false;
  pushInput();
});

// Each finger steers toward the half of the screen it is on, until it lifts; two fingers on opposite halves cancel out.
const canvas = $('#game');
function sideOf(e) { const r = canvas.getBoundingClientRect(); return e.clientX < r.left + r.width / 2 ? -1 : 1; }
canvas.addEventListener('pointerdown', (e) => { if (game.state !== 'play') return; touches.set(e.pointerId, sideOf(e)); pushInput(); });
canvas.addEventListener('pointermove', (e) => { if (touches.has(e.pointerId)) { touches.set(e.pointerId, sideOf(e)); pushInput(); } });
for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
  canvas.addEventListener(type, (e) => { touches.delete(e.pointerId); pushInput(); });
}

// Tilt is read across the screen as it is held, in portrait or either landscape. 22 degrees is full speed, and under
// about 1.3 degrees counts as none, so a phone held still does not drift.
function onOrientation(e) {
  if (e.gamma == null) return;
  const angle = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
  let g;
  if (angle === 90) g = e.beta;
  else if (angle === -90 || angle === 270) g = -e.beta;
  else if (angle === 180) g = -e.gamma;
  else g = e.gamma;
  let v = Math.max(-1, Math.min(1, g / 22));
  if (Math.abs(v) < 0.06) v = 0;
  tilt = v;
  pushInput();
}
let tiltOn = false;
// iOS shares the phone's tilt only once the user allows it, and asks only from a tap, so this runs as a run starts.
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

// ---------- menu ----------
function renderPrefs() {
  $('#controls').textContent = `Steer: ${prefs.controls === 'tilt' ? 'Tilt' : 'Touch'}`;
  $('#controls').hidden = !coarse;
  $('#sound').textContent = `Sound: ${prefs.sound ? 'On' : 'Off'}`;
  $('#help').textContent = !coarse
    ? 'Arrow keys or A / D to steer Juno. Grab a jetpack to blast off.'
    : prefs.controls === 'tilt'
      ? 'Tilt your phone to steer Juno, or hold the left or right side. Grab a jetpack to blast off.'
      : 'Hold the left or right side of the screen to steer Juno. Grab a jetpack to blast off.';
}
$('#controls').addEventListener('click', () => { prefs.controls = prefs.controls === 'tilt' ? 'touch' : 'tilt'; savePrefs(); renderPrefs(); });
$('#sound').addEventListener('click', () => { prefs.sound = !prefs.sound; savePrefs(); renderPrefs(); });

async function startRun() {
  wakeAudio();
  if (prefs.controls === 'tilt' && coarse) {
    const ok = await enableTilt();
    // Without tilt, refused or missing, the run steers by touch, and the menu says so from then on.
    if (!ok) { prefs.controls = 'touch'; savePrefs(); renderPrefs(); }
  }
  touches.clear();
  tilt = 0;
  menu.hidden = true; over.hidden = true; paused.hidden = true;
  hud.hidden = false;
  game.start();
  pushInput();
}
$('#play').addEventListener('click', startRun);
$('#again').addEventListener('click', startRun);
$('#home').addEventListener('click', showMenu);
$('#quit').addEventListener('click', showMenu);

function showMenu() {
  over.hidden = true; paused.hidden = true; hud.hidden = true;
  menu.hidden = false;
  game.menu();
  renderBoard();
}

function togglePause() {
  if (game.state === 'play') { game.pause(); paused.hidden = false; }
  else if (game.state === 'paused') resume();
}
function resume() { wakeAudio(); paused.hidden = true; touches.clear(); game.resume(); pushInput(); }
$('#pause').addEventListener('click', togglePause);
$('#resume').addEventListener('click', resume);
// A run pauses when the app is hidden, so switching apps or taking a call does not end it.
document.addEventListener('visibilitychange', () => { if (document.hidden && game.state === 'play') togglePause(); });

// ---------- scores ----------
// Each run played to its end is kept as a `run` record; one quit from the pause screen is not. The menu lists the five
// best. `loaded` is set once the runs have been read, so "No climbs yet" never shows before they arrive.
let runs = [];
let loaded = false;
function best() { return runs.reduce((m, r) => Math.max(m, r.score), 0); }

function renderBoard() {
  const top = [...runs].sort((a, b) => b.score - a.score).slice(0, 5);
  $('#board').hidden = !loaded && !top.length;
  $('#empty').hidden = top.length > 0;
  $('#best-list').replaceChildren(...top.map((r) => {
    const li = document.createElement('li');
    li.textContent = r.score.toLocaleString();
    const when = document.createElement('span');
    when.textContent = r.when ? new Date(r.when).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
    li.append(when);
    return li;
  }));
}

// Up to 500 runs, read a hundred at a time.
async function loadRuns() {
  try {
    const all = [];
    let cursor = null;
    for (let i = 0; i < 5; i++) {
      const res = await handroll.records.list({ kind: 'run', cursor, limit: 100 });
      all.push(...res.records);
      cursor = res.cursor;
      if (!cursor) break;
    }
    runs = all.map((r) => ({ score: r.data.score, when: r.created }));
    loaded = true;
    if (!menu.hidden) renderBoard();
  } catch { /* a very first load with no connection cannot read the runs: the board waits for the next change */ }
}

// The run counts toward the best at once, before its record is saved. The line under the buttons says when the save
// waits for a connection or failed.
async function gameOver({ score, height, treats }) {
  const wasBest = best();
  hud.hidden = true;
  $('#final-score').textContent = score.toLocaleString();
  $('#new-best').hidden = !(score > wasBest && score > 0);
  $('#over-title').textContent = score > wasBest && score > 0 ? 'Good dog, Juno!' : 'Juno wiped out!';
  $('#final-detail').textContent = `${treats} ${treats === 1 ? 'bone' : 'bones'} · best ${Math.max(wasBest, score).toLocaleString()}`;
  $('#saved').textContent = '';
  // A tap meant for the game presses none of the result's buttons: they wait until the tapping stops.
  over.hidden = false;
  settle(over);
  runs.push({ score, when: Date.now() });
  try {
    const res = await handroll.records.create('run', { score, height, treats });
    $('#saved').textContent = res.queued ? 'Saved on this phone, syncs when you are back online.' : '';
  } catch (e) {
    $('#saved').textContent = `Score not saved: ${e.message || e}`;
  }
}

handroll.on('change', loadRuns);
handroll.on('write-failed', (e) => { $('#saved').textContent = `Score not saved: ${e.message}`; });
handroll.on('auth-required', () => { $('#saved').textContent = 'Sign in again (open the app from Handroll) to save scores.'; });

renderPrefs();
loadRuns();

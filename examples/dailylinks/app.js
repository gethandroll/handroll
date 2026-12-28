import { handroll } from '/_handroll/client.js';
import { checkHole, courseFor, createRound } from './core.js';
import { DAYS, counted, dayTable, daysBefore, longTable, standing } from './board.js';
import { createScene } from './scene.js';
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { drag } from '/_handroll/lib/pointer@1.1.0/index.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';

const $ = (s) => document.querySelector(s);
const STEP = 1 / 60;
const DEAD = 32; // a pull shorter than this many pixels is let go of: no shot
const FELT = 24; // a pull of DEAD pixels is no power; each pixel past FELT adds some, up to half the screen's short side
const HOLED_MS = 1500;
const OVERVIEW_MS = 1400;
const SWING_FRAMES = 3;

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const dark = matchMedia('(prefers-color-scheme: dark)');

// ---------- what this device remembers ----------
// Sound, the words for an agent once seen, and the holes of a round left half way: none of it is a record.
function load(key, fallback) {
  try {
    const text = localStorage.getItem(key);
    return text === null ? fallback : JSON.parse(text);
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage refused, as in private browsing: the choice lasts until the app closes */
  }
}
const prefs = { sound: load('dailylinks.sound', true) };

// ---------- words ----------
const AGENT_WORDS =
  'Design a hole for my Daily Links app and add it as a record of kind "hole". Give it a title, a par, walls as lists of x, z pairs, parts (ramp, windmill, gate or bumper), a tee and a cup. Everything is in metres, the hole fits in 80 metres, and the ball must be able to roll from the tee to the cup.';
const NAMES = { '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' };
function scoreName(strokes, par) {
  if (strokes === 1) return 'Hole in one';
  const d = strokes - par;
  return NAMES[d] ?? (d < 0 ? `${-d} under par` : `${d} over par`);
}
const plural = (n, one, many) => `${n} ${new Intl.PluralRules().select(n) === 'one' ? one : many}`;
const vsPar = (total, par) => (total === par ? 'level with par' : total < par ? `${par - total} under par` : `${total - par} over par`);
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const compass = (dx, dz) => COMPASS[Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) / 45) % 8];
const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const longDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(y, m - 1, d));
};

// ---------- sound ----------
// Made on the spot with Web Audio: a click of wood, a hush of felt, a knock on a wall, a drop. It starts with the first touch.
const sound = (() => {
  let ctx = null;
  let master = null;
  let rollGain = null;
  const noiseBuffer = () => {
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let s = 1;
    for (let i = 0; i < data.length; i++) {
      s = (s * 16807) % 2147483647;
      data[i] = (s / 2147483647) * 2 - 1;
    }
    return buf;
  };
  function wake() {
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        const squash = ctx.createDynamicsCompressor();
        master = ctx.createGain();
        master.gain.value = 0.7;
        master.connect(squash).connect(ctx.destination);
        const hush = ctx.createBufferSource();
        hush.buffer = noiseBuffer();
        hush.loop = true;
        const low = ctx.createBiquadFilter();
        low.type = 'lowpass';
        low.frequency.value = 420;
        rollGain = ctx.createGain();
        rollGain.gain.value = 0;
        hush.connect(low).connect(rollGain).connect(master);
        hush.start();
      }
      // After a switch to another app an iPhone leaves the context 'interrupted', which is neither running nor suspended.
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch {
      ctx = null; // no audio here: the game plays silent
    }
  }
  const on = () => prefs.sound && ctx && ctx.state === 'running';
  function tone(type, from, to, secs, vol, delay = 0) {
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + secs);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + secs + 0.03);
  }
  function tick(freq, secs, vol) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = freq;
    band.Q.value = 1.4;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
    src.connect(band).connect(g).connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + secs + 0.02);
  }
  return {
    wake,
    putt(power) {
      if (!on()) return;
      tick(2200, 0.03, 0.35 + power * 0.4);
      tone('triangle', 420, 190, 0.07, 0.25 + power * 0.25);
    },
    knock(force, bumper) {
      if (!on()) return;
      if (bumper) {
        tone('sine', 900, 600, 0.16, 0.12 + force * 0.2);
        tone('sine', 1350, 900, 0.1, 0.06 * force);
      } else {
        tick(900, 0.05, 0.2 + force * 0.4);
        tone('triangle', 260, 110, 0.08, 0.1 + force * 0.25);
      }
    },
    roll(speed) {
      if (!ctx || !rollGain) return;
      const target = on() ? Math.min(0.25, speed * 0.028) : 0;
      rollGain.gain.setTargetAtTime(target, ctx.currentTime, 0.05);
    },
    drop(good) {
      if (!on()) return;
      tone('sine', 520, 150, 0.22, 0.3);
      tick(500, 0.06, 0.25);
      tone('sine', 330, 140, 0.08, 0.12, 0.2);
      if (good) [660, 880, 1100].forEach((f, k) => tone('sine', f, f * 1.01, 0.3, 0.12, 0.3 + k * 0.1));
      else tone('sine', 660, 662, 0.3, 0.1, 0.3);
    },
  };
})();

// ---------- support ----------
function unsupported() {
  if (typeof WebAssembly === 'undefined') return 'This browser cannot run WebAssembly, which Daily Links uses for its physics. Try the latest Safari or Chrome.';
  try {
    if (!document.createElement('canvas').getContext('webgl2')) return 'This browser cannot draw in WebGL, which Daily Links uses for its table. Try the latest Safari or Chrome.';
  } catch {
    return 'This browser cannot draw in WebGL, which Daily Links uses for its table. Try the latest Safari or Chrome.';
  }
  return '';
}

// ---------- the game ----------
const stage = $('#stage');
const canvas = $('#table');
const hud = $('#hud');
const foot = $('#foot');
const live = $('#live');
const banner = $('#banner');
let RAPIER = null;
let scene = null;
let ready = false;

let date = localDate();
let course = []; // the nine holes of the round being played, or the one hole by another
let round = null;
let base = 0; // holes of the day already played before this round began again
let kept = []; // their strokes
let kind = null; // 'daily', 'practice' or 'single'
let single = null; // the hole record being played alone
let prev = null;
let curr = null;
let hasMovers = false;
let followed = false;
let holedAt = 0;
let holed = false;
let swing = null;
let pull = null;
let aimDeg = 0;
let aimPct = 50;
let keyAim = false;

const rounds = new Map(); // this person's rounds that are kept, by their day
let sending = null; // the day of a round on its way to Handroll, which a read may not know of yet
let me = load('dailylinks.me', null); // this person's id, null for the owner; until Handroll says, whoever was here last
let people = []; // everybody who is or was in the app
let tally = []; // the rounds that count, of everybody
let long = false; // which of the two tables shows
let saving = null; // the round just finished, on its way to being kept: what the card says of it
let loaded = false;

function say(text) {
  live.textContent = text;
}

const hole = () => (kind === 'single' ? single : course[curr.hole]);
const holeNo = () => base + (curr ? curr.hole : 0);
const strokesOf = () => curr.strokes;

function overlayOpen() {
  return Boolean(document.querySelector('dialog[open]')) || !$('#intro').hidden;
}

// ---------- the loop ----------
// The physics runs at 60 steps a second whatever the screen does, so a screen of any rate runs the same steps at the same
// moments, and the ball is drawn between the last two. A screen as slow as 4 frames a second still plays in real time; after
// a pause in another tab, or a frame that came more than a quarter of a second late, no lost time is run. The loop sleeps
// when nothing moves, and the time it slept is not run either.
const loop = createLoop(step, draw, { hz: 60, maxGap: 0.25, onHide: () => sound.roll(0) });
let done = 0; // steps run on this hole

function wake() {
  if (scene) loop.start();
}

function bearing() {
  const [cx, cz] = hole().cup;
  const [x, , z] = curr.ball.p;
  return { d: Math.hypot(cx - x, cz - z), at: compass(cx - x, cz - z) };
}

function announceRest() {
  const { d, at } = bearing();
  const m = d < 10 ? d.toFixed(1) : Math.round(d);
  say(`${plural(strokesOf(), 'stroke', 'strokes')}, par ${hole().par}. The ball lies ${m} metres from the cup, to the ${at}.`);
}

function step() {
  if (!round) return;
  prev = curr;
  round.step();
  curr = round.state();
  done++;
  events();
}

function draw(alpha) {
  const now = performance.now();
  let busy = false;

  if (round) {
    if (!followed && done * STEP * 1000 > OVERVIEW_MS && !holed && !pull) {
      followed = true;
      scene.look('follow');
    }
    if (swing) {
      swing.frames++;
      scene.swing(swing.heading, swing.power, Math.min(1, swing.frames / SWING_FRAMES));
      if (swing.frames >= SWING_FRAMES) {
        const { heading, power } = swing;
        swing = null;
        shoot(heading, power);
      }
      busy = true;
    }
    scene.pose(prev, curr, alpha);
    if (holed) {
      if (now - holedAt > HOLED_MS) advance();
      busy = true;
    }
    drawAim();
    busy ||= hasMovers || !curr.rest || !followed || Boolean(pull) || (keyAim && !holed);
  }
  const flying = scene.fly(now);
  scene.render(now);
  if (!busy && !flying) {
    sound.roll(0);
    loop.stop();
  }
}

let wasRest = true;
let wasSpeed = 0;
let wasV = [0, 0];
function events() {
  const [x0, , z0] = prev.ball.p;
  const [x1, , z1] = curr.ball.p;
  const vx = (x1 - x0) / STEP;
  const vz = (z1 - z0) / STEP;
  const speed = Math.hypot(vx, vz);
  const jump = Math.hypot(vx - wasV[0], vz - wasV[1]);
  if (!curr.rest && wasSpeed > 1 && jump > 2.2 && !curr.dropped) {
    const near = curr.parts.some((p, k) => hole().parts[k]?.type === 'bumper' && Math.hypot(p.p[0] - x1, p.p[2] - z1) < 1.1);
    sound.knock(Math.min(1, jump / 8), near);
  }
  sound.roll(curr.dropped ? 0 : speed);
  wasSpeed = speed;
  wasV = [vx, vz];
  if (curr.dropped && !holed) onDrop();
  else if (curr.rest && !wasRest && !curr.dropped) {
    announceRest();
    resetAim();
    // The camera settles on the ball where it lies and the way on from there.
    followed = true;
    scene.look('follow');
  }
  wasRest = curr.rest;
}

function onDrop() {
  holed = true;
  holedAt = performance.now();
  const n = curr.strokes;
  const par = hole().par;
  banner.textContent = `${scoreName(n, par)}, ${plural(n, 'stroke', 'strokes')}`;
  banner.hidden = false;
  say(`In the cup. ${scoreName(n, par)}: ${plural(n, 'stroke', 'strokes')} on a par ${par}.`);
  sound.drop(n <= par);
  try {
    navigator.vibrate?.(n <= par ? [40, 40, 80] : 40);
  } catch {
    /* not every device can vibrate */
  }
  if (kind === 'daily') {
    kept = [...kept.slice(0, base), ...curr.scores];
    save(halfRound(), { date, scores: kept });
    // Kept at the last drop, not with the card: the app may be closed before the card shows.
    if (curr.over && !rounds.has(date)) saving = keepRound(date, kept);
  }
}

function advance() {
  holed = false;
  banner.hidden = true;
  if (curr.over || kind === 'single') {
    // The round is let go of first: its last state still reads as dropped, and the next frame would drop the ball again.
    stopRound();
    finish();
    return;
  }
  round.next();
  beginHole();
}

// ---------- a hole ----------
function beginHole() {
  prev = curr = round.state();
  hasMovers = hole().parts.some((p) => p.type === 'windmill' || p.type === 'gate');
  scene.setHole(hole(), dark.matches);
  // A new world has its own count of steps: none is carried over from the last hole or the screen before it.
  done = 0;
  followed = false;
  holed = false;
  swing = null;
  wasRest = true;
  wasSpeed = 0;
  wasV = [0, 0];
  resetAim();
  showHud();
  scene.look('overview', true);
  const { d, at } = bearing();
  say(`Hole ${holeNo() + 1} of ${kind === 'single' ? 1 : 9}, ${hole().title}, par ${hole().par}. The cup is ${Math.round(d)} metres away, to the ${at}.`);
  wake();
}

function showHud() {
  const h = hole();
  hud.hidden = false;
  foot.hidden = false;
  $('#hole-no').textContent = kind === 'single' ? 'Hole by others' : `Hole ${holeNo() + 1} of 9`;
  $('#hole-name').textContent = h.title;
  $('#par').textContent = h.par;
  fit();
  paintStrokes();
}

function paintStrokes() {
  $('#strokes').textContent = curr ? curr.strokes : 0;
}

function fit() {
  fitWords();
  if (!scene) return;
  const top = hud.hidden ? 0 : hud.getBoundingClientRect().bottom;
  const intro = $('#intro');
  const bottom = !intro.hidden ? intro.getBoundingClientRect().height : foot.hidden ? 0 : 76;
  scene.resize(stage.clientWidth, stage.clientHeight, top, bottom);
  wake();
}
new ResizeObserver(fit).observe(stage);

// ---------- aiming and shooting ----------
function resetAim() {
  if (!curr) return;
  const [cx, cz] = hole().cup;
  const [x, , z] = curr.ball.p;
  aimDeg = Math.round((Math.atan2(cz - z, cx - x) * 180) / Math.PI);
}

function canShoot() {
  return Boolean(round) && curr && curr.rest && !curr.dropped && !holed && !swing && !overlayOpen();
}

function drawAim() {
  if (pull?.power > 0) scene.setAim(pull.heading, pull.power);
  else if (keyAim && canShoot()) scene.setAim((aimDeg * Math.PI) / 180, aimPct / 100);
  else scene.setAim(0, 0);
  const power = pull?.power > 0 ? pull.power : keyAim ? aimPct / 100 : 0;
  $('#power').hidden = !(power > 0 && canShoot());
  $('#hint').hidden = !$('#power').hidden || prefsHintDone();
  $('#power').style.setProperty('--power', power);
  $('#power-text').textContent = `${Math.round(power * 100)}%`;
}
let shots = 0;
const prefsHintDone = () => shots > 1;

/** Starts a shot: the putter swings, and the ball goes as it arrives. */
function strike(heading, power) {
  if (!canShoot()) return;
  sound.wake();
  if (reduced) shoot(heading, power);
  else {
    swing = { heading, power, frames: 0 };
    wake();
  }
}

function shoot(heading, power) {
  if (!round.shoot(heading, power)) return;
  shots++;
  sound.putt(power);
  curr = round.state();
  prev = curr;
  paintStrokes();
  scene.setAim(0, 0);
  say(`Stroke ${curr.strokes}.`);
  wake();
}

function pullAt(p) {
  const len = Math.hypot(p.dx, p.dy);
  const reach = Math.max(140, Math.min(stage.clientWidth, stage.clientHeight) * 0.5);
  pull.len = len;
  pull.power = len < DEAD ? 0 : Math.min(1, (len - FELT) / (reach - FELT));
  // The ball goes the other way from the pull, as the screen shows it at the ball.
  const heading = scene.pullHeading(p.dx, p.dy);
  if (heading !== null) pull.heading = heading;
}
// Every drag takes the pointer, but a pull begins only when a shot may be taken. The camera holds still while the player
// pulls: the pull is read against the screen as it is. A drag the browser cancels shoots nothing.
drag(canvas, {
  start() {
    sound.wake();
    if (!canShoot()) return;
    pull = { heading: 0, power: 0 };
    wake();
  },
  move(p) {
    if (!pull) return;
    pullAt(p);
    wake();
  },
  end(p, cancelled) {
    if (!pull) return;
    if (cancelled) {
      pull = null;
      wake();
      return;
    }
    pullAt(p);
    const { heading, power } = pull;
    pull = null;
    if (power > 0) strike(heading, power);
    else {
      scene.setAim(0, 0);
      wake();
    }
  },
});

addEventListener('keydown', (e) => {
  if (e.target.closest?.('button, textarea, input, a, dialog') || overlayOpen() || !round) return;
  const step = e.shiftKey ? 5 : 1;
  let handled = true;
  if (e.key === 'ArrowLeft') aimDeg -= step;
  else if (e.key === 'ArrowRight') aimDeg += step;
  else if (e.key === 'ArrowUp') aimPct = Math.min(100, aimPct + (e.shiftKey ? 20 : 5));
  else if (e.key === 'ArrowDown') aimPct = Math.max(5, aimPct - (e.shiftKey ? 20 : 5));
  else if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
    if (!canShoot()) return;
    e.preventDefault();
    strike((aimDeg * Math.PI) / 180, aimPct / 100);
    return;
  } else handled = false;
  if (!handled) return;
  e.preventDefault();
  sound.wake();
  aimDeg = ((((aimDeg + 180) % 360) + 360) % 360) - 180;
  keyAim = true;
  say(`Aim ${Math.round((aimDeg + 90 + 360) % 360)} degrees, strength ${aimPct} percent.`);
  wake();
});

// ---------- rounds ----------
/** Where a round left half way is kept: a place for each person who plays on this device. */
const halfRound = () => `dailylinks.round.${me}`;
function progress() {
  const p = load(halfRound(), null);
  return p && p.date === date && Array.isArray(p.scores) && p.scores.length > 0 && p.scores.length < 9 ? p.scores : [];
}

function startRound(practice) {
  sound.wake();
  const before = date;
  date = localDate();
  const full = courseFor(date);
  // Practice is for the day whose round was played: past midnight, the button on its card starts the new day's round.
  kind = rounds.has(date) || (practice && date === before) ? 'practice' : 'daily';
  kept = kind === 'daily' ? progress() : [];
  base = kept.length;
  course = full.slice(base);
  begin(createRound(RAPIER, course));
}

function begin(next) {
  stopRound();
  saving = null;
  round = next;
  $('#intro').hidden = true;
  closeAll();
  beginHole();
  stage.focus({ preventScroll: true });
}

function stopRound() {
  holed = false;
  banner.hidden = true;
  swing = null;
  pull = null;
  if (round) round.free();
  round = null;
}

function leave() {
  stopRound();
  hud.hidden = true;
  foot.hidden = true;
  sound.roll(0);
  kind = null;
  showIntro();
}

/** Keeps a round that counts, and says how that went. */
async function keepRound(day, strokes) {
  const record = { date: day, strokes, total: strokes.reduce((a, b) => a + b, 0) };
  rounds.set(day, record);
  sending = day;
  try {
    const res = await handroll.records.create('round', record);
    save(halfRound(), null);
    loadRounds();
    return res.queued ? 'Saved on this phone. It syncs when you are back online.' : 'Saved.';
  } catch (e) {
    rounds.delete(day);
    return `Could not save this round: ${e.message || e}`;
  } finally {
    sending = null;
  }
}

// A tap or a Space meant for the game presses none of the result's buttons: they wait until the tapping stops.
async function finish() {
  const scores = kind === 'single' ? curr.scores : [...kept.slice(0, base), ...curr.scores];
  const total = scores.reduce((a, b) => a + b, 0);
  if (kind === 'single') {
    const par = single.par;
    $('#done-text').textContent = `${scoreName(total, par)}: ${plural(total, 'stroke', 'strokes')} on a par ${par}. This hole is practice and is not kept.`;
    settle($('#done'));
    $('#done').showModal();
    return;
  }
  const holes = courseFor(date);
  const par = holes.reduce((a, h) => a + h.par, 0);
  paintCard(scores, holes, total, par);
  $('#card-saved').textContent = '';
  settle($('#card'));
  $('#card').showModal();
  paintPlace(); // the rounds may have been read again already; if not, that paints it
  const result = saving;
  saving = null;
  if (result) $('#card-saved').textContent = await result;
  else $('#card-saved').textContent = rounds.has(localDate()) ? 'This was practice. Today’s round is already kept.' : 'This was practice.';
}

function paintCard(scores, holes, total, par) {
  $('#card-date').textContent = longDate(date);
  $('#card-total').textContent = total;
  $('#card-vs').textContent = vsPar(total, par);
  $('#card-vs').className = `vs ${total < par ? 'under' : total > par ? 'over' : ''}`;
  const list = $('#card-holes');
  list.replaceChildren(
    ...scores.map((s, k) => {
      const li = document.createElement('li');
      const d = s - holes[k].par;
      li.className = d < 0 ? 'under' : d > 0 ? 'over' : '';
      const n = document.createElement('small');
      n.textContent = k + 1;
      n.setAttribute('aria-hidden', 'true');
      const b = document.createElement('b');
      b.textContent = s;
      b.setAttribute('aria-hidden', 'true');
      const words = document.createElement('span');
      words.className = 'sr';
      words.textContent = `Hole ${k + 1}, ${holes[k].title}: ${plural(s, 'stroke', 'strokes')}, ${d === 0 ? 'par' : vsPar(s, holes[k].par)}`;
      li.append(n, b, words);
      return li;
    }),
  );
  cardState = { scores, holes, total, par };
  canShareFile().then((yes) => {
    $('#share-picture').textContent = yes ? 'Share picture' : 'Save picture';
  });
  $('#share-text').textContent = navigator.share ? 'Share text' : 'Copy text';
  $('#share-note').textContent = '';
}
let cardState = null;

// ---------- sharing ----------
function shareText() {
  const { scores, holes, total, par } = cardState;
  const marks = scores.map((s, k) => `${s < holes[k].par ? '\u{1F7E9}' : s > holes[k].par ? '\u{1F7E7}' : '⬜'}${s}`);
  return `Daily Links, ${longDate(date)}\n${plural(total, 'stroke', 'strokes')}, ${vsPar(total, par)}\n${marks.join(' ')}`;
}

const INK = '#1f3326';
const MUTED = '#5b6a5f';
const CREAM = '#fbf3e2';
const UNDER = '#2f6a47';
const OVER = '#b3401f';
const ROUND = 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif';

/** Cuts `text` to fit `width` at the canvas's font, with an ellipsis. */
function fitText(g, text, width) {
  if (g.measureText(text).width <= width) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > width) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** The card as a picture to send: the round on a scorecard laid on the felt, in a wooden frame, as the table looks. */
function drawPicture() {
  const { scores, holes, total, par } = cardState;
  const W = 1080;
  const H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const rect = (x, y, w, h, r, fill) => {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fillStyle = fill;
    g.fill();
  };
  // The wooden frame, with its grain, and the felt inside it with a little nap and a shade toward the rails.
  g.fillStyle = '#b9824f';
  g.fillRect(0, 0, W, H);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 120; i++) {
    g.strokeStyle = rnd() < 0.6 ? `rgba(70,35,10,${0.05 + rnd() * 0.12})` : `rgba(255,225,180,${0.05 + rnd() * 0.1})`;
    g.lineWidth = 1 + rnd() * 3;
    const y = rnd() * H;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= W; x += 60) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 4);
    g.stroke();
  }
  const F = 44;
  rect(F - 6, F - 6, W - 2 * F + 12, H - 2 * F + 12, 30, '#7a4a28');
  const felt = g.createRadialGradient(W / 2, H * 0.42, 100, W / 2, H / 2, W * 0.85);
  felt.addColorStop(0, '#4d9068');
  felt.addColorStop(1, '#2c5f42');
  rect(F, F, W - 2 * F, H - 2 * F, 26, felt);
  g.save();
  g.beginPath();
  g.roundRect(F, F, W - 2 * F, H - 2 * F, 26);
  g.clip();
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = rnd() < 0.5 ? `rgba(10,40,20,${0.08 + rnd() * 0.12})` : `rgba(200,240,210,${0.05 + rnd() * 0.08})`;
    g.fillRect(F + rnd() * (W - 2 * F), F + rnd() * (H - 2 * F), 2, 2);
  }
  g.restore();

  // The cup, the flag and the ball, above the name of the game.
  const cx = 540;
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath();
  g.ellipse(cx + 6, 262, 54, 19, 0, 0, Math.PI * 2);
  g.fill();
  const lip = g.createLinearGradient(0, 240, 0, 280);
  lip.addColorStop(0, '#cfd0c8');
  lip.addColorStop(1, '#0b0d0b');
  g.fillStyle = lip;
  g.beginPath();
  g.ellipse(cx, 258, 50, 17, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#060807';
  g.beginPath();
  g.ellipse(cx, 263, 42, 12, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = CREAM;
  g.fillRect(cx - 4, 96, 8, 166);
  g.fillStyle = '#ff7a59';
  g.beginPath();
  g.moveTo(cx + 4, 98);
  g.quadraticCurveTo(cx + 60, 112, cx + 118, 104);
  g.lineTo(cx + 104, 140);
  g.lineTo(cx + 118, 176);
  g.quadraticCurveTo(cx + 60, 182, cx + 4, 170);
  g.fill();
  const ball = g.createRadialGradient(cx - 128, 236, 4, cx - 120, 246, 30);
  ball.addColorStop(0, '#ffffff');
  ball.addColorStop(1, '#d9d2c2');
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.beginPath();
  g.ellipse(cx - 112, 274, 28, 9, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = ball;
  g.beginPath();
  g.arc(cx - 120, 246, 28, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ff7a59';
  g.fillRect(cx - 148, 243, 56, 7);

  g.textAlign = 'center';
  g.fillStyle = CREAM;
  g.font = `800 84px ${ROUND}`;
  g.fillText('Daily Links', cx, 392);
  g.font = `600 38px ${ROUND}`;
  g.fillStyle = 'rgba(251,243,226,0.82)';
  g.fillText(longDate(date), cx, 446);

  // The scorecard.
  const X = 104;
  const Y = 492;
  const CW = W - 2 * X;
  const CH = 750;
  rect(X + 4, Y + 12, CW, CH, 34, 'rgba(0,0,0,0.28)');
  rect(X, Y, CW, CH, 34, CREAM);
  g.fillStyle = INK;
  g.font = `800 200px ${ROUND}`;
  g.fillText(String(total), cx, Y + 210);
  g.font = `700 40px ${ROUND}`;
  g.fillStyle = MUTED;
  g.fillText('strokes', cx, Y + 262);
  const vs = vsPar(total, par);
  g.font = `800 38px ${ROUND}`;
  const pill = g.measureText(vs).width + 56;
  rect(cx - pill / 2, Y + 288, pill, 62, 31, total < par ? UNDER : total > par ? OVER : INK);
  g.fillStyle = CREAM;
  g.fillText(vs, cx, Y + 332);

  const gx = X + 36;
  const gy = Y + 382;
  const tw = (CW - 72 - 2 * 16) / 3;
  const th = 108;
  scores.forEach((s, k) => {
    const x = gx + (k % 3) * (tw + 16);
    const y = gy + Math.floor(k / 3) * (th + 12);
    const d = s - holes[k].par;
    rect(x, y, tw, th, 20, '#f2e6cc');
    g.textAlign = 'left';
    g.fillStyle = MUTED;
    g.font = `700 24px ${ROUND}`;
    g.fillText(`${k + 1} · par ${holes[k].par}`, x + 20, y + 48);
    g.fillStyle = INK;
    g.font = `700 24px ${ROUND}`;
    g.fillText(fitText(g, holes[k].title, tw - 36), x + 20, y + 90);
    const sx = x + tw - 42;
    const sy = y + 38;
    g.textAlign = 'center';
    g.fillStyle = d < 0 ? UNDER : d > 0 ? OVER : INK;
    g.font = `800 38px ${ROUND}`;
    g.fillText(String(s), sx, sy + 13);
    g.strokeStyle = g.fillStyle;
    g.lineWidth = 3.5;
    if (d < 0) {
      g.beginPath();
      g.arc(sx, sy, 25, 0, Math.PI * 2);
      g.stroke();
    } else if (d > 0) {
      g.beginPath();
      g.roundRect(sx - 24, sy - 24, 48, 48, 7);
      g.stroke();
    }
  });
  g.textAlign = 'center';
  g.fillStyle = 'rgba(251,243,226,0.85)';
  g.font = `700 32px ${ROUND}`;
  g.fillText('Nine holes, a new round every day', cx, H - 66);
  // At once, not with `toBlob`: a busy browser may leave that for 7 seconds, and the tap lets the page share for only about 5.
  return new Blob([Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), (ch) => ch.charCodeAt(0))], { type: 'image/png' });
}

function pictureFile() {
  const blob = drawPicture();
  return new File([blob], `daily-links-${date}.png`, { type: 'image/png' });
}
async function canShareFile() {
  try {
    return Boolean(navigator.canShare && navigator.share && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] }));
  } catch {
    return false;
  }
}
function download(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

$('#share-picture').addEventListener('click', async () => {
  const note = $('#share-note');
  try {
    const file = pictureFile();
    if (await canShareFile()) {
      await navigator.share({ files: [file], text: shareText() });
      note.textContent = 'Shared.';
    } else {
      download(file);
      note.textContent = 'Picture saved to your downloads.';
    }
  } catch (e) {
    note.textContent = e?.name === 'AbortError' ? '' : `Could not share the picture: ${e.message || e}`;
  }
});

$('#share-text').addEventListener('click', async () => {
  const note = $('#share-note');
  const text = shareText();
  try {
    if (navigator.share) {
      await navigator.share({ text });
      note.textContent = 'Shared.';
    } else {
      await navigator.clipboard.writeText(text);
      note.textContent = 'Text copied.';
    }
  } catch (e) {
    note.textContent = e?.name === 'AbortError' ? '' : 'Could not copy. Select the text of your round and copy it by hand.';
  }
});

$('#card-close').addEventListener('click', () => {
  $('#card').close();
  leave();
});
$('#practice').addEventListener('click', () => {
  $('#card').close();
  startRound(true);
});

// ---------- menu, holes, intro ----------
function closeAll() {
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
}
// Whichever way a dialog closes, the keys of the game go back to the table, not to the button that opened it.
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('close', () => {
    if (round && !overlayOpen()) stage.focus({ preventScroll: true });
    wake();
  });
}
function paintSound() {
  for (const b of [$('#sound'), $('#sound-intro')]) {
    b.textContent = prefs.sound ? 'Sound on' : 'Sound off';
    b.setAttribute('aria-pressed', String(prefs.sound));
  }
}
function toggleSound() {
  prefs.sound = !prefs.sound;
  save('dailylinks.sound', prefs.sound);
  sound.wake();
  if (!prefs.sound) sound.roll(0);
  paintSound();
}
$('#sound').addEventListener('click', toggleSound);
$('#sound-intro').addEventListener('click', toggleSound);

$('#menu-open').addEventListener('click', () => {
  sound.wake();
  $('#menu').showModal();
});
$('#menu-close').addEventListener('click', () => {
  $('#menu').close();
  stage.focus({ preventScroll: true });
});
$('#menu-leave').addEventListener('click', () => {
  $('#menu').close();
  leave();
});
$('#menu-holes').addEventListener('click', () => {
  $('#menu').close();
  openHoles();
});
$('#open-holes').addEventListener('click', openHoles);
$('#holes-close').addEventListener('click', () => {
  $('#holes').close();
  if (round) stage.focus({ preventScroll: true });
});
$('#play').addEventListener('click', () => startRound(false));
$('#done-again').addEventListener('click', () => {
  $('#done').close();
  playHole(single);
});
$('#done-close').addEventListener('click', () => {
  $('#done').close();
  leave();
  openHoles();
});
// Escape and Back press a result's own button, which waits like the others. `cancel` alone does not hold it open: a browser
// closes a dialog at the second Escape in a row whatever the page says, unless the key itself is taken.
for (const [result, button] of [
  [$('#card'), $('#card-close')],
  [$('#done'), $('#done-close')],
]) {
  const press = (e) => {
    e.preventDefault();
    button.click();
  };
  result.addEventListener('cancel', press);
  addEventListener('keydown', (e) => e.key === 'Escape' && result.open && press(e));
}

function showIntro() {
  date = localDate();
  $('#today').textContent = longDate(date);
  const half = progress();
  const done = rounds.get(date);
  const play = $('#play');
  const note = $('#kept');
  if (done) {
    play.textContent = 'Practice round';
    note.hidden = false;
    note.textContent = `Today’s round is kept: ${plural(done.total, 'stroke', 'strokes')}. Playing again is practice and is not saved.`;
  } else if (half.length) {
    play.textContent = `Continue round, hole ${half.length + 1}`;
    note.hidden = false;
    note.textContent = `${plural(half.length, 'hole', 'holes')} played so far today, in ${plural(
      half.reduce((a, b) => a + b, 0),
      'stroke',
      'strokes',
    )}.`;
  } else {
    play.textContent = 'Play today’s round';
    note.hidden = true;
  }
  // Said on the button, not on a line of its own: one that goes would move the buttons from under a tap.
  if (!ready) play.textContent = 'Setting up the course';
  paintBoard();
  $('#intro').hidden = false;
  fitWords();
  if (scene) {
    // Behind the first screen, the hole the round goes on from.
    scene.setHole(courseFor(date)[half.length], dark.matches);
    fit();
    scene.look('overview', true);
  }
}

$('#agent-words').value = AGENT_WORDS;
/** The box of words for an agent is as tall as its text at this width, so that no line is cut. */
function fitWords() {
  const box = $('#agent-words');
  if (box.offsetParent === null) return;
  box.style.height = 'auto';
  box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
}
$('#agent-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(AGENT_WORDS);
    $('#agent-copy').textContent = 'Copied';
  } catch {
    $('#agent-words').select();
    $('#agent-copy').textContent = 'Select and copy';
  }
});
$('#agent-done').addEventListener('click', () => {
  save('dailylinks.agent', true);
  $('#agent').hidden = true;
});

// ---------- holes by others ----------
let others = [];
async function loadHoles() {
  const all = [];
  let cursor = null;
  for (let i = 0; i < 5; i++) {
    const res = await handroll.records.list({ kind: 'hole', cursor, limit: 100 });
    all.push(...res.records);
    cursor = res.cursor;
    if (!cursor) break;
  }
  others = all.map((r) => ({ id: r.id, data: r.data, problem: checkHole(r.data) }));
}

function paintHoles(error) {
  const list = $('#holes-list');
  $('#holes-empty').hidden = others.length > 0 || Boolean(error);
  $('#holes-state').textContent = error ? `Could not read the holes: ${error}` : '';
  list.replaceChildren(
    ...others.map((h) => {
      const li = document.createElement('li');
      const name = document.createElement('strong');
      name.textContent = h.data.title;
      const sub = document.createElement('small');
      if (h.problem) {
        sub.textContent = h.problem;
        sub.className = 'problem';
      } else sub.textContent = `Par ${h.data.par}${h.data.by ? `, by ${h.data.by}` : ''}`;
      li.append(name, sub);
      if (!h.problem) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'plain';
        b.textContent = 'Play';
        b.setAttribute('aria-label', `Play ${h.data.title}`);
        b.addEventListener('click', () => playHole(h.data));
        li.append(b);
      }
      return li;
    }),
  );
}

async function openHoles() {
  $('#holes').showModal();
  $('#holes-state').textContent = loaded ? '' : 'Reading the holes';
  try {
    await loadHoles();
    loaded = true;
    paintHoles();
  } catch (e) {
    paintHoles(e.message || e);
  }
}

function playHole(data) {
  if (!ready) return;
  sound.wake();
  kind = 'single';
  single = data;
  base = 0;
  kept = [];
  $('#holes').close();
  begin(createRound(RAPIER, [data]));
}

// ---------- the leaderboard ----------
const parOf = (day) => courseFor(day).reduce((a, h) => a + h.par, 0);
const signed = (n) => (n === 0 ? 'par' : `${n < 0 ? '−' : '+'}${Math.abs(n)}`);

/** The rounds that count, with this person's as this device has them: one on its way is played, not still to play. */
const played = () => [...tally.filter((r) => r.by !== me), ...[...rounds.values()].map(({ date, total }) => ({ by: me, date, total }))];

/** The table of the people in the app, on the first screen. Alone in it there is none. */
function paintBoard() {
  const today = localDate();
  const month = longTable(played(), people, me, today, parOf);
  const rows = long ? month : dayTable(played(), people, me, today);
  const shared = month.length > 1; // everybody in the day's table is in this one too
  $('#board').hidden = !shared;
  $('#empty').hidden = shared;
  // Only the owner's agents may be let in to a shared app, so nobody else is offered words for theirs.
  $('#agent').hidden = me !== null || load('dailylinks.agent', false);
  $('#board-day').setAttribute('aria-pressed', String(!long));
  $('#board-long').setAttribute('aria-pressed', String(long));
  $('#board-first').textContent = long ? 'Days won' : 'Strokes';
  $('#board-second').textContent = long ? 'Avg to\u00a0par' : 'To par';
  $('#board-rule').textContent = long
    ? 'Once two of you have played a day, its fewest strokes win it. A tie wins it for each.'
    : 'Your first round of the day counts. The day is the date where each of you is.';
  const par = parOf(today);
  const cell = (text, className) => Object.assign(document.createElement('td'), { textContent: text, className: className ?? '' });
  $('#board-rows').replaceChildren(
    ...rows.map((r) => {
      const tr = document.createElement('tr');
      if (r.you) tr.className = 'you';
      const place = cell('', r.place === 1 ? 'first' : '');
      if (r.place) place.append(Object.assign(document.createElement('span'), { textContent: `${r.place}${r.tied ? '=' : ''}` }));
      const name = Object.assign(document.createElement('th'), { scope: 'row', textContent: r.name });
      if (long ? !r.played : !r.place) {
        const none = cell(long ? 'No round yet' : 'Still to play', 'none');
        none.colSpan = 2;
        tr.append(place, name, none);
      } else if (long) tr.append(place, name, cell(r.won), cell(signed(Math.round(r.average * 10) / 10)));
      else tr.append(place, name, cell(r.total), cell(signed(r.total - par)));
      return tr;
    }),
  );
}
for (const [id, to] of [
  ['#board-day', false],
  ['#board-long', true],
])
  $(id).addEventListener('click', () => {
    long = to;
    paintBoard();
    fit();
  });

/** On the card of a round that counts: where it leaves this person today. */
function paintPlace() {
  const text = kind === 'daily' && date === localDate() ? standing(dayTable(played(), people, me, date)) : '';
  $('#card-place').hidden = !text;
  $('#card-place').textContent = text;
}

// ---------- records ----------
let reading = 0;
async function loadRounds() {
  const turn = ++reading;
  try {
    const who = await handroll.me();
    const records = [];
    // Newest first by their last change, which is never before the day they are of anywhere in the world begins.
    const since = Date.parse(daysBefore(localDate(), DAYS));
    let cursor;
    do {
      const page = await handroll.records.list({ kind: 'round', limit: 100, cursor });
      records.push(...page.records);
      cursor = page.records.at(-1)?.updated >= since ? page.cursor : null;
    } while (cursor);
    if (turn !== reading) return; // a later read has begun, and knows more
    const another = who.me.id !== me;
    me = who.me.id;
    save('dailylinks.me', me);
    people = who.people;
    tally = counted(records, me);
    const mine = new Map(tally.filter((r) => r.by === me).map((r) => [r.date, r]));
    for (const day of rounds.keys()) if (!mine.has(day) && day !== sending) rounds.delete(day); // somebody deleted it
    for (const [day, r] of mine) rounds.set(day, r);
    if (another && round && kind === 'daily') leave(); // it was begun as somebody else's
  } catch {
    /* a very first load with no connection cannot read the rounds: today counts until it can */
  }
  if (!round && !$('#intro').hidden) showIntro();
  if ($('#card').open) paintPlace();
  if ($('#holes').open) openHoles();
}
handroll.on('change', loadRounds);
handroll.on('write-failed', (e) => {
  $('#card-saved').textContent = `Could not save this round: ${e.message}`;
});
handroll.on('auth-required', () => {
  $('#card-saved').textContent = 'Sign in again (open the app from Handroll) to save rounds.';
});

// A lost graphics context is restored by the browser; the table is drawn again when it is.
canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
canvas.addEventListener('webglcontextrestored', wake);

// The loop stops itself when the page is hidden; it starts again when the page is shown.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) wake();
});
// A new day while the first screen shows: it turns to that day's course and round. A round being played goes on as its own day's.
setInterval(() => {
  if (!round && !$('#intro').hidden && localDate() !== date) showIntro();
}, 1000);
dark.addEventListener('change', () => {
  scene?.setScheme(dark.matches);
  wake();
});

// ---------- start ----------
async function init() {
  $('#today').textContent = longDate(localDate());
  paintSound();
  paintBoard();
  loadRounds();
  const why = unsupported();
  if (why) {
    $('#intro').hidden = true;
    $('#nogl').hidden = false;
    $('#nogl-text').textContent = why;
    return;
  }
  try {
    const [THREE, rapier, view] = await Promise.all([
      import('/_handroll/lib/three@0.187.0/index.js'),
      import('/_handroll/lib/rapier3d@0.21.0/index.js'),
      import('/_handroll/lib/view3d@1.0.0/index.js'),
    ]);
    RAPIER = rapier;
    scene = createScene(THREE, canvas, { dark: dark.matches, reduced, view });
  } catch (e) {
    $('#play').hidden = true;
    $('#failed').hidden = false;
    $('#failed').textContent = `The course could not be set up: ${e.message || e}. Reload to try again.`;
    return;
  }
  ready = true;
  $('#play').disabled = false;
  showIntro();
}
init();

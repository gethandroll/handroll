// Potshots on the page: whose turn it is and how they throw, the phone's own turn, what is heard, and what is kept. The
// rules are in sim.js, the opponent in brain.js, and scene.js draws.
import { handroll } from '/_handroll/client.js';
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { drag } from '/_handroll/lib/pointer@1.1.0/index.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { sprites } from '/_handroll/lib/sprites@1.0.0/index.js';
import { SIDES, drawings, nameplate } from './art.js';
import { read, rivalry, score } from './book.js';
import { LEVELS, newMemory, think } from './brain.js';
import { createView } from './scene.js';
import { HZ, KINDS, MOON, VEG, canAct, choose, health, hop, newMatch, pass, replay, settle, step, sway as swayOf, throwVeg, thrower, turnOf } from './sim.js';
import { NAMES, VOICES, best, facts, line } from './talk.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');

// ---- what this device keeps ----

/** What the phone had no room for, or may not store: it lasts until the app closes. */
const spare = new Map();
/**
 * Whose matches this phone keeps: a match under way, and finished ones not yet in the records, belong to who played them,
 * and two people may use one phone. Undefined until it is known who is here; null is the app's owner.
 */
let me;
const OWN = new Set(['match', 'unsent', 'states']);
const place = (key) => (OWN.has(key) && me ? `${key}.${me}` : key);
const load = (name, otherwise) => {
  const key = place(name);
  if (spare.has(key)) return spare.get(key) ?? otherwise;
  try { return JSON.parse(localStorage.getItem(`potshots.${key}`)) ?? otherwise; } catch { return otherwise; }
};
const keep = (name, value) => {
  const key = place(name);
  try {
    if (value === null) localStorage.removeItem(`potshots.${key}`);
    else localStorage.setItem(`potshots.${key}`, JSON.stringify(value));
    spare.delete(key);
    return true;
  } catch {
    spare.set(key, structuredClone(value));
    return false;
  }
};
/** The rules a kept match was played by: one from before they changed cannot be played again to where it was. */
const RULES = 1;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- sound ----

const sound = createSound({
  ...VOICES,
  throw: { hz: 260, to: 900, s: 0.16, wave: 'sine', noise: 0.55, gain: 0.3 },
  hop: { hz: 340, to: 620, s: 0.09, wave: 'triangle', gain: 0.2 },
  clink: { hz: [1900, 2500], s: 0.09, wave: 'triangle', gain: 0.12 },
  hurt: { hz: [1500, 900, 1200], s: 0.14, wave: 'square', noise: 0.4, gain: 0.16 },
  potato: { hz: 170, to: 44, s: 0.32, wave: 'triangle', noise: 0.35, gain: 0.55 },
  carrot: { hz: 520, to: 70, s: 0.26, wave: 'square', noise: 0.4, gain: 0.3 },
  drill: { hz: [95, 120], s: 0.5, wave: 'sawtooth', noise: 0.25, gain: 0.22, hold: 0.8 },
  pea: { hz: 900, to: 420, s: 0.07, wave: 'square', gain: 0.12 },
  boing: { hz: 240, to: 520, s: 0.12, wave: 'sine', gain: 0.2 },
  pod: { hz: [500, 700, 900, 1200], s: 0.16, wave: 'square', gain: 0.1 },
  beetroot: { hz: 230, to: 90, s: 0.2, wave: 'square', noise: 0.2, gain: 0.32 },
  broccoli: { hz: 120, to: 52, s: 0.42, wave: 'sine', noise: 0.6, gain: 0.55 },
  onion: { hz: [660, 622, 587, 554, 523], s: 0.9, wave: 'triangle', gain: 0.22, hold: 0.8 },
  garlic: { hz: [110, 104, 98], s: 0.7, wave: 'sawtooth', gain: 0.18, hold: 0.7 },
  chilli: { hz: 300, to: 1800, s: 0.7, wave: 'sawtooth', noise: 0.5, gain: 0.2 },
  grow: { hz: [180, 240, 300, 380, 480], s: 0.45, wave: 'triangle', gain: 0.3, hold: 0.8 },
  pumpkin: { hz: 130, to: 30, s: 0.95, wave: 'triangle', noise: 0.5, gain: 0.8, hold: 0.15 },
  crump: { hz: 90, to: 35, s: 0.5, noise: 0.8, gain: 0.6 },
  smash: { hz: [2600, 1700, 2200, 1200, 1500, 800], s: 0.6, wave: 'square', noise: 0.6, gain: 0.3, hold: 0.2 },
  cat: { hz: [520, 780, 700, 430], s: 0.5, wave: 'sawtooth', gain: 0.14, hold: 0.6 },
  far: { hz: [3000, 2300, 2700], s: 0.3, noise: 0.7, gain: 0.07 },
  tick: { hz: 1100, s: 0.05, wave: 'square', gain: 0.08 },
  turn: { hz: [523, 784], s: 0.18, wave: 'triangle', gain: 0.16, hold: 0.4 },
  win: { hz: [523, 659, 784, 1047, 784, 1047], s: 1.1, wave: 'square', gain: 0.13, hold: 0.8 },
});
const TUNE = { bpm: 148, wave: 'triangle', gain: 0.9, lead: 'C5 . E5 G5 . E5 A5 - G5 . E5 C5 . D5 E5 - F5 . A5 C6 . A5 G5 - E5 D5 C5 D5 E5 - . .', bass: 'C3 G2 C3 G2 A2 E3 A2 E3 C3 G2 C3 G2 G2 D3 G2 D3 F2 C3 F2 C3 C3 G2 C3 G2 G2 D3 G2 D3 C3 G2 C3 .', drums: 'k h s h k h s h' };
const MOONTUNE = { bpm: 126, wave: 'sawtooth', gain: 0.55, lead: 'A4 . . E4 A4 . C5 . B4 . . E4 G4 - . . F4 . . C4 F4 . A4 . G#4 . B4 . E5 - . .', bass: 'A2 . A2 A2 . A2 A2 . E2 . E2 E2 . E2 E2 . F2 . F2 F2 . F2 F2 . E2 . E2 E2 . E2 E2 .', drums: 'k . h . s . h h' };
const buzz = (ms) => { if (sound.effectsOn && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms); };

// ---- the match ----

const art = await sprites(drawings());
const view = createView(canvas, art, { calm });

/** @type {'title' | 'play' | 'replay' | 'end'} */
let screen = 'title';
let s = newMatch(freshSeed());
/** The match's own name, by which it is written down once. */
let name = '';
/** Who the second garden is: 'person', or a level of the phone's. */
let against = 'person';
let memory = newMemory();
let seconds = 0;
let kind = 'potato';
/** What each side has in its hand, so the phone passed across does not bring the other's along. */
let hands = ['potato', 'potato'];
let clock = 0;
let overFor = 0;
let told = null;
let slow = 0;
/** Each pot's aim, where the buttons and keys start, and its last throw: `{ angle, power, wind }`. */
let aims = fresh();
let last = {};
/** The pull under way, as it is drawn and thrown. */
const pull = { on: false, angle: 60, power: 0.5, kind: 'potato', last: null };

function freshSeed() { return crypto.getRandomValues(new Uint32Array(1))[0] >>> 1; }
function fresh() { return Array.from({ length: 6 }, (_, i) => ({ angle: i < 3 ? 60 : 120, power: 0.6 })); }
const phoneTurn = () => against !== 'person' && s.side === 1;
/** The turn of a person here; and whether their pot stands still, so that it can throw or hop. */
const mine = () => screen === 'play' && !phoneTurn() && s.phase === 'aim';
const mayAct = () => mine() && canAct(s);
/** What was asked for while the pot was still in the air, done when it lands. */
let wish = null;
const byButtons = () => load('buttons', false);

function begin(state, foe, called) {
  s = state;
  name = called;
  against = foe;
  memory = newMemory();
  [seconds, clock, overFor, told, kind, hands] = [0, 0, 0, null, 'potato', ['potato', 'potato']];
  aims = fresh();
  last = {};
  phone.thought = wish = null;
  problem('');
  pull.on = false;
  screen = 'play';
  view.load(s);
  sound.stop();
  if (s.round >= MOON) sound.start(MOONTUNE);
  show();
}

function start(foe, first) {
  begin(newMatch(freshSeed(), first), foe, crypto.randomUUID());
  takeUp();
  save();
}

/**
 * A match is its seed and its throws, which is what is kept of one under way, with the pot and the hops of the turn begun.
 * It is kept as each is made and not once it has landed: whoever leaves in the middle of a throw has thrown.
 */
function save() {
  if (screen !== 'play') return;
  if (stamp() !== mark) return overtaken();
  const turn = s.phase === 'aim' ? { who: s.who, hops: s.hops } : null;
  const kept = keep('match', { stamp: crypto.randomUUID(), rules: RULES, name, seed: s.seed, first: s.first, moves: s.moves, turn, against, seconds: Math.round(seconds), last, memory });
  mark = stamp();
  if (kept === roomy) return;
  roomy = kept;
  note();
}

/**
 * The match may be open in another window, or another match begun there. Each time it is kept it gets a stamp, and a window
 * whose own stamp is no longer the one kept has been overtaken: it writes nothing, and goes back to the title.
 */
let mark = null;
let roomy = true;
const stamp = () => load('match', null)?.stamp ?? null;
/** Takes the kept match, or its place, for this window. */
const takeUp = () => { mark = stamp(); };
function overtaken() {
  toTitle();
  problem('This match went on in another window.');
}
addEventListener('storage', (e) => {
  if (e.key !== `potshots.${place('match')}`) return;
  if (screen === 'play' && s.phase !== 'over' && stamp() !== mark) overtaken();
  else if (screen === 'title') gate();
});

async function goOn() {
  await known;
  const kept = keptMatch();
  if (!kept) { gate(); return problem('That match ended in another window.'); }
  const state = replay(kept.seed, kept.first, kept.moves);
  if (kept.turn) {
    choose(state, kept.turn.who);
    for (const way of kept.turn.hops) { hop(state, way); settle(state); }
    state.events.length = 0;
  }
  begin(state, kept.against, kept.name);
  takeUp();
  memory = kept.memory ?? memory;
  seconds = kept.seconds;
  last = kept.last ?? last;
  for (const [id, { angle, power }] of Object.entries(last)) aims[id] = { angle, power };
  // Closed on its last throw: the winners are seen, and the paper comes as it would have.
  if (s.phase === 'over') { view.event(s, { type: 'over' }); record(); }
}
function keptMatch() {
  const kept = load('match', null);
  return kept?.rules === RULES && Array.isArray(kept.moves) ? kept : null;
}

function release(how) {
  const { wind } = s;
  const who = thrower(s);
  const { angle, power } = how;
  if (!throwVeg(s, how.kind, angle, power)) return;
  last[who.id] = { angle, power, wind };
  aims[who.id] = { angle, power };
  save();
  if (screen !== 'play') return; // overtaken by another window
  tools();
  view.say(who, line(who.plant, 'turn'));
  voice(who);
  if (!phoneTurn() && screen === 'play') keep('taught', Math.min(9, load('taught', 0) + 1));
  hint();
}

// ---- the thrower's hand ----

/** The arrow sways for a pot in tears, so the moment of letting go counts. */
const sway = () => swayOf(thrower(s), performance.now());
let recent = [];
let held = { angle: 60, power: 0, on: false };

const reach = () => Math.min(170, canvas.clientWidth * 0.42);
function pulled(p) {
  const long = Math.hypot(p.dx, p.dy);
  held = { on: long > 18, angle: (Math.atan2(p.dy, -p.dx) * 180) / Math.PI, power: Math.min(1, Math.max(0.08, (long - 10) / reach())) };
  if (held.angle < -90) held.angle += 360;
  recent.push({ at: performance.now(), ...held });
  if (recent.length > 40) recent.shift();
}
let pulling = false;
drag(canvas, {
  start(p) { pulling = mine(); recent = []; if (pulling) pulled(p); },
  move(p) { if (pulling && mine()) pulled(p); },
  end(p, cancelled) {
    const was = pulling && mine();
    pulling = false;
    if (was && !cancelled) {
      pulled(p);
      let aim = held;
      // A finger slides a little as it lifts: what it held just before is what was meant.
      const now = performance.now();
      const steady = recent.findLast((r) => r.at < now - 45);
      if (steady?.on && Math.abs(steady.power - aim.power) < 0.05 && Math.abs(steady.angle - aim.angle) < 5) aim = steady;
      if (aim.on) soon(() => release({ kind, angle: aim.angle + sway(), power: aim.power }));
      else if (Math.hypot(p.dx, p.dy) < 12) tapped(p);
    }
    held = { ...held, on: false };
  },
});

const soon = (act) => { if (mayAct()) act(); else if (mine()) wish = act; };

/** A tap on another pot of the side hands it the turn. */
function tapped(p) {
  const near = s.pots.filter((pot) => !pot.out && pot.side === s.side && pot.id !== s.who).map((pot) => { const at = view.place(pot); return { pot, far: Math.hypot(at.x - p.x, at.y - 14 - p.y) }; }).sort((a, b) => a.far - b.far)[0];
  if (near?.far < 40) hand(near.pot.id);
}
function hand(id) {
  if (!mayAct()) return;
  if (!choose(s, id)) return say('This pot has hopped, so it throws.');
  save();
  sound.play('blip');
  if (load('taught', 0) === 3) keep('taught', 4);
  banner();
  hint();
}
function nextPot() {
  const own = s.pots.filter((p) => p.side === s.side && !p.out);
  if (own.length > 1) hand(own[(own.findIndex((p) => p.id === s.who) + 1) % own.length].id);
}

function nudge(what, by) {
  if (!mine()) return;
  const aim = aims[s.who];
  // Up is up on either side of the wall.
  if (what === 'angle') aim.angle = Math.max(-80, Math.min(260, aim.angle + (s.side ? -by : by)));
  else aim.power = Math.max(0.08, Math.min(1, aim.power + by * 0.01));
  nudged = true;
}
let nudged = false;
// A held button goes on, faster after a moment.
let holding = 0;
for (const button of document.querySelectorAll('[data-nudge]')) {
  const [what, by] = button.dataset.nudge.split(':');
  const stop = () => { clearTimeout(holding); };
  button.addEventListener('pointerdown', () => {
    stop();
    let n = 0;
    const again = () => { nudge(what, Number(by)); holding = setTimeout(again, ++n > 1 ? 55 : 320); };
    again();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, stop);
  // A key or a screen reader sends a click with no pointer.
  button.addEventListener('click', (e) => { if (e.detail === 0) nudge(what, Number(by)); });
}
const throwNow = () => { soon(() => release({ kind, angle: aims[s.who].angle + sway(), power: aims[s.who].power })); nudged = false; };
$('throw').addEventListener('click', throwNow);
for (const [id, way] of [['left', -1], ['right', 1]]) $(id).addEventListener('click', () => hopNow(way));
function hopNow(way) { soon(() => { if (hop(s, way)) save(); else say('No hops left this turn.'); }); }

addEventListener('keydown', (e) => {
  if (screen !== 'play' || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey) return;
  const fine = e.shiftKey ? 5 : 1;
  const on = document.activeElement?.closest?.('button');
  if (e.key === 'ArrowLeft') nudge('angle', s.side ? -fine : fine);
  else if (e.key === 'ArrowRight') nudge('angle', s.side ? fine : -fine);
  else if (e.key === 'ArrowUp') nudge('power', fine);
  else if (e.key === 'ArrowDown') nudge('power', -fine);
  else if (e.key === ' ' && !on && !e.repeat) throwNow();
  else if (e.code === 'KeyA' && !e.repeat) hopNow(-1);
  else if (e.code === 'KeyD' && !e.repeat) hopNow(1);
  else if (e.code === 'KeyB') openBasket();
  else if (e.code === 'KeyC' && !e.repeat) nextPot();
  else return;
  e.preventDefault();
});

// ---- the phone's turn ----

const phone = { thought: null, plan: null, wait: 0, t: 0 };

/** A little of the phone's turn, each frame: it thinks, hops, draws back, wavers and lets go. */
function playPhone(dt) {
  if (screen !== 'play' || !phoneTurn() || s.phase !== 'aim') return;
  if (!phone.thought) Object.assign(phone, { thought: think(s, against, memory), plan: null, wait: 0.5, t: 0 });
  if (!phone.plan) {
    const until = performance.now() + 5;
    while (performance.now() < until) {
      const { done, value } = phone.thought.next();
      if (done) { phone.plan = value; break; }
    }
  }
  phone.wait -= dt;
  if (!phone.plan || phone.wait > 0 || !canAct(s) || view.away) return;
  const { plan } = phone;
  if (plan.hops.length) { hop(s, plan.hops.shift()); save(); phone.wait = 0.25; return; }
  phone.t += dt;
  const t = Math.min(1, phone.t / 1.05);
  const ease = 1 - (1 - t) ** 3;
  Object.assign(pull, {
    on: true, kind: plan.kind, last: null,
    angle: 90 + (plan.angle - 90) * ease + Math.sin(phone.t * 7) * 7 * (1 - t),
    power: 0.1 + (plan.power - 0.1) * ease + Math.sin(phone.t * 5) * 0.05 * (1 - t),
  });
  if (phone.t > 1.3) { release(plan); phone.thought = null; }
}

// ---- what is said, and heard ----

const voice = (pot) => sound.play(pot.plant, { pitch: 0.92 + Math.random() * 0.16 });
let hush = 0;
function chat(pot, what, always) {
  if (!always && (clockNow < hush || Math.random() < 0.25)) return;
  hush = clockNow + 1.1;
  view.say(pot, line(pot.plant, what));
  voice(pot);
}
let clockNow = 0;

function hear(e) {
  switch (e.type) {
    case 'throw': sound.play('throw', { pitch: 0.7 + e.power * 0.6 }); break;
    case 'bang': sound.play(e.by); buzz(e.by === 'pumpkin' ? 120 : e.by === 'pea' ? 12 : 35); break;
    case 'bore': sound.play('drill'); break;
    case 'pod': sound.play('pod'); break;
    case 'boing': sound.play(e.heavy ? 'potato' : 'boing', { pitch: e.heavy ? 0.8 : 0.9 + Math.random() * 0.5, gain: e.heavy ? 0.7 : 1 }); break;
    case 'grow': sound.play('grow'); break;
    case 'land': sound.play('crump', { gain: Math.min(1.2, 0.3 + e.chunk.cells.length / 1500) }); buzz(40); break;
    case 'clink': sound.play('clink', { pitch: 0.9 + Math.random() * 0.3, gain: Math.min(1, e.speed / 250) }); break;
    case 'hop': sound.play('hop', { pitch: 0.9 + Math.random() * 0.25 }); break;
    case 'hurt': sound.play('hurt', { pitch: 1.3 - Math.min(0.7, e.n / 70) }); break;
    case 'smash': sound.play('smash'); buzz([60, 40, 60]); chat(e.pot, 'smash', true); break;
    case 'swat': sound.play('cat', { pitch: 1.3 }); chat(thrower(s), 'bat', true); break;
    case 'catleaves': sound.play('cat'); break;
    case 'gone': sound.play('far'); break;
    case 'cry': chat(e.pot, 'cry'); break;
    case 'hot': chat(e.pot, 'hot', true); break;
    case 'flee': chat(e.pot, 'flee'); break;
    case 'moon': sound.start(MOONTUNE); break;
    case 'over': {
      sound.stop();
      sound.play('win');
      const winners = s.pots.filter((p) => p.side === s.winner && !p.out);
      if (winners.length) setTimeout(() => chat(winners[0], 'win', true), 900);
      break;
    }
    default:
  }
}

/** Who has something to say about the throw just over. */
function remark(t) {
  if (!t?.veg || t.smashed.length || t.lost !== undefined || t.swat) return;
  const by = s.pots[t.who];
  if (t.dealt >= 20 && Math.random() < 0.6) chat(by, 'hit');
  else if (t.dealt) { const struck = s.pots.find((p) => t.hit & (1 << p.id) && !p.out); if (struck) chat(struck, 'hurt'); }
  else if (t.own && !by.out) chat(by, 'own', true);
  else if (Math.random() < 0.6) chat(by, 'miss');
  else { const foes = s.pots.filter((p) => p.side !== t.side && !p.out); chat(foes[Math.floor(Math.random() * foes.length)], 'near'); }
}

// ---- a step and a frame ----

function advance() {
  clockNow += 1 / HZ;
  if (screen === 'end' || screen === 'title') return;
  if (screen === 'replay' && s.phase === 'fly') { slow += 0.55; if (slow < 1) return; slow -= 1; }
  const [phase, moves] = [s.phase, s.moves.length];
  view.before(s);
  step(s);
  for (const e of s.events) { view.event(s, e); hear(e); }
  s.events.length = 0;
  if (phase === 'aim' && s.phase === 'fly' && s.moves.length > moves) { hint(); save(); }
  if (screen === 'play') {
    seconds += 1 / HZ;
    if (wish && mayAct()) { const act = wish; wish = null; act(); }
    if (phase === 'fly' && s.phase !== 'fly') { view.keepTrail(s.log[s.log.length - 1]); remark(s.log[s.log.length - 1]); turnOver(); }
    if (s.phase === 'over') { overFor += 1 / HZ; if (overFor > 2.6) finish(); }
    else tickClock();
  } else if (s.phase !== 'fly' && phase === 'fly') overFor = 0;
  if (screen === 'replay' && s.phase !== 'fly' && s.moves.length > told.turn) { overFor += 1 / HZ; if (overFor > 1.4) showEnd(); }
}

function turnOver() {
  clock = 0;
  wish = null;
  pull.on = false;
  if (s.phase === 'over') { record(); if (screen === 'play') show(); return; }
  kind = s.ammo[s.side][hands[s.side]] ? hands[s.side] : 'potato';
  nudged = false;
  save();
  show();
  sound.play('turn', { pitch: s.side ? 0.84 : 1 });
}

const CLOCK = 40;
function tickClock() {
  if (against !== 'person' || !load('clock', true) || s.phase !== 'aim' || document.querySelector('dialog[open]')) return;
  const [was, now] = [Math.ceil(CLOCK - clock), Math.ceil(CLOCK - (clock += 1 / HZ))];
  if (was !== now && now <= 10) { if (now > 0) sound.play('tick'); banner(); }
  if (now <= 0 && canAct(s)) { pulling = false; pass(s); save(); tools(); say('Too slow! The turn goes by.'); }
}

let shownPull = '';
function draw(part) {
  const now = performance.now();
  const dt = Math.min(0.05, (now - (draw.at ?? now)) / 1000);
  draw.at = now;
  playPhone(dt);
  if (screen === 'replay') showThrow(dt);
  else if (!phoneTurn()) {
    const buttons = mine() && (byButtons() || nudged) && !held.on;
    const aim = buttons ? aims[s.who] : held;
    pull.on = mine() && (buttons || (pulling && held.on));
    if (pull.on) Object.assign(pull, { angle: aim.angle + sway(), power: aim.power, kind, last: last[s.who] });
  } else if (s.phase !== 'aim') pull.on = false;
  readout();
  view.draw(s, part, dt, pull);
}

const degrees = (angle, side) => Math.round(side ? 180 - angle : angle);
function readout() {
  const on = pull.on && screen === 'play' && !phoneTurn();
  const text = on ? `${degrees(pull.angle, s.side)}°|${Math.round(pull.power * 100)}%` : '';
  if (text === shownPull) return;
  shownPull = text;
  $('readout').hidden = !on;
  if (!on) return;
  [$('read-angle').textContent, $('read-power').textContent] = text.split('|');
  const l = last[s.who];
  const blew = (wind) => (wind ? `${wind < 0 ? '←' : '→'}${Math.abs(wind)}` : 'no wind');
  $('read-last').textContent = l ? `last time ${degrees(l.angle, s.side)}° ${Math.round(l.power * 100)}%, ${blew(l.wind)}` : '';
}

const loop = createLoop(advance, draw, { hz: HZ, onHide: () => { pulling = false; held.on = false; } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { draw.at = undefined; loop.start(); } });

// ---- what is written over it ----

const say = (text) => { $('live').textContent = text; if (screen === 'play') { $('hint').textContent = text; $('hint').hidden = false; clearTimeout(say.off); say.off = setTimeout(hint, 2200); } };

function show() {
  $('stage').dataset.screen = screen;
  const on = screen === 'play';
  $('title').hidden = screen !== 'title';
  $('end').hidden = screen !== 'end';
  $('hud').hidden = screen === 'title' || screen === 'end';
  $('bar').hidden = !on;
  $('nudges').hidden = !byButtons();
  const room = screen === 'title' ? Math.min($('ways').offsetHeight + 10, canvas.clientHeight * 0.45) : screen === 'end' ? 0 : screen === 'replay' ? 40 : $('bar').offsetTop > 0 ? $('bar').offsetHeight : 0; // beside the garden, not under it
  $('hint').style.bottom = `${room + 10}px`;
  view.resize(room);
  if (screen !== 'play') $(screen === 'title' ? 'heads' : 'end').append($('notice'), $('signed-out'));
  if (screen === 'title' || screen === 'end') { $('who').hidden = true; $('hint').hidden = true; return; }
  meters();
  banner();
  hint();
  tools();
}

function meters() {
  for (const el of document.querySelectorAll('.side')) el.querySelector('i').style.transform = `scaleX(${health(s, Number(el.dataset.side)) / 300})`;
  const { wind } = s;
  $('wind-force').textContent = Math.abs(wind);
  $('wind').querySelector('svg').style.transform = wind ? `scaleX(${wind < 0 ? -1 : 1}) scale(${0.7 + Math.abs(wind) * 0.04})` : 'scale(0.4, 0.4)';
  $('wind-words').textContent = wind ? `Wind ${Math.abs(wind)} to the ${wind < 0 ? 'left' : 'right'}` : 'No wind';
}

const foeName = () => LEVELS[against]?.name;
const sideName = (side) => (side && against !== 'person' ? foeName() : SIDES[side].name);
function banner() {
  const el = $('who');
  const left = Math.ceil(CLOCK - clock);
  const late = against === 'person' && load('clock', true) && left <= 10 && s.phase === 'aim';
  el.hidden = s.phase === 'over';
  el.dataset.side = s.side;
  el.toggleAttribute('data-late', late);
  const pot = NAMES[thrower(s).plant];
  el.textContent = screen === 'replay' ? told.title : late ? `${pot}, ${left}!` : phoneTurn() ? `${foeName()}: ${pot}` : `${sideName(s.side)}: ${pot}`;
  if (s.phase === 'aim' && banner.said !== `${s.turns} ${pot}`) {
    banner.said = `${s.turns} ${pot}`;
    $('live').textContent = `${el.textContent}. ${$('wind-words').textContent}. ${SIDES[0].name} has ${Math.ceil(health(s, 0))}, ${sideName(1)} ${Math.ceil(health(s, 1))}.`;
  }
}

/** What to do, for whoever has not done it yet. */
function hint() {
  const taught = load('taught', 0);
  const el = $('hint');
  const text = !mayAct() ? '' : s.round === MOON && taught > 2 ? 'Harvest moon! Every hit does half as much again.' : byButtons() ? (taught ? '' : 'Set the arrow, then Throw.') : taught === 0 ? 'Pull back anywhere, and let go' : taught === 1 ? 'Same pull, same throw: remember the numbers' : taught === 2 ? `Tap the ${VEG[kind].name.toLowerCase()} to throw something else` : taught === 3 ? 'Tap another of your pots, and it throws instead' : s.cat.awake && !s.cat.away && taught < 9 ? 'The cat is awake. It bats back what comes near.' : '';
  el.hidden = !text;
  el.textContent = text;
}

function tools() {
  const on = mine();
  $('bar').toggleAttribute('data-off', !on);
  for (const id of ['left', 'right', 'veg', 'throw']) $(id).disabled = !on;
  [...$('hops').children].forEach((dot, i) => dot.toggleAttribute('data-gone', i >= s.hopsLeft));
  const has = s.ammo[on || against === 'person' ? s.side : 0][kind];
  if (tools.kind !== kind) { tools.kind = kind; $('veg-art').replaceChildren(art.canvas(kind)); $('veg-name').textContent = VEG[kind].name; }
  $('veg-left').textContent = has === Infinity ? 'endless' : `${has} left`;
}
// The tools and the meters follow the match without being told of each change.
let looked = '';
setInterval(() => {
  if (screen !== 'play') return;
  const now = [s.phase, s.turns, s.hopsLeft, kind, health(s, 0), health(s, 1), phoneTurn(), canAct(s)].join();
  if (now === looked) return;
  looked = now;
  tools();
  meters();
  if (s.phase !== 'aim' || canAct(s)) { hint(); }
  $('who').hidden = s.phase !== 'aim';
}, 120);

// ---- the basket ----

function openBasket() {
  if (!mine()) return;
  $('basket-list').replaceChildren(...KINDS.map((name) => {
    const button = document.createElement('button');
    button.type = 'button';
    const has = s.ammo[s.side][name];
    button.disabled = !has;
    button.setAttribute('aria-pressed', String(name === kind));
    const words = document.createElement('span');
    const title = document.createElement('b');
    title.append(VEG[name].name);
    const picture = document.createElement('span');
    picture.className = 'has';
    picture.append(art.canvas(name));
    if (has !== Infinity) { const n = document.createElement('i'); n.textContent = has; n.setAttribute('aria-label', `${has} left`); n.setAttribute('role', 'img'); picture.append(n); }
    const does = document.createElement('small');
    does.textContent = VEG[name].does;
    words.append(title, does);
    button.append(picture, words);
    button.addEventListener('click', () => { kind = hands[s.side] = name; $('basket').close(); tools(); sound.play('blip'); if (load('taught', 0) === 2) keep('taught', 3); hint(); });
    return button;
  }));
  $('basket').showModal();
}
$('veg').addEventListener('click', openBasket);

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.shut').addEventListener('click', () => dialog.close());
  // A tap beside a sheet puts it away.
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
}
$('menu-open').addEventListener('click', () => {
  $('set-sound').checked = sound.effectsOn;
  $('set-music').checked = sound.musicOn;
  $('set-buttons').checked = byButtons();
  $('set-clock').checked = load('clock', true);
  $('menu').showModal();
});
$('set-sound').addEventListener('change', (e) => { sound.effectsOn = e.target.checked; });
$('set-music').addEventListener('change', (e) => { sound.musicOn = e.target.checked; });
$('set-buttons').addEventListener('change', (e) => { keep('buttons', e.target.checked); show(); });
$('set-clock').addEventListener('change', (e) => { keep('clock', e.target.checked); clock = 0; banner(); });
$('menu-how').addEventListener('click', () => { $('menu').close(); $('how').showModal(); });
$('how-open').addEventListener('click', () => $('how').showModal());
$('quit').addEventListener('click', () => { $('menu').close(); toTitle(); });

// ---- the front gate ----

let matches = [];
const FOES = { easy: ['daisy', 'Easy'], fair: ['cactus', 'Fair'], fierce: ['flytrap', 'Fierce'] };
const foeButtons = Object.entries(FOES).map(([level, [plant, how]]) => {
  const button = document.createElement('button');
  button.type = 'button';
  const name = document.createElement('b');
  name.textContent = LEVELS[level].name;
  const small = document.createElement('small');
  button.append(art.canvas(plant), name, small);
  button.addEventListener('click', () => anew(level));
  return { level, how, button, small };
});
$('foes').append(...foeButtons.map((f) => f.button));
$('nameplate').innerHTML = nameplate(); // our own drawing, from art.js
$('two').addEventListener('click', () => anew('person'));
/** A new match takes the place of the kept one, wherever that was begun, which is worth a question once anything was thrown. */
let wanted = [];
async function anew(...match) {
  await known;
  wanted = match;
  if (!keptMatch()?.moves.length) start(...match);
  else $('fresh').showModal();
}
$('fresh-yes').addEventListener('click', () => { $('fresh').close(); start(...wanted); });
$('go-on').addEventListener('click', goOn);
$('sound').addEventListener('click', () => { const on = !sound.effectsOn; sound.effectsOn = on; sound.musicOn = on; gate(); });

function gate() {
  // Until it is known who is here, nobody is offered a match that may be another's.
  const waits = me !== undefined && Boolean(keptMatch());
  $('go-on').hidden = !waits;
  $('two').classList.toggle('big', !waits);
  $('empty').hidden = matches.length > 0;
  const text = rivalry(matches) || matches[0]?.story || '';
  $('rivals').hidden = !text;
  $('rivals').textContent = text;
  // Records may be written by others, at any length: a long story scrolls in its slip, by keys too.
  requestAnimationFrame(() => { const el = $('rivals'); if (el.scrollHeight > el.clientHeight + 1) el.tabIndex = 0; else el.removeAttribute('tabindex'); });
  for (const { level, how, small } of foeButtons) {
    const beaten = score(matches, level).won;
    small.textContent = beaten ? `${how}, beaten ${beaten}×` : how;
  }
  $('sound').textContent = sound.effectsOn ? 'Sound on' : 'Sound off';
  $('sound').setAttribute('aria-pressed', String(sound.effectsOn));
}
function toTitle() {
  screen = 'title';
  pull.on = false;
  s = newMatch(freshSeed());
  view.load(s);
  sound.start(TUNE);
  gate();
  show();
}

// ---- the end ----

/** Writes the match down the moment it is decided: the paper comes later, and nobody has to wait for it. */
function record() {
  if (stamp() !== mark) return overtaken();
  told = best(s);
  told.from = { seed: s.seed, first: s.first, moves: s.moves };
  told.winner = s.winner;
  const match = { match: name, against, winner: s.winner < 0 ? 'nobody' : SIDES[s.winner].number, throws: s.moves.length, seconds: Math.round(seconds), headline: told.title, story: told.text };
  // From here it is the paper's: out of the garden, and on the list to be written down, in one go.
  keep('match', null);
  mark = null;
  keep('unsent', [...unsent(), match]);
  matches = [{ ...match, mine: true }, ...matches.filter((m) => m.match !== name)];
  problem('');
  void send(name);
}

function finish() {
  $('end-title').textContent = s.winner < 0 ? 'Everybody in pieces' : `${sideName(s.winner)} ${against === 'person' ? 'wins' : s.winner ? 'wins again' : 'wins'}`.replace('Number 7 wins', against === 'person' ? 'Number 7 wins' : `Number 7 beats ${foeName()}`);
  if (s.winner === 1 && against !== 'person') $('end-title').textContent = `${foeName()} wins`;
  $('end-headline').textContent = told.title;
  $('end-story').textContent = told.text;
  $('paper-date').textContent = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' }).format(new Date());
  const [a, b] = [facts(s, 0), facts(s, 1)];
  $('end-facts').replaceChildren(...a.map(([label, value], i) => {
    const row = document.createElement('tr');
    const cells = i ? [label, value, b[i][1]] : ['', '7', '9'];
    cells.forEach((text, k) => { const cell = document.createElement(k || !i ? 'td' : 'th'); if (cell.localName === 'th') cell.scope = 'row'; cell.textContent = text; row.append(cell); });
    return row;
  }));
  const minutes = Math.max(1, Math.round(seconds / 60));
  $('end-rivals').textContent = [`${s.moves.length} throws in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`, against === 'person' ? rivalry(matches) : `You ${score(matches, against).won}, ${foeName()} ${score(matches, against).lost}.`].join(' ');
  $('end').dataset.side = s.winner;
  $('replay').hidden = told.turn < 0;
  showEnd();
  $('live').textContent = `${$('end-title').textContent}. ${told.title}. ${told.text}`;
}

/**
 * The paper comes up by itself, while a thumb may still be busy with the garden. So its buttons sleep until no finger has
 * touched the screen for most of a second: a tap meant for the game wakes nothing and presses nothing.
 */
let wakes = 0;
function showEnd() {
  screen = 'end';
  overFor = 0;
  show();
  sound.start(TUNE);
  sleep();
}
function sleep() {
  $('end-buttons').inert = true;
  clearTimeout(wakes);
  wakes = setTimeout(() => { $('end-buttons').inert = false; }, 1100);
}
for (const type of ['pointerdown', 'pointerup']) addEventListener(type, () => { if (screen === 'end' && $('end-buttons').inert) sleep(); }, true);

$('again').addEventListener('click', () => anew(against, 1 - told.from.first));
$('leave').addEventListener('click', toTitle);

/** Shows the match's best throw once more, slowly: the match played to that turn, and the throw made again. */
$('replay').addEventListener('click', () => {
  const { seed, first, moves } = told.from;
  s = turnOf(seed, first, moves, told.turn);
  screen = 'replay';
  overFor = 0;
  phone.t = 0;
  phone.hops = [...moves[told.turn][0]];
  view.load(s);
  sound.stop();
  show();
});
function showThrow(dt) {
  if (s.phase !== 'aim' || s.moves.length > told.turn) { pull.on = false; return; }
  if (!canAct(s)) return;
  const [, name, angle, power] = told.from.moves[told.turn];
  if (phone.hops.length) { hop(s, phone.hops.shift()); return; }
  phone.t += dt;
  const t = Math.min(1, phone.t / 1.1);
  Object.assign(pull, { on: true, kind: name, angle, power: 0.1 + (power - 0.1) * t, last: null });
  if (phone.t > 1.4) { throwVeg(s, name, angle, power); pull.on = false; }
}

// ---- records ----

/**
 * Finished matches that the records are not known to hold. Each stays here until it has been read back from them: a write
 * may wait in the queue for days, and then be refused. `states` says of each, by its name, that it `waits` in the queue, or
 * what it was refused for.
 */
const unsent = () => load('unsent', []);
const states = () => load('states', {});
const tell = (match, state) => keep('states', { ...states(), [match]: state });
function settled(match) {
  keep('unsent', unsent().filter((m) => m.match !== match));
  const { [match]: _, ...others } = states();
  keep('states', others);
}

/** The line on the title and on the paper: what went wrong, or what waits. */
let trouble = '';
let unreached = false; // the last try to write a match down got no answer
let queued = 0;
function problem(text) { trouble = text; note(); }
function note() {
  const refused = unsent().map((m) => states()[m.match]).find((state) => state?.refused);
  const text = !roomy && keptMatch() ? 'This phone has no room to keep the match. It lasts until you close Potshots.'
    : trouble || (refused ? `A match was not saved: ${refused.refused} It is kept on this phone.`
      : unreached ? 'The last match is not saved yet. It is kept on this phone, and tried again when you open Potshots.'
        // Signed out, the slip that says so says what waits, too.
        : queued && $('signed-out').hidden ? 'Kept on this phone. It is sent when there is a connection.' : '');
  if ($('notice-text').textContent !== text) $('notice-text').textContent = text;
  $('try-again').hidden = trouble !== '' || !(refused || unreached);
  $('notice').hidden = !text;
}
$('try-again').addEventListener('click', () => {
  for (const { match } of unsent()) if (states()[match]?.refused) tell(match, undefined);
  void sync();
});

/** One window at a time, so that a match is written down once. */
const alone = (act) => (navigator.locks ? navigator.locks.request('potshots.send', act) : act());
/**
 * Writes down what waits. Only `fresh`, the match just over, is sure not to be in the book yet: one from before may have
 * been written while the app closed, with nobody left to hear of it, so it waits until the book has been read.
 */
const send = (fresh) => alone(async () => {
  for (const next of unsent()) {
    if (states()[next.match] || (next.match !== fresh && !booked)) continue;
    if (booked?.has(next.match)) { settled(next.match); continue; }
    try {
      const { queued: waits } = await handroll.records.create('match', next);
      unreached = false;
      if (waits) {
        tell(next.match, 'waits');
        queued = Math.max(1, queued);
      } else {
        booked?.add(next.match);
        settled(next.match);
      }
    } catch (e) {
      // Refused for what it is, it would be refused again: it is kept, for the person to try. Else it is tried at each opening.
      if ([400, 403, 409, 413, 422].includes(e.status)) tell(next.match, { refused: e.message });
      else { unreached = true; break; }
    }
  }
  note();
});
/** The matches in the book, by name, once it has been read. */
let booked = null;
const { me: whoami } = handroll;

/** Takes note of who is here. Someone else than a moment ago finds the title, and their own matches. */
function setPerson(id) {
  if (id === me) return;
  const first = me === undefined;
  me = id;
  booked = null;
  matches = [];
  keep('person', id);
  if (!first && screen !== 'title') toTitle();
  else if (screen === 'title') gate();
  note();
}
/** Who is here, asked once at the start: whoever was last, when nothing answers for a while. */
const lastPerson = () => { if (me === undefined) setPerson(load('person', null)); };
const known = Promise.race([whoami().then((who) => setPerson(who.me?.id ?? null)), new Promise((done) => setTimeout(done, 2500))]).then(lastPerson, lastPerson);

/**
 * The names of the newest matches as the server itself has them, or null with no answer. The phone's worker gives a list
 * it kept when there is no connection, or when the server takes longer than five seconds.
 */
const newest = () => fetch('/api/records?kind=match&limit=100', { cache: 'no-store', signal: AbortSignal.timeout(20_000) })
  .then(async (res) => (res.ok ? (await res.json()).records.map((r) => r.data.match) : null)).catch(() => null);

async function readMatches() {
  await known;
  try {
    await whoami().then((who) => setPerson(who.me?.id ?? null), () => {});
    // While a write is on its way the list shows it as if it were in the book, and it may still be refused: only a book
    // opened with nothing in the queue is taken at its word. What waited before that, and is not in it, was let go.
    const sure = unsent().length > 0 && (await handroll.queue.count()) === 0;
    const waited = unsent().filter((m) => states()[m.match] === 'waits').map((m) => m.match);
    const all = [];
    let cursor = null;
    do {
      const page = await handroll.records.list({ kind: 'match', cursor, limit: 100 });
      all.push(...page.records);
      cursor = page.cursor;
    } while (cursor && all.length < 1000);
    const there = sure ? await newest() : null;
    // With no answer the book is as it was last read: good enough to hand a match to the queue by, but proof of nothing missing.
    booked = sure ? new Set([...(there ?? []), ...all.filter((r) => !r.pending).map((r) => r.data.match)]) : null;
    if (booked) {
      for (const { match } of unsent()) if (booked.has(match)) settled(match);
      for (const match of there ? waited : []) if (!booked.has(match) && states()[match] === 'waits') tell(match, { refused: 'It was not taken.' });
    }
    matches = read(all, unsent(), me);
    unreached = false;
    $('signed-out').hidden = true;
    if (screen === 'title') gate(); // `send` says how matches stand, once what is not in the book is written down
  } catch {
    // A first opening with no connection: the tally waits for the next `change`, and so does a match not yet written down.
    // One the queue has is on its way, and one refused says so itself.
    unreached = unsent().some((m) => !states()[m.match]);
    note();
  }
}
/** The book first, and then what is not in it. */
const sync = () => readMatches().then(() => send());
handroll.on('change', sync);
handroll.on('queue', ({ count }) => { queued = count; note(); });
handroll.on('write-failed', (e) => {
  // Another person's, still in this phone's queue, is told to them when they are back and their book lacks it.
  const match = e.request?.body?.data?.match;
  if (!unsent().some((m) => m.match === match)) return;
  tell(match, { refused: e.message });
  note();
});
// Seen on the title and on the paper, whichever is up.
handroll.on('auth-required', () => { $('signed-out').hidden = false; note(); });

addEventListener('resize', show);
show(); // the title is hidden until here: a button seen before it is heard would lose the tap
toTitle();
void sync();
void handroll.queue.count().then((count) => { queued = count; note(); });
loop.start();

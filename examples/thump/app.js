import { handroll } from '/_handroll/client.js';
import * as B from './beat.js';
import { bodyOf, creature } from './creature.js';
import { createEngine, print, ready } from './engine.js';
import { EFFECTS } from './fx.js';
import { KIT, KIT_RATE, callOf, groupOf, make } from './kit.js';
import { LONGEST, msOf, readWav, take, wavOf } from './sound.js';
import { createRemote, createStore, openDisk } from './store.js';

const $ = (id) => document.getElementById(id);
/** An element: attributes by name, `on…` handlers, then its children. */
function h(tag, attributes = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || (value === false && !name.startsWith('aria-'))) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else el.setAttribute(name, value === true && !name.startsWith('aria-') ? '' : value);
  }
  el.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
const button = (label, onclick, attributes = {}) => h('button', { type: 'button', onclick, ...attributes }, label);
const seconds = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1, minimumFractionDigits: 1 });

/** Each pad's ground, its creature and what is written on it. */
const INKS = [
  ['#ff7a00', '#1b0033', '#1b0033'], ['#c8ff00', '#6a00ff', '#1b0033'], ['#ffffff', '#ff1f3d', '#1b0033'], ['#1f2bff', '#00f0d8', '#ffffff'],
  ['#00d95f', '#1b0033', '#1b0033'], ['#1b0033', '#ffe600', '#ffffff'], ['#ffe600', '#1f2bff', '#1b0033'], ['#ff1f3d', '#ffffff', '#1b0033'],
  ['#4cd2ff', '#ff1f3d', '#1b0033'], ['#6a00ff', '#ff9d00', '#ffffff'], ['#1b0033', '#ff52c8', '#ffffff'], ['#00f0d8', '#6a00ff', '#1b0033'],
  ['#ffe600', '#ff1f3d', '#1b0033'], ['#1b0033', '#c8ff00', '#ffffff'], ['#4cd2ff', '#1f2bff', '#1b0033'], ['#ff7a00', '#ffffff', '#1b0033'],
];
const inked = (el, i) => ['ground', 'ink', 'word'].forEach((name, k) => el.style.setProperty(`--${name}`, INKS[i][k]));

// ---- what is on the screen ----

let beat = B.STARTS.strut();
let id = null; // the saved beat on the screen; null for one nothing was changed in yet
let touched = false;
let mode = 'pads';
let chosen = 0; // the pad that Steps and Sound are about
let bar = 0;
let soft = false;
let armed = false; // taps go into the loop
let history = [];
let layer = null; // what a slider changed last: one drag is undone at once
let tapping = null; // `{ from, hits }`: where the history stood when tapping in began, and the hits since
let recording = null; // `{ i, state: 'wait' | 'live', held }`
let sent = 0; // when the last change was saved
let lost = false; // the beat on the screen was deleted elsewhere

const local = {
  get: (key) => {
    try {
      return localStorage.getItem(`thump.${key}`);
    } catch {
      return null;
    }
  },
  set: (key, value) => {
    try {
      localStorage.setItem(`thump.${key}`, value);
    } catch {}
  },
};

// ---- sounds ----

const sounds = new Map(); // by what a pad names: ready to play, 'loading' or 'lost'
const bodies = new Map();
const soundOf = (pad) => {
  const s = pad.sound && sounds.get(pad.sound);
  return typeof s === 'object' ? s : undefined;
};
const kitName = (ref) => (ref?.startsWith('kit:') ? ref.slice(4) : null);
const nameOf = (ref) => {
  if (!ref) return 'Empty';
  const kit = kitName(ref);
  if (kit) return KIT.includes(kit) ? callOf(kit) : 'Unknown';
  return store.sound(ref)?.name ?? 'Missing';
};

/** Another kind of sound file, such as one an agent put there: the browser reads it, and two channels become one. */
async function decoded(bytes) {
  const buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes.slice(0));
  const data = new Float32Array(Math.min(buffer.length, 60 * buffer.sampleRate));
  for (let c = 0; c < buffer.numberOfChannels; c++) buffer.getChannelData(c).subarray(0, data.length).forEach((v, i) => (data[i] += v / buffer.numberOfChannels));
  return ready(data, buffer.sampleRate);
}

async function load(ref) {
  if (!ref || typeof sounds.get(ref) === 'object' || sounds.get(ref) === 'loading') return;
  const kit = kitName(ref);
  if (kit) {
    sounds.set(ref, KIT.includes(kit) ? ready(make(kit), KIT_RATE, groupOf(kit)) : 'lost');
    return;
  }
  sounds.set(ref, 'loading');
  try {
    const bytes = await store.bytes(ref);
    const wav = readWav(bytes);
    sounds.set(ref, wav ? ready(wav.data, wav.rate) : await decoded(bytes));
  } catch {
    sounds.set(ref, 'lost');
  }
  draw();
}
const loadAll = () => beat.pads.forEach((p) => p.sound && !KIT.includes(kitName(p.sound)) && (sounds.get(p.sound) !== 'lost' || store.sound(p.sound)) && load(p.sound));

/** The picture of a pad's sound: of the part that is played, the way round it is played. */
function bodyFor(pad) {
  const sound = soundOf(pad);
  if (!sound) return null;
  const key = [pad.sound, pad.start, pad.end, pad.back].join(' ');
  if (!bodies.has(key)) {
    const at = (ms) => Math.round((ms / 1000) * sound.rate);
    const part = sound.data.slice(at(pad.start), pad.end === null ? undefined : at(pad.end));
    bodies.set(key, bodyOf(pad.back ? part.reverse() : part));
  }
  return bodies.get(key);
}

// ---- the beat ----

const engine = createEngine({
  beat: () => beat,
  soundOf,
  click: () => armed && local.get('click') !== 'off',
  sounded: (i) => shout(i),
  stopped(why) {
    arm(false);
    handroll.wakeLock.release();
    if (why) say('Something else took the sound. Press Play to go on.', { key: 'sound', stays: true });
    drawPlay();
    $('head').hidden = true;
    for (const el of document.querySelectorAll('.now')) el.classList.remove('now');
  },
});

/** Changes the beat on the screen, and keeps it. Changes with the same `group` are undone together. */
function edit(next, group = null) {
  if (B.same(next, beat)) return;
  if (!group || group !== layer) history.push(beat);
  if (history.length > 500) history.shift();
  layer = group;
  unsay('tapped');
  put(next);
}
function put(next) {
  touched = true;
  beat = next;
  if (id) store.change(id, beat);
  else opened(store.add(beat));
  engine.tempo();
  draw();
}
function opened(next) {
  id = next;
  if (!id) return;
  local.set('open', id);
  lost = false;
  unsay('gone');
}
function undo() {
  const was = history.pop();
  if (!was) return;
  layer = null;
  // A hit taken out again while tapping in is not one of the take.
  if (armed) tapping = { from: Math.min(tapping.from, history.length), hits: Math.min(tapping.hits, Math.max(0, history.length - tapping.from)) };
  put(was);
}
/** Shows another beat. One that nothing was changed in is not kept. */
function show(next, nextId) {
  engine.stop();
  beat = next;
  opened(nextId);
  touched = !!nextId;
  history = [];
  layer = null;
  bar = 0;
  loadAll();
  draw();
}

/** What another phone, another window or an agent changed is on the screen too, and in every step of the undo. */
function follow() {
  const e = id && store.beat(id);
  if (e) {
    if (e.id !== id) opened(e.id);
    if (!B.same(e.beat, beat)) {
      history = history.map((was) => B.merge(beat, was, e.beat));
      beat = e.beat;
      engine.tempo();
      say('This beat was changed on another phone or by an agent.', { key: 'news' });
    }
  } else if (id && !lost) {
    lost = true;
    opened(null);
    say(`“${beat.title}” was deleted on another phone.`, { key: 'gone', label: 'Keep it', fn: () => id || put({ ...beat }), stays: true });
  } else if (!id && !touched && store.state.read) {
    const [first] = store.beats();
    if (first && !engine.playing) return show(first.beat, first.id);
  }
  loadAll();
  draw();
}

// ---- words to the person ----

const words = []; // the last one shows; one that stays shows again when those after it are gone
/** Says something for eight seconds, or with `stays` until it is closed or no longer true. `fn` is what `label` does. */
function say(text, { key = 'said', label, fn, stays = false } = {}) {
  unsay(key);
  const box = document.querySelector('dialog[open]');
  words.push({ box, key, text, label, fn, timer: stays ? 0 : setTimeout(() => unsay(key), 8000) });
  drawWords();
}
function unsay(key) {
  const i = words.findIndex((w) => w.key === key);
  if (i < 0) return;
  clearTimeout(words[i].timer);
  words.splice(i, 1);
  drawWords();
}
function drawWords() {
  // An open box makes everything outside it dead to a tap. It shows only what was said in it.
  const box = document.querySelector('dialog[open]');
  (box ?? $('deck')).append($('say'));
  const word = words.findLast((w) => !box || w.box === box);
  if (!word) return $('say').replaceChildren();
  const { key, text, label, fn } = word;
  const act = label && (typeof fn === 'string' ? h('a', { href: fn }, label) : button(label, () => (unsay(key), fn())));
  $('say').replaceChildren(h('div', { role: 'alert' }, h('p', {}, text), act, button('✕', () => unsay(key), { 'aria-label': 'Close message' })));
}

let leftBefore = 0;
let othersBefore = 0;
function drawState() {
  const { offline, signedOut, failed } = store.state;
  const left = store.unsent();
  const only = store.only();
  const others = store.others();
  // Work that proved to be somebody else's has left the count too, and is not saved.
  if (leftBefore && !left && !only && others <= othersBefore) {
    sent = performance.now();
    setTimeout(drawState, 5100);
  }
  leftBefore = left;
  othersBefore = others;
  let text = '';
  let hint = '';
  if (recording) {
    if (recording.state === 'wait') text = 'Wait: the microphone is opening.';
    else text = recording.held ? 'Listening. Let go to stop.' : 'Listening. Tap to stop.';
  } else if (armed) text = 'Tap the pads: each hit goes to the nearest step.';
  else if (store.unkept()) text = 'This phone is full. Keep Thump open until this says Saved.';
  else if (signedOut) text = 'Signed out. Your work is on this phone.';
  else if (left) text = failed ? `On this phone, not sent yet${offline ? '' : ': Handroll did not answer'}.` : 'Saving…';
  else if (only) text = 'Not saved: a change is only on this phone.';
  // Only just after it: another phone may change the beat a moment later.
  else if (sent && performance.now() - sent < 5000) text = 'Saved.';
  else if (mode === 'effects') text = 'Hold an effect while the beat plays.';
  else if (others) text = 'Somebody else’s work waits here until they sign in.';
  else if (mode === 'pads' && !id) hint = 'Hold an egg and make a noise.';
  if ($('now').textContent !== text) $('now').textContent = text;
  if ($('empty').textContent !== hint) $('empty').textContent = hint;
  const told = words.some((w) => w.key === 'signin');
  if (!signedOut) unsay('signin');
  else if (!told && !drawState.told) say('This phone is signed out. Your work is kept here and sent once you sign in.', { key: 'signin', label: 'Sign in', fn: '/install', stays: true });
  drawState.told = signedOut;
}

// ---- drawing ----

const KEYS = ['1234', 'qwer', 'asdf', 'zxcv'].join(''); // the pads on a keyboard, as they lie
const pads = [];
const picks = [];
function shell(i, tag) {
  const c = creature();
  const el = h('button', { type: 'button', class: tag }, c.svg, h('span', { class: 'call' }));
  inked(el, i);
  el.dataset.key = KEYS[i];
  return { el, c, call: el.lastChild };
}
for (let i = 0; i < B.PADS; i++) {
  pads.push(shell(i, 'pad'));
  $('pads').append(pads[i].el);
  picks.push(shell(i, 'pick'));
  picks[i].el.addEventListener('click', () => {
    chosen = i;
    if (!engine.playing) strike(i, performance.now());
    draw();
  });
  $('picker').append(picks[i].el);
}

const cells = Array.from({ length: 16 }, (_, k) => {
  const el = button('', () => {
    const at = bar * 16 + k;
    const mark = beat.pads[chosen].steps[at];
    const next = soft ? (mark === 'o' ? '.' : 'o') : mark === '.' ? 'x' : '.';
    edit(B.withStep(beat, chosen, at, next));
    if (next !== '.' && !engine.playing) strike(chosen, performance.now());
  });
  $('grid').append(el);
  return el;
});

/** Room for the pads and what they are about, side by side: a computer, or a phone on its side. */
const wide = matchMedia('(min-width: 700px), (min-width: 560px) and (max-height: 500px)');
wide.addEventListener('change', () => draw());

function face(p, i) {
  const pad = beat.pads[i];
  const body = bodyFor(pad);
  const state = !pad.sound ? 'egg' : body ? 'here' : sounds.get(pad.sound) === 'lost' ? 'lost' : 'loading';
  if (p.el.dataset.state !== state) p.el.dataset.state = state;
  p.c.show(body);
  p.el.classList.toggle('mute', pad.mute);
  p.el.setAttribute('aria-current', chosen === i);
  return { pad, state };
}
const WORDS = { egg: 'hold to record', lost: 'no sound', loading: 'loading' };

/** Whether the text is so large for the screen that things side by side no longer fit. */
function fit() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  document.body.classList.toggle('huge', innerWidth < 15 * rem);
  document.body.classList.toggle('low', innerHeight < 18 * rem);
}

/** Draws all that the beat says. Cheap: only what differs reaches the page. */
function draw() {
  fit();
  document.body.dataset.mode = mode;
  const shown = wide.matches && mode === 'pads' ? 'steps' : mode;
  $('pads').hidden = !['pads', 'effects'].includes(mode) && !wide.matches;
  $('picker').hidden = wide.matches || !['steps', 'sound'].includes(mode);
  for (const name of ['steps', 'sound', 'effects']) $(name).hidden = shown !== name;
  for (const el of document.querySelectorAll('nav [data-go]')) el.setAttribute('aria-current', el.dataset.go === shown || (el.dataset.go === mode && !wide.matches) ? 'page' : 'false');

  $('title').textContent = beat.title;
  $('openBeats').setAttribute('aria-label', `${beat.title}: your beats`);
  $('openTempo').replaceChildren(h('b', {}, String(beat.bpm)), ' bpm');
  for (let i = 0; i < B.PADS; i++) {
    const { pad, state } = face(pads[i], i);
    const live = recording?.i === i ? recording.state : null;
    pads[i].el.classList.toggle('live', live === 'live');
    pads[i].el.classList.toggle('wait', live === 'wait');
    const name = nameOf(pad.sound);
    if (live !== 'live') pads[i].call.textContent = live === 'wait' ? 'WAIT' : state === 'egg' ? 'HOLD' : state === 'lost' ? 'GONE' : name;
    pads[i].el.setAttribute('aria-label', `Pad ${i + 1}, ${name}${WORDS[state] ? `, ${WORDS[state]}` : ''}${pad.mute ? ', silent in the loop' : ''}`);
    if (!$('picker').hidden) {
      face(picks[i], i);
      picks[i].el.setAttribute('aria-label', `${name}, pad ${i + 1}`);
    }
  }
  bar = Math.min(bar, beat.bars - 1);
  if (!$('steps').hidden) drawSteps();
  if (!$('sound').hidden) drawSound();
  $('undo').disabled = !history.length;
  drawPlay();
  drawPicture();
  drawState();
}

function drawPlay() {
  $('play').textContent = engine.playing ? 'Stop' : 'Play';
  $('play').classList.toggle('on', engine.playing);
  $('tapIn').setAttribute('aria-pressed', armed);
  if (!engine.playing) $('tapIn').textContent = 'Tap in';
  // While taps go in, their click is what one may want to change; a new beat is not.
  for (const el of [$('openNew'), $('openSend')]) el.hidden = armed;
  $('click').hidden = !armed;
  $('click').setAttribute('aria-checked', local.get('click') !== 'off');
}

function drawSteps() {
  const pad = beat.pads[chosen];
  const name = nameOf(pad.sound);
  $('stepsName').textContent = pad.sound ? name : 'Empty pad';
  inked($('steps'), chosen);
  if ($('bars').childElementCount !== beat.bars) {
    $('bars').replaceChildren(...Array.from({ length: beat.bars }, (_, k) => button(String(k + 1), () => ((bar = k), draw()), { 'aria-label': `Bar ${k + 1}` })));
  }
  $('bars').hidden = beat.bars === 1;
  [...$('bars').children].forEach((el, k) => el.setAttribute('aria-pressed', k === bar));
  $('soft').setAttribute('aria-pressed', soft);
  $('clear').textContent = beat.bars > 1 ? 'Clear all bars' : 'Clear the bar';
  $('clear').setAttribute('aria-label', `${$('clear').textContent} of ${name}`);
  $('clear').disabled = !/[xo]/.test(pad.steps.slice(0, beat.bars * 16));
  cells.forEach((el, k) => {
    const mark = pad.steps[bar * 16 + k];
    el.dataset.mark = mark === '.' ? '' : mark;
    el.setAttribute('aria-pressed', mark !== '.');
    el.setAttribute('aria-label', `Beat ${Math.floor(k / 4) + 1}, step ${(k % 4) + 1}${mark === 'o' ? ', soft' : ''}`);
  });
}

/** The whole loop: a row for each pad that has a hit, a column for each step. */
function drawPicture() {
  const canvas = $('picture');
  const { width, height } = canvas.getBoundingClientRect();
  if (!width) return;
  const scale = Math.min(devicePixelRatio, 2);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  const steps = beat.bars * 16;
  const w = width / steps;
  for (let s = 0; s < steps; s += 4) {
    g.fillStyle = s % 16 ? '#2c0a4d' : '#4b1480';
    g.fillRect(s * w, 0, Math.max(1, w * 0.12), height);
  }
  const rows = beat.pads.map((p, i) => ({ p, i })).filter(({ p }) => p.sound && /[xo]/.test(p.steps.slice(0, steps)));
  const tall = Math.min(9, height / Math.max(6, rows.length));
  const top = (height - tall * rows.length) / 2;
  rows.forEach(({ p, i }, r) => {
    g.globalAlpha = p.mute ? 0.3 : 1;
    // The brighter of a pad's two colours: the ground here is dark.
    g.fillStyle = INKS[i][0] === '#1b0033' ? INKS[i][1] : INKS[i][0];
    for (let s = 0; s < steps; s++) {
      if (p.steps[s] === '.') continue;
      const size = p.steps[s] === 'o' ? 0.5 : 1;
      g.fillRect(s * w + w * 0.14, top + r * tall + (tall * (1 - size)) / 2 + 0.5, w * 0.8, tall * size - 1);
    }
  });
  $('loop').setAttribute('aria-label', rows.length ? `The loop: ${rows.map(({ p }) => nameOf(p.sound)).join(', ')}. Open its steps` : 'The loop is empty. Open its steps');
}

// ---- a hit: the creature shouts ----

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const shouting = new Map();
function shout(i, hard = false) {
  for (const p of [pads[i], picks[i]]) {
    if (!p.el.offsetParent) continue;
    clearTimeout(shouting.get(p));
    p.el.classList.add('hit');
    shouting.set(p, setTimeout(() => p.el.classList.remove('hit'), 130));
    if (calm.matches) continue;
    const deep = hard ? 0.3 : 0.2;
    p.c.svg.animate(
      [{ transform: `scale(${1 + deep}, ${1 - deep})` }, { transform: `scale(${1 - deep / 2}, ${1 + deep / 2})`, offset: 0.35 }, { transform: 'scale(1.04, 0.97)', offset: 0.65 }, { transform: 'none' }],
      { duration: 300, easing: 'ease-out' },
    );
  }
}

let last = null;
function frame() {
  if (engine.playing) {
    const at = engine.look();
    if (at !== last) {
      last = at;
      $('head').hidden = at < 0;
      // The bar before the first: four, three, two, one.
      const count = at < 0 ? String(Math.ceil(-at / 4)) : 'Tap in';
      if ($('tapIn').textContent !== count) $('tapIn').textContent = count;
      if (at >= 0) $('head').style.transform = `translateX(${(at / (beat.bars * 16)) * $('picture').clientWidth}px)`;
      cells.forEach((el, k) => el.classList.toggle('now', at >= 0 && at === bar * 16 + k));
      $('play').classList.toggle('tick', (((at % 4) + 4) % 4) === 0);
    }
  } else last = null;
  requestAnimationFrame(frame);
}

// ---- playing ----

function strike(i, stamp) {
  const pad = beat.pads[i];
  const sound = soundOf(pad);
  const at = engine.tap(i, pad, sound, stamp);
  if (sound) shout(i, true);
  if (!armed || !at || !sound) return;
  if (pad.steps[at.place] === '.') engine.tappedIn(i, at.step);
  const before = beat;
  edit(B.withStep(beat, i, at.place, 'x'));
  if (beat !== before) tapping.hits++;
}

function arm(on) {
  if (armed === on) return;
  armed = on;
  drawPlay();
  drawState();
  if (on) return void (tapping = { from: history.length, hits: 0 });
  const { from, hits } = tapping;
  if (hits < 2) return;
  // Undo takes out one hit at a time; a whole take that went wrong goes in one.
  say(`${hits} hits tapped in. Undo takes out the last one.`, {
    key: 'tapped',
    label: 'Take out all',
    fn() {
      history.length = from + 1;
      undo();
    },
  });
}
async function play(lead) {
  unsay('sound');
  if (engine.playing) return true;
  const up = await engine.play(lead);
  if (!up) say('This phone gave no sound. Tap Play once more, or close the app and open it again.', { key: 'sound', stays: true });
  else handroll.wakeLock.request();
  draw();
  return up;
}

$('play').onclick = () => {
  if (engine.playing) return engine.stop();
  play();
  store.sync(); // another phone may have changed it since
};
$('tapIn').onclick = async () => {
  if (armed) return arm(false);
  arm(true);
  if (!(await play(true))) arm(false);
  if (mode === 'steps' || mode === 'sound') go('pads');
};
$('click').onclick = () => (local.set('click', local.get('click') === 'off' ? 'on' : 'off'), drawPlay());
$('undo').onclick = undo;

/** A finger, a mouse or a key on something that acts for as long as it is held. */
function holding(el, down, up) {
  let on = null;
  let pressed = -Infinity;
  const end = (e) => {
    if (on === null || (e.pointerId ?? 'key') !== on) return;
    on = null;
    up(e.type === 'pointercancel');
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.button || on !== null) return;
    on = e.pointerId;
    pressed = performance.now();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {}
    down(e);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, end);
  el.addEventListener('keydown', (e) => {
    if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat || on !== null) return;
    e.preventDefault();
    on = 'key';
    pressed = performance.now();
    down(e);
  });
  // A screen reader's tap can be a click with no press before it.
  el.addEventListener('click', (e) => {
    if (performance.now() - pressed < 5000 || on !== null) return;
    down(e);
    setTimeout(() => up(false), 600);
  });
  el.addEventListener('keyup', (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    end({ type: 'keyup' });
  });
  el.addEventListener('blur', () => end({ type: 'keyup' }));
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

// A browser makes no click of a second finger: while one holds an effect or a pad, another still stops the beat.
addEventListener('pointerdown', (e) => {
  if (!e.isPrimary) e.target.closest?.('button:not(.pad, .slab, :disabled)')?.click();
});

pads.forEach(({ el }, i) => {
  holding(
    el,
    (e) => {
      if (recording) return recording.i === i ? engine.finish() : undefined;
      if (chosen !== i) {
        chosen = i;
        if (wide.matches) draw();
        else pads.forEach((p, k) => p.el.setAttribute('aria-current', k === i));
      }
      if (beat.pads[i].sound) strike(i, e.timeStamp);
      else record(i);
    },
    (cancelled) => release(i, cancelled),
  );
});

addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.target.matches?.('input[type="text"]')) return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    return undo();
  }
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  const i = KEYS.indexOf(e.key.toLowerCase());
  if (i >= 0 && e.key.length === 1) {
    chosen = i;
    if (beat.pads[i].sound) strike(i, e.timeStamp);
    draw();
  } else if (e.key === ' ' && !e.target.closest?.('button')) {
    e.preventDefault();
    $('play').click();
  }
});

// ---- recording ----

const REFUSED = {
  NotAllowedError: 'Thump may not use the microphone. Allow it in the browser’s settings. The rest works without it.',
  NotFoundError: 'There is no microphone here. The rest works without one.',
};
/** A press shorter than this is a tap: the recording goes on until the next one. */
const TAP = 350;

const mic = (text) => say(text, { key: 'mic', stays: true });

async function record(i) {
  if (recording) return;
  const mine = (recording = { i, state: 'wait', held: true, since: performance.now() });
  unsay('mic');
  draw();
  const level = [];
  let made = null;
  try {
    made = await engine.record({
      live() {
        mine.state = 'live';
        mine.since = performance.now();
        draw();
      },
      loud(peak, at) {
        level.push(peak);
        const el = pads[i].el;
        el.style.setProperty('--loud', Math.min(1, Math.sqrt(peak) * 1.4).toFixed(2));
        pads[i].call.textContent = seconds.format(at);
      },
    });
  } catch (error) {
    // The platform's own refusal names the grant this copy of the app lacks.
    const grant = /grant/.test(error.message) && 'Handroll has not given this app the microphone. Ask your agent to request it. The rest works without it.';
    mic(grant || (REFUSED[error.name] ?? 'The microphone did not start. Another app may be using it. The rest works without it.'));
  }
  recording = null;
  if (made) keep(i, made);
  draw();
}

/** The finger left the pad: after a hold the recording ends, after a tap it goes on until the next. */
function release(i, cancelled) {
  if (recording?.i !== i || !recording.held) return;
  // The browser's question about the microphone takes the finger away, and a quick finger is gone before it listens.
  if (recording.state === 'live' && !cancelled && performance.now() - recording.since > TAP) return engine.finish();
  recording.held = false;
  drawState();
}

function keep(i, { samples, rate, why }) {
  const sound = samples.length > rate / 50 ? take(samples, rate) : null;
  if (!sound) {
    if (why === 'taken') mic('The microphone was taken away before it heard anything.');
    else if (why !== 'early') mic('That was too quiet to hear. Hold the phone closer and try again.');
    return;
  }
  const taken = new Set(store.sounds().map((s) => s.name));
  let n = 1;
  while (taken.has(`Mine ${n}`)) n++;
  const ref = store.addSound(`Mine ${n}`, wavOf(sound.data), { start: sound.start, end: sound.end });
  sounds.set(ref, ready(sound.data));
  const { sound: was } = beat.pads[i];
  edit(B.withSound(beat, i, ref, cutOf(ref)));
  shout(i, true);
  if (why === 'taken') mic('The microphone was taken away. What it heard until then is on the pad.');
  else if (why === 'full') say(`That is ${LONGEST} seconds, the longest sound there is.`);
  else if (was) say('Recorded over.', { label: 'Undo', fn: undo });
}

// ---- one sound ----

const slider = (label, value, min, max, say, change) => {
  const out = h('output', {}, say(value));
  const input = h('input', { type: 'range', min, max, step: 1, 'aria-label': label });
  input.value = value;
  // While it moves only the picture and the words follow; the sound is changed, and heard, when it is let go.
  input.addEventListener('input', () => (out.textContent = say(Number(input.value))));
  input.addEventListener('change', () => change(Number(input.value)));
  return h('label', { class: 'slider' }, h('span', {}, label), input, out);
};

let drawnSound = '';
function drawSound() {
  const pad = beat.pads[chosen];
  const box = $('sound');
  const { steps, ...shape } = pad;
  const key = JSON.stringify([chosen, shape, nameOf(pad.sound), sounds.get(pad.sound)?.rate ?? sounds.get(pad.sound), recording?.i, recording?.state]);
  if (key === drawnSound) return;
  drawnSound = key;
  const focus = [...box.querySelectorAll('button, input')].indexOf(document.activeElement);
  inked(box, chosen);
  const sound = soundOf(pad);
  const mine = pad.sound && !kitName(pad.sound) ? store.sound(pad.sound) : null;
  const change = (what) => {
    edit(B.withPad(beat, chosen, what));
    if (!engine.playing) strike(chosen, performance.now());
  };
  const live = recording?.i === chosen;
  const rec = button(live ? (recording.state === 'live' ? 'Stop recording' : 'Wait…') : pad.sound ? 'Record over it' : 'Record a sound', () => {
    if (recording) return engine.finish();
    record(chosen);
    recording.held = false;
  }, { class: 'rec' });
  const empty = () => button('Empty the pad', () => edit(B.withSound(beat, chosen, null)));
  const parts = [];
  if (sound) {
    const long = msOf(sound.data, sound.rate);
    const end = Math.min(pad.end ?? long, long);
    const inSeconds = (v) => `${new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v / 1000)} s`;
    const signed = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');
    parts.push(
      mine ? h('input', { type: 'text', id: 'name', 'aria-label': 'Name of this sound', maxlength: 40, value: mine.name, autocomplete: 'off', onchange(e) {
        store.rename(pad.sound, e.target.value.trim());
        e.target.value = nameOf(pad.sound); // one that was emptied is the old one again
        draw();
      } }) : h('h2', {}, nameOf(pad.sound)),
      wave(sound, pad, end, long),
      slider('Start', pad.start, 0, long, inSeconds, (v) => change({ start: Math.min(v, end - 10) })),
      slider('End', end, 0, long, inSeconds, (v) => change({ end: Math.max(v, pad.start + 10) })),
      slider('Pitch', pad.pitch, -24, 24, signed, (v) => change({ pitch: v })),
      slider('Loudness', pad.volume, 0, 100, String, (v) => change({ volume: v })),
      h('div', { class: 'row' },
        button('Backwards', () => change({ back: !pad.back }), { 'aria-pressed': pad.back }),
        button('Silent', () => edit(B.withPad(beat, chosen, { mute: !pad.mute })), { 'aria-pressed': pad.mute }),
        empty()),
    );
  } else if (pad.sound) {
    const gone = sounds.get(pad.sound) === 'lost';
    const kept = store.sound(pad.sound)?.file;
    const why = kept ? 'This sound could not be loaded. Try again, or give the pad another.' : 'There is no such sound here. Give the pad another.';
    parts.push(h('h2', {}, nameOf(pad.sound)), h('p', {}, gone ? why : 'Loading…'));
    if (gone && kept) parts.push(button('Try again', () => (sounds.delete(pad.sound), load(pad.sound), draw())));
  } else parts.push(h('h2', {}, 'Empty pad'), h('p', {}, `Record up to ${LONGEST} seconds, or give it one of the app’s sounds.`));
  parts.push(h('div', { class: 'row' }, rec, button('Another sound', openSwap), pad.sound && !sound && empty()));
  box.replaceChildren(...parts);
  if (focus >= 0) box.querySelectorAll('button, input')[focus]?.focus();
}

/** A sound from left to right, what is cut off pale. A tap plays it. */
function wave(sound, pad, end, long) {
  const n = 60;
  const size = Math.max(1, Math.floor(sound.data.length / n));
  const box = button('', () => strike(chosen, performance.now()), { class: 'wave', 'aria-label': 'Play this sound' });
  for (let i = 0; i < n; i++) {
    let peak = 0;
    for (let k = i * size; k < (i + 1) * size; k++) peak = Math.max(peak, Math.abs(sound.data[k] ?? 0));
    const at = ((i + 0.5) / n) * long;
    const el = h('i', at < pad.start || at > end ? { class: 'cut' } : {});
    el.style.height = `${Math.max(4, peak * 100)}%`;
    box.append(el);
  }
  return box;
}

function openSwap() {
  const use = (ref) => {
    edit(B.withSound(beat, chosen, ref, cutOf(ref)));
    strike(chosen, performance.now());
    drawShelf();
  };
  const drawShelf = () => {
    const now = beat.pads[chosen].sound;
    const item = (ref, i) => {
      const c = creature();
      const el = button(c.svg, () => load(ref).then(() => use(ref)), { class: 'pick', 'aria-pressed': now === ref });
      el.append(h('span', { class: 'call' }, nameOf(ref)));
      inked(el, i % 16);
      load(ref).then(() => c.show(bodyFor({ sound: ref, ...cutOf(ref), back: false })));
      return el;
    };
    const mine = store.sounds();
    const used = new Set([beat, ...store.beats().map((e) => e.beat)].flatMap((b) => b.pads.map((p) => p.sound)));
    $('shelf').replaceChildren(
      ...(mine.length ? [h('h3', {}, 'Recorded')] : []),
      ...(mine.length
        ? [h('div', { class: 'shelf' }, ...mine.map((s, i) =>
            h('div', {}, item(s.id, i + 3), !used.has(s.id) && button('Delete', () => {
              const { name, bytes, start, end } = s;
              store.removeSound(s.id);
              drawShelf();
              if (bytes) say(`${name} deleted.`, { label: 'Undo', fn: () => (store.addSound(name, bytes, { start, end }), $('swap').open && drawShelf()) });
            }, { 'aria-label': `Delete ${s.name}` }))))]
        : []),
      h('h3', {}, 'Made by Thump'),
      h('div', { class: 'shelf' }, ...KIT.map((name, i) => h('div', {}, item(`kit:${name}`, i)))),
    );
  };
  drawShelf();
  openBox('swap');
}
/** Where a recorded sound begins and ends, as it was found when it was recorded. */
function cutOf(ref) {
  const { start = 0, end = null } = store.sound(ref) ?? {};
  return { start, end };
}

// ---- effects ----

const FACES = {
  stutter: ['Stutter', 'M8 12h10v40H8zM24 12h10v40H24zM40 12h10v40H40zM54 12h6v40h-6z'],
  rewind: ['Rewind', 'M32 10v18L56 10v44L32 36v18L4 32z'],
  brake: ['Brake', 'M4 14c20 0 22 38 56 38v6H4z'],
  dive: ['Dive', 'M4 16c10-10 18-10 28 0s18 10 28 0v8c-10 10-18 10-28 0s-18-10-28 0zM26 30h12v14h10L32 60 16 44h10z'],
  crush: ['Crush', 'M4 44h12V28h12 V12h12v20h12 V20h8v40H4z'],
  echo: ['Echo', 'M4 8h14v48H4zM24 16h10v32H24zM40 23h8v18h-8zM54 28h6v8h-6z'],
};
EFFECTS.forEach((name, i) => {
  const [label, path] = FACES[name];
  const el = button('', undefined, { class: 'slab', 'aria-pressed': false });
  el.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="${path}"/></svg>`;
  el.append(label);
  inked(el, [7, 6, 5, 3, 1, 0][i]);
  const press = (on) => {
    engine.hold(name, on);
    el.setAttribute('aria-pressed', on);
  };
  holding(el, () => press(true), () => press(false));
  $('effects').append(el);
});

// ---- the views and the boxes ----

function go(next) {
  mode = next;
  if (next === 'effects') engine.prepare()?.then((up) => up || say('This browser cannot play the effects. The rest works.', { key: 'effects', stays: true }));
  draw();
}
for (const el of document.querySelectorAll('nav [data-go]')) el.onclick = () => go(el.dataset.go);
$('loop').onclick = (e) => {
  const { left, width } = $('loop').getBoundingClientRect();
  if (e.detail) bar = Math.max(0, Math.min(beat.bars - 1, Math.floor(((e.clientX - left) / width) * beat.bars)));
  go('steps');
};
$('soft').onclick = () => ((soft = !soft), draw());
$('clear').onclick = () => {
  edit(B.withPad(beat, chosen, { steps: '.'.repeat(beat.bars * 16) + beat.pads[chosen].steps.slice(beat.bars * 16) }));
  say(`${nameOf(beat.pads[chosen].sound)} is out of ${beat.bars > 1 ? `all ${beat.bars} bars` : 'the bar'}.`, { label: 'Undo', fn: undo });
};

// Each box has a place in the browser's history, so that the phone's Back closes it and does not leave the app.
let leaving = 0; // places on their way out, of boxes that were closed another way
function openBox(name) {
  window.history.pushState({ box: name }, '');
  $(name).showModal();
  drawWords();
}
addEventListener('popstate', () => {
  if (leaving) return void leaving--;
  document.querySelector('dialog[open]')?.close();
});
if (window.history.state?.box) window.history.replaceState(null, '');
for (const box of document.querySelectorAll('dialog')) {
  box.querySelector('[data-close]').onclick = () => box.close();
  box.addEventListener('close', () => {
    drawWords();
    if (!window.history.state?.box) return;
    leaving++;
    window.history.back();
  });
  let outside = false;
  box.addEventListener('pointerdown', (e) => (outside = e.target === box));
  box.addEventListener('click', (e) => outside && e.target === box && box.close());
}

function drawTempo() {
  $('bpmNow').textContent = beat.bpm;
  $('bpm').value = beat.bpm;
  $('swing').value = beat.swing;
  $('swingNow').textContent = beat.swing ? `${beat.swing}%` : 'none';
  $('length').replaceChildren(...[1, 2, 4].map((n) => button(n === 1 ? '1 bar' : `${n} bars`, () => (edit(B.withBars(beat, n)), drawTempo()), { 'aria-pressed': beat.bars === n })));
}
const tempo = (bpm) => (edit({ ...beat, bpm: Math.max(50, Math.min(200, bpm)) }, 'tempo'), drawTempo());
$('openTempo').onclick = () => (drawTempo(), openBox('tempo'));
$('slower').onclick = () => tempo(beat.bpm - 1);
$('faster').onclick = () => tempo(beat.bpm + 1);
$('bpm').oninput = () => tempo(Number($('bpm').value));
$('swing').oninput = () => (edit({ ...beat, swing: Number($('swing').value) }, 'swing'), drawTempo());
let beats = [];
$('tapTempo').addEventListener('pointerdown', (e) => {
  if (e.timeStamp - (beats.at(-1) ?? 0) > 2000) beats = [];
  beats = [...beats, e.timeStamp].slice(-6);
  const bpm = B.tapped(beats);
  if (bpm) tempo(bpm);
});

let unfolded = null; // the beat whose row shows what else can be done with it
function drawBeats() {
  const list = store.beats();
  const row = (e) => {
    const { beat: b } = e;
    const crowd = h('span', { class: 'crowd' });
    b.pads.forEach((pad, i) => {
      if (crowd.childElementCount >= 4 || !pad.sound || !/[xo]/.test(pad.steps)) return;
      const c = creature();
      const box = h('i', {}, c.svg);
      inked(box, i);
      crowd.append(box);
      load(pad.sound).then(() => c.show(bodyFor(pad)));
    });
    const own = e.id === id;
    const open = unfolded === e.id;
    const line = button(h('b', {}, b.title), () => (show(b, e.id), $('beats').close()), { class: 'open', 'aria-label': `Open ${b.title} ${b.bpm} bpm` });
    line.append(' ', h('small', {}, `${b.bpm} bpm`));
    return h('li', { 'aria-current': own },
      line,
      crowd,
      button('⋯', () => ((unfolded = open ? null : e.id), drawBeats()), { class: 'more', 'aria-expanded': open, 'aria-label': `More for ${b.title}` }),
      open && h('div', { class: 'row' },
        button('Rename', (ev) => rename(e, ev.target.closest('li'))),
        button('Copy', () => (show(...copy(b)), $('beats').close()), { 'aria-label': `Copy ${b.title}` }),
        button('Delete', () => {
          // The screen leaves it first: it was not taken away by anyone else.
          if (own) show(B.STARTS.nothing(), null);
          store.remove(e.id);
          drawBeats();
          say(`${b.title} deleted.`, { key: 'beat', label: 'Undo', fn: () => (show(b, store.add(b)), drawBeats()) });
        }, { 'aria-label': `Delete ${b.title}` })));
  };
  $('beatList').replaceChildren(...list.map(row));
  $('noBeats').hidden = list.length > 0;
  $('noBeats').textContent = store.state.read ? 'None yet. A beat is saved as soon as you change it.' : 'Your saved beats could not be read yet.';
}
function copy(b) {
  const made = { ...b, title: `${b.title.slice(0, 55)} copy` };
  return [made, store.add(made)];
}
function rename(e, row) {
  const input = h('input', { type: 'text', 'aria-label': 'Name of this beat', maxlength: 60, autocomplete: 'off', enterkeyhint: 'done' });
  input.value = e.beat.title;
  const form = h('form', { onsubmit: (ev) => (ev.preventDefault(), save()) }, input, h('button', { type: 'submit' }, 'Save name'));
  const save = () => {
    const title = input.value.trim();
    if (title && e.id === id) edit({ ...beat, title });
    else if (title) store.change(e.id, { ...store.beat(e.id).beat, title });
    drawBeats();
  };
  row.replaceChildren(form);
  input.select();
}
function openBeats(at) {
  unfolded = id;
  drawBeats();
  openBox('beats');
  // To the beat that is open; for a new one, to the top.
  if (at) $('beatList').querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  else $('beats').scrollTop = 0;
  store.sync();
}
$('openBeats').onclick = () => openBeats(true);
$('openNew').onclick = () => openBeats(false);
for (const [key, title, line] of [['nothing', 'Nothing yet', 'The kit, an empty loop'], ['strut', 'Strut', '94, with swing'], ['stomp', 'Stomp', '122, straight'], ['slouch', 'Slouch', '74, late']]) {
  $('starts').append(button(h('b', {}, title), () => (show(B.STARTS[key](), null), (touched = true), $('beats').close(), key !== 'nothing' && play()), { 'data-start': key }));
  $('starts').lastChild.append(h('small', {}, line));
}

let file = null;
$('openSend').onclick = async () => {
  file = null;
  $('sendNow').disabled = true;
  $('sendNow').textContent = 'Making the file…';
  $('sendText').textContent = '';
  openBox('send');
  const mine = beat;
  await Promise.all(mine.pads.map((p) => load(p.sound)));
  if (!mine.pads.some((p) => soundOf(p) && !p.mute && /[xo]/.test(p.steps.slice(0, mine.bars * 16)))) {
    $('sendText').textContent = 'The loop is empty: there is nothing to hear yet.';
    $('sendNow').textContent = 'Nothing to send';
    return;
  }
  const loop = mine.bars * 16 * B.stepLength(mine.bpm);
  const rounds = Math.max(2, Math.ceil(16 / loop));
  try {
    const bytes = wavOf(await print(mine, soundOf, rounds), 44100);
    if (mine !== beat) return $('send').close();
    file = new File([bytes], `${mine.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'beat'}.wav`, { type: 'audio/wav' });
  } catch {
    $('sendText').textContent = 'The file could not be made. Close other apps and try again.';
    return;
  }
  const long = (file.size - 44) / 88200;
  const missing = mine.pads.some((p) => p.sound && !soundOf(p) && /[xo]/.test(p.steps));
  $('sendText').textContent = `The loop ${rounds} times round, as a sound file: ${Math.round(long)} seconds, ${seconds.format(file.size / 1e6)} MB. Effects you hold are not in it.${missing ? ' A sound that could not be loaded is missing from it.' : ''}`;
  $('sendNow').textContent = shares() ? 'Send the sound file' : 'Save the sound file';
  $('sendNow').disabled = false;
};
const shares = () => !!navigator.canShare?.({ files: [file] });
$('sendNow').onclick = async () => {
  if (shares()) {
    try {
      await navigator.share({ files: [file], title: beat.title });
      return $('send').close();
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

// ---- the start ----

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  engine.finish();
  engine.stop();
});
addEventListener('resize', () => (fit(), drawPicture()));
addEventListener('online', () => store.sync());
for (const type of ['pointerup', 'click', 'keydown']) addEventListener(type, engine.nudge, true);

const disk = await openDisk();
const windows = 'BroadcastChannel' in window ? new BroadcastChannel('thump') : null;
const remote = createRemote(handroll, local);
remote.news().catch(() => {}); // where the changes stand before the first reading
const store = createStore({
  disk,
  remote,
  changed(what) {
    if (what.beats) follow();
    if ($('beats').open && !$('beats').querySelector('form')) drawBeats();
  },
  trouble: (text) => say(text, { key: 'beat', stays: true }), // in place of what was said of the same beat
  alone: (fn) => (navigator.locks ? navigator.locks.request('thump.sync', fn) : fn()),
  tell: (which) => windows?.postMessage(which),
});
windows?.addEventListener('message', ({ data }) => store.heard(data));
await store.open();
const [newest] = store.beats();
const kept = store.beat(local.get('open')) ?? newest;
if (kept) show(kept.beat, kept.id);
draw();
if (!disk.lasting) say('This browser keeps nothing between visits. Wait for “Saved” before you close the app.', { key: 'disk', stays: true });

handroll.on('change', () => store.sync());
engine.prepare()?.then(draw);
requestAnimationFrame(frame);
store.sync();
// Two phones of one person: nothing tells the one that lies open, so it asks, while it is looked at.
let usedAt = Date.now();
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => (usedAt = Date.now()), true);
setInterval(async () => {
  if (document.hidden || Date.now() - usedAt > 600_000 || store.state.failed) return;
  if (await remote.news().catch(() => false)) store.sync();
}, 10_000);

// The kit is made here, one sound a frame, so that the page answers meanwhile; the creatures hatch as they are done.
for (const name of KIT) {
  await new Promise((r) => setTimeout(r));
  load(`kit:${name}`);
  draw();
}

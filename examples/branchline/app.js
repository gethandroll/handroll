import { handroll } from '/_handroll/client.js';
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { GLYPHS, LINE_COLOURS, PLACE, PLACES } from './glyphs.js';
import { makeCountry } from './land.js';
import { drawMap } from './map.js';
import { makePilot } from './pilot.js';
import { GIFTS, HZ, LINES, MOST_CARS, SEASON, SEASONS, STRIKES, newGame, openGame, roomAt, seasonOf, townSize, yearOf } from './rules.js';
import { readState } from './check.js';
import { local, makeStore } from './store.js';
import { makeHands } from './touch.js';
import { because, count, help, lineName, seasonText, wishText } from './words.js';

const $ = (id) => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = makeStore(handroll, kept);
const shown = { ...local.get('branchline.shown', {}) }; // the hints this person has seen the end of

/** Makes an element; text always goes in as text. */
function make(tag, props = {}, ...inside) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...inside);
  return el;
}
function sign(kind) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'sign');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', GLYPHS[kind]);
  svg.append(path);
  return svg;
}
const write = (el, text) => {
  if (el.textContent !== String(text)) el.textContent = text;
};

// ---------- sound ----------

const sound = createSound({
  take: { hz: [523, 784], s: 0.16, wave: 'triangle', gain: 0.35 },
  lay: { hz: [392, 523, 659], s: 0.34, wave: 'triangle', gain: 0.4 },
  home: { hz: 660, to: 700, s: 0.12, wave: 'sine', gain: 0.12 },
  grow: { hz: [523, 659, 784, 1047], s: 0.5, wave: 'triangle', gain: 0.3 },
  no: { hz: 190, to: 130, s: 0.2, wave: 'square', gain: 0.12 },
  warn: { hz: [440, 415], s: 0.4, wave: 'triangle', gain: 0.35 },
  whistle: { hz: [740, 880], s: 0.5, wave: 'sine', noise: 0.12, gain: 0.25, hold: 0.7 },
  crash: { hz: 160, to: 60, s: 0.5, wave: 'triangle', noise: 0.6, gain: 0.4 },
  last: { hz: [523, 440, 349, 262], s: 1.7, wave: 'triangle', gain: 0.4, hold: 0.7 },
});
const TUNES = [
  { bpm: 104, lead: 'G4 - B4 D5 - B4 G4 - A4 - C5 E5 - C5 A4 - B4 - D5 G5 - D5 B4 - A4 C5 B4 A4 G4 - - -', bass: 'G2 . D3 . G2 . D3 . A2 . E3 . A2 . E3 . G2 . D3 . B2 . D3 . C3 . D3 . G2 . D3 .' },
  { bpm: 116, lead: 'C5 - E5 G5 E5 - C5 - D5 - F5 A5 F5 - D5 - E5 G5 E5 C5 D5 - B4 - C5 - - E5 C5 - - -', bass: 'C3 . G2 . C3 . G2 . F2 . C3 . F2 . C3 . C3 . G2 . G2 . D3 . C3 . G2 . C3 . G2 .' },
  { bpm: 96, lead: 'E4 - G4 B4 - A4 G4 - F#4 - A4 C5 - B4 A4 - G4 - B4 E5 - D5 B4 - A4 G4 F#4 - E4 - - -', bass: 'E2 . B2 . E2 . B2 . D3 . A2 . D3 . A2 . C3 . G2 . C3 . G2 . B2 . F#2 . E2 . B2 .' },
  { bpm: 88, lead: 'D5 - - A4 - - F4 - G4 - - Bb4 - - D5 - C5 - - A4 - - F4 - E4 - G4 - D4 - - -', bass: 'D3 . . . A2 . . . G2 . . . D3 . . . F2 . . . C3 . . . A2 . . . D3 . . .' },
];
let tune = -1;
const play = (n) => {
  if (tune !== n) sound.start({ ...TUNES[n], wave: 'triangle', gain: 0.8 });
  tune = n;
};
let lastHome = 0;

// ---------- the game on the table ----------

let game = null;
let view = null;
let hands = null;
let pilot = null; // plays the country behind the title
let screen = 'title'; // 'title', 'play', 'bare' (looking around) or 'end'
let from = 'title'; // where looking around goes back to
let paused = false;
let fast = false;
let owed = 0; // the part of a step that is still to come
let card = null; // what the sheet at the bottom is about: { line }, { town } or { signal }
let holding = null; // 'engines' or 'cars' taken from the shed and not yet given
const undone = []; // lines as they were before each change of this season
let resume = null; // the country to go on with
let me = null;
let people = [];
let note = null; // what the strip under the bar says now
let told = { text: '', until: 0 };
let clock = 0;

const active = () => screen === 'play' && !document.querySelector('dialog[open]');
const rate = () => {
  if (screen === 'title' || screen === 'bare') return screen === 'bare' && from === 'play' && paused ? 0 : 1;
  if (screen !== 'play' || paused || document.querySelector('dialog[open]')) return 0;
  // The country nearly holds its breath while a line is drawn.
  return hands.drawing ? 0.12 : fast ? 2.5 : 1;
};

/** Whether the game on the table is the player's own, also while they only look round it. */
const playing = () => screen === 'play' || (screen === 'bare' && from === 'play');

const loop = createLoop(step, draw, {
  hz: 60,
  onHide() {
    if (!playing()) return;
    hands.stop();
    if (screen === 'play') setPause(true);
    keep();
  },
});

function step() {
  if (!game) return;
  owed += (rate() * HZ) / 60;
  while (owed >= 1) {
    owed--;
    if (pilot && (game.state.gift || game.state.t % 20 === 0)) pilot.act();
    if (!game.step()) owed = 0;
    hear();
    if (game.state.gift && screen === 'play') break;
  }
}

let jotted = 0;
let turned = false; // whether a season's card was already waiting in the frame before
let before = 0;
let slow = 0;
let ticks = 0;
function draw(alpha) {
  const now = performance.now();
  const gap = before ? now - before : 16;
  before = now;
  const dt = Math.min(0.1, gap / 1000);
  clock += dt;
  if (!game) return;
  // A season's card has a frame of its own, after the one that turned the season: together they were a jolt.
  if (turned && game.state.gift && screen === 'play' && !hands.drawing && !$('gift').open) {
    openGift();
    return;
  }
  turned = Boolean(game.state.gift);
  // A phone that falls behind for a second draws fewer pixels.
  slow = gap > 25 && gap < 400 ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 45 && view.soften()) slow = 0;
  const speed = rate();
  view.draw({ alpha: Math.min(1, owed + (alpha * speed * HZ) / 60), dt, running: speed > 0, focus: hands.draft ? new Set(hands.draft.towns) : null, point: screen === 'play' && !hands.drawing ? (note?.town ?? -1) : -1, bare: screen === 'bare' });
  if (++ticks % 8 === 0) paint();
  // A phone may close the app without a word, so the game is written down as it goes.
  if (speed > 0 && playing() && !hands.drawing && clock > jotted + 5) {
    jotted = clock;
    store.jot(game);
  }
  if (screen === 'play') guide();
}

/** What the rules said since the last step. */
function hear() {
  const quiet = screen === 'title' || (screen === 'bare' && from !== 'play');
  for (const e of game.events.splice(0)) {
    view.hear(e);
    if (quiet) continue;
    if (e.type === 'home') {
      if (clock - lastHome > 0.16) sound.play('home', { pitch: [1, 1.125, 1.25, 1.5, 1.667, 2][game.kindOf(e.town)] });
      lastHome = clock;
    } else if (e.type === 'grown') {
      sound.play('grow');
      if (e.size === 2 && !shown.grown) say(`${game.place(e.town).name} has grown because your trains stop there.`, 6, 'grown');
    } else if (e.type === 'town') {
      sound.play('pickup');
      stops();
      const kind = game.kindOf(e.town);
      const first = game.state.towns.every((_, t) => t === e.town || game.kindOf(t) !== kind);
      if (e.town > 3) say(`${game.place(e.town).name} is new: ${first ? `the first ${PLACE[kind].toLowerCase()}, and people will ask for it` : PLACES[kind]}.`, 5);
      // Said once, when there is enough on the map to want a closer look.
      if (e.town === 9 && !shown.pinch) say('Two fingers bring the map closer and move it.', 6, 'pinch');
    } else if (e.type === 'crowd') sound.play('warn');
    else if (e.type === 'tree') sound.play('crash');
    else if (e.type === 'sick') sound.play('crash', { pitch: 1.4 });
    else if (e.type === 'soon') sound.play('blip');
    else if (e.type === 'granted') {
      say(e.gift === 'arch' ? 'The season’s aim is met. An arch is yours.' : 'The season’s aim is met. Two carriages are in the shed.', 5);
      sound.play('grow', { pitch: 1.2 });
    } else if (e.type === 'gaveup') {
      const s = game.state.strikes.at(-1);
      say(`${game.place(s.town).name} gave up. ${because(s)}`, 11);
      sound.play('last', { pitch: 1.3, gain: 0.7 });
    } else if (e.type === 'over') end();
  }
}

function put(next, { playing = true } = {}) {
  game = next;
  owed = 0;
  undone.length = 0;
  holding = null;
  note = null;
  card = null;
  told = { text: '', until: 0 };
  $('card').hidden = true;
  view.show(game);
  stops();
  if (playing) play(seasonOf(game.state));
}

// ---------- screens ----------

function show(next) {
  screen = next;
  document.body.className = next;
  $('front').hidden = next !== 'title';
  for (const id of ['hud', 'tray']) $(id).hidden = next !== 'play';
  $('bare').hidden = next !== 'bare';
  $('end').hidden = next !== 'end';
  $('stops').hidden = $('names').hidden = next !== 'play';
  for (const id of ['note', 'plan', 'whole', 'hand']) $(id).hidden = true;
  if (next !== 'play') $('card').hidden = true;
  view.spin = next === 'title' && !still ? 0.035 : 0;
  measure();
  if (next === 'play') handroll.wakeLock.request().catch(() => {});
  else handroll.wakeLock.release();
}

const rem = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
/** The view keeps clear of the bars, whatever size their words are. */
function measure() {
  if (!view) return;
  const bars = { top: 20, bottom: 20 };
  if (screen === 'play') {
    bars.top = $('hud').getBoundingClientRect().bottom + Math.min(innerHeight * 0.2, 3.4 * rem());
    bars.bottom = innerHeight - $('tray').querySelector('.rows').getBoundingClientRect().top + 22;
  } else if (screen === 'title') bars.bottom = $('front').querySelector('.menu').getBoundingClientRect().height * 0.9;
  view.resize(innerWidth, innerHeight, bars);
}

/** The game in a saved text, or null when it holds none, as in a record written by hand. */
function readGame(text, more = {}) {
  const state = readState(text);
  try {
    return state && openGame({ ...state, ...more });
  } catch {
    return null;
  }
}

function title() {
  store.rest();
  resume = store.last() ?? null;
  const g = resume && readGame(resume.data.state, { calm: true, gift: null });
  const kept = g && g.state;
  const goOn = $('go-on');
  goOn.hidden = !kept;
  $('start').classList.toggle('big', !kept);
  if (kept) {
    write(goOn.querySelector('small'), `${g.land.name}, ${SEASONS[seasonOf(kept)].toLowerCase()} of year ${yearOf(kept)}, ${kept.carried.toLocaleString('en')} carried`);
    pilot = null;
    put(g, { playing: false });
  } else {
    // With nothing to go on with, the table shows a railway that builds itself.
    const demo = newGame(today(), true);
    demo.state.owned.lines = 5;
    pilot = makePilot(demo, 1, 3);
    for (let i = 0; i < 95 * HZ; i++) {
      if (demo.state.gift || i % 15 === 0) pilot.act();
      demo.step();
    }
    demo.events.length = 0;
    put(demo, { playing: false });
  }
  show('title');
}

/** The number of the day's country: the same for everybody on that date. */
function today() {
  const d = new Date();
  return ((d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate()) * 7919) % 999983 || 1;
}
const calm = () => $('calm').getAttribute('aria-checked') === 'true';

function begin(number, quiet = calm()) {
  pilot = null;
  store.begin();
  put(newGame(number, quiet));
  setPause(false);
  show('play');
  view.reframe(true);
  handroll.count?.('play');
}
function goOn(country) {
  const next = readGame(country.data.state);
  if (!next) {
    openBook();
    return;
  }
  pilot = null;
  store.begin(country);
  put(next);
  show('play');
  view.reframe(true);
  setPause(false);
}

/** Writes the country down: on this phone at once, and as a record when Handroll can be reached. */
function keep() {
  if (!game || pilot || visiting) return Promise.resolve();
  return store.save(game).catch((error) => {
    if (error.status === 401) say('Sign in again to keep your countries: open /install.', 12);
    // Anything else: the phone holds it, and sends it when it can.
  });
}
/** What waits to be saved has changed. */
function kept() {
  const refused = store.all().filter((c) => c.refused).length;
  $('unsaved').hidden = !refused;
  if ($('book').open) fillBook();
}
async function leave() {
  await Promise.race([keep(), new Promise((done) => setTimeout(done, 900))]);
  title();
}

// ---------- the bars ----------

function setPause(on) {
  paused = on;
  $('pause').setAttribute('aria-pressed', String(on));
  $('pause').setAttribute('aria-label', on ? 'Go on' : 'Pause');
  document.body.classList.toggle('paused', on);
}
$('pause').onclick = () => {
  setPause(!paused);
  sound.play('blip');
};
$('fast').onclick = () => {
  fast = !fast;
  $('fast').setAttribute('aria-pressed', String(fast));
  sound.play('blip', { pitch: fast ? 1.3 : 1 });
};

function paint() {
  if (screen !== 'play') return;
  const { state } = game;
  const into = (state.t % (SEASON * 4)) / (SEASON * 4);
  $('needle').setAttribute('transform', `rotate(${(into * 360).toFixed(1)})`);
  write($('season'), SEASONS[seasonOf(state)]);
  write($('year-no'), `Year ${yearOf(state)}`);
  write($('carried'), state.carried.toLocaleString('en'));
  const lamps = $('lamps');
  lamps.hidden = state.calm;
  for (const [i, lamp] of [...lamps.children].entries()) lamp.className = i < STRIKES - state.strikes.length ? 'on' : '';
  const gone = state.strikes.length ? `${count(state.strikes.length, 'town has', 'towns have')} given up, of ${STRIKES}` : 'No town has given up';
  if (lamps.getAttribute('aria-label') !== gone) lamps.setAttribute('aria-label', gone);
  const stock = [
    ['engines', state.spare.engines],
    ['cars', state.spare.cars],
    ['arches', game.freeArches()],
  ];
  for (const [id, n] of stock) {
    const el = $(id);
    write(el.querySelector('b'), n);
    el.classList.toggle('none', n <= 0);
    write(el.querySelector('small'), { engines: n === 1 ? 'train' : 'trains', cars: n === 1 ? 'carriage' : 'carriages', arches: n === 1 ? 'arch' : 'arches' }[id]);
  }
  if (holding && !state.spare[holding]) hold(null);
  $('undo').disabled = !undone.length || hands.drawing;
  $('whole').hidden = !view.moved || Boolean(card) || hands.drawing;
  write($('whole'), view.riding ? 'Get off the train' : 'Whole country');
  chips();
  tellNote();
  if (card) fillCard();
}

let chipKey = '';
function chips() {
  const { state } = game;
  const list = state.lines.map((line, i) => {
    if (i >= state.owned.lines) return null;
    const trains = state.trains.filter((t) => t.line === i);
    return { line: Boolean(line), trains: trains.length, seats: trains.reduce((n, t) => n + t.cars, 0), full: line && trains.length >= game.net.lines[i].most };
  });
  const key = JSON.stringify([list, holding, card?.line]);
  if (key === chipKey) return;
  chipKey = key;
  $('lines').replaceChildren(
    ...list.flatMap((l, i) => {
      if (!l) return [];
      const chip = make(
        'button',
        {
          type: 'button',
          class: `chip${l.line ? '' : ' free'}${card?.line === i ? ' on' : ''}${holding && l.line ? ' ask' : ''}`,
          'aria-label': l.line ? `${lineName(i)}: ${count(l.trains, 'train')}, ${count(l.seats, 'carriage')}` : `${lineName(i)}, not yet drawn`,
          onclick: () => tapChip(i),
        },
        make('b', {}, l.line ? LINES[i][0] : '+'),
        make('span', {}, ...Array.from({ length: l.trains }, () => make('i'))),
      );
      chip.style.setProperty('--line', LINE_COLOURS[i]);
      if (l.line && !l.trains) chip.append(make('em', {}, '!'));
      return [chip];
    }),
  );
}
function tapChip(i) {
  if (!game.state.lines[i]) {
    say(`The ${lineName(i)} is free. Draw it from any town.`, 4);
    return;
  }
  if (holding) give(i);
  else open({ line: i });
}
function hold(what) {
  holding = what;
  for (const id of ['engines', 'cars']) $(id).setAttribute('aria-pressed', String(what === id));
  if (what) {
    close();
    say(what === 'engines' ? 'Now tap the line that gets the train.' : 'Now tap the line that gets the carriage.', 6);
  }
}
for (const id of ['engines', 'cars'])
  $(id).onclick = () => {
    if (!game.state.spare[id]) say(id === 'engines' ? 'No train in the shed. One comes with each season.' : 'No carriage in the shed. Choose some when a season turns.', 5);
    else hold(holding === id ? null : id);
  };
$('lamps').onclick = () => say(`A town with too many waiting for too long gives up. ${game.state.strikes.length ? `${game.state.strikes.length} of ${STRIKES} has happened.` : `At ${STRIKES}, the railway closes.`}`, 6);
$('arches').onclick = () => say(`${count(Math.max(0, game.freeArches()), 'arch', 'arches')} left for bridges, tunnels and flyovers. Track you take up gives its arches back.`, 6);
$('year').onclick = () => say(game.state.t < SEASON ? 'Each year brings floods in spring, crowds in summer, leaves in autumn and snow in winter.' : seasonText(game), 7);
const trainsOn = (i) => game.state.trains.filter((t) => t.line === i);
const seatsOn = (i) => trainsOn(i).reduce((n, t) => n + t.cars, 0);
/** Moves a train or a carriage between the shed and a line, and keeps the way back for Undo. */
function stock(what, i) {
  if (!game[what](i)) return false;
  const back = { addTrain: 'dropTrain', dropTrain: 'addTrain', addCar: 'dropCar', dropCar: 'addCar' }[what];
  undone.push({ back: () => game.state.lines[i] && game[back](i) });
  return true;
}
function give(i) {
  const ok = stock(holding === 'engines' ? 'addTrain' : 'addCar', i);
  if (ok) {
    sound.play('whistle', { pitch: 0.9 + i * 0.06, gain: 0.7 });
    if (holding === 'engines') learn('shed');
    told.until = 0;
  } else {
    sound.play('no');
    say(holding === 'engines' ? `The ${lineName(i)} has no room for another train yet.` : `Every train on the ${lineName(i)} is as long as it can be.`, 4);
  }
  hold(null);
  view.change(false);
}

$('undo').onclick = () => {
  const last = undone.pop();
  if (!last) return;
  if (last.back) {
    last.back();
    view.change(false);
    told.until = 0;
    cardKey = '';
    sound.play('take', { pitch: 0.7 });
    return;
  }
  if (last.over) {
    // A flyover is found again by its place, since crossings are numbered anew with every change.
    const c = game.net.signals.find((s) => Math.hypot(s.x - last.over.x, s.z - last.over.z) < 1);
    if (c && c.up !== last.over.up) game.flyover(c.id);
    view.change();
    close();
    sound.play('take', { pitch: 0.7 });
    return;
  }
  if (last.line && spanCount(last.line) > game.freeArches() + (game.net.lines[last.i]?.legs.reduce((n, l) => n + l.way.spans.length, 0) ?? 0)) {
    say('The arches of that line are in use elsewhere.', 4);
    return;
  }
  game.setLine(last.i, last.line);
  if (last.lent >= 0 && game.addTrain(last.lent)) for (let n = 1; n < last.cars; n++) game.addCar(last.lent); // back to the line that lent it
  // Every train and carriage that ran on it comes back with it, as far as the shed still has them.
  while (last.line && trainsOn(last.i).length < last.trains.length && game.addTrain(last.i));
  while (last.line && seatsOn(last.i) < last.trains.reduce((n, cars) => n + cars, 0) && game.addCar(last.i));
  told.until = 0;
  view.change();
  close();
  sound.play('take', { pitch: 0.7 });
};
const arched = new WeakMap();
const spanCount = (line) => line.legs.reduce((n, pts) => n + (arched.get(pts) ?? 0), 0);
function noteArches() {
  for (const line of game.net.lines) for (const [k, leg] of (line?.legs ?? []).entries()) arched.set(game.state.lines[leg.line].legs[k], leg.way.spans.length);
}

$('whole').onclick = () => view.letGo();

// ---------- the strip that says what matters now ----------

function say(text, seconds = 5, learnt = null) {
  told = { text, until: clock + seconds };
  if (learnt) learn(learnt);
  write($('say'), text);
}
function learn(what) {
  if (shown[what]) return;
  shown[what] = true;
  local.set('branchline.shown', shown);
}

function tellNote() {
  const { state } = game;
  let next = null;
  const name = (t) => game.place(t).name;
  const joined = (t) => state.lines.some((l) => l?.towns.includes(t));
  if (hands.drawing) next = null;
  else if (told.until > clock) next = { text: told.text, kind: -1 };
  else {
    // Everything that is wrong now, a few seconds each in turn.
    const wrong = state.towns
      .map((t, i) => ({ t, i }))
      .filter(({ t }) => t.fill > 0.04)
      .sort((a, b) => b.t.fill - a.t.fill)
      .slice(0, 2)
      .map(({ i }) => ({ text: `${name(i)} is too full: ${help(game.reason(i))}`, kind: game.kindOf(i), town: i, hot: true }));
    for (const tree of state.trees) wrong.push({ text: `A tree is down on the ${lineName(tree.line)}. Tap it.`, kind: -1, tree, hot: true });
    for (const train of state.trains) if (train.sick > state.t) wrong.push({ text: `A train on the ${lineName(train.line)} has broken down. Tap it.`, kind: -1, train, hot: true });
    if (wrong.length) next = wrong[Math.floor(clock / 4) % wrong.length];
    else if (state.rush) next = { text: `${name(state.rush.town)}: ${state.rush.many} more people in ${Math.ceil((state.rush.at - state.t) / HZ)} s, all for ${PLACES[state.rush.kind]}.`, kind: state.rush.kind, town: state.rush.town };
    else {
      const jam = state.trains.find((t) => t.why === 'signal' && t.still > 7 * HZ);
      const alone = state.towns.findIndex((t, i) => !joined(i));
      if (jam) next = { text: `The ${lineName(jam.line)} waits at a crossing. Tap the crossing to build over it.`, kind: -1, train: jam };
      else if (!state.lines.some(Boolean)) next = { text: `Draw from ${name(0)} to ${name(1)} with your thumb.`, kind: -1, names: [0, 1] };
      else if (state.spare.engines && !shown.shed && state.t > 15 * HZ) next = { text: 'More trains wait in the shed. Tap the train at the bottom left, then a line.', kind: -1 };
      else if (alone >= 0) next = { text: state.towns.length > 3 || shown.pull ? `${name(alone)} has no line yet. Bring it in.` : `Pull a round knob to ${name(alone)}.`, kind: game.kindOf(alone), town: alone };
      else if (state.wish) next = { text: wishText(game), kind: state.wish.kind ?? -1, town: state.wish.pair?.[0], names: state.wish.pair };
      else if (state.spare.engines || state.spare.cars) next = { text: `${state.spare.engines ? count(state.spare.engines, 'train') : count(state.spare.cars, 'carriage')} in the shed. Tap ${state.spare.engines + state.spare.cars > 1 ? 'them, then the line that gets one' : 'it, then the line that gets it'}.`, kind: -1 };
    }
  }
  const el = $('note');
  el.hidden = !next;
  if (next) {
    write($('note-text'), next.text);
    el.classList.toggle('hot', Boolean(next.hot));
    el.classList.toggle('plain', next.kind < 0);
    if (next.kind >= 0 && note?.kind !== next.kind) $('note-sign').setAttribute('d', GLYPHS[next.kind]);
  }
  note = next;
}
$('note').onclick = () => {
  if (!note) return;
  if (note.town !== undefined) {
    const { x, z } = game.place(note.town);
    view.visit(x, z, 38);
  } else if (note.train) view.follow(note.train);
  else if (note.tree) {
    const { way } = game.net.lines[note.tree.line].legs[note.tree.leg];
    view.visit(way.x[note.tree.k], way.z[note.tree.k], 34);
  } else told.until = 0;
};

/** The towns that the strip speaks of have their names beside them, so that they can be found. */
function nameTowns() {
  const list = hands.drawing || document.querySelector('dialog[open]') ? [] : (note?.names ?? (note?.town === undefined ? [] : [note.town]));
  for (const [i, el] of [...$('names').children].entries()) {
    el.hidden = list[i] === undefined;
    if (el.hidden) continue;
    const { x, z, name } = game.place(list[i]);
    const p = view.project(x, 0.6, z);
    write(el, name);
    el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y + 20)}px) translateX(-50%)`;
  }
}

/** A hand shows the first line until it is drawn. */
function guide() {
  nameTowns();
  const hand = $('hand');
  const { state } = game;
  const need = !shown.first && !state.lines.some(Boolean) && !hands.drawing && !card && !document.querySelector('dialog[open]');
  hand.hidden = !need;
  if (!need) return;
  const [a, b] = [game.place(0), game.place(1)];
  const p = view.project(a.x, 0.6, a.z);
  const q = view.project(b.x, 0.6, b.z);
  const t = Math.min(1, Math.max(0, ((clock % 2.6) - 0.4) / 1.4));
  const e = t * t * (3 - 2 * t);
  hand.style.transform = `translate(${p.x + (q.x - p.x) * e - 12}px, ${p.y + (q.y - p.y) * e - 2}px)`;
  hand.style.opacity = clock % 2.6 > 2.2 ? '0' : '1';
}

// ---------- the sheet about a line, a town or a crossing ----------

let cardKey = '';
function open(what) {
  card = what;
  cardKey = '';
  $('card').hidden = false;
  view.light(what.line ?? -1);
  hold(null);
  fillCard();
}
function close() {
  card = null;
  $('card').hidden = true;
  view.light(-1);
}
$('card-close').onclick = close;

function stepper(name, n, less, more) {
  return make(
    'div',
    { class: 'step' },
    make('span', {}, name),
    make('button', { type: 'button', 'aria-label': `Take one away: ${name}`, disabled: !less, onclick: less || (() => {}) }, '−'),
    make('b', {}, String(n)),
    make('button', { type: 'button', 'aria-label': `Add one: ${name}`, disabled: !more, onclick: more || (() => {}) }, '+'),
  );
}
const act = (fn, tone = 'blip') => () => {
  if (fn()) {
    sound.play(tone);
    view.change(false);
  } else sound.play('no');
  cardKey = '';
  paint();
};

function fillCard() {
  const { state } = game;
  const mark = $('card-mark');
  if (card.line !== undefined) {
    const i = card.line;
    const line = state.lines[i];
    if (!line) return close();
    const trains = state.trains.filter((t) => t.line === i);
    const seats = trains.reduce((n, t) => n + t.cars, 0);
    const riding = trains.reduce((n, t) => n + t.load.length, 0);
    const text = `${count(line.towns.length, 'town')}, ${count(line.carried, 'person', 'people')} carried. ${trains.length ? `${riding} of ${seats * 6} seats taken.` : 'It has no train.'}`;
    write($('card-text'), text);
    const key = JSON.stringify([i, trains.length, seats, state.spare, game.net.lines[i].most]);
    if (key === cardKey) return;
    cardKey = key;
    write($('card-title'), lineName(i));
    mark.style.background = LINE_COLOURS[i];
    mark.replaceChildren();
    $('card-body').replaceChildren(
      stepper('Trains', trains.length, trains.length > 1 && act(() => stock('dropTrain', i)), state.spare.engines > 0 && trains.length < game.net.lines[i].most && act(() => stock('addTrain', i), 'whistle')),
      stepper('Carriages', seats, seats > trains.length && act(() => stock('dropCar', i)), state.spare.cars > 0 && trains.some((t) => t.cars < MOST_CARS) && act(() => stock('addCar', i))),
      make('div', { class: 'pair' }, line.loop ? make('button', { type: 'button', onclick: () => openRing(i) }, 'Open the ring') : make('button', { type: 'button', onclick: () => tapFrom({ knob: { line: i, end: 1 } }) }, 'Extend by tapping'), make('button', { type: 'button', class: 'hot', onclick: () => change(i, null) }, 'Remove the line')),
    );
  } else if (card.town !== undefined) {
    const t = card.town;
    const town = state.towns[t];
    const place = game.place(t);
    const byKind = {};
    for (const kind of town.people) byKind[kind] = (byKind[kind] ?? 0) + 1;
    write($('card-text'), town.sulk ? 'It has given up on the railway for now, and will be back.' : `${PLACE[place.kind]}. ${town.people.length} waiting, room for ${roomAt(town)}. ${count(Math.floor(town.served), 'person', 'people')} served, size ${townSize(town.served)}.${state.strikes.some((s) => s.town === t) ? ' It gave up once.' : ''}`);
    const key = JSON.stringify([t, byKind, game.freeLine()]);
    if (key === cardKey) return;
    cardKey = key;
    write($('card-title'), place.name);
    mark.style.background = '#ffffff';
    mark.replaceChildren(sign(place.kind));
    const waits = make('div', { class: 'waits' }, ...Object.entries(byKind).map(([kind, n]) => make('span', {}, sign(kind), `${n} to ${PLACES[kind]}`)));
    if (!town.people.length) waits.append(make('span', {}, 'Nobody is waiting.'));
    $('card-body').replaceChildren(waits, make('button', { type: 'button', onclick: () => tapFrom({ town: t }) }, 'Start a line by tapping towns'));
  } else {
    const c = game.net.signals[card.signal];
    if (!c) return close();
    const [a, b] = c.arms.map((arm) => lineName(arm.line));
    const key = JSON.stringify([c.id, c.up, game.freeArches()]);
    write($('card-text'), c.up ? `The ${a} runs over the ${b}. Neither waits.` : a === b ? `The ${a} crosses itself here, and its trains take turns.` : `The ${a} and the ${b} cross here, and their trains take turns.`);
    if (key === cardKey) return;
    cardKey = key;
    write($('card-title'), c.up ? 'Flyover' : 'Crossing');
    const [p, q] = c.arms.map((arm) => LINE_COLOURS[arm.line]);
    mark.style.background = `linear-gradient(135deg, ${p} 50%, ${q} 50%)`;
    mark.replaceChildren();
    const can = c.up || game.freeArches() > 0;
    $('card-body').replaceChildren(
      make('button', { type: 'button', class: 'big', disabled: !can, onclick: act(() => {
        const over = { x: c.x, z: c.z, up: c.up };
        const done = game.flyover(c.id);
        if (done) undone.push({ over });
        view.change();
        if (done) close();
        return done;
      }, 'lay') }, c.up ? 'Take the flyover down' : can ? 'Build a flyover for 1 arch' : 'A flyover needs an arch'),
    );
  }
}
function openRing(i) {
  const line = game.state.lines[i];
  change(i, { towns: line.towns, legs: line.legs.slice(0, -1), loop: false });
}

/** Lays, changes or takes up a line, and keeps what it was for Undo. */
function change(i, spec) {
  noteArches();
  game.lent = -1;
  const trains = trainsOn(i).map((t) => t.cars);
  const was = game.setLine(i, spec);
  undone.push({ i, line: was, trains, lent: game.lent, cars: game.lentCars });
  if (undone.length > 20) undone.shift();
  noteArches();
  view.change();
  sound.play(spec ? 'lay' : 'take', { pitch: spec ? 1 : 0.6 });
  close();
  learn('first');
  if (game.lent >= 0) say(`The shed is empty, so the ${lineName(game.lent)} lent the ${lineName(i)} a train.`, 6);
  else if (game.state.lines[i] && !game.state.trains.some((t) => t.line === i)) say(`The ${lineName(i)} has no train yet. Take one off another line, or wait for the season to turn.`, 7);
  else if (!spec) say(`The ${lineName(i)} is removed. Undo brings it back.`, 4);
}
function tapFrom(what) {
  close();
  if (hands.tapFrom(what)) say('Tap the towns in order, then “Lay it”.', 4);
}

// ---------- drawing ----------

function planText(draft) {
  const { stuck } = draft;
  const names = draft.towns.map((t) => game.place(t).name);
  const cost = draft.cost();
  const el = $('plan');
  const parts = [make('i')];
  let bad = false;
  if (stuck) {
    bad = true;
    const what = stuck.wide ? 'That is too far to span.' : `That takes ${count(stuck.need, 'arch', 'arches')}, and you have ${Math.max(0, stuck.have)}.`;
    parts.push(make('span', {}, `${what} Try another way.`));
  } else if (draft.between !== null) parts.push(make('span', {}, `Takes in ${game.place(draft.between).name}`));
  else if (draft.towns.length < 2) parts.push(make('span', {}, `${LINES[draft.line]}, from ${names[0]}`));
  else parts.push(make('span', {}, draft.loop ? `A ring by ${names[0]}` : names.length > 2 ? `${names[0]} to ${names.at(-1)}, ${names.length} towns` : `${names[0]} to ${names[1]}`));
  const arches = cost.arches + cost.next;
  if (arches && !stuck) parts.push(make('em', { class: cost.short ? 'short' : '' }, `${count(arches, 'arch', 'arches')}${cost.short ? ', too many' : ''}`));
  if (hands.tapping) parts.push(make('button', { type: 'button', onclick: () => hands.finish(true) }, 'Lay it'), make('button', { type: 'button', onclick: () => hands.finish(false) }, 'Cancel'));
  el.replaceChildren(...parts);
  el.style.setProperty('--line', LINE_COLOURS[draft.line]);
  el.classList.toggle('bad', bad || cost.short);
  el.hidden = false;
}

const on = {
  may: () => active() || screen === 'bare',
  look: () => screen === 'bare',
  pinch: () => learn('pinch'),
  pan(dx, dy) {
    if (screen !== 'bare') return view.move(dx, dy);
    view.spin = 0;
    return view.turn(-dx * 0.007, dy * 0.005);
  },
  draw: planText,
  took(draft) {
    sound.play('take', { pitch: 0.8 + Math.min(8, draft.towns.length) * 0.09 });
    navigator.vibrate?.(12);
  },
  refuse() {
    sound.play('no');
    say('Every line is in use. Pull the knob at the end of one, or pull its track to this town.', 5);
  },
  drop(draft, done) {
    $('plan').hidden = true;
    view.change();
    if (done && draft.stuck) sound.play('no');
    else if (done && draft.moved && draft.towns.length < 2) say('Lift your thumb on a town to lay the line.', 4);
  },
  lay(i, spec, draft) {
    $('plan').hidden = true;
    if (draft.towns.length > 2) learn('pull');
    change(i, spec);
  },
  tap(what) {
    if (screen !== 'play') return;
    if (what.tree !== undefined) {
      game.clearTree(what.tree);
      sound.play('hit');
      say('The line is clear.', 2);
    } else if (what.sick) {
      game.mend(what.sick.id);
      sound.play('whistle');
      say('Mended, and on its way.', 2);
    } else if (holding && what.track) give(what.track.line);
    else if (what.knob) open({ line: what.knob.line });
    else if (what.town !== undefined) open({ town: what.town });
    else if (what.signal !== undefined) open({ signal: what.signal });
    else if (what.train) {
      close();
      view.follow(what.train);
      sound.play('whistle', { gain: 0.6 });
    } else if (what.track) open({ line: what.track.line });
    else {
      close();
      if (holding) hold(null);
    }
  },
};

/** A button for each town, for keys and screen readers. It shows itself only when it has the focus. */
function stops() {
  const box = $('stops');
  while (box.children.length > game.state.towns.length) box.lastChild.remove();
  for (const [t] of game.state.towns.entries()) {
    const { name, kind } = game.place(t);
    const b = box.children[t] ?? box.appendChild(make('button', { type: 'button' }));
    b.setAttribute('aria-label', `${name}, ${PLACE[kind]}`);
    b.onfocus = () => {
      const { x, z } = game.place(t);
      const p = view.project(x, 0.6, z);
      b.style.transform = `translate(${p.x - 24}px, ${p.y - 24}px)`;
    };
    b.onclick = () => (hands.tapping ? hands.add(t) : open({ town: t }));
  }
}

// ---------- a season turns ----------

/** Buttons that a thumb already on its way must not press: they wake once the screen has been left alone for a moment. */
function wakeLater(el, ms) {
  el.inert = true;
  let timer;
  const again = () => {
    clearTimeout(timer);
    timer = setTimeout(wake, ms);
  };
  const wake = () => {
    el.inert = false;
    removeEventListener('pointerdown', again, true);
  };
  addEventListener('pointerdown', again, true);
  again();
}

function openGift() {
  const { state } = game;
  const season = seasonOf(state);
  const guard = ['banks', null, 'broom', 'plough'][season];
  hold(null);
  close();
  noteArches();
  undone.length = 0;
  write($('gift-also'), state.gift.arch ? 'A train and an arch are yours. Choose one thing more:' : 'A new train is yours. Choose one thing more:');
  $('gift').dataset.season = season;
  write($('gift-when'), `Year ${yearOf(state)}`);
  write($('gift-title'), SEASONS[season]);
  const now = { 0: 'flood', 2: 'leaves', 3: 'snow' }[season];
  const hit = now && !state.owned[guard] ? game.net.lines.flatMap((l, i) => (l?.legs.some(({ way }) => way.ground.reduce((n, g) => n + (game.pace(g, now) < 0.6 ? 1 : 0), 0) > 5) ? [LINES[i]] : [])) : [];
  const list = new Intl.ListFormat('en').format(hit);
  write($('gift-text'), `${seasonText(game)}${hit.length ? ` It will slow your ${list} ${hit.length > 1 ? 'lines' : 'line'}.` : ''}`);
  $('cards').replaceChildren(
    ...state.gift.cards.map((id) => {
      const gift = GIFTS[id];
      const text = id === 'hall' ? `${game.place(game.hallFor()).name} gets room for 8 more to wait.` : id === 'line' ? `The ${lineName(state.owned.lines)}, to draw wherever you like.` : gift.text;
      const el = make('button', { type: 'button', onclick: () => choose(id) }, picture(id, state), make('span', {}, make('b', {}, gift.name), make('small', {}, text)));
      return el;
    }),
  );
  $('gift').showModal();
  $('gift').focus();
  wakeLater($('cards'), 900);
  sound.play('whistle');
  // The new tune and the saving come once the card is up.
  setTimeout(() => play(seasonOf(game.state)), 150);
  setTimeout(keep, 300);
}
const PICTURES = {
  arches: 'M1 5h30v17h-4a5 6 0 0 0-10 0h-2a5 6 0 0 0-10 0H1Z',
  cars: 'M2 7h28v11H2ZM7 17a3 3 0 1 0 6 0ZM19 17a3 3 0 1 0 6 0Z',
  hall: 'M16 2L30 11V13H2V11ZM4 14H28V22H4Z',
  plough: 'M3 20L15 6H29V20ZM3 22H31',
  banks: 'M2 22L9 8H23L30 22Z',
  broom: 'M14 2H18V11H24L27 22H5L8 11H14Z',
  line: 'M2 18C10 18 10 6 18 6H30V11H19C14 11 14 23 3 23Z',
};
function picture(id, state) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 32 24');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', PICTURES[id]);
  if (id === 'line') path.style.fill = LINE_COLOURS[state.owned.lines];
  svg.append(path);
  return svg;
}
function choose(id) {
  if (!game.take(id)) return;
  $('gift').close();
  sound.play('lay');
  owed = 0;
  view.change();
  if (id === 'line') say(`The ${lineName(game.state.owned.lines - 1)} is yours to draw.`, 5);
  else if (id === 'cars') say('Two carriages are in the shed. Tap them, then a line.', 5);
  keep();
}
$('gift').addEventListener('cancel', (e) => e.preventDefault()); // a choice has to be made, so Escape does not close it

// ---------- the end ----------

function end() {
  const { state } = game;
  hands.stop();
  hold(null);
  close();
  tune = -1;
  sound.stop();
  sound.play('last');
  const sum = $('end').querySelector('.sum');
  sum.hidden = true;
  const last = game.place(state.over.town);
  write($('end-line'), `${last.name} has waited long enough. The last train is going home.`);
  show('end');
  view.visit(last.x, last.z, 26);
  say(`The railway closes. ${count(state.carried, 'person', 'people')} carried home.`, 10);
  const goes = store.goes(state.number, state.calm);
  keep();
  // The town is looked at first, and what follows takes no tap until the thumb has rested.
  setTimeout(() => {
    if (screen !== 'end') return;
    fillEnd(goes);
    sum.hidden = false;
    wakeLater(sum, 1200);
    $('end').classList.add('told');
    view.resize(innerWidth, innerHeight, { top: 20, bottom: innerHeight * 0.6 });
    view.letGo();
  }, 4200);
  $('end').classList.remove('told');
}
function fillEnd(goes) {
  const { state } = game;
  const best = Math.max(0, ...goes.map((c) => c.data.carried));
  write($('end-carried'), state.carried.toLocaleString('en'));
  const years = `${SEASONS[seasonOf(state)]} of year ${yearOf(state)} in ${game.land.name}.`;
  write($('end-best'), !goes.length ? `${years} Your first run of this country.` : state.carried > best ? `${years} Your best here, up from ${best.toLocaleString('en')}.` : `${years} Your best here is ${best.toLocaleString('en')}.`);
  const parts = [...state.history, state.carried].map((n, i, all) => (i ? n - all[i - 1] : 0)).slice(1);
  const most = Math.max(...parts, 1);
  const graph = $('end-graph');
  graph.setAttribute('aria-label', `People carried in each season: ${parts.join(', ')}`);
  graph.replaceChildren(
    ...parts.map((n, i) => {
      const bar = make('i', { class: ['spring', 'summer', 'autumn', 'winter'][i % 4] });
      bar.style.height = `${Math.max(3, (n / most) * 100)}%`;
      return bar;
    }),
  );
  $('end-why').replaceChildren(
    ...state.strikes.map((s) => make('li', {}, sign(game.kindOf(s.town)), make('span', {}, make('b', {}, game.place(s.town).name), make('small', {}, `${SEASONS[Math.floor(s.t / SEASON) % 4]}, year ${Math.floor(s.t / SEASON / 4) + 1}`), because(s)))),
  );
  write($('again').querySelector('small'), `The same country, from its first spring`);
}
$('again').onclick = () => begin(game.state.number, game.state.calm);
$('next').onclick = () => openPick();
$('end-look').onclick = () => lookAround('end');
$('end-close').onclick = () => leave();

// ---------- looking around ----------

let visiting = null;
function lookAround(back) {
  from = back;
  close();
  show('bare');
  view.spin = still ? 0 : 0.06;
  view.lean();
  write($('bare').querySelector('p'), visiting ? visiting.text : 'Drag to turn, pinch to come closer.');
}
$('bare-close').onclick = () => {
  if (visiting) {
    visiting = null;
    title();
    openBook();
    return;
  }
  if (from === 'play') {
    show('play');
    view.letGo();
  } else {
    show('end');
    $('end').classList.add('told');
  }
};
$('snap').onclick = () => {
  view.draw({ dt: 0, bare: true });
  $('map').toBlob(async (blob) => {
    const name = `${game.land.name}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    try {
      if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], title: game.land.name });
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
    const a = make('a', { href: URL.createObjectURL(blob), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, 'image/png');
};

// ---------- the menu, the picker and the list ----------

$('menu-open').onclick = () => {
  hands.stop();
  write($('menu-title'), game.land.name);
  write($('menu-text'), `Country ${game.state.number}${game.state.calm ? ', calm' : ''}. ${count(game.state.towns.length, 'town')}, ${count(game.state.carried, 'person', 'people')} carried.`);
  $('menu').showModal();
};
$('back').onclick = () => $('menu').close();
$('look').onclick = () => {
  $('menu').close();
  lookAround('play');
};
$('leave').onclick = () => {
  $('menu').close();
  leave();
};
$('help').onclick = () => {
  $('menu').close();
  $('how').showModal();
};
$('how-close').onclick = () => $('how').close();
$('kinds').replaceChildren(...PLACE.map((name, k) => make('li', {}, sign(k), name)));
for (const [id, prop] of [
  ['effects', 'effectsOn'],
  ['music', 'musicOn'],
]) {
  const el = $(id);
  el.setAttribute('aria-checked', String(sound[prop]));
  el.onclick = () => {
    sound[prop] = !sound[prop];
    el.setAttribute('aria-checked', String(sound[prop]));
  };
}

$('go-on').onclick = () => goOn(resume);
$('start').onclick = () => begin(today());
$('other').onclick = () => openPick();
$('all').onclick = () => openBook();
$('calm').setAttribute('aria-checked', String(local.get('branchline.calm', false)));
$('calm').onclick = () => {
  $('calm').setAttribute('aria-checked', String(!calm()));
  local.set('branchline.calm', calm());
};

let drawn = 0;
function preview() {
  const number = Number.parseInt($('number').value.replace(/\D/g, ''), 10);
  const ok = number >= 1;
  $('pick-go').disabled = !ok;
  if (!ok) return write($('pick-name'), 'Type a number from 1 to 999,999.');
  if (drawn === number) return undefined;
  drawn = number;
  const land = makeCountry(number);
  drawMap($('pick-map'), land);
  return write($('pick-name'), land.name);
}
const dice = () => {
  $('number').value = 1 + Math.floor(Math.random() * 999999);
  preview();
};
function openPick(number = null) {
  drawn = 0;
  $('pick').showModal();
  if (number) $('number').value = number;
  if ($('number').value) preview();
  else dice();
}
$('number').oninput = preview;
$('number').onkeydown = (e) => e.key === 'Enter' && !$('pick-go').disabled && $('pick-go').click();
$('dice').onclick = dice;
$('pick-close').onclick = () => $('pick').close();
$('pick-go').onclick = () => {
  const number = Number.parseInt($('number').value.replace(/\D/g, ''), 10);
  $('pick').close();
  $('book').close();
  begin(number);
};

const whose = (country) => (country.mine ? 'you' : (people.find((p) => (p.id ?? 'owner') === country.maker)?.name ?? 'someone who left'));
let asked = 0; // each filling of the list, so that an older one stops drawing its maps
async function openBook() {
  if (!$('book').open) $('book').showModal();
  await fillBook();
  try {
    await store.load();
  } catch {
    write($('book-text'), store.all().length ? 'Handroll could not be reached. These are the countries this phone knows.' : 'The countries could not be read. Check the connection and open this again.');
  }
}
async function fillBook() {
  const all = store.all();
  const mine = ++asked;
  const waits = all.filter((c) => c.waits).length;
  write($('book-text'), !all.length ? 'No country yet. Play one, and it is kept here.' : waits ? `${count(waits, 'country is', 'countries are')} on this phone only, until Handroll has ${waits > 1 ? 'them' : 'it'}.` : 'Yours, and those of the people you share this app with.');
  $('book-retry').hidden = !all.some((c) => c.refused);
  const list = $('countries');
  list.replaceChildren(...all.map(entry));
  // The maps are drawn one at a time, so the list is there at once.
  for (const [i, country] of all.entries()) {
    await new Promise((done) => setTimeout(done, 0));
    if (!$('book').open || mine !== asked) return;
    const canvas = list.children[i]?.querySelector('canvas');
    const state = readState(country.data.state);
    // One written by hand or by an agent may be no game: the rest of the list stands.
    if (state) drawMap(canvas, makeCountry(state.number), state);
    else canvas.hidden = true;
  }
}
$('book-retry').onclick = () => store.retry().catch(() => {});
function entry(country) {
  const { data } = country;
  return make(
    'li',
    {},
    make('canvas', { width: 96, height: 180, 'aria-hidden': 'true' }),
    make(
      'div',
      {},
      make('b', {}, data.name),
      make('small', {}, `Country ${data.number}${data.calm ? ', calm' : ''}, by ${whose(country)}`),
      make('small', {}, `${count(data.carried, 'person', 'people')} carried, ${count(data.towns, 'town')}${data.over ? ', closed' : ''}`),
      ...(country.waits ? [make('small', { class: 'waits-here' }, country.refused ? `Not saved: ${country.refused}` : 'Not yet saved to Handroll')] : []),
      make(
        'span',
        { class: 'pair' },
        country.mine && !data.over ? make('button', { type: 'button', class: 'hot', onclick: () => ($('book').close(), goOn(country)) }, 'Go on') : make('button', { type: 'button', onclick: () => ($('book').close(), openPick(data.number)) }, 'Play it'),
        make('button', { type: 'button', onclick: () => visit(country) }, 'Visit'),
      ),
    ),
  );
}
/** Shows a country of the list with its trains running. Nothing done there is kept. */
function visit(record) {
  const next = readGame(record.data.state, { calm: true, gift: null, over: null });
  if (!next) {
    write($('book-text'), `${record.data.name} cannot be opened.`);
    return;
  }
  $('book').close();
  pilot = null;
  store.rest();
  visiting = { text: `${record.data.name}, by ${whose(record)}. ${count(record.data.carried, 'person', 'people')} carried.` };
  put(next, { playing: false });
  lookAround('visit');
}
$('book-close').onclick = () => $('book').close();

// ---------- keys ----------

addEventListener('keydown', (e) => {
  if (screen !== 'play' || document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape') {
    if (hands.tapping) hands.finish(false);
    else if (card) close();
    else $('menu-open').click();
  } else if (e.key === 'Enter' && hands.tapping && document.activeElement === document.body) hands.finish(true);
  else if (e.key === ' ' && document.activeElement === document.body) {
    e.preventDefault();
    $('pause').click();
  }
});

// ---------- start ----------

handroll.on('change', () => store.load().catch(() => {}));
$('unsaved').onclick = () => openBook();
handroll.on('auth-required', () => say('Sign in again to keep your countries: open /install.', 12));
addEventListener('pagehide', () => playing() && store.jot(game));

async function main() {
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('no WebGL 2');
    const { createView } = await import('./view.js');
    view = createView($('map'), { still });
  } catch (error) {
    $('nogl').hidden = false;
    $('front').hidden = true;
    console.warn('Branch Line cannot draw here:', error.message);
    return;
  }
  // What a check of the page looks at: the game on the table, and where the view puts things.
  window.branchline = { get game() { return game; }, view };
  hands = makeHands($('map'), view, () => game, on);
  $('map').addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (playing()) keep();
  });
  $('map').addEventListener('webglcontextrestored', () => game && view.show(game));
  addEventListener('resize', measure);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && loop.start());
  title();
  loop.start();
  try {
    const { me: who } = handroll;
    ({ me, people = [] } = await who());
    store.person(me?.id ?? null);
  } catch {
    /* offline on the very first load: whoever was here last still is */
  }
  await store.load().catch(() => {});
  // What another phone played since is what there is to go on with, unless a finger was quicker.
  const last = store.last();
  if (screen === 'title' && last?.data.state !== resume?.data.state) title();
}
main();

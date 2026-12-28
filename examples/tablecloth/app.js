// The child's part of the app: the cloth, a round of questions, and what the round did to the cloth.
import { handroll } from '/_handroll/client.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { LENGTH, factId, isKnown, isRight, isSewn, learn, next, pairOf, plan, seen, standing } from './facts.js';
import { DISHES, PRINTS, asUrl, dish, garland, lawn, print, thread } from './art.js';
import { drawDots, el, howTo, makeCloth, many, patch, times, told } from './cloth.js';
import { createStore, stamp } from './store.js';
import { hush, say, voices } from './say.js';
import { sew } from './sew.js';
import { leftHanded, makeGrown } from './grown.js';
import black from './font-black.js';
import text from './font-text.js';

const $ = (id) => document.getElementById(id);
const SCREENS = ['home', 'play', 'done', 'grown'];
/** Milliseconds a right answer stays before the next question. */
/** Seconds after which a question was left lying, not thought about: no time is written down for it. */
const LEFT = 60;
const PAUSE = { quick: 700, slow: 1300 };
const still = matchMedia('(prefers-reduced-motion: reduce)');

const faces = [[900, black], [600, text]].map(([weight, data]) =>
  new FontFace('Grandstander', Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), { weight: String(weight) }).load(),
);
// Together: each one added makes the browser work out the whole page again.
Promise.all(faces).then((loaded) => loaded.forEach((face) => document.fonts.add(face)), () => {});

/** The drawn backgrounds, as rules: in a custom property, every element would inherit the whole text. */
const drawn = (night) =>
  Object.entries({ body: lawn(night), '#home::before, #done::before': garland(night), '#standing::after, #done-words::after': lawn(night, true), '.cell[data-days="3"]::after': thread() })
    .map(([where, svg]) => `${where} { background-image: url("${asUrl(svg)}"); }`)
    .join('\n');
const sheet = new CSSStyleSheet();
sheet.replaceSync(`${drawn(false)}\n@media (prefers-color-scheme: dark) { ${drawn(true)} }`);
document.adoptedStyleSheets = [sheet];

const sound = createSound({
  key: { hz: 520, s: 0.05, wave: 'triangle', gain: 0.16 },
  yes: { hz: [659, 988], s: 0.2, wave: 'triangle', gain: 0.22, hold: 0.4 },
  lift: { hz: 330, to: 520, s: 0.16, wave: 'triangle', gain: 0.16 },
  stitch: { hz: 1100, to: 700, s: 0.05, wave: 'triangle', noise: 0.35, gain: 0.14 },
  fly: { hz: 420, to: 900, s: 0.3, noise: 0.5, gain: 0.08 },
  land: { hz: [523, 784], s: 0.18, wave: 'triangle', gain: 0.24, hold: 0.4 },
  dish: { hz: [587, 740, 880], s: 0.36, wave: 'triangle', gain: 0.22, hold: 0.5 },
  feast: { hz: [523, 659, 784, 1047, 784, 1047], s: 1.1, wave: 'triangle', gain: 0.24, hold: 0.6 },
});

const store = createStore(handroll, {
  changed: () => refresh(),
  storage: (() => {
    try {
      return localStorage;
    } catch {
      return null;
    }
  })(),
  host: location.host,
});

let screen = 'home';
let grown = null; // the page for grown-ups, made when it is first opened
let leaving = false;
let day = today(); // as the screen in view was last drawn
let states = new Map(); // how each fact stands, from every round
let show = null; // the pieces moving over the cloth
let asked = null; // the question on the screen: `{ a, b }`, or null while an answer is looked at
let typed = '';
let shownAt = 0; // when the question came into view
let moving = 0; // the timer to the next question
const cloth = makeCloth(openSquare);

const tell = (words) => {
  $('said').textContent = '';
  // Said again though the words are the same.
  requestAnimationFrame(() => ($('said').textContent = words));
};

function today() {
  const d = new Date();
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5;
}

// ---- screens ----

/** Shows a screen. Each but the first is a step in the browser's history, so the phone's back button leads home. */
function go(to) {
  if (to === 'home') {
    // Once: a second tap while the browser is on its way would leave the app.
    if (history.state?.screen && !leaving) history.back();
    leaving = !!history.state?.screen;
    return leaving || enter('home');
  }
  if (history.state?.screen) history.replaceState({ screen: to }, '');
  else history.pushState({ screen: to }, '');
  enter(to);
}
function enter(to) {
  show?.stop();
  lay(false);
  hush();
  clearTimeout(moving);
  if (screen === 'done' && to !== 'done' && store.going?.over) store.going = null;
  // A button that is hidden keeps the focus for a moment, and the next Enter would press it again.
  if (to !== screen) document.activeElement?.blur();
  screen = to;
  for (const id of SCREENS) $(id).hidden = id !== to;
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  // A screen that comes while a finger is down has nothing to do with it: its lift must press nothing there.
  $(to).inert = down.size > 0;
  scrollTo(0, 0);
  if (to === 'home' || to === 'done') $(`${to}-cloth`).append(cloth.table);
  refresh();
}
addEventListener('popstate', () => {
  leaving = false;
  const to = history.state?.screen ?? 'home';
  if (to === 'play' || to === 'done') resume();
  else if (to === 'grown') {
    // The browser's forward button, after the page for grown-ups was left: that page takes a hold each time.
    leaving = true;
    history.back();
  } else enter(to);
});

const down = new Set(); // the fingers on the screen
const lifted = (e) => {
  down.delete(e.pointerId);
  // The click of a lift comes after it.
  if (!down.size) setTimeout(() => !down.size && ($(screen).inert = false), 350);
};
addEventListener(
  'pointerdown',
  (e) => {
    // A first finger has no other beside it, so one whose lift was never heard of is forgotten here.
    if (e.isPrimary) down.clear();
    down.add(e.pointerId);
  },
  true,
);
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, lifted, true);

/** Draws the screen in view again, with what is known now. */
function refresh() {
  if (screen !== 'play' && screen !== 'done') tidy();
  states = learn(store.rounds());
  if (screen === 'home') drawHome();
  if (screen === 'grown') {
    grown ??= makeGrown($('grown'), { store, states: () => states, today, sound, leave: () => go('home'), hand: drawPad });
    grown.draw();
  }
}

// ---- the first screen ----

/** The rows that are whole, and the one nearest to it: `{ row, left }`, of the rows that are practised. */
function rowsOf({ upto, tables }) {
  const numbers = Array.from({ length: upto - 1 }, (_, i) => i + 2);
  const left = (row) => numbers.filter((n) => !isSewn(standing(states, factId(row, n)))).length;
  const nearest = tables.map((row) => ({ row, left: left(row) })).filter((x) => x.left).sort((x, y) => x.left - y.left || x.row - y.row)[0];
  return { whole: numbers.filter((row) => !left(row)), nearest };
}

const plate = (row) => el('img', { src: asUrl(dish(row)), alt: DISHES[row].says, width: 100, height: 100 });

const emptyPlate = (row) => {
  const node = el('span', { className: 'plate', textContent: row });
  node.role = 'img';
  node.ariaLabel = `An empty plate for row ${row}`;
  return node;
};

function drawHome() {
  const settings = store.settings();
  const { upto, name, note } = settings;
  const { sewn, all } = cloth.paint(states, upto);
  const { whole, nearest } = rowsOf(settings);
  const finished = sewn === all;
  $('home').classList.toggle('feast', finished);
  $('whose').textContent = name ? `${name}’s tablecloth` : 'Tablecloth';
  $('count').textContent = finished ? `All ${all} squares are sewn on. The picnic is ready!` : sewn ? `${many(sewn, 'square')} sewn on` : 'Sew your cloth';
  let hint;
  if (!store.state.read) hint = store.state.failed ? 'The squares you have are not here yet. You can still play.' : 'Fetching your squares…';
  else if (finished) hint = 'Play on, and keep them all by heart.';
  else if (!nearest) hint = 'Every table you practise is sewn on. A grown-up can pick more.';
  else if (!sewn) hint = 'Know an answer on 3 different days, and its square is sewn on.';
  else hint = `Row ${nearest.row} needs ${many(nearest.left, 'more square')}. Then you get ${DISHES[nearest.row].says}.`;
  $('empty').textContent = hint;
  // A plate for each row, which its dish comes to when the row is whole.
  if ($('dishes').dataset.rows !== `${upto}:${whole}`) {
    $('dishes').dataset.rows = `${upto}:${whole}`;
    $('dishes').replaceChildren(...Array.from({ length: upto - 1 }, (_, i) => i + 2).map((row) => el('li', {}, whole.includes(row) ? plate(row) : emptyPlate(row))));
  }
  $('note').hidden = !note;
  $('note').textContent = note;
  const going = store.going;
  const on = going && (!going.over || going.shown) && going.answers.length;
  $('start').textContent = on ? 'Go on' : 'Start';
  // To the grown-up, on the first screen, only that there is something: the page says what.
  $('look').hidden = !(store.state.signedOut || store.state.refused || store.state.full);
  $('see').hidden = !finished;
}

// ---- a square, large ----

let square = null;
function openSquare(a, b) {
  square = [a, b];
  drawSquare();
  if (!$('square').open) $('square').showModal();
}
function drawSquare() {
  const [a, b] = square;
  const state = standing(states, factId(a, b));
  const days = Math.min(3, state.days);
  const large = patch(a, b, days);
  large.classList.add('large');
  $('square-patch').replaceChildren(large);
  $('square-title').textContent = `${times(a, b)} = ${a * b}`;
  $('square-says').textContent = `Row ${a} has ${PRINTS[a].says}.`;
  $('square-days').replaceChildren(...[1, 2, 3].map((n) => el('i', { className: n <= days ? 'known' : '' })));
  $('square-days').ariaLabel = `Known on ${days} of 3 days`;
  $('square-state').textContent = told(state) + (a !== b && isSewn(state) ? ` It fills ${times(b, a)} too.` : '');
  const view = seen(a, b);
  drawDots($('square-dots'), view);
  $('square-how').replaceChildren(...howTo(view, a, b).map((line) => el('p', { textContent: line })));
  for (const button of $('square').querySelectorAll('[data-go]')) {
    const [down, across] = button.dataset.go.split(',').map(Number);
    button.disabled = !cloth.has(a + down, b + across);
  }
}
$('square').addEventListener('click', (e) => {
  const step = e.target.closest('[data-go]')?.dataset.go.split(',').map(Number);
  if (step) {
    square = [square[0] + step[0], square[1] + step[1]];
    drawSquare();
    tell(`${$('square-title').textContent}. ${$('square-state').textContent}`);
  } else if (e.target === $('square') || e.target.closest('#square-close')) $('square').close();
});
$('square').addEventListener('close', () => cloth.cell(...square)?.focus({ preventScroll: true }));

// ---- a round ----


/** Saves a round, with the answers there are, as one record under its own id. */
const save = ({ id, at, byHeart, answers }) => store.add(id, { at, by_heart_seconds: byHeart, answers });

/** What a round is made for: with other tables, or on another day, it is another round. */
const madeFor = ({ tables, upto }) => `${tables} ${upto}`;

/** A new round, begun now. */
function begin() {
  const settings = store.settings();
  const { tables, upto, byHeart } = settings;
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  day = today();
  states = learn(store.rounds());
  return { id: crypto.randomUUID(), at: stamp(Date.now()), day, madeFor: madeFor(settings), byHeart, plan: plan(states, { tables, upto, today: day, seed }), answers: [] };
}
function start() {
  store.going = begin();
  go('play');
  ask();
}

/** Goes on with the round there is, where it was left: at the end, at an answer being explained, or at a question. */
function resume() {
  tidy();
  const going = store.going;
  if (going?.shown) {
    enter('play');
    const { a, b } = going.answers.at(-1);
    asked = null;
    clearTimeout(moving);
    $('question').textContent = times(a, b);
    paper(a, b);
    drawSeam(going.answers.length, -1);
    return explain(a, b);
  }
  if (going?.over) {
    enter('done');
    return finish(going);
  }
  if (!going) return enter('home');
  enter('play');
  ask();
}

/**
 * Ends a round that is not to go on: one of another day, or made for other tables. It is saved as far as it went, so its
 * answers belong to the day they were given. The end of a round that was over before today is not shown again.
 */
function tidy() {
  const going = store.going;
  if (!going) return;
  const old = going.day !== today();
  if (!old && (going.over || going.madeFor === madeFor(store.settings()))) return;
  store.going = null;
  if (!going.over && going.answers.length) save(going);
}

/** The print of the question's row behind it. */
const paper = (a, b) => $('ground').style.setProperty('--print', `url("${asUrl(print(a, b % 2 === 1))}")`);

function ask() {
  // Midnight has passed: what was answered is yesterday's round, and today's begins.
  if (store.going && !store.going.over && store.going.day !== today()) {
    tidy();
    store.going = begin();
  }
  const going = store.going;
  const pair = going && !going.over && next(going.plan, going.answers, going.byHeart);
  if (!pair) return resume();
  const [a, b] = pair;
  asked = { a, b };
  typed = '';
  shownAt = performance.now();
  paper(a, b);
  $('question').textContent = times(a, b);
  $('reply').textContent = '';
  $('play').dataset.now = 'asked';
  if ($('help').contains(document.activeElement)) document.activeElement.blur();
  $('help').hidden = true;
  $('pad').hidden = false;
  drawTyped();
  drawSeam(going.answers.length);
  $('seam').ariaLabel = `Question ${going.answers.length + 1} of ${LENGTH}`;
  tell(`${a} times ${b}`);
}
function drawSeam(done, now = done) {
  if ($('seam').children.length !== LENGTH) $('seam').replaceChildren(...Array.from({ length: LENGTH }, () => el('i')));
  [...$('seam').children].forEach((stitch, i) => (stitch.className = i < done ? 'sewn' : i === now ? 'here' : ''));
}
function drawTyped() {
  $('answer').textContent = typed || '?';
  $('answer').classList.toggle('empty', !typed);
}

function press(key) {
  if (!asked) return;
  if (key === 'back') typed = typed.slice(0, -1);
  else if (key === 'go') return typed ? answer(Number(typed)) : undefined;
  else if (typed.length < 3) typed = `${typed === '0' ? '' : typed}${key}`;
  sound.play('key', { pitch: key === 'back' ? 0.7 : 1 + Number(key) / 14 });
  drawTyped();
}

/** Takes an answer, or none for "Show me". It is written down before anything moves. */
function answer(said) {
  const { a, b } = asked;
  let going = store.going;
  // Another window of the app on this phone went on with the same round, or ended it.
  const now = going && !going.over && next(going.plan, going.answers, going.byHeart);
  if (!now || now[0] !== a || now[1] !== b) return resume();
  asked = null;
  // Asked before midnight and answered after: the answer is today's.
  if (going.day !== today()) {
    tidy();
    going = begin();
  }
  const seconds = Math.max(0.1, Math.round((performance.now() - shownAt) / 100) / 10);
  const one = { a, b, ...(said !== undefined && { said }), ...(seconds <= LEFT && { seconds }) };
  const met = going.answers.some((x) => factId(x.a, x.b) === factId(a, b));
  going.answers.push(one);
  going.over = !next(going.plan, going.answers, going.byHeart);
  going.shown = !isRight(one);
  if (going.over) save(going);
  store.going = going;
  drawSeam(going.answers.length, -1);

  if (!isRight(one)) return explain(a, b);
  const known = isKnown(one, going.byHeart);
  sound.play('yes');
  $('play').dataset.now = 'right';
  $('answer').textContent = a * b;
  const words = !known ? 'Yes. You worked it out.' : met ? 'Yes. It came back, and you knew it.' : 'Yes. You knew it.';
  $('reply').textContent = words;
  tell(`${a * b}. ${words}`);
  moving = setTimeout(onward, known ? PAUSE.quick : PAUSE.slow);
}
function onward() {
  const going = store.going;
  if (going?.shown) store.going = { ...going, shown: false };
  if (going?.over) finishRound();
  else ask();
}

/** Shows the right answer and a way to see it. It stays until the child goes on. */
function explain(a, b) {
  $('play').dataset.now = 'shown';
  $('answer').textContent = a * b;
  $('answer').classList.remove('empty');
  const view = seen(a, b);
  drawDots($('dots'), view);
  const lines = howTo(view, a, b);
  $('how').replaceChildren(...lines.map((line) => el('p', { textContent: line })));
  $('pad').hidden = true;
  $('help').hidden = false;
  scrollTo(0, 0);
  tell(`${a} times ${b} is ${a * b}. ${lines.join(' ')}`);
  // It comes where the keys were, so a tap meant for them must not send it away.
  settle($('help'), { quiet: 400 });
}

const ICONS = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h12v14H9l-6-7zM12.5 9.5l5 5M17.5 9.5l-5 5"/></svg>',
  go: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13l5.5 5.5L20.5 6"/></svg>',
};
/** The keys. The one that says "done" is under the thumb of the hand that holds the phone. */
function drawPad(left) {
  const [low, high] = left ? ['go', 'back'] : ['back', 'go'];
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', low, '0', high].map((key) => {
    const button = el('button', { type: 'button', className: `key ${ICONS[key] ? key : ''}` });
    button.dataset.key = key;
    if (ICONS[key]) {
      button.innerHTML = ICONS[key];
      button.ariaLabel = key === 'go' ? 'Done' : 'Take one back';
    } else button.textContent = key;
    return button;
  });
  for (const old of $('pad').querySelectorAll('.key')) old.remove();
  $('pad').append(...keys);
}
$('pad').addEventListener('pointerdown', (e) => {
  const key = e.target.closest('[data-key]')?.dataset.key;
  // A number counts as the finger lands, so that none is missed when two thumbs type fast.
  if (key && key !== 'go') press(key);
});
$('pad').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  const key = button?.dataset.key;
  if (button?.id === 'show-me' && asked) answer();
  else if (key === 'go') press(key);
  // A press from the keyboard or a screen reader has no finger.
  else if (key && e.detail === 0) press(key);
});
addEventListener('keydown', (e) => {
  if (screen !== 'play' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^\d$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') press('back');
  else if (e.key === 'Enter' && asked && !e.target.closest?.('button')) press('go');
});
$('go-on').addEventListener('click', onward);
$('leave').addEventListener('click', () => go('home'));
$('say').addEventListener('click', () => {
  const [a, b] = $('question').textContent.split('×');
  say(`${a.trim()} times ${b.trim()}`);
});
voices((able) => ($('say').hidden = !able));
document.addEventListener('visibilitychange', () => {
  // A question that is come back to is read again, so its time begins again.
  if (!document.hidden) shownAt = performance.now();
});

// ---- the end of a round ----

function finishRound() {
  go('done');
  finish(store.going);
}

/** What the round did, worked out from the records with it and without it. */
function finish(round) {
  const { upto } = store.settings();
  const rounds = store.rounds();
  const before = learn(rounds.filter(({ id }) => id !== round.id));
  states = learn(rounds);
  const { sewn, all } = cloth.paint(states, upto);
  const facts = [...new Set(round.answers.map(({ a, b }) => factId(a, b)))].filter((id) => cloth.has(...pairOf(id)));
  const gained = facts.filter((id) => standing(states, id).days > standing(before, id).days);
  const news = gained.filter((id) => isSewn(standing(states, id)) && !isSewn(standing(before, id)));
  const moved = gained.filter((id) => !isSewn(standing(states, id)));
  const squaresOf = (ids) => ids.reduce((n, id) => n + new Set(pairOf(id)).size, 0);
  const squares = squaresOf(news);
  const wholeAt = (map, row) => Array.from({ length: upto - 1 }, (_, i) => i + 2).every((n) => isSewn(standing(map, factId(row, n))));
  const dishes = Array.from({ length: upto - 1 }, (_, i) => i + 2).filter((row) => wholeAt(states, row) && !wholeAt(before, row));
  const feast = sewn === all && news.length > 0;

  const first = (id) => round.answers.find(({ a, b }) => factId(a, b) === id);
  const straight = facts.filter((id) => isKnown(first(id), round.byHeart)).length;
  const later = facts.filter((id) => !isRight(first(id)) && isRight(round.answers.findLast(({ a, b }) => factId(a, b) === id))).length;

  $('done').classList.toggle('feast', feast);
  $('done-title').textContent = feast ? 'The whole cloth is sewn!' : squares ? `${many(squares, 'new square')}!` : moved.length ? `${many(squaresOf(moved), 'patch is', 'patches are')} growing` : 'Round done';
  const lines = [];
  if (feast) lines.push('You knew every answer by heart, on 3 different days. The picnic is ready.');
  const slow = facts.filter((id) => isRight(first(id))).length - straight;
  const left = facts.length - straight - slow - later;
  // Together they are every fact of the round, once.
  if (straight) lines.push(`You knew ${straight === facts.length ? `all ${straight}` : `${straight} of ${facts.length}`} straight away.`);
  else lines.push(`You met ${many(facts.length, 'different question')}.`);
  if (slow) lines.push(`You worked out ${slow}.`);
  if (later) lines.push(`${later} came back, and then you got ${later === 1 ? 'it' : 'them'}.`);
  if (left) lines.push(`You will meet ${left} again another day.`);
  if (!feast && moved.length && !news.length) lines.push('A patch is sewn on when you know its answer on 3 different days.');
  if (!gained.length) lines.push('Your patches can grow again tomorrow.');
  const words = $('done-words');
  words.replaceChildren(...lines.map((line) => el('p', { textContent: line })));
  for (const row of feast ? [] : dishes) words.append(el('div', { className: 'brought' }, plate(row), el('p', { textContent: `Row ${row} is finished. ${DISHES[row].says[0].toUpperCase()}${DISHES[row].says.slice(1)} for the picnic!` })));
  tell(`${$('done-title').textContent} ${lines.join(' ')}`);
  settle($('done').querySelector('footer'), { quiet: 700 });

  const stage = $('done-cloth');
  show?.stop();
  show = sew({ cloth, stage, facts: news, moved, still: still.matches, sound: (name, pitch = 1) => sound.play(name, { pitch }) });
  const mine = show;
  lay(false);
  if (feast) mine.ended.then(() => show === mine && screen === 'done' && lay(true)); else if (dishes.length) mine.ended.then(() => show === mine && screen === 'done' && sound.play('dish'));
}
/** Lays the picnic on the cloth, a dish from each row, or clears it away. */
function lay(on) {
  document.querySelector('.spread')?.remove();
  $('see').textContent = on ? 'Show the cloth' : 'See the picnic';
  if (!on) return;
  const { upto } = store.settings();
  cloth.table.parentElement.append(el('div', { className: 'spread' }, ...Array.from({ length: upto - 1 }, (_, i) => plate(i + 2))));
  sound.play('feast');
}
$('see').addEventListener('click', () => lay(!document.querySelector('.spread')));
$('again').addEventListener('click', () => {
  store.going = null;
  start();
});
$('home-again').addEventListener('click', () => go('home'));
$('start').addEventListener('click', () => {
  tidy();
  // The end of a round that was seen, or closed on, is not shown again.
  if (!store.going || (store.going.over && !store.going.shown)) return start();
  go('play');
  resume();
});

// ---- for grown-ups ----

const HOLD = 2000;
let holding = 0;
function hold(e) {
  if (e.type === 'keydown' && !['Enter', ' '].includes(e.key)) return;
  e.preventDefault(); // also of a key that repeats, or lifting it is a click
  if (e.repeat) return;
  clearTimeout(holding);
  $('hold').classList.add('holding');
  holding = setTimeout(openGrown, HOLD);
}
function letGo() {
  clearTimeout(holding);
  holding = 0;
  $('hold').classList.remove('holding');
}
function openGrown() {
  letGo();
  $('gate').close();
  go('grown');
}
for (const type of ['pointerdown', 'keydown']) $('hold').addEventListener(type, hold);
for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'keyup', 'blur']) $('hold').addEventListener(type, letGo);
$('hold').addEventListener('contextmenu', (e) => e.preventDefault());
// A screen reader's press is a click with no finger and no key: whoever uses one cannot hold.
$('hold').addEventListener('click', (e) => e.detail === 0 && !holding && openGrown());
$('grown-ups').addEventListener('click', () => $('gate').showModal());
$('gate-close').addEventListener('click', () => $('gate').close());
$('gate').addEventListener('close', letGo);

// ---- what happens elsewhere ----

addEventListener('storage', (e) => {
  // Another window went on with this round, or ended it: this one goes where it is, unless an answer is being looked at.
  if (store.heard(e.key) && screen === 'play' && asked) {
    const going = store.going;
    const now = going && !going.over && next(going.plan, going.answers, going.byHeart);
    if (now?.[0] !== asked.a || now[1] !== asked.b) resume();
  }
  refresh();
});
addEventListener('online', () => store.read());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  newDay();
  refresh();
});
/** A day may begin with the app open: the first screen and a question waiting are then today's. */
function newDay() {
  if (day === today()) return;
  day = today();
  if (screen === 'play' && asked) ask();
  else refresh();
}
setInterval(newDay, 20_000);

// In steps, so that a slow phone draws and hears a tap between them. The records come last: most are on the phone already.
setTimeout(() => {
  if (history.state?.screen === 'play' || history.state?.screen === 'done') resume();
  else enter(history.state?.screen === 'grown' ? 'grown' : 'home');
  drawPad(leftHanded());
  setTimeout(store.read);
});

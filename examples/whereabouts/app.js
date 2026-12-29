// Whereabouts on the screen. The rules are in rules.js, the map's geometry in geo.js, its drawing and fingers in map.js, and the
// saving in store.js; none of them knows this page.
import { handroll } from '/_handroll/client.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { LATIN, LATIN_EXT } from './font.js';
import { isOn, lay, middled, onDots, onLand, onRivers, standing, viewOf, viewRound } from './geo.js';
import { createMap, DOUBLE, WRONG } from './map.js';
import * as rules from './rules.js';
import { createStore } from './store.js';
import * as things from './things.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
/** An element with its class and children, text or elements. */
function h(tag, name, ...children) {
  const el = document.createElement(tag);
  if (name) el.className = name;
  el.append(...children);
  return el;
}
function mark(state) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `mark ${state === 'missed' ? 'none' : state}`);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', state === 'missed' ? 'M5 5l14 14M19 5L5 19' : state === 'met' ? 'M4 20L20 4' : '');
  svg.append(path);
  return svg;
}

const sound = createSound({
  right: { hz: [660, 990], s: 0.16, wave: 'triangle', gain: 0.22, hold: 0.4 },
  wrong: { hz: 170, to: 110, s: 0.16, wave: 'square', gain: 0.1 },
  show: { hz: [392, 262], s: 0.3, wave: 'triangle', gain: 0.2, hold: 0.4 },
  done: { hz: [523, 659, 784, 1047], s: 0.5, wave: 'triangle', gain: 0.2, hold: 0.5 },
});

// ---- the records ----

/**
 * Saves a round under the id it has here. `records.create` picks a new id at each call, so a round sent twice, because the first
 * answer was lost, would be saved twice. This is the same request with the id kept, and as the key, by which the server knows it again.
 * With `past` it goes past Handroll's queue to the server itself. It names who played it, so that the server refuses it when somebody else
 * has signed in on this phone since.
 */
async function create(id, data, past, by) {
  let res;
  try {
    res = await fetch('/api/records', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': id, 'handroll-by': by }, body: JSON.stringify({ kind: 'round', data, id }), ...(past && { cache: 'no-store' }) });
  } catch {
    throw Object.assign(new Error('There is no connection.'), { status: 0 });
  }
  const answer = await res.json().catch(() => null);
  if (res.status === 202) return { queued: true };
  if (!res.ok) throw Object.assign(new Error(), { message: `HTTP ${res.status}` }, answer?.error, { status: res.status });
  return answer;
}
async function list(kind) {
  const all = [];
  let cursor;
  do {
    const page = await handroll.records.list({ kind, limit: 200, cursor });
    all.push(...page.records);
    cursor = page.cursor;
  } while (cursor);
  return all;
}
/** Who is here, by the server, or with no connection by what Handroll last heard. */
async function who() {
  // `no-store` goes to the server itself; without it Handroll answers offline with what it heard last.
  for (const fresh of [true, false])
    try {
      const res = await fetch('/api/me', fresh ? { cache: 'no-store', signal: AbortSignal.timeout(5000) } : {});
      if (!res.ok) continue;
      const { me, people } = await res.json();
      return { person: me.id, by: res.headers.get('handroll-person') ?? undefined, alone: people.length === 1, fresh };
    } catch {}
  return null;
}
const store = createStore({
  create,
  list,
  who,
  queued: () => handroll.queue.count(),
  leaving: () => {
    stopClock();
    if (begun) keep();
  },
  met: (how) => {
    if (how === 'other' && begun) {
      // Somebody else signed in: nothing of the one before stays on the screen.
      rounds.clear();
      Object.assign(kept, PLAIN);
      remembered = null;
      drawnHome = '';
      recall();
      document.querySelectorAll('dialog[open]').forEach((box) => box.close());
      kept.result = kept.now = null;
      goHome();
    } else if (how === 'named' && begun) {
      // Played before it was known who by: it goes on, with what they had here beside it.
      const now = { ...kept };
      recall();
      Object.assign(kept, now);
      keep();
      drawnHome = '';
    }
    start();
  },
  changed: () => {
    if (!begun) return;
    remembered = null;
    if (screen() === 'home') drawHome();
    if (screen() === 'result') drawSaved();
  },
  storage: (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })(),
});

// ---- what this phone keeps ----

const PLAIN = { kind: 'places', size: 'ten', wide: false, now: null, result: null, touched: 0 };
const kept = { ...PLAIN };
/** The open rounds, one for each kind, region and size, each under a key of its own, so that two windows do not write over each other's. */
const ROUND = 'round.';
const rounds = new Map();
const nameFor = (about) => [about.kind, about.set ?? about.region, about.size, about.wide ? 'wide' : 'un'].join(' ');
/** The round under way. */
const under = () => rounds.get(kept.now) ?? null;
/** Reads what this person left here. */
function recall() {
  Object.assign(kept, store.own.get('kept') ?? {});
  for (const name of store.own.names(ROUND)) rounds.set(name.slice(ROUND.length), store.own.get(name));
}
function keep() {
  kept.touched = Date.now();
  if (under()) under().touched = kept.touched;
  store.own.put('kept', kept);
  if (under()) store.own.put(ROUND + kept.now, under());
}
function forget(name) {
  rounds.delete(name);
  store.own.drop(ROUND + name);
}

handroll.on('change', () => store.load());
handroll.on('auth-required', () => store.signOut());
handroll.on('write-failed', (error) => store.refused(error));
addEventListener('online', () => store.load());
// Handroll's queue sends when the network returns, and if that one time fails, not again for minutes; and an app in front is not told of what
// the owner's other phone saves. So the first screen and the result read again by themselves, sooner while something waits.
let read = Date.now();
setInterval(() => {
  if (document.hidden || !navigator.onLine || !['home', 'result'].includes(screen()) || Date.now() - read < (store.unsaved() ? 8000 : 30_000)) return;
  read = Date.now();
  void store.load();
}, 2000);
addEventListener('storage', (e) => {
  store.heard(e.key);
  // A round went on in another window: this one follows, unless it is in the middle of its own.
  const name = store.own.nameOf(e.key);
  if (begun && (name === 'kept' || name?.startsWith(ROUND)) && screen() !== 'play') {
    if (e.newValue === null) rounds.delete(name.slice(ROUND.length));
    recall();
    if (screen() === 'home') drawHome();
  }
});

let remembered = null;
/** The rounds that can be read, and what is known from them. The round under way does not count until it is over. */
function past() {
  if (remembered) return remembered;
  const played = store.rounds().map(rules.readRound).filter(Boolean);
  return (remembered = { rounds: played, memory: rules.remember(played) });
}
const sets = () => store.sets().map(rules.readSet);
const setOf = (about) => (about.kind === 'own' ? sets().find((s) => s.id === about.set) : undefined);

// ---- screens ----

const screen = () => document.body.dataset.screen;
function show(name) {
  const before = screen();
  document.body.dataset.screen = name;
  if (name !== 'play') document.body.classList.remove('said-right', 'said-show', 'keyed');
  scrollTo(0, 0);
  // The phone's way back leads to the first screen, not out of the app.
  if (name !== 'home' && before === 'home') history.pushState({ in: true }, '');
}
addEventListener('popstate', () => {
  if (screen() === 'home') return;
  if (mode !== 'look' || !kept.result) return goHome();
  // A miss looked at from the result leads back to it.
  history.pushState({ in: true }, '');
  drawResult();
});
/** To the first screen, by the way back when there is one, so that it does not pile up. */
const leave = () => (history.state?.in ? history.back() : goHome());

const describe = (about) => (about.kind === 'own' ? setOf(about)?.name ?? 'Your own' : rules.regionOf(about.region).name);
const KIND = { places: 'places', capitals: 'capitals', rivers: 'rivers', own: 'your own' };

function goHome() {
  stopClock();
  clearTimeout(moving);
  clearTimeout(verdict);
  settling = null;
  map?.draw({ goal: null, tags: [] });
  mode = null;
  // A round that was only opened leaves nothing behind.
  const round = under();
  if (round && !rules.answered(round) && !round.tries) forget(kept.now);
  const last = $('home').querySelector(`[data-round="${CSS.escape(came ?? '')}"]`) ? came : null;
  kept.now = null;
  kept.result = null;
  keep();
  show('home');
  drawHome();
  if (document.body.classList.contains('keys')) ($('home').querySelector(`[data-round="${CSS.escape(last ?? '')}"]`) ?? $('home').querySelector('.row'))?.focus();
}

function drawNotice() {
  const el = $('notice');
  const refused = store.refusals();
  const link = (text, href) => {
    const a = h('a', '', text);
    a.href = href;
    return a;
  };
  if (store.signedOut) el.replaceChildren('This phone is signed out. You can play on, and your rounds wait here. ', link('Sign in again', '/install'));
  else if (refused.length) el.replaceChildren(`${count(refused.length, 'round')} could not be saved in Handroll: ${refused[0].why} It still counts on this phone.`);
  else if (!store.holds) el.replaceChildren('This browser keeps nothing for the app, so what is not saved in Handroll is lost when you close it.');
  else el.replaceChildren();
  el.hidden = !el.childNodes.length;
}

function row(title, onclick, { note, small, bar } = {}) {
  const b = h('b', '', title);
  if (small) b.append(h('small', '', small));
  const el = h('button', 'row', b);
  el.type = 'button';
  // What is seen is in the name, and for a screen reader what it counts.
  if (Array.isArray(note)) el.append(' ', h('i', '', note.join('/'), h('span', 'unseen', ' known')));
  else if (note) el.append(' ', h('i', '', note));
  if (bar !== undefined) {
    const inner = h('span');
    inner.style.width = `${bar * 100}%`;
    const outer = h('span', 'bar', inner);
    el.append(outer);
  }
  el.onclick = onclick;
  return el;
}

const SIZE = { ten: '10 to find', all: 'All of them', misses: 'Your misses' };
/** The rounds left open for a row: each to go on with, or to put by and start over. */
function leftOpen(about) {
  return [...rounds]
    .filter(([, r]) => r.kind === about.kind && r.region === about.region && r.set === about.set)
    .map(([name, round]) => {
      const button = (text, onclick) => {
        const el = h('button', '', text);
        el.type = 'button';
        el.onclick = onclick;
        return el;
      };
      const done = `${rules.answered(round)} of ${rules.total(round)} done`;
      const on = button(`Go on: ${SIZE[round.size]}${round.wide && !kept.wide ? ', every inhabited place' : ''}, ${done}`, () => resume(name));
      const over = button('Start over', () => {
        putBy(name);
        begin(aboutOf(round));
      });
      over.setAttribute('aria-label', `Start over: ${describe(round)}, ${SIZE[round.size]}`);
      return h('div', 'left', on, over);
    });
}
const aboutOf = ({ kind, region, size, wide, set }) => ({ kind, region, size, wide: Boolean(wide), ...(set && { set }) });

let drawnHome = '';
/** Draws the first screen, when there is something new to it: a finger may be on its way to a row, and the focus on one. */
function drawHome() {
  const state = JSON.stringify([kept.kind, kept.size, kept.wide, [...rounds].map(([k, r]) => [k, r.at, r.tries]), store.rounds().length, store.sets()]);
  drawNotice();
  if (state === drawnHome) return;
  drawnHome = state;
  drawRows();
}
function drawRows() {
  const { memory } = past();
  const { kind, size, wide } = kept;
  for (const el of document.querySelectorAll('[name=kind]')) el.checked = el.value === kind;
  for (const el of document.querySelectorAll('[name=size]')) el.checked = el.value === size;

  // A round left open under another tab is offered here; the others stand under their own rows.
  const elsewhere = [...rounds].filter(([, round]) => round.kind !== kind && round.kind !== 'own').sort(([, a], [, b]) => b.touched - a.touched)[0];
  $('go-on').hidden = !elsewhere;
  if (elsewhere) {
    const [name, round] = elsewhere;
    $('go-on').textContent = `Go on: ${describe(round)}, ${KIND[round.kind]}, ${rules.answered(round)} of ${rules.total(round)} done`;
    $('go-on').onclick = () => resume(name);
  }

  const regions = [];
  const missed = [];
  for (const region of rules.REGIONS) {
    const about = { kind, region: region.id, wide: kind !== 'rivers' && wide };
    const ids = things.pool(about);
    if (!ids.length) {
      regions.push(h('p', 'notice', `${region.name}: no ${KIND[kind]} to ask about.`));
      continue;
    }
    const known = ids.filter((x) => rules.stateOf(memory, about, x) === 'known').length;
    const el = row(region.name, () => choose(about), { note: [known, ids.length], bar: known / ids.length });
    el.dataset.round = region.id;
    regions.push(el, ...leftOpen(about));
    const again = rules.missed(memory, about, ids);
    if (again.length && region.id !== 'world' && region.id !== 'caribbean') missed.push({ about, again });
  }
  $('regions').replaceChildren(...regions);
  missed.sort((a, b) => b.again.length - a.again.length);
  $('missed').replaceChildren(
    ...missed.slice(0, 1).map(({ about, again }) => {
      const name = nameFor({ ...about, size: 'misses' });
      const el = row(`Your misses in ${describe(about)}`, () => (rounds.has(name) ? resume(name) : begin({ ...about, size: 'misses' })), { note: String(again.length) });
      el.classList.add('miss');
      return el;
    }),
  );
  $('legend').hidden = !memory.size;
  $('legend').textContent = 'The bars show what you know: found at the first try, two rounds running.';
  $('wide').hidden = kind === 'rivers';
  const all = { kind, region: 'world', wide: !wide };
  $('wide').textContent = wide
    ? `Asked: every inhabited place on the ISO list. Ask only the United Nations’ members and observers (${things.pool(all).length} ${KIND[kind]})`
    : `Asked: the United Nations’ members and observers. Ask every inhabited place on the ISO list (${things.pool(all).length} ${KIND[kind]})`;

  const own = sets();
  $('sets').replaceChildren(
    ...own.flatMap((set) => {
      const about = { kind: 'own', region: '', set: set.id };
      const ids = things.pool(about, set);
      const known = ids.filter((x) => rules.stateOf(memory, about, x) === 'known').length;
      const left = [set.unplaced && `${count(set.unplaced, 'entry has', 'entries have')} no name or no place on the map`, set.doubled && `${count(set.doubled, 'name is', 'names are')} there twice`].filter(Boolean);
      const words = left.length ? `Left out: ${left.join(', and ')}. Your agent can mend it.` : '';
      if (!ids.length) return h('p', 'notice', `${set.name}: nothing here can be put on the map yet. ${words}`);
      const el = row(set.name, () => choose(about), { note: [known, ids.length], bar: known / ids.length, small: words });
      el.dataset.round = set.id;
      return [el, ...leftOpen(about)];
    }),
  );
  $('empty').hidden = own.length > 0;
}
for (const el of document.querySelectorAll('.pick input'))
  el.onchange = () => {
    kept[el.name] = el.value;
    keep();
    drawHome();
  };
$('wide').onclick = () => {
  kept.wide = !kept.wide;
  keep();
  drawHome();
};
const choose = (about) => {
  came = about.set ?? about.region;
  if (kept.size === 'learn') return look(about);
  const name = nameFor({ ...about, size: kept.size });
  if (rounds.has(name)) return resume(name);
  begin({ ...about, size: kept.size });
};
/** The row that was tapped last: a keyboard finds itself there again. */
let came = null;

// ---- the map, made when it is first needed ----

let map = null;
let atlas = null; // the promise of its lines
let view = null; // the one on the stage: { key, laid, dots, rivers, asked }
const loading = () => (atlas ??= Promise.all([import('./atlas.js'), import('./within.js')]));
const laidOut = new Map();

/** Lays out the map a round is played on, and gives what is asked on it. */
async function open(about) {
  const set = setOf(about);
  const [atlas, { WITHIN }] = await loading();
  const data = { ...atlas, within: WITHIN(atlas.unpack) };
  const own = about.kind === 'own';
  const area = own ? viewRound(set.places.map((p) => p.at)) : viewOf(about.region, about.wide);
  const key = own ? `own ${JSON.stringify(set.places)}` : about.region;
  if (!laidOut.has(key)) {
    // One laid out costs a few megabytes: the last two are kept.
    if (laidOut.size > 1) laidOut.delete(laidOut.keys().next().value);
    laidOut.set(key, lay(data, area.project));
  }
  const whole = laidOut.get(key);
  const laid = whole.turn ? whole : { ...whole, places: middled(whole.places, area.show) };
  const ids = things.pool(about, set);
  const inPlay = new Set(own ? things.places.map((p) => p.code) : about.kind === 'places' ? ids : things.allIn(about.region));
  view = {
    laid,
    asked: inPlay,
    ids: new Set(ids),
    dots: null,
    rivers: null,
  };
  if (own) view.dots = set.places.map((p) => ({ code: p.code, name: p.name, at: laid.spot(p.at), turn: laid.turn }));
  if (about.kind === 'capitals') view.dots = things.capitals.filter((c) => view.ids.has(c.code)).map((c) => ({ code: c.code, name: c.name, at: laid.spot(c.at), turn: laid.turn }));
  if (about.kind === 'rivers') view.rivers = things.rivers.filter((r) => view.ids.has(r.code)).map((r) => ({ code: r.code, name: r.name, lines: r.courses.flatMap((c) => laid.line(data.unpack(c))) }));
  map ??= createMap(stage, { tap: tapped, again: second, moved: () => (helped = false) });
  const small = about.kind === 'places' ? map.ringsFor(laid.places.filter((p) => inPlay.has(p.code)), about.region === 'world' ? 5 : 0) : null;
  view.scene = { asked: inPlay, dots: view.dots, rivers: view.rivers, rings: small, marks: new Map(), tags: [], goal: null, names: false };
  // In pixels a kilometre: from here on two rivers that meet are told apart by the finger alone.
  view.fair = about.region === 'world' ? 0.06 : 0;
  // The canvas is measured once its screen is there.
  show('play');
  map.set(laid, area.show, view.scene);
  document.body.classList.toggle('turns', Boolean(laid.turn));
  helped = false;
  if (document.body.classList.contains('keys')) aimAt();
}

// ---- a round ----

/** 'ask' while an answer is awaited, 'show' while the right one is shown, 'wait' between, 'look' when just looking. */
let mode = null;
let helped = false; // the map was moved closer by itself, not by hand
let verdict = 0; // the timer of a wrong tap that may yet become a double tap
let moving = 0; // the timer to the next question
let since = 0; // when the clock was last read, 0 while it stands
let ticking = 0;

function begin(about) {
  const ids = things.pool(about, setOf(about));
  const { memory } = past();
  const chance = { now: Date.now(), random: Math.random };
  const line =
    about.size === 'all'
      ? rules.shuffled(ids, Math.random)
      : about.size === 'misses'
        ? rules.pick(memory, about, about.ids ?? rules.missed(memory, about, ids), rules.TEN, chance)
        : rules.pick(memory, about, ids, rules.TEN, chance);
  if (!line.length) return;
  const { ids: _, ...rest } = about;
  const name = nameFor(rest);
  // The misses of a result are a round of their own: one left open before is put by, what was answered with it.
  if (rounds.has(name)) putBy(name);
  rounds.set(name, rules.newRound(rest, line, { id: crypto.randomUUID(), now: Date.now() }));
  kept.result = null;
  kept.now = name;
  keep();
  void resume(name);
}

/** Lets a round go, and saves what was answered of it: that is known, or not, all the same. */
function putBy(name) {
  const round = rounds.get(name);
  if (round && rules.answered(round)) store.add(round.id, rules.recordOf(round, Date.now()));
  forget(name);
}

/** A round as it was left. One whose names are gone, as when a set was changed, asks what is left of it. */
async function resume(name) {
  recall(); // another window may have gone on with it
  kept.now = name;
  const round = under();
  if (!round) return goHome();
  const there = new Set(things.pool(round, setOf(round)));
  round.line = round.line.filter((q, i) => i < round.at || there.has(q.x));
  if (!there.size || !round.line.length) {
    // A set not read yet comes later; one that is gone does not.
    if (store.read) putBy(name);
    kept.now = null;
    keep();
    return goHome();
  }
  keep();
  await open(round);
  if (rules.isOver(round)) return finish();
  drawMarks();
  if (round.shown) showIt();
  else ask({ said: round.region === 'world' && !rules.answered(round) ? 'Swipe sideways: the world goes round.' : '' });
}

function drawMarks(more = {}) {
  const round = under();
  map.draw({ marks: new Map(Object.entries(round.done)), goal: null, tags: [], ...more });
}

function startClock() {
  if (since || document.hidden) return;
  since = performance.now();
  ticking = setInterval(facts, 500);
}
/** Reads the clock into the round, and stops it. */
function stopClock() {
  if (since && under()) under().ms += performance.now() - since;
  since = 0;
  clearInterval(ticking);
}
function facts() {
  const round = under();
  if (!round) return;
  $('score').textContent = `${Math.min(rules.answered(round) + (mode !== 'ask' || rules.current(round).back ? 0 : 1), rules.total(round))}/${rules.total(round)}`;
  $('score').setAttribute('aria-label', `${rules.answered(round)} of ${rules.total(round)} answered`);
  $('time').textContent = clock((round.ms + (since ? performance.now() - since : 0)) / 1000);
  const last = `${rules.total(round)}/${rules.total(round)}`; // the longest the count gets, so that no answer changes the size
  $('score').parentElement.style.setProperty('--n', last.length + $('time').textContent.length);
}
addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopClock();
    if (under()) keep();
  } else if (mode === 'ask' && screen() === 'play') startClock();
});
addEventListener('pagehide', () => {
  stopClock();
  if (under()) keep();
});

/** Says something in the strip under the name, and to a screen reader. */
function say(text, wrong = false) {
  $('say').textContent = text;
  $('say').classList.toggle('wrong', wrong);
}
const FIND = { places: 'Find', capitals: 'Find the city', rivers: 'Find the river', own: 'Find' };

/** Asks the next thing at once; `said` is what there is to say of the last one. */
function ask({ said = '' } = {}) {
  const round = under();
  mode = 'ask';
  document.body.classList.remove('said-show');
  const q = rules.current(round);
  const name = things.nameOf(round.kind, q.x);
  $('where').textContent = `${q.back ? 'Once more' : FIND[round.kind]}`;
  $('where').hidden = false;
  $('leave').setAttribute('aria-label', 'Leave the round');
  $('play-title').textContent = `${describe(round)}: ${FIND[round.kind].toLowerCase()} ${name}`;
  $('help').textContent = 'Show me';
  $('help').hidden = false;
  $('line').textContent = '';
  hero(name);
  say(said);
  facts();
  startClock();
  drawMarks();
  if (helped) map.back();
  helped = false;
}

/** What the tap at x, y means for this round. */
function judge(x, y, scale, target) {
  const { laid, dots, rivers } = view;
  if (dots) {
    const most = map.most();
    return onDots(standing(dots, scale, most), x, y, scale, target, most);
  }
  if (rivers) return onRivers(rivers, x, y, scale, target, view.fair);
  return onLand(laid.places, laid.open, x, y, scale, target, view.asked);
}
const openLand = (code) => view.laid.open.find((p) => p.code === code);

/** What governs itself inside a country, under the finger: on the United Nations' map it is that country's, and it has a name all the same. */
const inside = (x, y) => (view.dots || view.rivers ? undefined : view.laid.within.find((a) => isOn(a, x, y)));
const UN = 'on the United Nations’ map';

let rightAt = 0; // when the last right answer was given
let settling = null; // what a wrong tap is about to say, unless it becomes a double tap
/** A second tap on the same spot, at once: after a right answer it is a finger that bounced. */
function second() {
  if (performance.now() - rightAt < DOUBLE) return 'drop';
  if (!['ask', 'look'].includes(mode)) return null;
  clearTimeout(verdict);
  settling = null;
  return 'zoom';
}

function tapped(x, y, { scale }) {
  // The tap before this one was somewhere else, so it was no zoom: it counts first.
  if (settling) {
    clearTimeout(verdict);
    settling();
    if (mode !== 'ask') return;
  }
  if (mode === 'look') return looked(x, y, scale);
  if (mode === 'show') return found(x, y, scale);
  if (mode !== 'ask') return;
  const round = under();
  const { x: target } = rules.current(round);
  const { hit, closer } = judge(x, y, scale, target);
  if (closer) {
    helped = true;
    say('Crowded here. Closer now: tap again.');
    map.go(x, y, closer);
    return;
  }
  const own = inside(x, y);
  // Two towns called Kingston: either is right, for the name is all that was asked.
  if (hit === target || (hit && things.nameOf(round.kind, hit) === things.nameOf(round.kind, target))) return right(hit, own?.country === hit ? own : null);
  // A tap that is not the answer waits for a second one, which would make it a zoom.
  settling = () => {
    settling = null;
    if (!hit) return say(view.dots ? 'No dot there. No try lost.' : view.rivers ? 'No river there. No try lost.' : 'Open sea. No try lost.');
    const area = openLand(hit);
    if (area) return say(`${area.name}: its status is open, so no try lost.`);
    if (!view.ids.has(hit)) return say(`${capital(things.inWords(round.kind, hit))} is not asked in this round. No try lost.`);
    wrong(hit, own?.country === hit ? own : null);
  };
  verdict = setTimeout(settling, DOUBLE);
}

function right(hit, own) {
  const round = under();
  stopClock();
  const q = rules.current(round);
  rules.answer(round, true);
  const { tries } = round;
  // It is over the moment it is right: closed now, the round opens at the next question.
  rules.next(round);
  keep();
  rightAt = performance.now();
  sound.play('right', { pitch: tries === 1 ? 1 : 0.84 });
  // The name above flashes, and the next question stands there and takes taps already.
  document.body.classList.remove('said-right');
  void document.body.offsetWidth;
  document.body.classList.add('said-right');
  const more = own ? ` That is ${own.name}, inside ${things.inWords('places', q.x)} ${UN}.` : hit !== q.x ? ` ${things.told('capitals', q.x)} is another of that name.` : '';
  const said = `Right${tries === 1 ? '' : ` at try ${tries}`}: ${things.told(round.kind, q.x)}${more}`;
  if (rules.isOver(round)) {
    mode = 'wait';
    say(said);
    drawMarks();
    facts();
    moving = setTimeout(finish, 900);
  } else ask({ said });
}

function placeOf(code) {
  if (view.dots) return view.dots.find((d) => d.code === code).at;
  if (view.rivers) {
    const { points } = view.rivers.find((r) => r.code === code).lines.reduce((a, b) => (b.points.length > a.points.length ? b : a));
    const i = (points.length >> 2) << 1;
    return [points[i], points[i + 1]];
  }
  return view.laid.places.find((p) => p.code === code).at;
}

function wrong(hit, own) {
  const round = under();
  stopClock();
  const name = things.nameOf(round.kind, hit);
  const words = own ? `That is ${own.name}, inside ${things.inWords('places', hit)} ${UN}.` : `That is ${things.stop(things.inWords(round.kind, hit))}`;
  const outcome = rules.answer(round, false);
  keep();
  if (outcome === 'show') return showIt(words);
  sound.play('wrong');
  const left = rules.TRIES - round.tries;
  say(`${words} ${count(left, 'try', 'tries')} left.`, true);
  drawMarks({ tags: [{ text: own?.name ?? name, at: placeOf(hit), colour: WRONG }] });
  startClock();
}

/** Shows where it is, and waits until it is tapped there: the finger learns the way too. */
function showIt(before = '') {
  const round = under();
  stopClock();
  mode = 'show';
  const { x } = rules.current(round);
  const name = things.nameOf(round.kind, x);
  document.body.classList.add('said-show');
  $('where').textContent = 'Here it is';
  $('play-title').textContent = `${name} is shown`;
  hero(name);
  facts();
  sound.play('show');
  $('help').textContent = 'Go on';
  $('help').hidden = false;
  const note = things.about(round.kind, x);
  say(`${before} ${round.kind === 'rivers' ? 'The red line' : 'In the red corners'}: tap it to go on.${round.kind === 'capitals' ? ` ${note}` : ''}`.trim());
  drawMarks({ goal: x });
  const [gx, gy] = placeOf(x);
  const { home } = map.camera();
  const thing = view.laid.places.find((p) => p.code === x);
  // Near enough to tell it from its neighbours, far enough to see where it lies.
  const scale = view.rivers ? home * 1.2 : Math.max(home, Math.min(home * 2.2, 16 / (thing?.r ?? 1)));
  helped = true;
  map.go(gx, gy, scale);
  hold();
}
function found(x, y, scale) {
  const round = under();
  const { x: goal } = rules.current(round);
  const [gx, gy] = placeOf(goal);
  const [[ax, ay], [bx, by]] = [map.toScreen(x, y), map.shown(gx, gy)];
  const near = Math.hypot(ax - bx, ay - by) < 44;
  if (!near && judge(x, y, scale, goal).hit !== goal) return say(`Not there. ${view.rivers ? 'Tap the red line.' : 'Tap inside the red corners.'}`, true);
  onward();
}
function onward() {
  const round = under();
  rules.next(round);
  keep();
  if (rules.isOver(round)) return finish();
  ask();
  if (document.body.classList.contains('keys')) stage.focus();
  else hold();
}
/** The button in the corner says something else now, and a second tap meant for what it said before must not press it. */
const hold = () => settle($('hold'));
$('help').onclick = () => {
  if (mode === 'look') return openList();
  if (mode === 'show') return onward();
  if (mode !== 'ask') return;
  clearTimeout(verdict);
  settling = null;
  rules.giveUp(under());
  keep();
  showIt();
};
$('leave').onclick = leave;
$('in').onclick = () => ((helped = false), map.zoom(1.9));
$('out').onclick = () => ((helped = false), map.zoom(1 / 1.9));
$('whole').onclick = () => map.home();

// ---- the name, as large as it can be ----

const ruler = document.createElement('canvas').getContext('2d');
function hero(text) {
  const el = $('ask');
  const { clientWidth: w, clientHeight: h } = el;
  ruler.font = '900 100px "Archivo Black", "Arial Black", system-ui, sans-serif';
  const wide = (words) => ruler.measureText(words).width / 100 - 0.045 * words.length * 0.9;
  const words = text.split(' ');
  let best = { size: 0, lines: [text] };
  // Every way to break it into up to four lines, by filling each to a share of the whole.
  for (let n = 1; n <= Math.min(4, words.length); n++) {
    for (const slack of [1, 1.15, 1.35, 1.7]) {
      const target = (wide(text) / n) * slack;
      const lines = [''];
      for (const word of words) {
        const line = lines[lines.length - 1];
        if (line && wide(`${line} ${word}`) > target && lines.length < n) lines.push(word);
        else lines[lines.length - 1] = line ? `${line} ${word}` : word;
      }
      const size = Math.min(w / Math.max(...lines.map(wide)), h / (0.95 * lines.length + 0.12), 96);
      if (size > best.size + 0.5) best = { size, lines };
    }
  }
  el.style.fontSize = `${Math.floor(best.size)}px`;
  el.textContent = best.lines.join('\n');
}
new ResizeObserver(() => screen() === 'play' && $('ask').textContent && hero($('ask').textContent.replace(/\n/g, ' '))).observe($('ask'));

// ---- the end of a round ----

function finish() {
  const round = under();
  const record = rules.recordOf(round, Date.now());
  const about = { kind: round.kind, region: round.region, size: round.size, wide: Boolean(round.wide), set: round.set };
  const before = rules.best(past().rounds.filter((r) => r.id !== round.id), about);
  // Written down as a round played before the round under way is let go: closed in between, it is ended again under the same id.
  store.add(round.id, record);
  kept.result = { id: round.id, about, record, before: before && { first: before.first, asked: before.asked, seconds: before.seconds } };
  forget(kept.now);
  kept.now = null;
  keep();
  sound.play('done');
  drawResult();
}

function drawResult() {
  const { about, record, before } = kept.result;
  mode = null;
  show('result');
  const { first, asked, seconds } = record;
  $('result-title').textContent = `${first}/${asked}`;
  $('result-title').setAttribute('aria-label', `${first} of ${asked} found at the first try`);
  $('result-how').textContent = `${first === asked ? 'All found' : 'Found'} at the first try in ${clock(seconds)}. ${describe(about)}, ${about.size === 'misses' ? 'your misses' : KIND[about.kind]}.`;
  const share = (r) => r.first / r.asked;
  const beats = before && (share(record) > share(before) || (share(record) === share(before) && seconds < before.seconds));
  const text = before && `${before.first}/${before.asked} in ${clock(before.seconds)}`;
  $('result-best').textContent = about.size === 'misses' ? '' : !before ? 'Your first round of this kind.' : beats ? `Your best yet. Before: ${text}.` : `Your best: ${text}.`;
  const missed = record.answers.map((a) => [a.slice(0, -2), Number(a.slice(-1))]).filter(([, n]) => n !== 1);
  $('result-misses').hidden = !missed.length;
  $('misses-title').textContent = `${count(missed.length, 'miss', 'misses')} that will come back`;
  $('result-misses')
    .querySelector('ul')
    .replaceChildren(
      ...missed.map(([x, n]) => {
        const more = about.kind === 'own' ? '' : ` ${things.about(about.kind, x)}`;
        const el = h('button', '', mark(n ? 'met' : 'missed'), h('b', '', things.nameOf(about.kind, x)), h('small', '', `${n ? `Found at try ${n}.` : 'Not found.'}${more} See it on the map.`));
        el.type = 'button';
        el.onclick = async () => {
          await look(about);
          if (view.ids.has(x)) lookAt(x);
        };
        return h('li', '', el);
      }),
    );
  $('do-misses').hidden = !missed.length;
  $('do-misses').onclick = () => begin({ ...about, size: 'misses', ids: missed.map(([x]) => x) });
  $('again').onclick = () => begin(about);
  drawSaved();
  // The round ends under a finger that is still tapping.
  settle($('result').querySelector('nav'), { quiet: 700 });
}
function drawSaved() {
  if (!kept.result) return;
  const { state, why } = store.stateOf(kept.result.id);
  const el = $('result-saved');
  if (state === 'saved') el.textContent = 'Saved in Handroll.';
  else if (state === 'refused') el.textContent = `Not saved in Handroll: ${why} It still counts on this phone.`;
  else if (store.signedOut) {
    const a = h('a', '', 'Sign in again');
    a.href = '/install';
    el.replaceChildren('Kept on this phone, which is signed out. ', a, ' to save it in Handroll.');
  } else el.textContent = store.holds ? 'Kept on this phone. It goes to Handroll by itself.' : 'Not saved yet. This browser keeps nothing, so leave the app open until it is.';
}
$('to-home').onclick = leave;

// ---- just looking ----

let looking = null;
async function look(about) {
  looking = about;
  mode = 'look';
  await open(about);
  $('where').textContent = `Just look: ${describe(about)}`;
  $('play-title').textContent = `${describe(about)}, ${KIND[about.kind]}, to look at`;
  $('leave').setAttribute('aria-label', kept.result ? 'Back to the result' : 'Back to all regions');
  document.body.classList.remove('said-right', 'said-show');
  $('score').textContent = $('time').textContent = '';
  $('help').textContent = 'List';
  $('help').hidden = false;
  const { memory } = past();
  const marks = new Map();
  for (const x of view.ids) {
    const state = rules.stateOf(memory, about, x);
    if (state === 'known') marks.set(x, 1);
    if (state === 'missed') marks.set(x, 0);
  }
  map.draw({ names: true, marks });
  $('line').textContent = '';
  hero('Tap anything');
  say(marks.size ? 'Yellow you know. Red, with crosses, you missed.' : '');
}
function looked(x, y, scale) {
  const { hit, closer } = judge(x, y, scale, null);
  if (closer) return map.go(x, y, closer);
  if (!hit) return;
  const own = inside(x, y);
  tell(hit, own?.country === hit ? own : null);
}
/** Names a thing, and says what there is to say of it. */
function tell(code, own) {
  const area = openLand(code);
  const name = own?.name ?? area?.name ?? things.nameOf(looking.kind, code);
  hero(name);
  $('play-title').textContent = name;
  const fact = own ? `Inside ${things.inWords('places', code)} ${UN}. The ISO list has no code for it.` : area ? `Its status is open. Claimed by ${new Intl.ListFormat('en').format(area.claims.map((c) => things.placeNamed.get(c).name))}.` : things.about(looking.kind, code);
  const extra = own || (looking.kind === 'capitals' && !area) ? '' : !area && looking.kind === 'places' && !view.ids.has(code) ? (rules.EMPTY.has(code) ? ' Never asked.' : ' Not one of the 195, so asked only when every inhabited place is.') : '';
  say(`${fact}${extra}`);
  map.draw({ goal: area ? null : code });
}
/** Brings a thing into view, and names it. */
function lookAt(x) {
  tell(x);
  const [gx, gy] = placeOf(x);
  const thing = looking.kind === 'places' ? view.laid.places.find((p) => p.code === x) : null;
  const { home } = map.camera();
  map.go(gx, gy, thing ? Math.max(home, Math.min(home * 6, 30 / thing.r)) : home * (view.dots ? 2.5 : 1.2));
}
function openList() {
  const { memory } = past();
  const { kind, region } = looking;
  $('list-title').textContent = `${describe(looking)}: ${count(view.ids.size, 'name')}`;
  const collator = new Intl.Collator('en');
  const all = [...view.ids].sort((a, b) => collator.compare(things.nameOf(kind, a), things.nameOf(kind, b)));
  const SAID = { known: 'Known.', met: 'Found once.', missed: 'Missed last time.', new: 'Not asked yet.' };
  const line = (picture, name, words, onclick) => {
    const el = h('button', '', picture, h('b', '', name), h('small', '', words));
    el.type = 'button';
    el.onclick = () => {
      $('list').close();
      onclick();
    };
    return h('li', '', el);
  };
  const fill = () => {
    const text = $('find').value.trim();
    const found = text ? things.find(kind, text, kind === 'own' ? all : undefined) : all.map((x) => ({ x }));
    const here = found.filter(({ x }) => view.ids.has(x));
    const away = found.filter(({ x }) => !view.ids.has(x)).slice(0, 8);
    $('names').replaceChildren(
      ...here.map(({ x, by }) => line(mark(rules.stateOf(memory, looking, x)), things.nameOf(kind, x), `${by && !things.about(kind, x).includes(by) ? `${by} ` : ''}${SAID[rules.stateOf(memory, looking, x)]} ${things.about(kind, x)}`, () => lookAt(x))),
      ...away.map(({ x, by }) => {
        // On this map but not asked, or on another one.
        const other = things.regionFor(kind, x, region);
        const where = other ? `In another region: ${rules.regionOf(other).name}. Tap to look there.` : 'Not one of the 195, so asked only when every inhabited place is. Tap to look.';
        return line(h('span', 'away', '→'), things.nameOf(kind, x), `${by ? `${by} ` : ''}${where}`, async () => {
          if (other) await look({ ...looking, region: other, wide: things.needsWide(kind, x) || looking.wide });
          else await look({ ...looking, wide: true });
          lookAt(x);
        });
      }),
    );
    $('none').hidden = found.length > 0;
    $('none').textContent = `Nothing here is called “${text}”.`;
  };
  $('find').value = '';
  $('find').oninput = fill;
  fill();
  $('list').showModal();
}

// ---- keys ----

let cross = null;
/** Puts the cross in the middle of the map and the focus on it, for whoever came by keyboard. */
function aimAt() {
  const { w, h, top, bottom, left } = map.size();
  const [x, y] = map.toMap((left + w) / 2, (top + h - bottom) / 2);
  cross = { x, y };
  document.body.classList.add('keyed');
  map.draw({ cross });
  stage.focus();
}
// Which of the two is in use: the keys are shown on the screen for a keyboard, and only for it.
addEventListener('keydown', (e) => !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) && document.body.classList.add('keys'), true);
addEventListener('pointerdown', () => document.body.classList.remove('keys', 'keyed'), true);
stage.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const step = e.shiftKey ? 60 : 14;
  const way = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  const { w, h, top, bottom, left } = map.size();
  const keyed = document.body.classList.contains('keyed') && cross;
  if (way) {
    if (!keyed) return void (aimAt(), e.preventDefault());
    const [px, py] = map.toScreen(cross.x, cross.y);
    const [qx, qy] = [Math.max(left + 12, Math.min(w - 12, px + way[0])), Math.max(top + 12, Math.min(h - bottom - 12, py + way[1]))];
    const [x, y] = map.toMap(qx, qy);
    cross = { x, y };
    // At the edge the map moves on under the cross.
    const [dx, dy] = [px + way[0] - qx, py + way[1] - qy];
    if (dx || dy) {
      map.pan(dx, dy);
      const [nx, ny] = map.toMap(qx, qy);
      cross = { x: nx, y: ny };
    }
    map.draw({ cross });
  } else if (e.key === 'Enter' || e.key === ' ') {
    if (e.repeat || !keyed) return;
    tapped(cross.x, cross.y, { scale: map.camera().s });
  } else if (e.key === '+' || e.key === '=') {
    if (keyed) map.closer(cross.x, cross.y, map.camera().s * 1.9);
    else map.zoom(1.9);
    helped = false;
  } else if (e.key === '-') map.zoom(1 / 1.9);
  else if (e.key === '0') map.home();
  else return;
  e.preventDefault();
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.defaultPrevented && screen() !== 'home' && !document.querySelector('dialog[open]')) leave();
});

// ---- boxes ----

for (const box of document.querySelectorAll('dialog')) {
  box.querySelector('.close').onclick = () => box.close();
  box.addEventListener('click', (e) => e.target === box && box.close());
}
$('open-about').onclick = () => {
  $('sound').checked = sound.effectsOn;
  $('about').showModal();
};
$('sound').onchange = () => {
  sound.effectsOn = $('sound').checked;
  sound.play('right');
};

// ---- start ----

const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
for (const [text, range] of [[LATIN, 'U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2000-206F'], [LATIN_EXT, 'U+100-130,U+132-151,U+154-2BA,U+1E00-1EFF']])
  new FontFace('Archivo Black', bytes(text), { weight: '900', unicodeRange: range })
    .load()
    .then((face) => {
      document.fonts.add(face);
      if (screen() === 'play' && $('ask').textContent) hero($('ask').textContent.replace(/\n/g, ' '));
    })
    .catch(() => {}); // The phone's own black letters serve.

/** How long after it was last touched a round is opened at once, and not from the first screen. */
const FRESH = 30 * 60e3;
let begun = false;
/** Shows what was left here, once it is known by whom. */
function start() {
  if (begun) return;
  begun = true;
  recall();
  history.replaceState(null, '');
  if (kept.result && Date.now() - kept.touched < FRESH) drawResult();
  else if (under() && Date.now() - kept.touched < FRESH) {
    drawHome();
    void resume(kept.now);
  } else {
    kept.result = kept.now = null;
    drawHome();
  }
}
void store.load();
// A server that takes its time is not waited for: who was here last is most likely here now, and is told apart when it answers.
setTimeout(start, 1200);
// The map is fetched and unpacked while the first screen is read.
(window.requestIdleCallback ?? setTimeout)(() => void loading());

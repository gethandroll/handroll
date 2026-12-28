import { handroll } from '/_handroll/client.js';
import * as R from './rules.js';
import { company, draw, garden, portrait, waiting } from './scene.js';
import { server } from './server.js';
import { local, makeStore } from './store.js';

const { MINUTE, HOUR } = R;
const DAY = 24 * HOUR;
const { time } = server;
const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';

/** An element with its properties and children. What a record holds only ever goes in as text. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el[k] = v;
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v !== undefined) el.setAttribute(k, v);
  }
  el.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
/** An element that holds a drawing of scene.js. */
function drawing(tag, props, markup) {
  const el = h(tag, props);
  el.innerHTML = markup; // from scene.js alone: nothing a record says is in it
  return el;
}
const button = (text, onclick, cls = '', more = {}) => h('button', { type: 'button', class: cls, onclick, ...more }, text);

const DRAWN = {
  feed: ['M9 3h6l-.5 3h-5z', 'M8 9h8a2 2 0 0 1 1 2v8a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-8a2 2 0 0 1 1-2z', 'M9.500 6v3m5-3v3M7 14h4m-4 3h3'],
  breast: ['M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0z', 'M10.500 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z'],
  nappy: ['M3 6h18v3c0 6-4 10-9 10S3 15 3 9z', 'M3 10c3.500 0 6 3 6 8.300M21 10c-3.500 0-6 3-6 8.300'],
  sleep: ['M20 14.500A8.500 8.500 0 1 1 10.500 4a7 7 0 0 0 9.500 10.500z', 'M15 4h4l-4 4.500h4'],
  pump: ['M12 3c4 5 6 7.500 6 11a6 6 0 0 1-12 0c0-3.500 2-6 6-11z'],
  note: ['M5 4h14v11l-5 5H5z', 'M14 20v-5h5M8.500 9h7m-7 4h3'],
};
function icon(type) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of DRAWN[type]) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

// ---- words ----

const clock = (t) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(t);
const dayName = (t, today = R.dayStart(time())) => {
  if (t === today) return 'Today';
  if (t === R.addDays(today, -1)) return 'Yesterday';
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(t);
};
/** A clock reading, with its day once that could be mistaken: not for eleven last night, read at one in the morning. */
const when = (t, now) => (now - t < 20 * HOUR ? clock(t) : `${new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(t)} ${clock(t)}`);
const plural = (n, one, many) => `${n} ${new Intl.PluralRules('en').select(n) === 'one' ? one : many}`;
const list = (parts) => parts.filter(Boolean).join(' · ');

let unit = local.get('small-hours.unit', /-US$/i.test(navigator.language) ? 'oz' : 'ml');
const measure = (ml) => `${new Intl.NumberFormat().format(R.fromMl(ml, unit))} ${unit}`;
const MILK = { breast: 'Breast milk', formula: 'Formula' };

/** What an entry was, in a few words. */
function title(d) {
  if (d.type === 'feed') return d.how === 'breast' ? 'Nursing' : d.how === 'bottle' ? `Bottle${d.ml ? `, ${measure(d.ml)}` : ''}` : `Solids${d.text ? `: ${d.text}` : ''}`;
  if (d.type === 'nappy') return d.wet && d.dirty ? 'Wet and dirty nappy' : d.dirty ? 'Dirty nappy' : d.wet ? 'Wet nappy' : 'Dry nappy';
  if (d.type === 'sleep') return 'Sleep';
  if (d.type === 'pump') return `Pumped${d.ml ? ` ${measure(d.ml)}` : ''}`;
  return d.text || 'Note';
}
const sides = (d, now) => list(['left', 'right'].filter((s) => R.nursed(d, now, s) >= MINUTE || d.side === s).map((s) => `${s} ${R.length(R.nursed(d, now, s))}`));
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** The totals of a stretch of time as a line. */
const summed = (t) =>
  list([
    plural(t.feeds, 'feed', 'feeds'),
    t.ml > 0 && measure(t.ml),
    t.nursing >= MINUTE && `nursed ${R.length(t.nursing)}`,
    plural(t.nappies, 'nappy', 'nappies') + (t.nappies ? ` (${[t.wet && `${t.wet} wet`, t.dirty && `${t.dirty} dirty`].filter(Boolean).join(', ') || 'dry'})` : ''),
    `slept ${R.length(t.sleep)}`,
    t.pumped > 0 && `pumped ${measure(t.pumped)}`,
  ]);

// ---- the log and who is in it ----

// Who holds the phone and who else is in the log, as last heard: what is logged signed out is by who held it last. The
// owner's id is null, and undefined is nobody known. `known` is whether that has been asked since the app was opened:
// somebody else may have signed in.
let who = local.get('small-hours.who', { me: { name: '' }, people: [] });
let known = false;
let all = [];
let entries = []; // those that have begun, which is all but the log goes by
let loaded = false;
let whole = true; // whether the phone has every page of what it asked for
let readTo = Infinity; // the day the last reading goes back to
// The log is as it is on the server only for as long as this phone knows that nothing has changed there since it was read.
let live = false; // whether the last reading was of the server itself, and not of what the phone kept
let last = null; // the number of the last change that reading is sure to have
let caught = local.get('small-hours.caught', 0); // when the log was last known to be as on the server
let signal = true; // whether the server could be reached when it was not
let signedOut = false;
let asked = 0; // when it was last tried to know
let tab = 'now';
let logDays = 3;
let weekBack = 0;
let drawnAt = 0; // the minute on screen
const readFrom = () => R.addDays(time(), -Math.max(9, logDays + 1, weekBack * 7 + 8));

const together = () => who.people.filter((p) => !p.left).length > 1 || who.people.some((p) => p.left);
const nameOf = (id) => (id === undefined ? 'This phone' : (who.people.find((p) => p.id === id)?.name ?? 'Someone who left'));
const authorOf = (e) => nameOf(R.authorOf(e));
const by = (id) => ((id ?? null) === (who.me.id ?? null) ? 'You' : nameOf(id ?? null));

const LATE = 'It was changed on the other phone since, so it is left as it is.';
const store = makeStore(server, {
  local,
  changed: render,
  holder: () => (known && who.person ? { person: who.person, id: who.me.id ?? null } : null),
  told(what, op, more) {
    const e = byKey(op.id);
    if (what === 'stopped' && e) {
      const end = e.data.end;
      say(`${by(more.updated_by)} had already stopped it at ${clock(end)}.`, e.data.type === 'sleep' && op.at > e.data.start && [`Use ${clock(op.at)}`, () => make({ do: 'set', key: e.key, fields: { end: op.at }, from: { end } })]);
    } else if (what === 'late') say(LATE, e && ['Look', () => edit(e)]);
    else if (what === 'crossed') {
      if (e && by(more.updated_by) !== 'You') say(`${by(more.updated_by)} changed the same thing just before. Yours stands.`, ['Look', () => editKey(op.key)]);
    } else if (what === 'gone') say('That entry was deleted on another phone, so there was nothing to change.');
    else if (what === 'kept') say(`${by(more.updated_by)} changed that entry after you deleted it, so it is still here.`, e && ['Look', () => edit(e)]);
  },
});

let loading = null;
let stale = false; // something changed while the log was being read
/** Reads the log again. Asked while it is being read, it reads once more and answers when that is done. */
function load() {
  stale = true;
  loading ??= (async () => {
    while (stale) {
      stale = false;
      await readLog();
    }
  })().finally(() => (loading = null));
  return loading;
}
async function readPeople() {
  try {
    who = await server.who();
    local.set('small-hours.who', who);
    signedOut = false;
  } catch (error) {
    signedOut = error.status === 401;
  }
  $('auth').hidden = !signedOut;
  known = true;
  store.identified();
  render();
}
async function readLog() {
  const people = readPeople();
  const before = await server.last();
  const from = readFrom();
  try {
    ({ whole, live } = await store.read(from));
    loaded = true;
    if (live) readTo = R.dayStart(from);
  } catch {
    live = false;
  }
  last = before;
  await people;
  await settle();
}
async function settle() {
  if (live) local.set('small-hours.caught', (caught = time()));
  else signal = await server.reached();
  $('failed').hidden = loaded;
  asked = time();
  render();
}
/** Asks whether anything has changed since the log was read, and reads it again if so, or if that cannot be told. */
async function check() {
  asked = time();
  const now = await server.last();
  if (now === null) live = false;
  else if (now !== last || !live) return load();
  await settle();
}

const FRESH = 75_000; // it is asked every half a minute, and one answer may be late
const fresh = () => live && Math.abs(time() - caught) < FRESH;
/** What to say of a log that is not known to be as on the server, or nothing. */
function doubt(now) {
  if (fresh() || (!loaded && !asked)) return ''; // with nothing to show yet there is nothing to doubt
  return `${!asked ? 'Catching up' : signedOut ? 'Signed out' : signal ? 'Not up to date' : 'No signal'}${caught ? `, as of ${when(caught, now)}` : ''}`;
}
const old = (now) => (caught ? `This is the log as of ${when(caught, now)}. What another phone logged since is not here.` : 'This is only what this phone knows. What another phone logged is not here.');

// ---- what a tap logs ----

/**
 * A second tap on the same button within half a second is a shaking thumb: by then the button may mean something else.
 * Buttons that take each other's place share a `gate`. A tap on another button always counts.
 */
const once =
  (fn, gate = { at: -Infinity }) =>
  () => {
    const t = performance.now();
    if (t - gate.at < 500) return;
    gate.at = t;
    fn();
  };
/** A sheet that opens or closes puts other buttons under the same thumb: the second tap of two lands on nothing. */
let swapped = -Infinity;
addEventListener(
  'click',
  (e) => {
    // `detail` is 0 for a key and for what a screen reader presses: neither lands on what it did not mean.
    if (!e.detail || performance.now() - swapped > 400) return;
    e.stopPropagation();
    e.preventDefault();
  },
  true,
);

function log(data, words) {
  const key = crypto.randomUUID();
  store.tap({ do: 'create', key, data: { key, ...data } });
  const undo = ['Undo', () => (store.tap({ do: 'remove', key, version: store.versionOf(key) ?? 1, by: who.me.id ?? null }), say('Taken back.'))];
  const late = R.running(data) && ['5 min ago', () => (move(key, data.start - 5 * MINUTE), say(`Started ${clock(data.start - 5 * MINUTE)}.`, undo, ['Change', () => editKey(key)]))];
  say(words ?? `${title(data)}, ${clock(data.start)}.`, late, undo, !late && ['Change', () => editKey(key)]);
  return key;
}
const byKey = (key) => all.find((e) => e.key === key);
const editKey = (key) => byKey(key) && edit(byKey(key));
/** Makes a tap on an entry, and gives what takes it back: called, that says whether it still could. */
function make(op) {
  const e = byKey(op.key);
  if (!e) return () => false;
  op = { seen: R.mark(e.data), ...op };
  const back = { ...R.undoing(e.data, op), key: op.key };
  store.tap(op);
  return () => {
    const now = byKey(op.key);
    if (!now || (R.apply(now.data, back) === now.data && !R.met(now.data, back))) return false;
    store.tap(back);
    return true;
  };
}
/** Takes all of them back, the last first, and says so, or that the other parent has been there since. */
const takeBack = (backs, words) => say([...backs].reverse().map((b) => b()).every(Boolean) ? words : LATE);
const move = (key, start) => byKey(key) && make({ do: 'start', key, at: start, was: byKey(key).data.start, grow: true });

function stop(type) {
  const at = time();
  const all = R.timers(entries, type);
  if (!all.length) return;
  // Begun by another phone's clock. No length can be right, so none is made up.
  if (at <= all[0].data.start) return say(`This phone’s clock says ${clock(at)}, before this began. Set when it ended.`, ['Set it', () => editKey(all[0].key)]);
  const length = R.length(R.lasted(all[0].data, at));
  const back = all.map((e) => make({ do: 'stop', key: e.key, at }));
  say(`${type === 'sleep' ? 'Slept' : 'Nursed'} ${length}.`, ['Undo', () => takeBack(back, 'Still going.')], ['Change', () => editKey(all[0].key)]);
}

function nurse(side) {
  const at = time();
  const e = R.timers(entries, 'feed')[0];
  if (!e) return void log({ type: 'feed', how: 'breast', start: at, first: side, side, since: at }, `${capital(side)} side, from ${clock(at)}.`);
  const pausing = e.data.side === side && e.data.since !== undefined;
  const back = make(pausing ? { do: 'pause', key: e.key, at } : { do: 'side', key: e.key, side, at });
  say(pausing ? 'Paused.' : `${capital(side)} side.`, ['Undo', () => takeBack([back], 'Taken back.')]);
}
const nap = () => (R.timers(entries, 'sleep').length ? stop('sleep') : log({ type: 'sleep', start: time() }, `Asleep from ${clock(time())}.`));
const nappy = (wet, dirty) => log({ type: 'nappy', start: time(), ...(wet && { wet }), ...(dirty && { dirty }) });

$('left').onclick = once(() => nurse('left'));
$('right').onclick = once(() => nurse('right'));
$('bottle').onclick = once(() => (R.timers(entries, 'feed').length ? stop('feed') : bottle()));
$('wet').onclick = once(() => nappy(true, false));
$('dirty').onclick = once(() => nappy(false, true));
$('both').onclick = once(() => nappy(true, true));
$('nap').onclick = once(nap);
$('more').onclick = once(more);

// ---- what was just done ----

let saidFor = 0;
const saidGate = { at: -Infinity };
/** The line above the pad: what was logged and how to take it back. It stands until something else is said, or a minute. */
function say(text, ...actions) {
  clearTimeout(saidFor);
  $('said-text').textContent = text;
  $('said-do').replaceChildren(...actions.filter(Boolean).map(([word, fn]) => button(word, once(fn, saidGate))));
  $('said').classList.toggle('has', !!text);
  if (text) saidFor = setTimeout(() => say(''), MINUTE);
}

// ---- the screens ----

/** Sets what an element holds only when it differs, so a redraw never takes a button from under a finger. */
function put(el, made, ...parts) {
  const told = JSON.stringify(made);
  if (el.told === told) return false;
  el.told = told;
  el.replaceChildren(...parts.flat().filter(Boolean));
  return true;
}
const text = (el, value) => el.textContent !== value && (el.textContent = value);

/** A stretch of time drawn: feeds along the top, sleep through the middle, nappies along the bottom. */
function strip(from, to, now, words) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 1000 36');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'strip');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', words);
  const x = (t) => ((t - from) / (to - from)) * 1000;
  const bar = (cls, a, b, y, height) => {
    const el = document.createElementNS(NS, 'rect');
    for (const [k, v] of Object.entries({ class: cls, x: a, y, width: b - a, height })) el.setAttribute(k, v);
    svg.append(el);
  };
  for (let d = R.dayStart(from); d < to; d = R.addDays(d, 1))
    for (const hour of [0, 6, 12, 18]) {
      const day = new Date(d);
      const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour).getTime();
      if (t > from && t < to) bar('hour', x(t) - 1, x(t) + 1, 0, 36);
    }
  for (const [a, b] of R.sleeps(entries, from, to, now)) bar('sleep', x(a), Math.max(x(b), x(a) + 3), 13, 11);
  for (const { data: d } of entries) {
    if (d.start < from || d.start >= to) continue;
    if (d.type === 'feed') bar('feed', x(d.start), Math.min(1000, Math.max(x(d.end ?? d.start), x(d.start) + 7)), 3, 8);
    if (d.type === 'nappy') bar('nappy', x(d.start), x(d.start) + 7, 26, 7);
  }
  return svg;
}

function lastOf(type, now) {
  const el = $(`last-${type}`);
  const { entry: e, on, ms } = R.glance(entries, type, now);
  const d = e?.data;
  let big = '';
  let small = '';
  let sub = '';
  const person = e && together() && authorOf(e);
  if (!e) [big, sub] = [{ feed: 'No feed yet', nappy: 'No nappy yet', sleep: 'No sleep yet' }[type], !loaded && !asked ? 'Reading the log' : !fresh() ? 'None that this phone knows of' : entries.length ? 'None in the last days' : ''];
  else if (on && type === 'sleep') [big, small, sub] = [R.length(ms), 'asleep', list([`since ${when(d.start, now)}`, person])];
  else if (on) [big, small, sub] = [R.ticking(ms), d.since === undefined ? 'paused' : `nursing, ${d.side}`, list([sides(d, now), `from ${when(d.start, now)}`, person])];
  else if (type === 'sleep') [big, small, sub] = [R.length(ms), 'awake', list([`slept ${R.length(d.end - d.start)}`, `until ${when(d.end, now)}`, person])];
  else [big, small, sub] = [R.length(ms), 'ago', list([type === 'feed' && d.how === 'breast' ? capital(sides(d, now)) : title(d).replace(' nappy', ''), when(d.start, now), person])];
  el.classList.toggle('on', on);
  el.disabled = !e;
  el.onclick = () => edit(e);
  const drawn = d?.how === 'breast' ? 'breast' : type;
  put(el, [drawn], icon(drawn), h('span', { class: 'big' }), h('span', { class: 'sub', 'data-private': true }));
  const label = `${capital(type)}: `;
  put(el.children[1], [big, small], h('span', { class: 'vh' }, label), `${big} `, h('small', {}, small));
  text(el.children[2], sub);
}

function drawPad(now) {
  const feed = R.timers(entries, 'feed')[0]?.data;
  const last = R.lastSide(entries);
  for (const side of ['left', 'right']) {
    const on = feed?.since !== undefined && feed.side === side;
    const el = $(side);
    el.classList.toggle('on', on);
    const spent = feed && R.nursed(feed, now, side);
    const note = on ? 'tap to pause' : feed ? (spent ? R.length(spent) : 'switch') : last === side ? 'last side' : '';
    put(el, [on, note], h('b', {}, capital(side)), note && h('small', {}, note));
    el.setAttribute('aria-label', on ? `Pause, ${side} side` : feed ? `Nurse on the ${side} side` : `Start nursing, ${side} side${last === side ? ', the last side used' : ''}`);
  }
  put($('bottle'), [!!feed], h('b', {}, feed ? 'Done' : 'Bottle'));
  $('bottle').setAttribute('aria-label', feed ? 'Finish the feed' : 'Log a bottle');
  const asleep = R.timers(entries, 'sleep')[0];
  $('nap').classList.toggle('on', !!asleep);
  put($('nap'), [!!asleep], h('b', {}, asleep ? 'Woke up' : 'Fell asleep'));
}

let grown = null; // the garden as last drawn
let explained = false; // whether it says what it shows, instead of who is about
function drawScene(now) {
  const g = garden(entries, now);
  if (put($('scene'), [g.mouse, g.who, g.feeds, g.nappies, Math.floor(now / (30 * MINUTE))])) {
    // What is new since it was last drawn comes in with a movement, whichever parent logged it.
    const fresh = grown ? [...g.feeds, ...g.nappies].filter((key) => !grown.feeds.includes(key) && !grown.nappies.includes(key)) : [];
    // From full to awake only time has passed: nobody logged anything.
    if (grown && grown.mouse !== g.mouse && !(grown.mouse === 'full' && g.mouse === 'awake')) fresh.push('mouse');
    $('scene').innerHTML = draw(g, now, fresh);
    explained = false;
  }
  if (loaded) grown = g;
  text($('says'), explained ? `A blossom is a feed and a nappy is a nappy, from the last 24 hours.${R.night(now) ? ' The moon is tonight’s own.' : ''}` : g.says);
}
$('scene').onclick = () => {
  explained = !explained;
  const who = $('scene').querySelector('.animal');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) who.animate({ translate: ['0', '0 -7px', '0', '0 -3px', '0'] }, { duration: 450, easing: 'ease-out' });
  drawScene(time());
};

let settledPairs = local.get('small-hours.both', []);
function drawTwice(now) {
  const box = $('twice');
  const pair = R.doubles(
    entries.filter((e) => e.data.start > now - 2 * DAY),
    now,
  ).find(([a, b]) => !settledPairs.includes(`${a.key} ${b.key}`));
  box.hidden = !pair;
  if (!pair) return put(box, null);
  const [a, b] = pair;
  const sort = a.data.type === 'sleep' ? 'sleeps' : a.data.type === 'nappy' ? 'nappies' : a.data.how === 'bottle' ? 'bottles' : 'feeds';
  const what = (d) => list([d.ml !== undefined && measure(d.ml), MILK[d.milk]]).replace(' · ', ' ');
  const told = (e) => [what(e.data), clock(e.data.start), together() && `by ${authorOf(e)}`].filter(Boolean).join(' ');
  const one = (fields = {}) => {
    const back = make({ do: 'merge', key: a.key, with: b.data, fields, from: { ml: a.data.ml, milk: a.data.milk } });
    const gone = remove(b);
    say('Now one entry.', ['Undo', () => (restore(gone, b), takeBack([back], 'Two entries again.'))]);
  };
  // Where the two do not agree, the person says which is right.
  const pick = ({ data }) => button(`One, ${what(data)}`, () => one({ ...(data.ml !== undefined && { ml: data.ml }), ...(data.milk && { milk: data.milk }) }));
  put(
    box,
    [a.key, b.key, told(a), told(b), b.data],
    h('p', { 'data-private': true }, `Two ${sort} ${R.timed(a.data) ? 'at the same time' : 'close together'}: ${told(a)}, and ${told(b)}. The same one?`),
    h(
      'div',
      {},
      ...(R.differ(a.data, b.data) ? [pick(a), pick(b)] : [button('Make them one', () => one())]),
      button('Keep both', () => {
        settledPairs = [...settledPairs, `${a.key} ${b.key}`].slice(-50);
        local.set('small-hours.both', settledPairs);
        render();
      }),
    ),
  );
}

function drawNow(now) {
  for (const type of ['feed', 'nappy', 'sleep']) lastOf(type, now);
  drawPad(now);
  $('empty').hidden = !loaded || entries.length > 0;
  $('day').hidden = !entries.length;
  const minute = Math.floor(now / MINUTE);
  const from = now - DAY;
  const words = summed(R.totals(entries, from, now + 1, now));
  put($('day-strip'), [minute, marks()], strip(from, now, now, `Drawn: ${words}`), h('div', { class: 'hours', 'aria-hidden': 'true' }, h('span', {}, clock(from)), h('span', {}, clock(now - DAY / 2)), h('span', {}, 'now')));
  text($('day-totals'), words);
  drawTwice(now);
  drawScene(now);
}
/** What the entries hold, as a mark that changes with them. */
const marks = () => all.map((e) => [e.key, e.waiting, e.refused, e.data]);

/** The day of something still to come. */
const dayAhead = (t, now) => (R.dayStart(t) === R.dayStart(now) ? 'today' : R.dayStart(t) === R.addDays(R.dayStart(now), 1) ? 'tomorrow' : new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(t));
function row(e, now, ahead) {
  const d = e.data;
  const lasts = R.timed(d);
  const detail = list([d.type === 'feed' && d.how === 'breast' && capital(sides(d, now)), d.milk && MILK[d.milk], d.note, together() && authorOf(e), e.refused ? 'not saved' : e.waiting && 'not sent yet']);
  const until = ahead ? dayAhead(d.start, now) : !lasts ? '' : R.running(d) ? 'still going' : d.type === 'sleep' ? `to ${clock(d.end)}` : '';
  return h(
    'li',
    { class: d.type },
    h(
      'button',
      { type: 'button', onclick: () => edit(e), 'data-key': e.key, 'data-private': true },
      icon(d.how === 'breast' ? 'breast' : DRAWN[d.type] ? d.type : 'note'),
      h('span', { class: 'what' }, d.type === 'sleep' ? `Slept ${R.length(R.lasted(d, now))}` : d.how === 'breast' ? `Nursed ${R.length(R.lasted(d, now))}` : title(d), h('small', {}, detail)),
      h('span', { class: 'when' }, clock(d.start), h('small', {}, until)),
    ),
  );
}

/** What a screen says while it has nothing to show. */
const blank = (words) => h('div', { class: 'blank garden' }, drawing('div', {}, waiting()), h('p', {}, words));

/** What to say of a day with nothing in it: that it is so only once the log has been read that far back. */
const nothing = (from, to) => (!asked || (live && from < readTo) ? 'Reading the log.' : fresh() || (from >= readTo && to < caught) ? 'Nothing logged.' : 'Nothing that this phone knows of.');

function drawLog(now) {
  const today = R.dayStart(now);
  const held = document.activeElement?.closest('#days button')?.dataset.key;
  const ahead = all.filter((e) => !entries.includes(e));
  // Only a timer that runs changes the log by itself. Rebuilt less, it is not taken from under a finger or a key.
  const minute = entries.some((e) => R.running(e.data)) && Math.floor(now / MINUTE);
  if (!put($('days'), [minute, fresh(), !asked, readTo, ahead.length, today, logDays, unit, whole, loaded, who.people.length, marks()])) return;
  if (fresh() && !all.length) return $('days').append(blank('Nothing in these days yet. What you tap on Now is kept here, one day under another.'));
  // An agent can write down what is still to come. It has not happened, so it is under no day that has.
  if (ahead.length)
    $('days').append(
      h('section', { class: 'day' }, h('header', {}, h('h3', {}, 'Not yet'), h('p', { class: 'sum' }, 'Written down for later. Nothing here has happened.')), h('ul', {}, ...ahead.toReversed().map((e) => row(e, now, true)))),
    );
  for (let n = 0; n < logDays; n++) {
    const from = R.addDays(today, -n);
    const to = R.addDays(today, 1 - n);
    // Something logged on a phone whose clock is a little ahead still belongs to the last day there is.
    const mine = entries.filter((e) => e.data.start >= from && (e.data.start < to || n === 0));
    const words = summed(R.totals(entries, from, to, now));
    const empty = !mine.length && !R.sleeps(entries, from, to, now).length;
    const met = company(mine);
    $('days').append(
      h(
        'section',
        { class: 'day' },
        h('header', {}, h('h3', {}, dayName(from, today)), h('p', { class: 'sum' }, !empty ? words : nothing(from, to)), !empty && strip(from, to, now, `Drawn: ${words}`)),
        met.length > 0 && h('p', { class: 'met garden' }, drawing('span', {}, met.map(portrait).join('')), `Up with ${new Intl.ListFormat('en').format(met.map((name) => `the ${name}`))}`),
        h('ul', {}, ...mine.map((e) => row(e, now))),
      ),
    );
  }
  if (!whole) $('days').append(h('p', { class: 'sum' }, 'Older days are not on this phone. They show when it has a connection.'));
  if (held) [...document.querySelectorAll('#days button')].find((b) => b.dataset.key === held)?.focus({ preventScroll: true });
}

function drawWeek(now) {
  const today = R.dayStart(now);
  const days = Array.from({ length: 7 }, (_, i) => R.addDays(today, -weekBack * 7 - i));
  const short = (t) => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(t);
  text($('week-title'), weekBack ? `${short(days[6])} to ${short(days[0])}` : 'The last 7 days');
  $('week-on').disabled = !weekBack;
  if (!put($('week-days'), [Math.floor(now / MINUTE), fresh(), !asked, readTo, weekBack, unit, loaded, whole, marks()])) return;
  $('key').hidden = fresh() && !entries.length;
  if ($('key').hidden) {
    $('usual').hidden = true;
    return $('week-days').append(blank('Nothing in these days yet. Each day will draw itself here: feeds along the top, sleep through the middle, nappies underneath.'));
  }
  const sums = days.map((from) => ({ from, to: R.addDays(from, 1), ...R.totals(entries, from, R.addDays(from, 1), now) }));
  const any = (t) => t.feeds + t.nappies + t.sleep + t.pumped > 0;
  for (const t of sums) {
    const words = any(t) ? list([plural(t.feeds, 'feed', 'feeds'), plural(t.nappies, 'nappy', 'nappies'), `slept ${R.length(t.sleep)}`]) : nothing(t.from, t.to).toLowerCase().replace('.', '');
    const name = t.from === today ? 'Today' : new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric' }).format(t.from);
    $('week-days').append(h('div', { class: 'row' }, h('p', {}, h('b', {}, name), h('span', {}, words)), strip(t.from, t.to, now, `${name}: ${words}`)));
  }
  $('week-days').append(h('div', { class: 'row hours', 'aria-hidden': 'true' }, ...[0, 6, 12, 18, 24].map((hour) => h('span', {}, clock(new Date(2026, 0, 1, hour))))));
  if (!whole) $('week-days').append(h('p', { class: 'hint' }, 'Some of this is not on this phone. It shows when there is a connection.'));

  const full = sums.filter((t) => t.from !== today && any(t));
  const mean = (k) => full.reduce((n, t) => n + t[k], 0) / full.length;
  const number = (n) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(n);
  const lines = full.length
    ? [
        ['Feeds', number(mean('feeds'))],
        mean('ml') > 0 && ['From a bottle', measure(mean('ml'))],
        mean('nursing') > 0 && ['Nursed', R.length(mean('nursing'))],
        ['Wet nappies', number(mean('wet'))],
        ['Dirty nappies', number(mean('dirty'))],
        ['Asleep', R.length(mean('sleep'))],
        mean('pumped') > 0 && ['Pumped', measure(mean('pumped'))],
      ].filter(Boolean)
    : [];
  $('usual').hidden = !full.length;
  $('usual').replaceChildren(
    h('h3', {}, 'A day, on average'),
    h('p', {}, `From the ${plural(full.length, 'whole day', 'whole days')} here with something logged.`),
    h('dl', {}, ...lines.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])),
  );
}

/** What is on this phone and may never leave it: said until it is seen to. */
function drawTrouble() {
  const [op, ...more] = store.refused();
  const what = op && title(op.data ?? byKey(op.id)?.data ?? op.record?.data ?? { type: 'note' });
  $('refused').hidden = !op;
  if (put($('refused'), [op, what, more.length]) && op) {
    const words = op.do === 'create' ? `${what}, ${clock(op.data.start ?? op.n)}, is not saved` : op.do === 'remove' ? `${what} is not deleted` : `The change to ${what} is not saved`;
    $('refused').append(
      h('p', { 'data-private': true }, `${words}: Handroll refused it. “${op.refused}”${more.length ? ` And ${more.length} more.` : ''}`),
      h('div', {}, button('Try again', () => store.again(op)), button(op.do === 'create' ? 'Leave it out' : 'Leave it as it was', () => store.giveUp(op))),
    );
  }
  const absent = store.absent().map(nameOf);
  $('absent').hidden = !absent.length;
  text($('absent'), absent.length ? `What ${new Intl.ListFormat('en').format(absent)} logged here is only on this phone. It is sent when they sign in here again.` : '');
  $('unkept').hidden = !store.unkept();
}

/** What the clock alone changes on the screen, besides the minute. */
const shows = () => `${fresh()} ${store.waiting()} ${all.length - entries.length} ${all.filter((e) => R.begun(e, time())).length} ${!asked && performance.now() < 3000}`;
let shown = '';
function render() {
  const now = time();
  all = store.entries();
  entries = all.filter((e) => R.begun(e, now));
  text($('name'), store.baby()?.data.name || 'Small Hours');
  const waits = store.waiting();
  const why = doubt(now);
  text($('sync'), list([why, waits > 0 && `${waits} not sent yet`]));
  // Opening takes a moment: it is said beside the name at once, and here when the moment is long.
  $('old').hidden = !why || (!asked && performance.now() < 3000);
  text($('old'), old(now));
  drawTrouble();
  shown = shows();
  if (tab === 'now') drawNow(now);
  if (tab === 'log') drawLog(now);
  if (tab === 'week') drawWeek(now);
}

function show(name) {
  tab = name;
  document.body.dataset.tab = name;
  for (const id of ['now', 'log', 'week']) $(id).hidden = id !== name;
  for (const b of document.querySelectorAll('nav button')) b.toggleAttribute('aria-current', b.dataset.tab === name);
  document.querySelector(`nav [data-tab='${name}']`).setAttribute('aria-current', 'page');
  $(name).scrollTop = 0;
  render();
}
for (const b of document.querySelectorAll('nav button')) b.onclick = () => (say(''), show(b.dataset.tab));
$('log-add').onclick = () => more();
$('earlier').onclick = () => ((logDays += 7), render(), load());
$('week-back').onclick = () => (weekBack++, render(), load());
$('week-on').onclick = () => (weekBack--, render());

// ---- the sheet ----

const sheet = $('sheet');
function open(title, ...body) {
  const wasOpen = sheet.open;
  sheet.replaceChildren(...[h('div', { class: 'top' }, h('h2', { id: 'sheet-title', tabindex: '-1' }, title), button('Close', shut)), !fresh() && loaded && h('p', { class: 'old' }, old(time())), ...body.flat()].filter(Boolean));
  if (!wasOpen) sheet.showModal();
  swapped = performance.now();
  sheet.scrollTop = 0;
  $('sheet-title').focus(); // not the first field, which would bring up the keyboard
}
function shut() {
  sheet.close();
  swapped = performance.now();
}
sheet.addEventListener('click', (e) => e.target === sheet && shut());

let follow = null; // keeps the time of a new entry's form at now
let ids = 0;
/** A labelled number with a step down and up. `get()` is what it holds, null when that is no amount, 0 when empty. */
function stepper(label, value, step, more = '') {
  const id = `f${++ids}`;
  const input = h('input', { id, inputmode: 'decimal', autocomplete: 'off', value: value || '', placeholder: '0' });
  const read = () => (input.value.trim() === '' || Number(input.value) === 0 ? 0 : R.amount(input.value));
  const bump = (by) => () => {
    input.value = Math.max(0, Math.round(((read() ?? 0) + by) * 10) / 10) || '';
    input.dispatchEvent(new Event('input'));
  };
  const el = h('div', { class: 'field' }, h('label', { for: id }, label), h('div', { class: 'step' }, button('−', bump(-step), '', { 'aria-label': `Less, ${label}` }), input, button('+', bump(step), '', { 'aria-label': `More, ${label}` })), more);
  return { el, input, get: read };
}
/** Buttons of which one, or none, is pressed. */
function choice(label, options, value) {
  const el = h('fieldset', {}, h('legend', {}, label));
  const row = h('div', { class: 'row' });
  const draw = () => [...row.children].forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === value)));
  row.append(...options.map(([v, word]) => button(word, () => ((value = value === v ? undefined : v), draw(), el.onpick?.(value)))));
  draw();
  el.append(row);
  return { el, get: () => value };
}
/** A moment: the date and time, and steps for a thumb that cannot be bothered with a wheel. */
function moment(label, value, after) {
  const id = `f${++ids}`;
  const input = h('input', { id, type: 'datetime-local', value: R.toField(value) });
  let at = value;
  let touched = false;
  const box = {
    el: null,
    input,
    onmove: () => {},
    get: () => at,
    /** The time now, for as long as nobody has set another. */
    follow() {
      if (touched || !input.isConnected || !sheet.open) return;
      value = at = time();
      if (input.value !== R.toField(at)) input.value = R.toField(at);
    },
  };
  input.oninput = () => {
    touched = true;
    at = R.fromField(input.value, value, after?.());
    box.onmove();
  };
  const nudge = (n) =>
    button(
      n < 0 ? `−${-n}` : `+${n}`,
      () => {
        touched = true;
        at = (at ?? value) + n * MINUTE;
        value = at;
        input.value = R.toField(at);
        box.onmove();
      },
      '',
      { 'aria-label': `${label}, ${Math.abs(n)} minutes ${n < 0 ? 'earlier' : 'later'}` },
    );
  box.el = h('div', { class: 'field' }, h('label', { for: id }, label), input, h('div', { class: 'row' }, ...[-15, -5, -1, 1, 5].map(nudge)));
  return box;
}

function remove(e) {
  // Held for as long as Undo is on offer, on this phone, so it can be taken back without a connection.
  return store.tap({ do: 'remove', key: e.key, version: store.versionOf(e.key), by: who.me.id ?? null, from: Date.now() + 8000 });
}

/** Takes a delete back: forgets it, or once it has been sent has it undone, so the entry is still by who logged it. */
function restore(gone, e) {
  if (store.drop(gone)) return;
  store.tap({ do: 'restore', key: e.key, id: gone.id, of: gone.op, record: { ...e.record, id: gone.id, data: e.data } });
}

/** The form for an entry there is, or for a new one when it has no key. */
function edit(e) {
  const was = e.data;
  const fresh = !e.key;
  const error = h('p', { class: 'error', role: 'alert' });
  const hint = h('p', { class: 'hint' });
  const start = moment(R.timed(was) ? 'Started' : 'Time', was.start);
  follow = fresh && !R.timed(was) ? start.follow : null;
  let end = null;
  const parts = [start.el];
  const nursing = was.how === 'breast' && was.type === 'feed';
  const open_ = R.running(was) && !fresh;

  let left, right, much, milk, wet, words;
  const ended = h('div');
  if (R.timed(was)) {
    const showEnd = (at) => {
      end = moment('Ended', at, () => start.get());
      end.onmove = tell;
      ended.replaceChildren(end.el);
    };
    if (open_) ended.append(h('div', { class: 'field' }, button('It has ended: set when', () => (showEnd(time()), tell()))));
    else if (!nursing) showEnd(was.end ?? was.start);
    parts.push(ended);
  }
  if (nursing && !open_) {
    left = stepper('Left, minutes', Math.round((was.left ?? 0) / MINUTE), 1);
    right = stepper('Right, minutes', Math.round((was.right ?? 0) / MINUTE), 1);
    parts.push(h('div', { class: 'two' }, left.el, right.el));
  }
  if (R.timed(was)) parts.push(h('div', { class: 'field' }, hint));
  if (was.how === 'bottle' || was.type === 'pump') {
    much = stepper(`Amount, ${unit}`, was.ml ? R.fromMl(was.ml, unit) : 0, unit === 'oz' ? 0.5 : 10);
    parts.push(much.el);
  }
  if (was.how === 'bottle') parts.push((milk = choice('Milk', Object.entries(MILK), was.milk)).el);
  if (was.type === 'nappy') {
    const now = was.wet && was.dirty ? 'both' : was.dirty ? 'dirty' : was.wet ? 'wet' : 'dry';
    parts.push((wet = choice('Nappy', [['wet', 'Wet'], ['dirty', 'Dirty'], ['both', 'Both'], ['dry', 'Dry']], now)).el);
  }
  const field = (label, value, placeholder) => {
    const id = `f${++ids}`;
    const input = h('input', { id, autocomplete: 'off', maxlength: '500', value: value ?? '', placeholder });
    return { input, el: h('div', { class: 'field' }, h('label', { for: id }, label), input) };
  };
  if (was.type === 'note' || was.how === 'solids') {
    words = field(was.type === 'note' ? 'What' : 'Food', was.text, was.type === 'note' ? 'Vitamin D, bath, 37.9°' : 'Banana');
    // What was written before, a tap away: the same drops every day.
    const past = [...new Set(entries.filter((x) => x.data.type === was.type && x.data.how === was.how && x.data.text).map((x) => x.data.text))].slice(0, 6);
    if (fresh && past.length) words.el.append(h('div', { class: 'wrap' }, ...past.map((t) => button(t, () => (words.input.value = t)))));
    parts.push(words.el);
  }
  const note = was.type === 'note' ? null : field('Note', was.note, 'Anything to remember');
  if (note) parts.push(note.el);

  /** The entry as the form has it, or null with the reason on the page. */
  function read(quiet) {
    const fail = (why, el) => {
      if (!quiet) {
        error.textContent = why;
        el?.setAttribute('aria-invalid', 'true');
        el?.focus();
      }
      return null;
    };
    follow?.();
    const now = time();
    const from = start.get();
    if (from === null) return fail('Set the time it happened.', start.input);
    if (from > now + MINUTE && from !== was.start) return fail('That time has not come yet. Check the date.', start.input);
    const form = { start: from, fields: {} };
    if (end) {
      form.end = end.get();
      if (form.end === null) return fail('Set when it ended.', end.input);
      if (form.end < from) return fail('It ends before it starts. Check both times.', end.input);
      if (form.end > now + MINUTE) return fail('The end has not come yet. Check the date.', end.input);
    }
    if (left) {
      const [l, r] = [left.get(), right.get()];
      if (l === null) return fail('Minutes are a number, like 12.', left.input);
      if (r === null) return fail('Minutes are a number, like 12.', right.input);
      // Minutes nobody touched keep their seconds.
      const kept = (n, old) => (n === Math.round((old ?? 0) / MINUTE) ? old : n * MINUTE || undefined);
      Object.assign(form.fields, { left: kept(l, was.left), right: kept(r, was.right) });
    }
    if (much) {
      const n = much.get();
      if (n === null) return fail(`An amount is a number, like ${unit === 'oz' ? '4.5' : '120'}.`, much.input);
      // An amount nobody touched keeps the millilitres it had: shown in ounces and read back it would move a little.
      form.fields.ml = was.ml && n === R.fromMl(was.ml, unit) ? was.ml : n ? R.toMl(n, unit) : undefined;
    }
    if (milk) form.fields.milk = milk.get();
    if (wet) Object.assign(form.fields, { wet: ['wet', 'both'].includes(wet.get()) || undefined, dirty: ['dirty', 'both'].includes(wet.get()) || undefined });
    if (words) {
      if (was.type === 'note' && !words.input.value.trim()) return fail('Write what to remember.', words.input);
      form.fields.text = words.input.value.trim() || undefined;
    }
    if (note) form.fields.note = note.input.value.trim() || undefined;
    // A new entry is the form's fields on one that has just begun and ended.
    const on = fresh && R.timed(was) ? { ...was, end: was.end ?? was.start } : was;
    const ops = R.edits(on, form, now);
    return { ops, data: ops.reduce(R.apply, on) };
  }
  function tell() {
    const d = read(true)?.data;
    hint.textContent = d ? `${R.length(R.lasted(d, time()))}${R.running(d) ? ' so far' : ''}` : '';
  }
  start.onmove = tell;
  for (const s of [left, right]) if (s) s.input.oninput = tell;
  tell();

  const save = () => {
    error.textContent = '';
    sheet.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    const got = read();
    if (!got) return;
    shut();
    if (fresh) return void log(got.data);
    if (!got.ops.length) return;
    const backs = got.ops.map((op) => make({ ...op, key: e.key }));
    say('Changed.', ['Undo', () => takeBack(backs, 'As it was.')]);
  };
  const made = !fresh && together() && e.record && `Logged by ${authorOf(e)}${e.record.version > 1 && !e.record.pending && (e.record.updated_by ?? null) !== (e.record.created_by ?? null) ? `, changed by ${nameOf(e.record.updated_by ?? null)}` : ''}`;
  const heading = nursing ? 'Nursing' : was.how === 'bottle' ? 'Bottle' : was.how === 'solids' ? 'Solids' : { nappy: 'Nappy', sleep: 'Sleep', pump: 'Pumped milk', note: 'Note' }[was.type];
  open(
    heading,
    made && h('p', { class: 'by', 'data-private': true }, made),
    parts,
    error,
    h(
      'div',
      { class: 'end' },
      fresh
        ? button('Cancel', shut)
        : button(
            'Delete',
            () => {
              const gone = remove(e);
              shut();
              say('Deleted.', ['Undo', () => (restore(gone, e), say('It is back.'))]);
            },
            'danger',
          ),
      button(fresh ? 'Save entry' : 'Save changes', save, 'primary'),
    ),
  );
}

function bottle() {
  const last = entries.find((e) => e.data.how === 'bottle')?.data;
  const milk = choice('Milk', Object.entries(MILK), last?.milk);
  const give = (ml) => {
    shut();
    log({ type: 'feed', how: 'bottle', start: time(), ml, ...(milk.get() && { milk: milk.get() }) });
  };
  open(
    'Bottle',
    h('fieldset', { class: 'sizes' }, h('legend', {}, `Tap the amount, ${unit}`), h('div', { class: 'row' }, ...R.sizes(entries, unit).map((n) => button(String(n), () => give(R.toMl(n, unit)), '', { 'aria-label': `${n} ${unit}` })))),
    milk.el,
    button('Another amount or time', () => edit({ data: { type: 'feed', how: 'bottle', start: time(), ml: last?.ml, milk: milk.get() } })),
  );
}

function more() {
  // Begun when it is chosen, not when this was opened: a sheet can be left open for hours.
  const add = (data, ago = 0, long) => () => edit({ data: { start: time() - ago, ...data, ...(long && { end: time() }) } });
  const group = (legend, ...of) => h('fieldset', {}, h('legend', {}, legend), h('div', { class: 'two' }, ...of.map(([word, ...how]) => button(word, add(...how)))));
  open(
    'Add an entry',
    group('Something else', ['Note or medicine', { type: 'note' }], ['Solid food', { type: 'feed', how: 'solids' }], ['Pumped milk', { type: 'pump' }]),
    group(
      'Something earlier',
      ['Nursing', { type: 'feed', how: 'breast', side: 'left' }, 20 * MINUTE],
      ['Bottle', { type: 'feed', how: 'bottle' }],
      ['Nappy', { type: 'nappy', wet: true }],
      ['Sleep', { type: 'sleep' }, HOUR, true],
    ),
  );
}

// ---- settings ----

const SCREENS = { night: 'Dark at night', dark: 'Always dark', phone: 'As the phone' };
const phoneDark = matchMedia('(prefers-color-scheme: dark)');
function light() {
  const mode = local.get('small-hours.screen', 'night');
  const dark = mode === 'dark' || phoneDark.matches || (mode === 'night' && R.night(time()));
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#0a0605' : '#ffeadb';
}
phoneDark.addEventListener('change', light);

/** Saves the log as a file, and says on `line` what is in it. A phone with no signal has only the newest of a long log. */
async function keep(line) {
  line.textContent = 'Reading the log.';
  await loading;
  const read = await store.read(0).catch(() => null);
  const part = !(read?.whole && read.live);
  const got = store.entries();
  const name = `small-hours-${R.toField(time()).slice(0, 10)}${part ? '-part' : ''}.csv`;
  const count = plural(got.length, 'entry', 'entries');
  line.textContent = part
    ? `No connection, so this file has only the ${count} on this phone. Older ones, and what the other phone logged since, may be missing. Save it again with a connection.`
    : `Every entry is in the file: ${count}.`;
  // The mark at the start tells a spreadsheet the file is UTF-8.
  const file = new File(['\ufeff', R.csv(got, unit, authorOf, time())], name, { type: 'text/csv' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    // Refused when the reading took longer than a tap allows: the file is then downloaded. Closed by the person, it is not.
    const shared = await navigator.share({ files: [file] }).then(() => true, (error) => error.name === 'AbortError');
    if (shared) return;
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), MINUTE);
}

$('settings').onclick = () => {
  const baby = store.baby();
  const name = h('input', { id: 'baby', autocomplete: 'off', maxlength: '60', value: baby?.data.name ?? '', placeholder: 'Wren' });
  name.onchange = () => {
    const value = name.value.trim();
    const now = store.baby();
    if (value === (now?.data.name ?? '')) return;
    const key = crypto.randomUUID();
    if (now) store.tap({ kind: 'baby', do: 'set', key: now.key, fields: { name: value }, from: { name: now.data.name } });
    else store.tap({ kind: 'baby', do: 'create', key, data: { key, name: value, start: time() } });
  };
  const units = choice('Amounts on this phone', [['ml', 'Millilitres'], ['oz', 'Ounces']], unit);
  units.el.onpick = (v) => {
    unit = v ?? unit;
    local.set('small-hours.unit', unit);
    render();
  };
  const screen = choice('Screen on this phone', Object.entries(SCREENS), local.get('small-hours.screen', 'night'));
  screen.el.onpick = (v) => {
    local.set('small-hours.screen', v ?? 'night');
    light();
  };
  const saved = h('p', { class: 'hint', role: 'status' }, 'A CSV file, one line for each entry.');
  const others = who.people.filter((p) => !p.left && p.id !== (who.me.id ?? null)).map((p) => p.name);
  open(
    'Settings',
    h('div', { class: 'field' }, h('label', { for: 'baby' }, 'Baby’s name'), name),
    units.el,
    screen.el,
    h(
      'div',
      { class: 'field' },
      h('h3', {}, 'Who is in this log'),
      h('p', { class: 'hint', 'data-private': true }, others.length ? `You and ${new Intl.ListFormat('en').format(others)}. Each phone shows what the others log within about 15 seconds.` : 'Only you. To log together, open Small Hours in Handroll, choose Use it together and send the link.'),
    ),
    h('div', { class: 'field' }, button('Save the log as a spreadsheet', () => keep(saved)), saved),
  );
};

// ---- going ----

handroll.on('change', load);
// Another window of the app wrote something down or crossed it off.
addEventListener('storage', () => store.refresh());
handroll.on('auth-required', () => {
  $('auth').hidden = false;
  signedOut = true;
  live = false;
  render();
});
$('again').onclick = load;
addEventListener('offline', () => ((live = signal = false), (asked = time()), render()));
addEventListener('online', () => (store.send(), load()));
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && (render(), check()));

light();
loaded = store.known;
show('now');
const { me } = handroll;
me().catch(() => {}); // from its answer the platform learns that the log is shared, and says so when it changes
await load();

// Opened at /?log=sleep, left, right or wet, as a home-screen shortcut can, the app logs that. It is logged once the log is read, so a timer the other parent has
// running is not started again, and is taken off the address first, so opening the page again logs nothing.
const wanted = new URLSearchParams(location.search).get('log');
if (wanted) {
  history.replaceState(null, '', '/');
  const going = (type) => R.timers(entries, type).length > 0;
  if (wanted === 'sleep') {
    if (going('sleep')) say('The sleep is still going.');
    else nap();
  }
  if (wanted === 'left' || wanted === 'right') {
    if (going('feed')) say('The feed is still going.');
    else nurse(wanted);
  }
  if (wanted === 'wet') nappy(true, false);
}

/** Redraws when what is shown is about to change: each second while nursing, and otherwise each minute at most. */
setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  const now = time();
  follow?.();
  // Neither a change elsewhere nor a connection that goes or comes back need say so.
  if (!loading && Math.abs(now - asked) > 30_000) check();
  if (shown !== shows() || R.timers(entries, 'feed').some((e) => e.data.since !== undefined) || Math.floor(now / MINUTE) !== drawnAt) {
    drawnAt = Math.floor(now / MINUTE);
    light();
    render();
  }
}, 1000);

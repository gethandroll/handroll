import { handroll } from '/_handroll/client.js';
import * as R from './rules.js';
import { local, makeStore } from './store.js';
import { AISLES } from './words.js';

const $ = (id) => document.getElementById(id);
const sheet = $('sheet');
const NS = 'http://www.w3.org/2000/svg';
const MINUTE = 60_000;

/** An element with its properties and children. What a record holds only ever goes in as text. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k.startsWith('on')) el[k] = v;
    else if (v === undefined) continue;
    else if (k.startsWith('aria-')) el.setAttribute(k, String(v));
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false) el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return el;
}
const button = (text, onclick, cls = '', more = {}) => h('button', { type: 'button', class: cls, onclick, ...more }, text);
const DRAWN = {
  tick: 'M4 13l6 6L21 4',
  dots: 'M12 5v.01M12 12v.01M12 19v.01',
  close: 'M6 6l12 12M18 6L6 18',
  up: 'M12 20V5m-6 6l6-6 6 6',
  down: 'M12 4v15m-6-6l6 6 6-6',
  grip: 'M5 9h14M5 15h14',
  plus: 'M12 4v16M4 12h16',
};
function icon(name) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', DRAWN[name]);
  svg.append(path);
  return svg;
}
const text = (el, value) => el.textContent !== value && (el.textContent = value);
/** Sets what an element holds only when it differs, so a redraw never takes a button from under a finger. */
function put(el, made, build) {
  const told = JSON.stringify(made);
  if (el.told === told) return;
  el.told = told;
  el.replaceChildren(...build().flat().filter(Boolean));
}
const plural = (n, one, many) => `${n} ${new Intl.PluralRules('en').select(n) === 'one' ? one : many}`;
const things = (n) => plural(n, 'thing', 'things');
const dated = (t) => new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(t);

// ---- the list and who is on it ----

let who = local.get('trolley.who', { me: { id: null, name: '' }, people: [] });
let items = [];
let shop = {};
let aisles = [];
let loaded = false;
let live = true; // whether Handroll itself answered last
const ANYWHERE = '\n'; // no shop's name: the things that can be had at any shop
let only = ''; // the one shop shown, ANYWHERE, or every one

let signed = false; // whether Handroll has said who is here: what was kept may be about somebody else, who used this phone before
/** Who makes a change here. Until that is known it has no name, and is not sent (`signed` in store.js). */
const author = () => (signed ? (who.me.id ?? 'owner') : R.UNNAMED);
const isMe = (id) => id === R.UNNAMED || id === (who.me.id ?? 'owner');
// Those who left are among the people. One who is not there has only just come, and is in the next answer (`news`).
const person = (id) => who.people.find((p) => (p.id ?? 'owner') === id);
const nameOf = (id) => (isMe(id) ? 'you' : capital(person(id)?.name ?? 'somebody'));
const capital = (s) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
const listed = (names) => new Intl.ListFormat('en', { type: 'conjunction' }).format(names);
const together = () => who.people.length > 1;
/** Who asked for a thing, for its row: nobody when it was only you, whose own things need no name. */
const asked = (d) => (together() && d.by?.some((id) => !isMe(id)) ? capital(listed([...d.by].sort((a) => (isMe(a) ? -1 : 0)).map(nameOf))) : '');

const store = makeStore(handroll, {
  changed: () => render(),
  refused: (label) => (quietly(render), say(`Handroll did not take the change to ${label ?? 'the aisles'}. Try it again.`)),
  lost: (label) => (quietly(render), say(`${label} was deleted, so your change to it was not made.`)),
});
const byKey = (key) => items.find((i) => i.key === key);
/** A thing by any name it has gone by, however it has been renamed or joined since. */
const byId = (id) => items.find((i) => i.ids.includes(id));
const shown = (i, view = only) => !view || (i.data.shop ?? ANYWHERE) === view;
const onList = () => items.filter((i) => i.state !== 'off' && shown(i));

/** Reads the list again. Asked while it is being read, it reads once more and answers when that is done. */
let loading = null;
let stale = false;
function load() {
  stale = true;
  loading ??= (async () => {
    while (stale) {
      stale = false;
      await readList();
    }
  })().finally(() => (loading = null));
  return loading;
}
async function readList() {
  let read = true;
  try {
    await store.read();
    loaded = true;
    $('failed').hidden = true;
  } catch {
    read = false;
    $('failed').hidden = loaded || store.known;
  }
  // The list can come from the phone's own copy. Only an answer past it says that the other phones' taps are in it.
  const answer = await fetch('/api/me', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).catch(() => null);
  live = !!answer && answer.status < 500;
  // It is there and the list did not come: what is shown is an older one, and only this says so.
  if (!read && answer?.ok) $('failed').hidden = false;
  render();
}

// ---- what the others did ----

/**
 * Says what somebody else did since the list was last drawn, whatever brought it here: what they added, got, took off or
 * changed. So whoever's own change gave way to a later one hears of it too. What was done here has been said already.
 * Somebody this phone has not heard of is asked for first, so that they are told of by name.
 */
function news(before, cleared, now = items, { cleared: ended, by: ender } = R.lastOf(shop), met = false) {
  const was = new Map(before.flatMap((i) => i.ids.map((id) => [id, i])));
  const all = { added: [], got: [], 'took off': [], back: [], changed: [] };
  let one = '';
  for (const i of now) {
    const d = i.data;
    const old = i.ids.map((id) => was.get(id)).find(Boolean) ?? before.find((o) => o.key === i.key);
    // Who made it what it is now ('' for an agent), if that change is new here. One that this phone knew already stands again
    // because a later one was taken back: then nobody did what it says, and no name is given.
    const by = (f) => {
      const c = R.standing(d, f);
      return c && !old?.data.log[f]?.some((x) => R.alike(x, c)) ? c.by : undefined;
    };
    if (i.state !== (old?.state ?? 'off')) {
      // Off the list and got: before the shop was finished, though this phone hears of it only now. Nobody got it just now when
      // it was asked for again and that was taken back.
      const whose = by('state');
      if (i.state === 'need') {
        if (old && (old.data.added === d.added || whose === undefined)) all.back.push([d.name, whose]);
        // Whoever put it back last is not always who asked for it.
        else all.added.push([d.name, d.by?.includes(whose) ? whose : '']);
      } else if (i.state === 'off' && (d.state === 'off' || (whose === undefined && old.state === 'need'))) all['took off'].push([d.name, whose]);
      else if (i.state === 'got' || old.state === 'need') all.got.push([d.name, whose]);
    }
    if (!old || (i.state === 'off' && old.state === 'off')) continue;
    const fields = ['qty', 'name', 'aisle', 'note', 'shop'].filter((f) => (d[f] ?? '') !== (old.data[f] ?? '') && (f === 'name' || i.state === old.state));
    if (!fields.length) continue;
    const [f] = fields;
    const whose = by(f) ? capital(nameOf(by(f))) : 'Somebody';
    all.changed.push([old.data.name, by(f)]);
    one = {
      qty: `${whose} changed ${d.name}${d.qty ? ` to ${d.qty}` : ''}.`,
      name: `${whose} renamed ${old.data.name} to ${d.name}.`,
      aisle: `${whose} moved ${d.name} to ${aisleName(i.aisle)}.`,
      note: `${whose} changed the note on ${d.name}.`,
      shop: `${whose} changed the shop for ${d.name}.`,
    }[f];
  }
  // Deleted by an agent, or in Handroll.
  for (const old of before) if (old.state !== 'off' && !now.some((i) => i.key === old.key || i.ids.some((id) => old.ids.includes(id)))) all['took off'].push([old.data.name, '']);
  const ids = [ended > cleared && ender, ...Object.values(all).flatMap((some) => some.map(([, id]) => id))];
  if (!met && ids.some((id) => id && !isMe(id) && !person(id))) return void meet().then(() => news(before, cleared, now, { cleared: ended, by: ender }, true));
  const tell = (did) => {
    if (!all[did].length) return '';
    const by = new Set(all[did].map(([, id]) => id));
    const names = all[did].map(([name]) => name);
    const what = names.length < 4 ? listed(names) : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
    const whose = by.size === 1 && all[did][0][1];
    if (did === 'back') return whose ? `${capital(nameOf(whose))} put ${what} back.` : `Back on the list: ${what}.`;
    return whose ? `${capital(nameOf(whose))} ${did} ${what}.` : did === 'took off' ? `Off the list now: ${what}.` : `${what}: ${did}.`;
  };
  const finished = ended > cleared && !isMe(ender) ? `${capital(nameOf(ender))} finished the shop.` : '';
  const words = [finished, tell('added'), tell('got'), tell('took off'), tell('back'), all.changed.length === 1 ? one : tell('changed')].filter(Boolean).join(' ');
  if (words) say(words, [], { quiet: true });
}

// ---- what a tap does ----

let mine = new Set(); // what the last tap here put on the list, moved or took off: it is shown so at once, wherever it is

/**
 * Makes changes, each to a thing there is (`{i, fields}`) or a new one (`{fields}`), and gives what takes them back:
 * called, that says whether all could be. One that somebody has changed again since stays. `still` leaves the rows in their seats.
 */
function act(all, { still = false } = {}) {
  const ids = all.map(({ i }) => i?.id ?? crypto.randomUUID());
  const seat = () => still || ids.forEach((id) => mine.add(id));
  seat();
  const made = quietly(() => store.change(author(), all.map(({ fields }, n) => ({ id: ids[n], fields }))));
  return () => {
    seat();
    quietly(() => store.back(author(), made));
    // Whether it is all as it was: not when somebody else has been there since.
    return all.every(({ i, fields }, n) => {
      const now = byId(made[n].id);
      if (!i) return now?.state === 'off';
      return Object.keys(fields).every((f) => (f === 'state' ? now.data.state === i.data.state : (now.data[f] ?? '') === (i.data[f] ?? '')));
    });
  };
}
/** Does what somebody here asked for. What that changes on this phone is no news. */
function quietly(fn) {
  const was = tapping;
  tapping = true;
  try {
    return fn();
  } finally {
    tapping = was;
  }
}
let tapping = false;
const tapShop = (op, after) => quietly(() => store.tapShop(author(), op, after));
/** The button that takes something back, and says so, or that somebody has been there since. */
const undo = (back, words) => ['Undo', () => say(back() ? words : 'Changed again since, so that stays as it is.')];

/** Puts what was typed or picked on the list, and says where. */
function add(all) {
  const now = Date.now();
  const plans = new Map();
  const said = [];
  for (const [n, thing] of all.entries()) {
    const key = R.keyOf(thing.name);
    const at = thing.shop ?? (only && only !== ANYWHERE ? only : undefined);
    const typed = plans.get(key);
    if (typed) {
      // Twice in one list.
      if (thing.qty) typed.fields.qty = R.more(typed.fields.qty ?? (typed.isNew ? '' : typed.i.data.qty), thing.qty);
      if (thing.note) typed.fields.note = R.both(typed.fields.note ?? (typed.isNew ? '' : typed.i.data.note), thing.note);
      said.push('');
      continue;
    }
    const i = byKey(key);
    const d = i?.data;
    const fields = {};
    if (i?.state === 'need') {
      const qty = R.more(d.qty, thing.qty);
      const note = R.both(d.note, thing.note);
      if (qty !== (d.qty ?? '')) fields.qty = qty;
      if (note !== (d.note ?? '')) fields.note = note;
      if (at && !d.shop) fields.shop = at;
      if (!d.by?.some(isMe)) fields.state = { ...R.whereOf(d), by: R.union(d.by, [author()]) };
      const from = asked(d);
      said.push(fields.qty ? `${d.name} is on the list already. Now ${fields.qty}.` : `${d.name} is on the list already${from ? `, from ${from.replace(/^You/, 'you')}` : ''}.`);
    } else {
      // In the order they were typed, though in one moment.
      fields.state = { state: 'need', added: now + n / 1000, by: [author()], times: (d?.times ?? 0) + 1 };
      if (!i) fields.name = thing.name;
      if (thing.qty || d?.qty) fields.qty = thing.qty ?? null;
      if (thing.note || (d?.forgot && d.note)) fields.note = thing.note ?? null;
      if (at) fields.shop = at;
    }
    plans.set(key, { i, key, fields, isNew: i?.state !== 'need' });
  }
  if (!plans.size) return;
  const changes = [...plans.values()].filter((p) => Object.keys(p.fields).length);
  const back = act(changes);
  const count = changes.filter((p) => p.isNew).length;
  const last = byKey([...plans.keys()].at(-1));
  const undoing = changes.some((p) => p.isNew || p.fields.qty || p.fields.note) && undo(back, 'Taken back.');
  if (all.length === 1) say(said[0] ?? `${last.data.name}: ${aisleName(last.aisle)}.`, [undoing]);
  else say(`${things(count)} added${said.length ? `, ${said.length} on the list already` : ''}.`, [undoing]);
  look(last.id);
}
const aisleName = (id) => aisles.find((a) => a.id === id)?.name ?? 'Everything else';

function tick(id) {
  const i = byId(id);
  if (!i || i.state === 'off') return;
  const where = R.whereOf(i.data);
  if (i.state === 'got') {
    act([{ i, fields: { state: { ...where, state: 'need' } } }], { still: true });
    say(`${i.data.name} is back on the list.`);
  } else {
    const back = act([{ i, fields: { state: { ...where, state: 'got' } } }], { still: true });
    awake();
    const left = onList().filter((x) => x.state === 'need').length;
    if (left) say(`Got ${i.data.name}.`, [undo(back, `${i.data.name} is back on the list.`)]);
    else say(''); // the line below the list offers to finish
  }
}

const offList = (i, forgot) => ({ i, fields: { state: { ...R.whereOf(i.data), state: 'off', forgot: forgot || undefined } } });
function takeOff(id) {
  const i = byId(id);
  if (!i || i.state === 'off') return;
  const d = i.data;
  // Never had before, and nobody else's: a slip, or a thing not wanted after all. It is not offered again.
  const slip = (d.times ?? 1) < 2 && i.state === 'need' && d.by?.length === 1 && isMe(d.by[0]);
  const back = act([offList(i, slip)]);
  say(`${d.name} is off the list.`, [undo(back, `${d.name} is back on the list.`)]);
}

/** Asks first when it takes more off the list than this person can be sure of: what somebody else got, or a shop half done. */
function askFinish() {
  const got = onList().filter((i) => i.state === 'got');
  const others = [...new Set(got.flatMap((i) => i.data.who ?? []).filter((id) => id && !isMe(id)))];
  const left = onList().filter((i) => i.state === 'need').length;
  if (!others.length && !left) return finish();
  open('Finish the shop?', [
    h('p', {}, `${capital(things(got.length))} in the trolley ${got.length === 1 ? 'goes' : 'go'} off the list${together() ? ' for everyone' : ''}${others.length ? `, what ${listed(others.map(nameOf))} got too` : ''}.${left ? ` ${capital(things(left))} still to get ${left === 1 ? 'stays' : 'stay'}.` : ''}`),
    h('div', { class: 'row' }, button('Not yet', shut, 'plain'), button('Finish shop', () => (shut(), finish()), 'wide')),
  ]);
}
function finish() {
  const got = onList().filter((i) => i.state === 'got');
  if (!got.length) return;
  if (only) {
    // One shop of several: what was got at the others stays in the trolley.
    const back = act(got.map((i) => offList(i)));
    return say(`${only === ANYWHERE ? 'Shop' : only} finished: ${things(got.length)} off the list.`, [undo(back, 'Back in the trolley.')]);
  }
  const all = () => got.forEach((i) => mine.add(i.id));
  all();
  const at = tapShop({ do: 'finish' }, Math.max(...got.map((i) => i.data.got)));
  asleep();
  const back = () => {
    all();
    tapShop({ do: 'unfinish', of: at });
    const { cleared, by } = R.lastOf(shop);
    const still = got.filter((i) => byId(i.id)?.state === 'off').length;
    say(!still ? 'Back in the trolley.' : cleared && !isMe(by) ? `${capital(nameOf(by))} finished the shop too, so it stays finished.` : `${capital(things(still))} stayed off the list: changed again since.`);
  };
  say(`Shop finished: ${things(got.length)} off the list.`, [['Undo', back]]);
}

/** Changes what is known of a thing, for everybody. Gives what takes it back, or null when nothing is different. */
function edit(i, fields) {
  const changed = Object.fromEntries(Object.entries(fields).filter(([k, v]) => (i.data[k] ?? '') !== (v ?? '')));
  if (!Object.keys(changed).length) return null;
  const { name, ...rest } = changed;
  const there = name && byKey(R.keyOf(name));
  if (!there || there.id === i.id) return act([{ i, fields: changed }]);
  // There is a thing of that name already. The two stay two, so that this can be taken back: that one is put on the list in
  // place of this one.
  if (i.state === 'off') return act([offList(i, true)]);
  const { forgot: _forgot, ...where } = R.whereOf(i.data);
  const has = (k) => rest[k] ?? i.data[k];
  const d = there.data;
  const to = { state: there.state === 'need' ? { ...R.whereOf(d), by: R.union(d.by, i.data.by) } : { ...where, state: 'need', times: (d.times ?? 0) + 1 } };
  if (has('qty')) to.qty = there.state === 'need' ? R.more(d.qty, has('qty')) : has('qty');
  if (has('note')) to.note = there.state === 'need' ? R.both(d.note, has('note')) : has('note');
  return act([offList(i, (i.data.times ?? 1) < 2), { i: there, fields: to }]);
}

/** The screen stays on from the first thing got until the shop is finished, or nobody has touched it for a while. */
let sleepAt = 0;
function awake() {
  handroll.wakeLock.request();
  clearTimeout(sleepAt);
  sleepAt = setTimeout(asleep, 15 * MINUTE);
}
function asleep() {
  clearTimeout(sleepAt);
  sleepAt = 0;
  handroll.wakeLock.release();
}

// ---- the line above the add bar ----

let saidFor = 0;
let saying = null; // `{words, quiet, from, till}`
const next = []; // what somebody else did, waiting to be said
/**
 * Says what just happened, with what takes it back. `quiet` is what somebody else did: it waits its turn, and until it can
 * be read: until an open sheet is closed and the app is in view. With nothing to say, the line offers to finish the shop.
 */
function say(words, actions = [], { quiet = false } = {}) {
  const now = Date.now();
  if (quiet && (saying || !readable())) return void next.push(words);
  if (saying?.quiet && now - saying.from < 4000) next.unshift(saying.words); // too short a while to have been read
  clearTimeout(saidFor);
  saying = words ? { words, quiet, from: now } : null;
  text($('said-text'), words);
  $('said-do').told = null;
  $('said-do').replaceChildren(...actions.filter(Boolean).map(([word, fn]) => button(word, fn)));
  $('said').classList.toggle('has', !!words);
  if (words) saidFor = setTimeout(sayNext, quiet ? 8000 : actions.some(Boolean) ? 7000 : 4000);
  else if (next.length && readable()) sayNext();
  else idle();
}
const readable = () => !sheet.open && document.visibilityState === 'visible';
function sayNext() {
  saying = null;
  if (!readable()) say('');
  else say(next.splice(0).join(' '), [], { quiet: true });
}
function idle() {
  if ($('said').classList.contains('has')) return;
  const got = onList().filter((i) => i.state === 'got').length;
  const need = onList().filter((i) => i.state === 'need').length;
  const others = who.people.filter((p) => !p.left && !isMe(p.id ?? 'owner')).map((p) => nameOf(p.id ?? 'owner'));
  const words = got ? (need ? `${got} in the trolley` : 'That is everything.') : need ? (others.length ? `Shared with ${listed(others)}` : 'Tap a thing once you have it') : '';
  if ($('said-text').textContent !== words) {
    // Not news: read out only when somebody goes to it.
    $('said-text').setAttribute('role', 'none');
    text($('said-text'), words);
    $('said-text').setAttribute('role', 'status');
  }
  // Only once everything is got: a tick's Undo was here, and a late tap on that must not finish a shop half done.
  const all = got > 0 && !need;
  put($('said-do'), [all], () => [all && button('Finish shop', askFinish)]);
}

// ---- the shelves ----
//
// The list never moves under a thumb. Each row has a seat: the aisle it is shown in, or the trolley at the end. A thing
// that is ticked, moved or taken off by somebody keeps its seat while it can be seen, and what somebody adds waits while
// the list is being used and it would push what is seen. All of it is put right where nobody looks: out of sight, with
// what is in sight held still, or once the list has been left alone.

const TROLLEY = 'trolley';
const QUIET = 8000;
const seats = new Map(); // id: where its row is
const rows = new Map(); // id: `{li}`
const shelves = new Map(); // aisle: its section
let touched = -Infinity; // when a finger, a wheel or a key was last on the list
let pressing = false;
let shifted = -Infinity; // when what is in sight last moved by itself
let later = 0;

const list = $('list');
const inSight = (el, view) => {
  if (!el?.isConnected) return false;
  const r = el.getBoundingClientRect();
  return r.height > 0 && r.bottom > view.top && r.top < view.bottom;
};
/** Whether a row added to a shelf now would be seen, and so would move what is under it. */
function opens(place, view) {
  const order = [...aisles.map((a) => a.id), TROLLEY];
  const own = shelves.get(place);
  if (own?.isConnected) {
    const { bottom } = own.getBoundingClientRect();
    return bottom > view.top && bottom < view.bottom;
  }
  const after = order.slice(order.indexOf(place) + 1).find((id) => shelves.get(id)?.isConnected);
  const y = after ? shelves.get(after).getBoundingClientRect().top : $('aisles').getBoundingClientRect().bottom;
  return y > view.top && y < view.bottom;
}

function seat(settle) {
  const view = list.getBoundingClientRect();
  const quiet = settle || (!pressing && performance.now() - touched > QUIET);
  const wanted = new Map(onList().map((i) => [i.id, i.state === 'got' ? TROLLEY : i.aisle]));
  let waits = false;
  let moves = false;
  for (const [id, want] of wanted) {
    const has = seats.get(id);
    if (has === want) continue;
    const own = settle || mine.has(id);
    const seen = inSight(rows.get(id)?.li, view);
    if (has === undefined) {
      if (own || quiet || !opens(want, view)) seats.set(id, want);
      else waits = true;
    } else if (own || (!seen && (quiet || !opens(want, view)))) seats.set(id, want);
    // One that was got or put back stays for as long as it is seen; one that lives in another aisle now, while the list is used.
    else if (want !== TROLLEY && has !== TROLLEY) {
      if (quiet) seats.set(id, want);
      else waits = true;
    }
    if (!own && seats.get(id) !== has) moves = true;
  }
  for (const id of seats.keys()) {
    if (wanted.has(id)) continue;
    if (!quiet && !mine.has(id) && inSight(rows.get(id)?.li, view)) waits = true;
    else {
      seats.delete(id);
      if (!mine.has(id)) moves = true;
    }
  }
  clearTimeout(later);
  if (waits) later = setTimeout(() => render(), Math.max(250, touched + QUIET + 50 - performance.now()));
  return { view, moves: moves && !settle };
}

function rowOf(id) {
  let row = rows.get(id);
  if (!row) {
    const li = h(
      'li',
      { 'data-id': id },
      h('button', { type: 'button', class: 'tick', role: 'checkbox', onclick: () => press(id) }, h('span', { class: 'box' }, icon('tick')), h('span', { 'data-private': true }), h('span', { class: 'qty', 'data-private': true })),
      h('button', { type: 'button', class: 'more', onclick: () => openThing(id) }, icon('dots')),
    );
    rows.set(id, (row = { li }));
  }
  const item = onList().find((i) => i.id === id);
  const { li } = row;
  const [box, more] = li.children;
  li.classList.toggle('gone', !item);
  box.disabled = more.disabled = !item;
  if (item) {
    const d = item.data;
    const got = item.state === 'got';
    li.classList.toggle('got', got);
    box.setAttribute('aria-checked', got);
    const by = got ? (d.who?.some((x) => !isMe(x)) ? `${capital(listed(d.who.map(nameOf)))} got it` : '') : asked(d);
    const sub = [d.note, by, (!only || only === ANYWHERE) && d.shop].filter(Boolean).join(' · ');
    put(box.children[1], [d.name, sub], () => [h('span', { class: 'name' }, d.name), sub && h('span', { class: 'sub' }, sub)]);
    text(box.children[2], d.qty ?? '');
    more.setAttribute('aria-label', `Change ${d.name}`);
  }
  return li;
}
/** Puts `wanted` into an element in that order, moving only what is out of place. */
function arrange(el, wanted) {
  const keep = new Set(wanted);
  [...el.children].filter((child) => !keep.has(child)).forEach((child) => child.remove());
  wanted.forEach((child, n) => el.children[n] !== child && el.insertBefore(child, el.children[n] ?? null));
}

function drawShelves(settle) {
  const { view, moves } = seat(settle);
  mine = new Set();
  // What is in sight is held where it is: the first row that stays in its seat.
  const held = [...rows]
    .filter(([id, { li }]) => seats.has(id) && inSight(li, view) && li.closest('.aisle')?.dataset.id === seats.get(id))
    .map(([, { li }]) => [li, li.getBoundingClientRect().top])
    .filter(([, top]) => top >= view.top - 1)
    .sort((a, b) => a[1] - b[1]);
  const spot = new Map(held);
  const filled = new Map();
  const at = new Map(items.map((i, n) => [i.id, n]));
  for (const id of [...seats.keys()].sort((a, b) => (at.get(a) ?? -1) - (at.get(b) ?? -1))) {
    const place = seats.get(id);
    filled.set(place, [...(filled.get(place) ?? []), id]);
  }
  // The trolley is in the order things went in.
  filled.get(TROLLEY)?.sort((a, b) => (byId(a)?.data.got ?? 0) - (byId(b)?.data.got ?? 0));
  const all = [...aisles, { id: TROLLEY, name: 'In the trolley', tone: 'white' }].filter((a) => filled.has(a.id));
  arrange(
    $('aisles'),
    all.map((a) => {
      let section = shelves.get(a.id);
      if (!section) {
        section = h('section', { class: `aisle ${a.id === TROLLEY ? TROLLEY : ''}`, 'data-id': a.id }, h('h2', {}, h('span', {}), h('span', { 'aria-hidden': 'true' })), h('ul', {}), a.id === TROLLEY && button('Finish shop', askFinish, 'wide quiet'));
        shelves.set(a.id, section);
      }
      section.dataset.tone = a.tone;
      const ids = filled.get(a.id);
      const [name, count] = section.firstChild.children;
      text(name, a.name);
      text(count, String(a.id === TROLLEY ? ids.length : ids.filter((k) => byId(k)?.state === 'need').length || ''));
      arrange(section.children[1], ids.map(rowOf));
      return section;
    }),
  );
  for (const id of rows.keys()) if (!seats.has(id)) rows.delete(id);
  const anchor = settle ? null : held.find(([li]) => li.isConnected)?.[0];
  if (anchor) {
    const by = anchor.getBoundingClientRect().top - spot.get(anchor);
    if (by) {
      room(list.scrollTop + by);
      list.scrollTop += by;
    } else room(list.scrollTop);
    if (moves && held.some(([li, top]) => li.isConnected && Math.abs(li.getBoundingClientRect().top - top) > 1)) shifted = performance.now();
  } else room(0);
}
/** Leaves room below the list for it to stay scrolled where it is, when it has become shorter. */
function room(top) {
  const full = list.scrollHeight - $('room').offsetHeight;
  $('room').style.height = `${Math.max(0, Math.ceil(top + list.clientHeight - full))}px`;
}

let down = 0; // when the finger that taps came down
function press(id) {
  // What somebody else did moved the list just before the finger landed: it may be on another row than was meant.
  if (down - shifted < 400 && down >= shifted) return;
  const row = rows.get(id);
  if (!row || performance.now() - (row.at ?? -Infinity) < 400) return; // a double tap is one
  row.at = performance.now();
  tick(id);
}
/** Brings a row into sight and marks it for a moment. */
function look(id) {
  const li = rows.get(id)?.li;
  if (!li?.isConnected) return;
  const view = list.getBoundingClientRect();
  const r = li.getBoundingClientRect();
  if (r.top < view.top + 44) list.scrollTop += r.top - view.top - 44;
  else if (r.bottom > view.bottom - 8) list.scrollTop += r.bottom - view.bottom + 8;
  for (const { li: other } of rows.values()) other.classList.remove('look');
  void li.offsetWidth; // so that the mark starts again
  li.classList.add('look');
}

for (const type of ['pointerdown', 'wheel', 'keydown'])
  list.addEventListener(
    type,
    () => {
      touched = down = performance.now();
      pressing = type === 'pointerdown';
      if (sleepAt) awake();
    },
    { passive: true },
  );
for (const type of ['pointerup', 'pointercancel'])
  addEventListener(type, () => {
    if (pressing) touched = performance.now();
    pressing = false;
  });
let still = 0;
list.addEventListener(
  'scroll',
  () => {
    clearTimeout(still);
    // Only once it has stopped: setting where a list is scrolled to ends the glide of an iPhone.
    still = setTimeout(() => !pressing && render(), 180);
  },
  { passive: true },
);

// ---- the top ----

const PER_ROW = 5;
const inCart = new Set();
/** The trolley drawn: a block for each thing got, in the colour of its aisle. */
function drawCart() {
  const got = items
    .filter((i) => i.state === 'got')
    .sort((a, b) => a.data.got - b.data.got)
    .slice(-20);
  put($('load'), got.map((i) => [i.id, i.aisle]), () =>
    got.map((i, n) => {
      const line = Math.floor(n / PER_ROW);
      const block = document.createElementNS(NS, 'rect');
      // The basket is narrower at the bottom, by 13 in its height of 44 on each side.
      const left = 42 - line * 3.2 + 2.5;
      const wide = (69 + line * 6.4 - 5) / PER_ROW;
      for (const [k, v] of Object.entries({ x: left + (n % PER_ROW) * wide, y: 64 - 3 - (line + 1) * 9.6, width: wide - 1.5, height: 8.4, rx: 1.5, 'data-tone': aisles.find((a) => a.id === i.aisle)?.tone ?? 'ink' }))
        block.setAttribute(k, v);
      if (!inCart.has(i.id)) block.setAttribute('class', 'new');
      return block;
    }),
  );
  inCart.clear();
  for (const i of got) inCart.add(i.id);
}

/** What this household has most often, made up to `count` with what most have. */
function often(count) {
  const own = R.usuals(items).map((i) => ({ name: i.data.name, key: i.key, aisle: i.aisle }));
  const more = STARTERS.map((name) => ({ name, key: R.keyOf(name), aisle: R.placeOf({ name }, aisles) })).filter((s) => !byKey(s.key) || byKey(s.key).data.forgot);
  return [...own, ...more].slice(0, count);
}
const STARTERS = ['Milk', 'Bread', 'Eggs', 'Bananas', 'Butter', 'Cheese', 'Chicken', 'Pasta', 'Tomatoes', 'Coffee', 'Toilet paper', 'Washing up liquid'];
function drawEmpty() {
  const none = !onList().length && ![...seats.keys()].length;
  $('empty').hidden = !none || !(loaded || store.known);
  if ($('empty').hidden) return;
  const last = R.lastShop(items, shop);
  const before = R.usuals(items).length > 0;
  const chips = often(12);
  put($('empty'), [only, last.length, chips], () => [
    h('h2', {}, only ? (only === ANYWHERE ? 'Nothing for any other shop.' : `Nothing to get at ${only}.`) : 'What do you need?'),
    h('p', {}, before ? 'Type it below, or tap what you often have.' : 'Type it below, one thing after another. Each finds its own aisle.'),
    h('div', { class: 'chips' }, chips.map((c) => button(c.name, () => add([c]), 'chip', { 'data-tone': toneOf(c.aisle), 'data-private': before }))),
    last.length > 0 && button(`Put back the last shop: ${things(last.length)}`, () => again(last), 'wide'),
    button('Paste a list you have', () => openPaste(), `wide ${last.length ? 'quiet' : ''}`),
  ]);
}
const toneOf = (id) => aisles.find((a) => a.id === id)?.tone ?? 'ink';
const again = (all) => add(all.map((i) => ({ name: i.data.name, qty: i.data.qty, shop: i.data.shop })));

function drawShops() {
  const all = shopsOf();
  if (only && !(all.length && [ANYWHERE, ...all].includes(only))) only = '';
  $('shops').hidden = !all.length;
  const need = (s) => items.filter((i) => i.state === 'need' && shown(i, s)).length;
  put($('shops'), [only, all.map((s) => [s, need(s)]), need(''), need(ANYWHERE)], () =>
    ['', ...all, ANYWHERE].map((s) =>
      button(
        `${s === ANYWHERE ? 'Any other' : s || 'Every shop'} ${need(s) || ''}`.trim(),
        () => {
          only = s;
          list.scrollTop = 0;
          render({ settle: true });
        },
        '',
        { 'aria-pressed': only === s },
      ),
    ),
  );
}
/** The shops anything is bought at, most things first. */
const shopsOf = () => {
  const count = new Map();
  for (const { data } of items) if (data.shop) count.set(data.shop, (count.get(data.shop) ?? 0) + 1);
  return [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || (a < b ? -1 : 1));
};

let since = 0; // when the oldest change still here was made
let slow = 0;
let started = false; // whether there has been a list to tell what is new from
function render({ settle = false } = {}) {
  const before = items;
  const { cleared } = R.lastOf(shop);
  items = store.items();
  shop = store.shop();
  aisles = store.aisles();
  if (started && !tapping) news(before, cleared);
  started ||= loaded || store.known;
  drawShops();
  const need = onList().filter((i) => i.state === 'need').length;
  const got = onList().length - need;
  text($('count'), need ? `${need} to get` : got ? 'All got' : '');
  const waits = store.waiting();
  const off = !live || !navigator.onLine;
  // With a signal a change is gone in a moment, and nobody needs to hear of it. One that is not is told of.
  clearTimeout(slow);
  if (!waits) since = 0;
  else since ||= Date.now();
  const long = since > 0 && Date.now() - since > 3000;
  if (waits && !long) slow = setTimeout(() => render(), 3050);
  document.body.classList.toggle('none', !need && !got);
  text($('sync'), [off && 'No signal', waits > 0 && (off || long) && `${plural(waits, 'change waits', 'changes wait')} to be sent`].filter(Boolean).join('. '));
  drawCart();
  drawShelves(settle);
  drawEmpty();
  idle();
  refreshSheet?.();
}

// ---- adding ----

const what = $('what');
const DRAFT = 'trolley.draft';
function drawHints() {
  const typing = document.activeElement === what;
  if (document.body.classList.contains('typing') !== typing) {
    // The top grows back once the typing is over: what is in sight stays under the finger that ended it.
    const was = list.getBoundingClientRect().top;
    document.body.classList.toggle('typing', typing);
    const by = list.getBoundingClientRect().top - was;
    if (by > 0) {
      room(list.scrollTop + by);
      list.scrollTop += by;
    }
  }
  const typed = what.value.trim();
  $('put').hidden = !typed;
  $('menu').hidden = !!typed;
  $('hints').hidden = !typing;
  if (!typing) return;
  const all = typed ? R.suggest(typed, items, 8) : often(8);
  put($('hints'), [typed, all, aisles], () =>
    all.map((s) => button(`${s.on ? '✓ ' : ''}${s.qty ? `${s.qty} ` : ''}${s.name}`, () => (add([s]), clear()), 'chip', { 'data-tone': toneOf(s.own || !typed ? s.aisle : R.placeOf(s, aisles)), 'aria-label': `Add ${s.name}` })),
  );
}
function clear() {
  what.value = '';
  local.set(DRAFT, '');
  drawHints();
}
// A suggestion is picked without the keyboard going away, so the next thing can be typed at once.
$('hints').addEventListener('pointerdown', (e) => e.preventDefault());
$('put').addEventListener('pointerdown', (e) => document.activeElement === what && e.preventDefault());
what.addEventListener('input', () => {
  local.set(DRAFT, what.value);
  drawHints();
});
what.addEventListener('focus', drawHints);
what.addEventListener('blur', () => setTimeout(drawHints, 50));
what.addEventListener('paste', (e) => {
  const pasted = e.clipboardData?.getData('text') ?? '';
  if (!/\n/.test(pasted.trim())) return; // one line is typed text
  e.preventDefault();
  add(R.parseAll(pasted));
});
$('add').onsubmit = (e) => {
  e.preventDefault();
  const all = R.parseAll(what.value);
  if (!all.length) return what.focus();
  add(all);
  clear();
};

// ---- sheets ----

let refreshSheet = null; // draws the open sheet again when the list changes
let closing = null; // what the open sheet saves when it closes
/** A sheet that opens or closes puts other buttons under the same thumb: the second tap of two lands on nothing. */
let swapped = -Infinity;
addEventListener(
  'click',
  (e) => {
    // `detail` is 0 for a key and for what a screen reader presses: neither lands on what it did not mean.
    if (!e.detail || performance.now() - swapped > 300) return;
    e.stopPropagation();
    e.preventDefault();
  },
  true,
);
function open(title, children, { refresh = null, close = null } = {}) {
  closing?.();
  refreshSheet = refresh;
  closing = close;
  sheet.replaceChildren(
    h('div', { class: 'sheet' }, h('div', { class: 'top' }, h('h2', { id: 'sheet-title', tabindex: '-1', 'data-private': true }, title), button(icon('close'), shut, 'x', { 'aria-label': 'Close' })), children),
  );
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  $('sheet-title').focus({ preventScroll: true });
  swapped = performance.now();
}
function shut() {
  if (!sheet.open) return;
  sheet.close();
  swapped = performance.now();
}
sheet.addEventListener('close', () => {
  const save = closing;
  closing = refreshSheet = null;
  save?.();
  sheet.replaceChildren();
  if (!saying && next.length) sayNext();
});
sheet.addEventListener('click', (e) => e.target === sheet && shut());

/** One thing: how many, a note, and where it lives. What is typed is saved however the sheet is closed. */
function openThing(id) {
  const i = byId(id);
  if (!i) return;
  const d = i.data;
  const on = i.state !== 'off';
  const field = (label, value, more) => h('input', { type: 'text', 'aria-label': label, value: value ?? '', autocomplete: 'off', ...more });
  const name = field('Name', d.name, { maxlength: 200 });
  const qty = field('How many', d.qty, { maxlength: 40, placeholder: '1' });
  const note = field('Note', d.note, { maxlength: 200, placeholder: 'Which one: lactose-free, the blue one' });
  const store_ = field('Another shop', '', { maxlength: 40, placeholder: 'Another shop' });
  let forgotten = false;
  /** The thing as it is now, renamed or not; and once this sheet gave it the name of another, that one. */
  const now = () => {
    const here = byId(id);
    return here?.data.forgot && !d.forgot ? (byKey(R.keyOf(name.value)) ?? here) : here;
  };
  let where = d.shop ?? '';
  const step = (by) => {
    const [, number, rest] = qty.value.trim().match(/^(\d+)(.*)$/) ?? [null, qty.value.trim() ? null : '1', ''];
    if (number === null) return;
    const n = Number(number) + by * (Number(number) + Math.min(by, 0) >= 100 ? 50 : 1);
    qty.value = n > 1 || rest ? `${Math.max(1, n)}${rest}` : '';
  };
  const save = () => {
    if (forgotten) return;
    const fields = {};
    // Only what was changed here, so what somebody else changed meanwhile stands.
    const was = (k, el) => el.value.trim() !== (d[k] ?? '') && (fields[k] = el.value.trim() || null);
    was('qty', qty);
    was('note', note);
    if (name.value.trim() && name.value.trim() !== d.name) fields.name = R.titled(name.value);
    const picked = store_.value.trim() || where;
    if (picked !== (d.shop ?? '')) fields.shop = picked || null;
    if (!Object.keys(fields).length) return;
    const here = byId(id);
    if (!here) return say(`${d.name} was deleted, so your change to it was not made.`);
    const back = edit(here, fields);
    if (back) say(`${fields.name ?? here.data.name} changed.`, [undo(back, 'Changed back.')]);
  };
  const move = (a) => {
    shut();
    const here = now();
    if (!here || here.aisle === a.id) return;
    const back = edit(here, { aisle: a.id });
    say(`${here.data.name} lives in ${a.name} now${together() ? ', for everyone' : ''}.`, [undo(back, 'Moved back.')]);
    if (on) look(here.id);
  };
  const shops = shopsOf();
  const chips = h('div', { class: 'chips' });
  const drawChips = () =>
    chips.replaceChildren(
      ...['', ...shops].map((s) =>
        button(s || 'Any shop', () => ((where = s), (store_.value = ''), drawChips()), 'chip', { 'aria-pressed': where === s && !store_.value.trim() }),
      ),
    );
  drawChips();
  store_.oninput = drawChips;
  const times = d.times ?? 1;
  const by = d.by?.length ? `Added by ${listed(d.by.map(nameOf))}, ${dated(d.added)}. ` : d.added ? `Added ${dated(d.added)}. ` : '';
  open(
    d.name,
    [
      h('div', {}, h('h3', {}, 'Name'), name),
      h('div', {}, h('h3', {}, 'How many'), h('div', { class: 'steps' }, button('−', () => step(-1), '', { 'aria-label': 'One less' }), qty, button('+', () => step(1), '', { 'aria-label': 'One more' }))),
      h('div', {}, h('h3', {}, 'Note'), note),
      h('div', {}, h('h3', {}, together() ? 'Where it lives, for everyone' : 'Where it lives'), h('div', { class: 'places' }, aisles.map((a) => button([h('span', {}, a.name), a.id === i.aisle && icon('tick')], () => move(a), '', { 'data-tone': a.tone, 'aria-pressed': a.id === i.aisle })))),
      h('div', {}, h('h3', {}, 'Only at one shop'), shops.length > 0 && chips, h('div', { class: 'gap' }, store_)),
      h('p', {}, `${by}On the list ${plural(times, 'time', 'times')} so far.`),
      h(
        'div',
        { class: 'row bar' },
        on ? button('Take off the list', () => (shut(), takeOff(now()?.id)), 'bad') : button('Forget it', () => ((forgotten = true), shut(), forget(id)), 'bad'),
        on ? button('Done', shut, 'wide') : button('Put on the list', () => (shut(), add([{ name: now()?.data.name ?? d.name }])), 'wide'),
      ),
    ],
    { close: save },
  );
}
function forget(id) {
  const i = byId(id);
  if (!i) return;
  const back = act([offList(i, true)]);
  say(`${i.data.name} is forgotten.`, [undo(back, `${i.data.name} is back in the usuals.`)]);
}

/** What this household often has: each a tap to put on the list or take off it again. */
function openUsuals() {
  const last = R.lastShop(items, shop);
  const often = R.usuals(items).slice(0, 80);
  const order = often.map((i) => i.id);
  const box = h('ul', { class: 'had' });
  const top = h('div', {});
  const draw = () => {
    const left = last.filter((i) => byId(i.id)?.state === 'off');
    put(top, [left.length], () => [left.length > 0 && button(`Put back the last shop: ${things(left.length)}`, () => again(left), 'wide')]);
    top.hidden = !left.length;
    put(box, order.map((k) => [k, byId(k)?.state, byId(k)?.data.name, byId(k)?.aisle]), () =>
      order.filter(byId).map((k) => {
        const i = byId(k);
        const on = i.state !== 'off';
        return h(
          'li',
          { 'data-tone': on ? undefined : toneOf(i.aisle), class: on ? 'on' : '' },
          button([icon(on ? 'tick' : 'plus'), h('span', {}, i.data.name, i.data.note && h('small', {}, i.data.note))], () => (on ? takeOff(k) : add([{ name: i.data.name, shop: i.data.shop }])), 'take', { 'aria-pressed': on, 'data-private': true }),
          button(icon('dots'), () => openThing(k), 'more', { 'aria-label': `Change ${i.data.name}` }),
        );
      }),
    );
  };
  draw();
  open(
    'The usuals',
    order.length ? [top, h('p', {}, 'What you have most often comes first. Tap what you need.'), box] : [h('p', {}, 'Things you have had before wait here once they are off the list, so next week’s shop is a few taps.'), button('Paste a list you have', () => openPaste(), 'wide')],
    { refresh: draw },
  );
}

function openPaste(given = '') {
  const area = h('textarea', { 'aria-label': 'Your list', placeholder: 'Milk\n6 eggs\nBread, sliced' });
  area.value = given;
  const err = h('p', { class: 'err', role: 'alert' });
  open('Paste a list', [
    h('p', {}, 'From a message, a note or another app: one thing on each line.'),
    area,
    err,
    button(
      'Add these things',
      () => {
        const all = R.parseAll(area.value);
        if (!all.length) {
          err.textContent = 'Paste or type at least one thing.';
          area.focus();
          return;
        }
        shut();
        add(all);
      },
      'wide',
    ),
  ]);
  if (!given) area.focus();
}

async function send() {
  const words = R.asText(onList(), aisles);
  if (navigator.canShare?.({ text: words })) return navigator.share({ text: words }).catch(() => {});
  try {
    await navigator.clipboard.writeText(words);
    say('The list is copied. Paste it into a message.');
  } catch {
    say('This browser did not let the list be copied.');
  }
}

function openMenu() {
  const pasting = button('Paste a list', () => openPaste(), 'plain');
  const finishing = button('', askFinish, 'plain');
  const sending = button('', () => (shut(), send()), 'plain');
  const draw = () => {
    const need = onList().filter((i) => i.state === 'need').length;
    const got = onList().length - need;
    const held = document.activeElement;
    finishing.hidden = !got;
    sending.hidden = !need;
    text(finishing, `Finish shop: ${things(got)} got`);
    text(sending, `Send the list: ${things(need)}`);
    // A button that goes gives the focus to the one beside it, or the keyboard would begin again at the top.
    if ((held === finishing || held === sending) && held.hidden) [finishing, sending, pasting].find((el) => !el.hidden).focus();
  };
  draw();
  const others = who.people.filter((p) => !p.left);
  open('Trolley', [
    button('Change the aisles', openAisles, 'plain'),
    pasting,
    finishing,
    sending,
    h(
      'div',
      {},
      h('h3', {}, 'Who is on this list'),
      h('p', { 'data-private': true }, others.length > 1 ? `${capital(listed([...others].sort((a) => (isMe(a.id ?? 'owner') ? -1 : 0)).map((p) => nameOf(p.id ?? 'owner'))))}. Everyone sees the same list, and a tick shows on the other phones within about 15 seconds.` : 'Only you so far. To let somebody in, open Trolley’s page in Handroll and choose People. Then it is one list on both phones.'),
    ),
    h('p', {}, 'The screen stays on from the first thing you tick until you finish the shop.'),
  ], { refresh: draw });
}

/** The aisles in the order this shop is walked: dragged by the grip, or moved with the arrows. */
function openAisles() {
  const box = h('ul', { class: 'order' });
  let renaming = '';
  let dragging = false;
  const move = (id, before) => tapShop({ do: 'aisle-move', id, before });
  const draw = () => {
    if (dragging) return;
    const held = document.activeElement?.dataset?.do;
    const typed = box.querySelector('input')?.value;
    put(box, [aisles, renaming], () =>
      aisles.map((a, n) => {
        const li = h(
          'li',
          { 'data-tone': a.tone, 'data-id': a.id },
          h('button', { type: 'button', class: 'grip', tabindex: '-1', 'aria-hidden': 'true', onpointerdown: (e) => !renaming && drag(e, li, a.id) }, icon('grip')),
          button(a.name, () => ((renaming = renaming === a.id ? '' : a.id), draw(), box.querySelector('input')?.focus()), 'name', { 'aria-expanded': renaming === a.id, 'data-do': `name ${a.id}` }),
          button(icon('up'), () => move(a.id, aisles[n - 1].id), '', { 'aria-label': `Move ${a.name} up`, disabled: n === 0, 'data-do': `up ${a.id}` }),
          button(icon('down'), () => move(a.id, aisles[n + 2]?.id ?? null), '', { 'aria-label': `Move ${a.name} down`, disabled: n === aisles.length - 1, 'data-do': `down ${a.id}` }),
        );
        if (renaming === a.id) {
          const input = h('input', { type: 'text', 'aria-label': 'Name of the aisle', value: typed ?? a.name, maxlength: 40 });
          const keep = () => {
            renaming = '';
            if (input.value.trim()) tapShop({ do: 'aisle-name', id: a.id, name: input.value.trim() });
            draw();
          };
          input.addEventListener('keydown', (e) => e.key === 'Enter' && keep());
          li.append(h('div', { class: 'form' }, input, h('div', { class: 'row' }, a.id !== 'other' && button('Delete aisle', () => drop(a), 'out'), button('Save name', keep))));
        }
        return li;
      }),
    );
    if (held) box.querySelector(`[data-do="${held}"]:not(:disabled)`)?.focus({ preventScroll: true });
  };
  const drop = (a) => {
    const before = aisles[aisles.findIndex((x) => x.id === a.id) + 1]?.id;
    renaming = '';
    tapShop({ do: 'aisle-drop', id: a.id });
    const undo = () => {
      tapShop({ do: 'aisle-add', id: a.id, name: a.name, tone: a.tone, before });
      tell(`${a.name} is back.`);
    };
    tell(`${a.name} is deleted.`, button('Undo', undo));
  };
  const tell = (words, ...more) => note.replaceChildren(h('span', {}, words), ...more);
  /** The aisle follows the finger and the others make way. It stays in its place in the page until it is let go, since a finger loses hold of what is moved there. */
  const drag = (e, li, id) => {
    e.preventDefault();
    dragging = true;
    li.classList.add('held');
    const grip = e.currentTarget;
    grip.setPointerCapture(e.pointerId);
    const all = [...box.children];
    const from = all.indexOf(li);
    const middles = all.map((c) => c.offsetTop + c.offsetHeight / 2);
    const step = li.offsetHeight + 6;
    const start = e.clientY + sheet.scrollTop;
    let y = e.clientY;
    let to = from;
    const place = () => {
      const by = y + sheet.scrollTop - start;
      const at = middles[from] + by;
      to = middles.filter((m, n) => n !== from && (n < from ? m < at - step / 2 + 6 : m < at + step / 2 - 6)).length;
      li.style.translate = `0 ${by}px`;
      all.forEach((c, n) => c !== li && (c.style.translate = n > from && n <= to ? `0 ${-step}px` : n < from && n >= to ? `0 ${step}px` : ''));
    };
    // Near an edge the sheet goes on by itself, so an aisle can be taken from the top to the bottom.
    const roll = setInterval(() => {
      const r = sheet.getBoundingClientRect();
      const by = y > r.bottom - 70 ? 9 : y < r.top + 70 ? -9 : 0;
      if (by) sheet.scrollTop += by;
      place();
    }, 16);
    grip.onpointermove = (m) => ((y = m.clientY), place());
    grip.onpointerup = grip.onpointercancel = (end) => {
      clearInterval(roll);
      grip.onpointermove = grip.onpointerup = grip.onpointercancel = null;
      dragging = false;
      box.told = null;
      const rest = all.filter((c) => c !== li);
      if (end.type === 'pointerup' && to !== from) move(id, rest[to]?.dataset.id ?? null);
      draw();
    };
  };
  const fresh = h('input', { type: 'text', 'aria-label': 'A new aisle', placeholder: 'Name a new aisle', maxlength: 40, enterkeyhint: 'done' });
  const note = h('div', { role: 'status', class: 'note' });
  const make = () => {
    const name = fresh.value.trim();
    if (!name) return fresh.focus();
    const there = aisles.find((a) => R.keyOf(a.name) === R.keyOf(name));
    if (there) return tell(`${there.name} is there already.`);
    // One of the app's own that was deleted is that one again, so what belongs there finds it.
    const known = AISLES.find((a) => R.keyOf(a.name) === R.keyOf(name) && !aisles.some((x) => x.id === a.id));
    const used = aisles.map((a) => a.tone);
    const tones = ['aqua', 'lime', 'magenta', 'lilac', 'orange', 'cobalt', 'green', 'violet', 'sky', 'red', 'pink'];
    const tone = tones.sort((a, b) => used.filter((t) => t === a).length - used.filter((t) => t === b).length)[0];
    tapShop({ do: 'aisle-add', id: known?.id ?? crypto.randomUUID().slice(0, 8), name, tone: known?.tone ?? tone });
    fresh.value = '';
    tell(`${name} is at the top. Drag it to its place.`);
  };
  fresh.addEventListener('keydown', (e) => e.key === 'Enter' && make());
  draw();
  open('Aisles', [h('p', {}, 'Put them in the order you walk your shop. It changes for everyone on the list. Tap a name to change it.'), h('div', { class: 'row' }, fresh, button('Add aisle', make, 'plain')), note, box], { refresh: draw });
}

$('menu').onclick = openMenu;
$('again-open').onclick = openUsuals;
$('again').onclick = () => load();

// ---- the keyboard, and what comes from outside ----

/** An iPhone lays the page out behind its keyboard, so the page is made as high as what can be seen. Not while zoomed in. */
function fit() {
  const v = window.visualViewport;
  if (!v || v.scale > 1.01) return;
  const root = document.documentElement.style;
  root.setProperty('--height', `${v.height}px`);
  root.setProperty('--top', `${v.offsetTop}px`);
}
window.visualViewport?.addEventListener('resize', fit);
window.visualViewport?.addEventListener('scroll', fit);
fit();

const meet = async () => {
  const { me: ask } = handroll;
  const me = await ask().catch(() => null);
  if (!me) return;
  who = { me: me.me, people: me.people };
  local.set('trolley.who', who);
  signed = true;
  store.signed(author());
  render();
};
handroll.on('change', () => {
  load();
  meet();
});
handroll.on('auth-required', () => ($('auth').hidden = false));
handroll.on('shared', ({ title, text: shared }) => openPaste(shared || title));
addEventListener('offline', () => render());
addEventListener('online', () => load());
// The phone's queue sends no more than the server takes in a minute, and then waits for an occasion. This is one: the
// client looks again when the browser says that the network is back. So is a list that Handroll did not answer for, or "No signal"
// would stay when a weak signal is strong again, which the browser says nothing of.
setInterval(() => signed || meet(), 5000);
setInterval(() => (store.waiting() > 0 || !live) && navigator.onLine && document.visibilityState === 'visible' && dispatchEvent(new Event('online')), 20_000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  render({ settle: true });
  if (!saying && next.length) sayNext();
  shifted = performance.now();
});

what.value = local.get(DRAFT, '');
render({ settle: true });
drawHints();
await meet();
await load();
render({ settle: false });

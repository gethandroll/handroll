// The finished hands, kept as records, and what they say about how you do over time.
import { handroll } from '/_handroll/client.js';
import { DOORS } from './doors.js';
import { svg } from './faces.js';
import { lastPerson } from './keep.js';

const { me: whoIsHere, records } = handroll;

const $ = (id) => document.getElementById(id);

let store; // the kept state: { kept(), change(fn), become(person) }, from app.js
let saved = null; // every finished hand, oldest first, or null before the first read has worked
let failed = null; // why the last read did not work
let person; // the id of whoever is signed in, null for the owner, undefined before it is known

const idOf = (h) => `${h.game} ${h.hand}`;

/** Asks who is signed in, and puts their own games on the table if others are there. */
export async function learn() {
  const { me } = await whoIsHere();
  meet(me?.id ?? null);
}

/** Takes a person, by their id, for the one who plays from now on. */
export function meet(id) {
  if (person === id) return;
  person = id;
  saved = null;
  store.become(id);
}

/** Reads every finished hand again, and shows them if the sheet is open. */
export async function refresh() {
  try {
    const found = [];
    await learn();
    let cursor;
    do {
      const page = await records.list({ kind: 'hand', limit: 200, ...(cursor && { cursor }) });
      for (const r of page.records) if (r.pending || (r.created_by ?? null) === person) found.push({ ...r.data, at: r.created });
      ({ cursor } = page);
    } while (cursor);
    // One hand is one hand, also when a lost connection made it be sent twice.
    const once = new Map(found.map((h) => [idOf(h), h]));
    saved = [...once.values()].sort((a, b) => a.at - b.at || a.hand - b.hand);
    failed = null;
  } catch (error) {
    failed = error;
  }
  if ($('book').open) show();
}
// The service worker keeps each answer it passes on for when there is no connection. On the first visit it takes over
// after the first read, so read once more through it.
navigator.serviceWorker?.addEventListener('controllerchange', () => void refresh());

/** How long a save may still be on its way after the page that sent it is gone, in milliseconds. */
const SLOW = 30_000;
/** Whether an answer says no for good: not signed out, too slow, too often or Handroll's own trouble, which all pass. */
const isFinal = (status) => status >= 400 && status < 500 && ![401, 408, 429].includes(status);
let sending = false;
let again;

/** The last hands saved from this device, by any window: kept apart, so that no window's older copy of the game undoes it. */
const SENT = 'knocktwice-sent:';
function sent() {
  try {
    return JSON.parse(localStorage.getItem(SENT + person) ?? '[]');
  } catch {
    return [];
  }
}
function setSent(list) {
  try {
    localStorage.setItem(SENT + person, JSON.stringify(list.slice(-50)));
  } catch {
    // Kept nowhere: one window alone needs it not.
  }
}

/**
 * Writes the hands that have no record yet, and tells `tell` of each one refused, once, with why. One window does so at a
 * time: two that show the same table finish the same hand.
 */
export async function flush(tell) {
  if (sending || person === undefined) return;
  sending = true;
  clearTimeout(again);
  try {
    await (navigator.locks ? navigator.locks.request('knocktwice-save', () => send(tell)) : send(tell));
  } catch {
    // Who is signed in is not known: the hands wait.
  }
  sending = false;
  const later = store.kept().unsaved.filter((h) => Date.now() - h.tried < SLOW);
  if (later.length) again = setTimeout(() => void flush(tell), Math.min(...later.map((h) => h.tried)) + SLOW - Date.now() + 1000);
  await refresh();
}

/**
 * One hand after another. Each is marked before it is sent: a page closed meanwhile does not know if it arrived, so the
 * next one waits, looks, and only then sends it.
 */
async function send(tell) {
  if (!store.kept().unsaved.length) return;
  await learn();
  const done = new Set();
  let looked = false;
  const change = (id, more) =>
    store.change((kept) => {
      kept.unsaved = kept.unsaved.flatMap((h) => (idOf(h) !== id ? [h] : more ? [{ ...h, ...more }] : []));
    });
  const next = () => store.kept().unsaved.find((h) => !done.has(idOf(h)) && !(Date.now() - h.tried < SLOW));
  for (let hand; (hand = next()); ) {
    const id = idOf(hand);
    done.add(id);
    if (sent().includes(id)) {
      change(id, null);
      continue;
    }
    if (hand.tried) {
      if (!looked) await refresh();
      looked = true;
      if (failed) break;
      if (saved.some((h) => idOf(h) === id)) {
        change(id, null);
        continue;
      }
    }
    const { tried: _, why, ...data } = hand;
    change(id, { tried: Date.now() });
    try {
      await records.create('hand', data);
      setSent([...sent(), id]);
      change(id, null);
    } catch (error) {
      // With no answer it may have arrived; with one it has not.
      const no = isFinal(error.status);
      if (error.status) change(id, { tried: 0, ...(no && { why: error.message }) });
      if (!no) break;
      if (!why) tell(hand, error.message);
    }
  }
}

/** A hand the phone had queued and Handroll then refused is kept here again, so that it still counts, and is told of once. */
export async function takeBack({ message, request }, tell) {
  const hand = request?.body?.data;
  // It can come before the first answer to who is here, and is only ever given to whoever made it.
  await learn().catch(() => person === undefined && meet(lastPerson()));
  if (!hand?.game) return tell(null, message);
  const id = idOf(hand);
  setSent(sent().filter((x) => x !== id));
  if (store.kept().unsaved.some((h) => idOf(h) === id)) return;
  store.change((kept) => kept.unsaved.push({ ...hand, why: message }));
  tell(hand, message);
  if ($('book').open) show();
}

export const connect = (kept) => (store = kept);

export function openBook() {
  show();
  $('book').showModal();
  $('book').scrollTop = 0;
  void refresh();
}

const share = (some, all) => (all ? `${Math.round((100 * some) / all)}%` : '–');
const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}`;
const mean = (list) => list.reduce((n, h) => n + h.points, 0) / (list.length || 1);
const wins = (list) => list.filter((h) => h.points > 0).length;

function row(name, cells) {
  const tr = document.createElement('tr');
  const th = document.createElement('th');
  th.scope = 'row';
  th.textContent = name;
  tr.append(th);
  for (const cell of cells) tr.insertCell().textContent = cell;
  return tr;
}

let hands; // what the sheet shows: the saved hands, then those only this phone has

function show() {
  const have = new Set((saved ?? []).map(idOf));
  const here = store.kept().unsaved.filter((h) => !have.has(idOf(h)));
  const why = here.find((h) => h.why)?.why;
  hands = [...(saved ?? []), ...here];
  const none = !hands.length;
  const out = failed?.status === 401;
  $('book-in').hidden = !out;
  $('book-here').hidden = !here.length;
  $('book-here').textContent = `${here.length === 1 ? 'One hand is' : `${here.length} hands are`} only on this phone so far. ${why ? `Handroll refused ${here.length === 1 ? 'it' : 'one'}: ${why}` : 'The app tries again by itself.'}`;
  $('book-none').hidden = !none;
  $('book-all').hidden = none;
  $('book-none').textContent = saved
    ? 'No hands yet. Finish one behind any door and it is counted here.'
    : out
      ? 'You are signed out here. Your finished hands are safe: sign in again to see them.'
      : failed
        ? 'Your finished hands could not be read. They are safe: open this again when you are online.'
        : 'Reading your hands…';
  if (none) return;

  const games = hands.filter((h) => h.over);
  const totals = [
    [hands.length.toLocaleString(), hands.length === 1 ? 'hand' : 'hands'],
    [share(wins(hands), hands.length), 'hands won'],
    [games.length ? `${games.filter((h) => h.you > h.them).length} of ${games.length}` : '–', 'games won'],
  ];
  $('totals').replaceChildren(
    ...totals.map(([number, words]) => {
      const p = document.createElement('p');
      const b = document.createElement('b');
      b.textContent = number;
      p.append(b, ` ${words}`);
      return p;
    }),
  );
  trend();
  $('by-door').tBodies[0].replaceChildren(
    ...Object.entries(DOORS).map(([key, { name }]) => {
      const own = hands.filter((h) => h.door === key);
      const played = own.filter((h) => h.over);
      return row(name, [share(wins(own), own.length), played.length ? `${played.filter((h) => h.you > h.them).length} of ${played.length}` : '–', own.length ? signed(mean(own)) : '–']);
    }),
  );
  const count = (test) => {
    const n = hands.filter(test).length;
    return [n.toLocaleString(), share(n, hands.length)];
  };
  $('by-end').tBodies[0].replaceChildren(
    row('You knocked and won', count((h) => h.how === 'knock' && h.by === 'you')),
    row('You had gin', count((h) => (h.how === 'gin' || h.how === 'big') && h.by === 'you')),
    row('You undercut', count((h) => h.how === 'undercut' && h.by === 'them')),
    row('You were undercut', count((h) => h.how === 'undercut' && h.by === 'you')),
    row('They knocked and won', count((h) => h.how === 'knock' && h.by === 'them')),
    row('They had gin', count((h) => (h.how === 'gin' || h.how === 'big') && h.by === 'them')),
    row('Nobody won', count((h) => h.how === 'none')),
  );
}

/** Up to twelve bars, each the mean points a hand over the same number of hands: above the line you won more than you lost. */
function trend() {
  const each = Math.max(1, Math.ceil(hands.length / 12));
  const groups = [];
  // Counted back from the newest, so the last bar is always whole.
  for (let end = hands.length; end > 0; end -= each) groups.unshift(hands.slice(Math.max(0, end - each), end));
  const values = groups.map(mean);
  const most = Math.max(10, ...values.map(Math.abs));
  const [width, half] = [320, 52];
  const step = Math.min(width / groups.length, 40);
  const bars = values.map((v, i) => {
    const high = Math.max(2, (Math.abs(v) / most) * half);
    return ['rect', { x: i * step + 2, y: v >= 0 ? half - high : half, width: step - 4, height: high, class: v >= 0 ? 'up' : 'under' }];
  });
  const chart = svg(`0 0 ${width} ${half * 2}`, [...bars, ['path', { d: `M0 ${half}H${width}`, class: 'zero' }]]);
  $('trend').replaceChildren(chart);
  const what = each === 1 ? 'Each bar is a hand' : `Each bar is ${each} hands`;
  const halves = hands.length >= 10 ? [hands.slice(0, Math.floor(hands.length / 2)), hands.slice(Math.floor(hands.length / 2))] : null;
  $('trend-says').textContent = `${what}, the newest at the right. ${
    halves ? `You made ${signed(mean(halves[0]))} a hand in the first half of them and ${signed(mean(halves[1]))} in the second.` : `So far you make ${signed(mean(hands))} a hand.`
  }`;
}

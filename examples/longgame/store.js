// What the app keeps. Finished games, puzzles tried and friends' games are records. The game under way with the phone and
// the choices are in this phone's own storage, written with every move, so a game closed at any moment comes back. Each
// person who signs in here has a place of their own in it, and every window of theirs reads it again before it writes.
import { handroll } from '/_handroll/client.js';
import { FIRST_RATING } from './puzzles.js';
import { whoIs } from './friend.js';
import { isReviewed, reviewed } from './record.js';

const KEY = 'longgame';
const FRESH = {
  game: null, // the game on this phone: { level, side, moves, hints, backs, key }; level null for two people at one phone
  aside: [], // games like it, not finished, that another took the place of, newest first
  unsaved: [], // finished games whose record has not been made yet
  start: null, // the puzzle rating the first question gave, or null before it is answered
  level: 'duck',
  side: 'w',
  theme: null,
  name: null, // what Handroll calls this person
};

const got = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
let whose = got(KEY) ?? 'owner'; // who was here last, until Handroll says who is
let refusing = false; // the browser keeps nothing, so what is in memory is all there is
const place = () => `${KEY}.${whose}`;

export const here = { ...FRESH };
/** Reads what is kept, which another window may have changed since. */
export function look() {
  if (refusing) return;
  try {
    Object.assign(here, JSON.parse(got(place()) ?? '{}'));
  } catch {
    // Nothing that can be read: what is here stays.
  }
}
look();
/**
 * Changes some of it and leaves the rest as it is kept by now. What is made from what is there comes as a function of it.
 * Gives whether it could be kept: a browser that refuses still plays.
 */
export function keep(changes) {
  look();
  Object.assign(here, typeof changes === 'function' ? changes(here) : changes);
  try {
    localStorage.setItem(place(), JSON.stringify(here));
  } catch {
    refusing = true;
  }
  return !refusing;
}
/** Calls `act` when another window has changed what is kept. */
export const onNews = (act) =>
  addEventListener('storage', (e) => {
    if (e.key !== place()) return;
    look();
    act();
  });

const { me: whoIsHere, records } = handroll;
/** Everybody in the app, and which of them is here. */
export const people = { me: whose, all: [] };
/** Someone else than before is here: their own things take the place of the other's, on a page begun anew if some were shown. */
function change(person) {
  whose = person;
  Object.assign(here, FRESH);
  look();
  try {
    localStorage.setItem(KEY, whose);
  } catch {
    return; // begun anew, the page would not know them either
  }
  if (people.shown) location.reload();
}

/** Every record of a kind, newest first, up to `pages` of 200, or until `enough` says so of a page. */
async function all(kind, pages, enough = () => false) {
  await (met ?? meet());
  const found = [];
  let cursor;
  for (let i = 0; i < pages; i++) {
    const page = await records.list({ kind, limit: 200, ...(cursor && { cursor }) });
    found.push(...page.records);
    ({ cursor } = page);
    if (!cursor || enough(page.records)) break;
  }
  return found;
}

function take({ me, people: everybody }) {
  people.me = whoIs(me?.id);
  people.all = everybody ?? [];
  if (people.me !== whose) change(people.me);
  if (me?.name && me.name !== here.name) keep({ name: me.name });
}
/**
 * Asks Handroll itself, however long it takes: on a slow connection the app's worker soon answers with what it knew, which
 * may be who was here before. That is good enough only where there is no connection. It is asked too, so that it knows then.
 */
async function asked() {
  const known = whoIsHere();
  known.catch(() => {});
  if (navigator.serviceWorker?.controller) {
    const res = await fetch('/api/me', { cache: 'no-store' }).catch(() => null);
    if (res?.ok) return res.json();
  }
  return known;
}
/** Who is here, which every read waits for: it tells my records from a friend's. */
let met;
export function meet() {
  const asking = asked().then(take);
  met ??= asking;
  asking.catch(() => met === asking && (met = undefined));
  return asking;
}
/** The person says who is here, so reads need not wait for a slow answer. When it comes and names someone else, it counts. */
export function vouch() {
  met = whoIsHere().then(take);
  met.catch(() => {});
}
export const nameOf = (id) => people.all.find((p) => whoIs(p.id) === id)?.name ?? 'Someone who left';
const mine = (r) => r.pending || whoIs(r.created_by) === people.me;

// ---------- Puzzles ----------

/** The puzzles tried, once read, with those tried since. */
let tried = null;
/** Those tried while the records cannot be read, which happens offline before the first read. */
const unread = [];
export async function tries() {
  try {
    tried ??= (await all('puzzle', 6)).filter(mine).map((r) => ({ ...r.data, at: r.created }));
  } catch (error) {
    if (error.code !== 'offline') throw error;
  }
  return tried ?? unread;
}
export async function addTry(data) {
  (tried ?? unread).push({ ...data, at: Date.now() });
  await records.create('puzzle', data);
}
export const startRating = () => here.start ?? FIRST_RATING;

// ---------- Finished games ----------

export async function games() {
  const found = (await all('game', 3)).filter(mine);
  // A game kept from two of my phones, or sent twice, counts once, as it was kept first: they come newest first.
  const first = new Map(found.map((r) => [r.data.key, r]));
  return found.filter((r) => first.get(r.data.key) === r);
}
export const addGame = async (data) => (await records.create('game', data)).record;
/** Writes a game's review onto it. When another device has done that first, its copy stands, and so do mistakes told by an agent. */
export async function addReview(id, review) {
  const record = await records.get(id);
  if (isReviewed(record.data)) return record;
  try {
    const { record: next } = await records.update(id, { ...record.data, ...reviewed(record.data, review) }, record.version);
    return { ...record, ...next };
  } catch (error) {
    if (error.status === 409) return error.current;
    throw error;
  }
}
export const gameOf = (id) => records.get(id);
/**
 * Removes a finished game for good, and gives what bringBack() needs, or null where it still waits to be sent. A friend's game
 * is forgotten first, as it would be made again from its turns if the app were closed half way.
 */
export async function removeGame({ id, version, data }) {
  const events = [];
  if (data.match) events.push((await records.create('turn', { match: data.match, act: 'forget', number: 0 })).event_id);
  try {
    events.push((await records.remove(id, version)).event_id);
  } catch (error) {
    if (events[0]) await handroll.undo(events[0]).catch(() => {});
    throw error;
  }
  if (data.match) gone.add(data.match);
  keep((now) => ({ unsaved: now.unsaved.filter((d) => d.key !== data.key) }));
  // The same game sent twice goes too, or it would come up in its place.
  for (const r of (await all('game', 3)).filter((r) => mine(r) && r.data.key === data.key && r.id !== id)) await records.remove(r.id, r.version);
  return events.every(Boolean) ? { events, match: data.match } : null;
}
/** Brings a removed game back, and a friend's into the list of friends' games as well. */
export async function bringBack({ events, match }) {
  for (const event of events.toReversed()) await handroll.undo(event);
  gone.delete(match);
}
export const lessons = async () => (await all('lesson', 1)).sort((a, b) => b.created - a.created);

// ---------- Friends ----------

/** The games between me and others, each { match, turns }. */
export async function matches() {
  const found = (await all('match', 2)).filter(({ data }) => [data.white, data.black].includes(people.me));
  if (!found.length) return [];
  // No turn is older than its game, so the reading stops at the oldest game whose turns are not known to be all there.
  const oldest = Math.min(...found.filter((m) => !kept.has(m.id)).map((m) => m.created), Date.now());
  const turns = await all('turn', Infinity, (page) => page[page.length - 1].updated < oldest);
  // What waits to be sent has no sender yet: it is mine.
  const by = (r) => (r.pending ? { ...r, created_by: people.me } : r);
  return found
    .map((match) => ({ match, turns: kept.get(match.id) ?? turns.filter((t) => t.data.match === match.id).map(by) }))
    .filter(({ match, turns }) => !gone.has(match.id) && !turns.some((t) => t.data.act === 'forget' && whoIs(t.created_by) === people.me));
}
/** The turns of friends' games that are over and kept as finished games. Those need no more reading, and nothing counts after. */
export const kept = new Map();
/** Those I have removed since the app was opened. */
const gone = new Set();
export const addMatch = async (white, black) => (await records.create('match', { white, black })).record;
export const addTurn = async (match, data) => (await records.create('turn', { match, ...data })).record;

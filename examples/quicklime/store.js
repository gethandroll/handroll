// What is kept: on this device what is under way, and in the app's records what is worth sharing with the people in it.
import { handroll } from '/_handroll/client.js';

// Who is here. A phone can be handed on, so what it keeps is kept for each person apart, and nothing is read before Handroll
// has said who this is. Without an answer, as offline, it is whoever was here last. The owner's id is null.
let people = [];
let mine = null;
/** Set when somebody else turns out to be here: nothing more is written, and the page starts again as theirs. */
let handedOn = false;
const LAST = 'quicklime.who';
async function ask() {
  const { me: whoIsHere } = handroll;
  const me = await whoIsHere();
  people = me.people ?? [];
  return me.me?.id ?? null;
}
const answer = await Promise.race([ask().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 4000))]);
try {
  if (answer === undefined) mine = JSON.parse(localStorage.getItem(LAST));
  else {
    mine = answer;
    localStorage.setItem(LAST, JSON.stringify(mine));
  }
} catch {
  // Not allowed, and then nothing is kept for anybody.
}
const place = (key) => `quicklime.${mine ?? 'owner'}.${key}`;

/** Asks again, for the names under worlds and answers. */
export async function who() {
  try {
    const id = await ask();
    if (id === mine || handedOn) return;
    handedOn = true;
    localStorage.setItem(LAST, JSON.stringify(id));
    location.reload();
  } catch {
    // The next opening asks again.
  }
}

export const load = (key, otherwise) => {
  try {
    return JSON.parse(localStorage.getItem(place(key))) ?? otherwise;
  } catch {
    return otherwise;
  }
};
/** False when there is no room, or it is not allowed: then it lasts until the app closes. */
export const keep = (key, value) => {
  if (handedOn) return true;
  try {
    localStorage.setItem(place(key), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

/** What is kept by names that others choose, "constructor" among them: a record without the names every object has. */
export const loadNamed = (key) => Object.assign(Object.create(null), load(key, {}));

// A world as its player left it, by its id: `{ name, cells, version }`, with the version of the record it was opened from. None
// is ever let go of to make room: only its player can say that what they changed may go.
export const leftWorld = (id) => load(`world.${id}`, null);
export const leftWorlds = () => load('worlds', []).filter(leftWorld);
/** False when there is no room for it. */
export function keepWorld(id, left) {
  const ids = load('worlds', []);
  return keep(`world.${id}`, left) && (ids.includes(id) || keep('worlds', [...ids, id]));
}
/** For a world that is as it was saved again, or started again. */
export function dropWorld(id) {
  keep('worlds', load('worlds', []).filter((other) => other !== id));
  try {
    localStorage.removeItem(place(`world.${id}`));
  } catch {
    // Not allowed, and then nothing was kept either.
  }
}

/** Every record of a kind, newest first. */
export async function all(kind) {
  const records = [];
  let cursor;
  do {
    const page = await handroll.records.list({ kind, limit: 200, cursor });
    records.push(...page.records);
    cursor = page.cursor;
  } while (cursor);
  return records;
}

export const whoIsIt = () => mine;
/** One still waiting to be sent has no maker yet. */
export const isMine = (record) => !!record.pending || (record.created_by ?? null) === mine;
export function nameOf(record) {
  if (isMine(record)) return 'You';
  const person = people.find((p) => p.id === (record.created_by ?? null));
  return person ? `${person.name}${person.left ? ' (left)' : ''}` : 'Someone who left';
}

// ---- solved puzzles ----
// What this device knows of its own, at once and offline: { [puzzle]: { least: cells, ways: [[ids]] } }.
const solved = loadNamed('solved');

/** What a solve is remembered by: the substances that did the work, without a drop of this or that. */
const way = (used) => Object.entries(used).filter(([, n]) => n > 0).map(([id]) => id).sort();
export const solves = (id) => solved[id];

/** Adds a solve. Gives what is new about it. */
export function addSolve(puzzle, spent, used, log, share = true) {
  const mark = way(used);
  const before = solved[puzzle] ?? { least: Infinity, ways: [] };
  const newWay = !before.ways.some((w) => w.join() === mark.join());
  const better = spent < before.least;
  solved[puzzle] = { least: Math.min(before.least ?? Infinity, spent), ways: newWay ? [...before.ways, mark] : before.ways };
  keep('solved', solved);
  if (share && (newWay || better)) {
    const text = JSON.stringify(log);
    // A game of very many strokes is counted without them, so it cannot be watched.
    void handroll.records.create('solve', { puzzle, spent, used: mark, ...(text.length < 60000 && { log: text }) }).catch(() => {});
  }
  return { newWay, better, first: !before.ways.length };
}

/** Takes in what this person solved on another device. */
export function learn(records) {
  for (const r of records.filter(isMine)) {
    const now = solved[r.data.puzzle] ?? { least: Infinity, ways: [] };
    const ways = now.ways.some((w) => w.join() === r.data.used.join()) ? now.ways : [...now.ways, r.data.used];
    solved[r.data.puzzle] = { least: Math.min(now.least ?? Infinity, r.data.spent), ways };
  }
  keep('solved', solved);
}

// ---- the book ----
const found = new Set(load('found', []));
let sending;
let book;
export const hasFound = (key) => found.has(key);
export const countFound = () => found.size;

/** Adds a line of the book. True when it is new. */
export function find(key) {
  if (found.has(key)) return false;
  found.add(key);
  keep('found', [...found]);
  // One record a person, sent when the finds have stopped for a moment: a new player makes ten in a minute.
  clearTimeout(sending);
  sending = setTimeout(send, 8000);
  return true;
}
async function send() {
  if (handedOn) return;
  const data = { found: [...found] };
  try {
    book = (book ? await handroll.records.update(book.id, data, book.version) : await handroll.records.create('book', data)).record;
  } catch (error) {
    // Another device of theirs wrote first: both are kept.
    if (error.code !== 'stale') return;
    book = error.current;
    for (const key of book.data.found) found.add(key);
    sending = setTimeout(send, 1000);
  }
}
export async function readBook() {
  // Two devices that began apart each made one: what all of them hold counts, and the oldest is written on.
  const own = (await all('book')).filter(isMine).sort((a, b) => a.created - b.created);
  if (!own.length) return;
  [book] = own;
  for (const { data } of own) for (const key of data.found) found.add(key);
  keep('found', [...found]);
  if (found.size > book.data.found.length) sending = setTimeout(send, 1000);
}

export { handroll };

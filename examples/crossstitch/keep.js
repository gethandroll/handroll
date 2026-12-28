// What was stitched, kept on this device at once and as `work` records for the others. One work for each picture:
// `{ picture, cells, done, seconds, slips, hints, restarted, at, finished }`, with a letter a square in `cells`: . open, x stitched,
// o bare. How a work and its record are kept in step is join.js's; here are the requests, one at a time.
import { handroll } from '/_handroll/client.js';
import { beside, plain, same, take, unsaved } from './join.js';

/** Who was here last. Each person has stitches of their own on this device, sent only as theirs. */
const LAST = 'crossstitch-last';
const { me: whoAmI } = handroll;
const whoIsHere = async () => String((await whoAmI()).me?.id ?? 'owner');
let last = null;
try {
  last = localStorage.getItem(LAST);
} catch {
  // A browser that keeps nothing: asked each time.
}
const whose = last ?? (await whoIsHere().catch(() => 'owner'));
const KEY = `crossstitch:${whose}`;
/** Each work is kept under a name of its own, so that two windows of the app do not write over each other's. */
const WORK = `${KEY}:`;
const MARKS = '.xo';

export const spell = (squares) => squares.map((s) => MARKS[s]).join('');
export const read = (cells) => [...cells].map((mark) => Math.max(0, MARKS.indexOf(mark)));

/** The device's own copy. `open` is the picture on the frame, `level` the part of the quilt last looked at. */
export const kept = { works: {}, open: null, level: 0, set: { catch: true, bares: true, buzz: true } };

/** This window, among those that keep a work. */
const ME = `w${crypto.randomUUID().slice(0, 8)}`;
/** The windows a kept work names. One left out is taken for a window that did not know, which loses no mark. */
const WINDOWS = 4;

/**
 * What this window last read or wrote of each work: the `text` it was kept as, the `work`, which writes of which windows it
 * `knows` (`{ [window]: count }`, kept beside the work), and whether it is `owed`, as what is kept lacks some of it.
 */
const seen = new Map();

/**
 * Takes in what another window has kept of a work since this one last looked. A browser shows one window's write to another
 * a moment late, so a window can write over marks it never saw. What each copy knows tells: only of a copy made with the last
 * one seen here in view does a missing mark mean that it was taken out. Of any other, the marks of both are kept, and owed.
 */
export function look(key, text = localStorage.getItem(WORK + key)) {
  const last = seen.get(key);
  if (!text || text === last?.text) return;
  let copy;
  try {
    copy = JSON.parse(text);
  } catch {
    return; // not readable: the next save writes over it
  }
  const { knows = {}, ...theirs } = copy;
  const writes = Object.entries(knows);
  if (last && writes.length && writes.every(([by, n]) => last.knows[by] >= n)) return; // an older one, told of late
  const mine = kept.works[key];
  const inView = !last || Object.entries(last.knows).every(([by, n]) => knows[by] >= n);
  const next = mine?.at ? beside(mine, theirs, inView ? last?.work : null) : theirs;
  kept.works[key] = next;
  const both = { ...last?.knows };
  for (const [by, n] of writes) both[by] = Math.max(n, both[by] ?? 0);
  const owed = !inView && !(same(next, theirs) && same(next, last.work));
  seen.set(key, { text, work: structuredClone(theirs), knows: both, owed });
  if (mine && next.cells !== mine.cells) hooks.joined(key, mine);
}

/** Takes in all that other windows have kept. */
export function lookAll() {
  try {
    for (const name of Object.keys(localStorage)) if (name.startsWith(WORK)) look(name.slice(WORK.length));
  } catch {
    // Nothing kept, or not readable: what this window holds is all there is.
  }
}

/** Saves on the device, each work joined with what another window kept of it. False when the browser keeps nothing. */
export function save() {
  try {
    const { open, level, set } = kept;
    localStorage.setItem(KEY, JSON.stringify({ open, level, set }));
    for (const key of Object.keys(kept.works)) {
      if (!kept.works[key].at) continue; // looked at and not touched
      look(key);
      const last = seen.get(key);
      const work = JSON.parse(JSON.stringify(kept.works[key]));
      if (last && !last.owed && JSON.stringify(work) === JSON.stringify(last.work)) continue;
      const { [ME]: n = 0, ...others } = last?.knows ?? {};
      const knows = Object.fromEntries([...Object.entries(others).slice(1 - WINDOWS), [ME, n + 1]]);
      const text = JSON.stringify({ ...work, knows });
      localStorage.setItem(WORK + key, text);
      seen.set(key, { text, work, knows, owed: false });
    }
    return true;
  } catch {
    return false;
  }
}

// Another window has kept something. Its own words are read, as this window's last write may have gone over them.
addEventListener('storage', ({ key, newValue }) => {
  if (key?.startsWith(WORK) && newValue) look(key.slice(WORK.length), newValue);
  lookAll();
  if ([...seen.values()].some(({ owed }) => owed)) save();
  hooks.told();
});

export const workOf = (key) => kept.works[key];

/**
 * What the page answers and hears. `size(key)`: how many squares a picture has, or undefined for one this app does not know,
 * whose records are left alone. `joined(key, before)`: a work here has taken in marks of another device or window; `before` is
 * the work as it was. `saved(error)`: a save went through, or was refused and why. `told()`: another window has kept something,
 * and it is taken in.
 */
export const hooks = { size() {}, joined() {}, saved() {}, told() {} };

function takeIn(record, spare) {
  const key = record.data.picture;
  const size = hooks.size(key);
  if (!size) return;
  const mine = kept.works[key];
  const next = take(mine, record, size, spare);
  if (next === mine) return;
  kept.works[key] = next;
  if (mine && next.cells !== mine.cells) hooks.joined(key, mine);
}

/** Goes on while the same person is here. For another the app begins again, with what is theirs. */
async function stillHere() {
  if ((await whoIsHere().catch(() => whose)) === whose) return;
  if (last !== null) localStorage.removeItem(LAST);
  location.reload();
  await new Promise(() => {});
}

let lane = stillHere();
/** Runs one thing after those before it, here and in other windows, so that no read ever crosses a write of this device. */
function inTurn(act) {
  const turn = () => {
    lookAll();
    return act();
  };
  const next = () => (navigator.locks ? navigator.locks.request(KEY, turn) : turn());
  return (lane = lane.then(next, next));
}

/** Sends one work to its record. */
export const send = (key) => inTurn(() => put(key));

async function put(key, tries = 3) {
  const work = kept.works[key];
  // While an answer is owed, another write would build on one that may be refused.
  if (!work || work.asked || !unsaved(work)) return;
  const data = plain(work);
  const { base } = work;
  // Noted before it goes, for a page closed before the answer comes.
  work.asked = data;
  save();
  try {
    const { record, queued } = base ? await handroll.records.update(base.id, data, base.version) : await handroll.records.create('work', data);
    if (queued) return; // the platform holds it: the next read says what became of it
    const now = kept.works[key];
    delete now.asked;
    now.base = { id: record.id, version: record.version, data };
    save();
    hooks.saved(null);
  } catch (error) {
    const now = kept.works[key];
    delete now.asked;
    if (error.status === 409 && error.current && tries) {
      if (error.current.deleted) delete now.base;
      else takeIn(error.current);
    } else if (error.status === 404 && base && tries) delete now.base; // its record was thrown away: it gets a new one
    else {
      save();
      return void hooks.saved(error);
    }
    save();
    await put(key, tries - 1);
  }
}

/** Every record of a kind. */
export async function all(kind) {
  const found = [];
  let cursor;
  do {
    const page = await handroll.records.list({ kind, limit: 200, ...(cursor && { cursor }) });
    found.push(...page.records);
    cursor = page.cursor;
  } while (cursor);
  return found;
}

function byPicture(records) {
  const map = new Map();
  for (const record of records) map.set(record.data.picture, [...(map.get(record.data.picture) ?? []), record]);
  return map;
}

/**
 * Takes in what other devices kept, and sends what they lack. `busy()` is the picture being stitched, sent when it is left.
 * Two devices offline can each have made a record of one picture: the oldest takes in the others, which then go.
 */
export const refresh = (busy) =>
  inTurn(async () => {
    await stillHere();
    // Asked before the read: with nothing waiting by then, the read shows what became of everything sent.
    const waiting = await handroll.queue.count();
    const records = (await all('work')).filter((r) => !r.pending && (r.created_by ?? 'owner') === whose).sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
    const spares = [];
    for (const [key, [first, ...others]] of byPicture(records)) {
      if (!hooks.size(key)) continue;
      for (const other of others) takeIn(other, true);
      takeIn(first);
      if (others.length) spares.push({ key, first, others });
    }
    if (!waiting) for (const work of Object.values(kept.works)) delete work.asked;
    save();
    for (const key of Object.keys(kept.works)) if (key !== busy()) await put(key);
    for (const { key, first, others } of spares) {
      const { base, asked } = kept.works[key];
      if (base?.id === first.id && !asked && !unsaved(kept.works[key])) for (const { id, version } of others) await handroll.records.remove(id, version).catch(() => {});
    }
  });

try {
  localStorage.setItem(LAST, whose);
  const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  Object.assign(kept, saved, { set: { ...kept.set, ...saved.set } });
} catch {
  // Nothing kept, or not readable: a fresh start.
}
lookAll();

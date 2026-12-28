// What Ravel keeps: on this device the level under way, letter by letter, and as records one for each finished level, so
// that another phone goes on from there. A record is only ever added: two phones cannot lose each other's.
import { handroll } from '/_handroll/client.js';
import { PER_CLOTH } from './weave.js';

/** Storage that may be refused: then the game goes on, and is not there next time. */
const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(`ravel.${key}`));
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(`ravel.${key}`, JSON.stringify(value));
  } catch {
    // No room, or not allowed.
  }
};
/** Who played here last: a person's id, or null for the app's owner. Each has a game of their own on a shared device. */
let who = read('who');
const mine = (key) => `${who ?? 'owner'}.${key}`;
export const load = (key, otherwise) => read(mine(key)) ?? otherwise;
export const keep = (key, value) => write(mine(key), value);

/** Extra words that earn a needle, and how many of one level count: a level is not to be mined for them. */
export const PER_NEEDLE = 5;

/**
 * How far this person is. `sewn` has a letter for each finished level: `g` in gold thread, `p` in plain. `needles` are hints
 * that keep the gold, and `extra` the extra words towards the next.
 */
const START = { sewn: '', needles: 3, extra: 0 };
export const progress = { ...START, ...load('progress', {}) };
const save = () => keep('progress', progress);
const { me: whoIsHere } = handroll;

/** Another extra word. Gives whether it earned a needle. */
export function addExtra() {
  progress.extra++;
  const earned = progress.extra >= PER_NEEDLE;
  if (earned) {
    progress.extra = 0;
    progress.needles++;
  }
  save();
  return earned;
}

/** The gift for a finished cloth. */
export const GIFT = 2;
export function gift() {
  progress.needles += GIFT;
  save();
}

/** Uses a needle, if there is one. */
export function useNeedle() {
  if (!progress.needles) return false;
  progress.needles--;
  save();
  return true;
}

/** Whether it is known who plays: until then nothing is sent, as it would go under the name of whoever is signed in now. */
let certain = false;

/** A level is finished: kept here at once, and as a record when it is known whose it is and a connection allows. */
export function finish(level, gold, extra) {
  if (level < progress.sewn.length) return;
  progress.sewn = progress.sewn.padEnd(level, 'p') + (gold ? 'g' : 'p');
  save();
  keep('unsent', [...load('unsent', []), { level: level + 1, gold, extra }]);
  if (certain) return sendFinished();
}

let sending = Promise.resolve();
/** Sends the finished levels that have no record yet, one at a time. One that fails stays for the next time. */
export function sendFinished() {
  const player = who;
  const send = async () => {
    while (player === who) {
      const [next] = load('unsent', []);
      if (!next) return;
      await handroll.records.create('level', next);
      // One finished meanwhile stands behind it.
      if (player === who) keep('unsent', load('unsent', []).slice(1));
    }
  };
  return (sending = sending.catch(() => {}).then(send));
}

/** Everything the last player had kept, as text: taken when the app opens, to put back should it be someone else who plays. */
const kept = () => {
  try {
    return Object.entries(localStorage).filter(([key]) => key.startsWith(`ravel.${mine('')}`));
  } catch {
    return [];
  }
};
const before = kept();

/** Finds out who plays, and turns to their progress. Gives whether it is someone else than before. */
export async function turnToPlayer() {
  const now = (await whoIsHere()).me?.id ?? null;
  const first = !certain;
  certain = true;
  if (now === who) return false;
  if (first) {
    // What was played until now was on the last player's cloth: that is left as they had it.
    for (const [key] of kept()) localStorage.removeItem(key);
    for (const [key, text] of before) localStorage.setItem(key, text);
  }
  who = now;
  write('who', who);
  Object.assign(progress, START, load('progress', {}));
  return true;
}

/** Records read since the app opened, once all of them have been. Newest change first: what lies behind one of these is known. */
const seen = new Set();
let readAll = false;

/** Reads what other devices of this person finished. Gives whether it changed how far they are. */
export async function catchUp() {
  const player = who;
  /** What the records say, by level from 1. */
  const sent = new Map();
  let cursor;
  let known = false;
  do {
    const page = await handroll.records.list({ kind: 'level', limit: 100, cursor });
    for (const { id, data, created_by } of page.records) {
      known ||= readAll && seen.has(id);
      seen.add(id);
      // In a shared app the others' levels are here too.
      if ((created_by ?? null) === player && data.level >= 1 && (data.gold || !sent.has(data.level))) sent.set(data.level, data.gold);
    }
    cursor = known ? null : page.cursor;
  } while (cursor);
  readAll = true;
  if (player !== who) return false;
  // Put together only now: a level may have been finished here while the pages came.
  const sewn = [...progress.sewn];
  for (const level of [...sent.keys()].sort((a, b) => a - b)) {
    // Levels are finished one after another. A few records may be missing, but one far ahead of the rest was not played.
    if (level > sewn.length + PER_CLOTH) break;
    while (sewn.length < level) sewn.push('p');
    if (sent.get(level)) sewn[level - 1] = 'g';
  }
  if (sewn.join('') === progress.sewn) return false;
  progress.sewn = sewn.join('');
  save();
  return true;
}

/** The patterns an agent has made for this person, oldest first. */
export async function readPatterns() {
  const { records } = await handroll.records.list({ kind: 'pattern', limit: 100 });
  return records.sort((a, b) => a.created - b.created);
}

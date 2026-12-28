// One picture's work on this device and its record, kept in step. No page, no requests: keep.js makes those.
//
// A work holds one account of the server: `base`, `{ id, version, data }`, the record as it was last known to be there. The
// work is unsaved when it says something else, and nothing older than `base` is ever read, whatever a cache answers.
// `asked` is what was sent and not yet answered: it settles nothing, and only says which record is this device's own word.

const FIELDS = ['picture', 'cells', 'done', 'seconds', 'slips', 'hints', 'restarted', 'at', 'finished'];
const SAID = ['cells', 'done', 'seconds', 'slips', 'hints', 'restarted', 'finished'];
const COUNTS = ['seconds', 'slips', 'hints'];

/** A work as its record holds it. */
export const plain = (work) => Object.fromEntries(FIELDS.filter((field) => work[field] !== undefined).map((field) => [field, work[field]]));

/** Whether two copies say the same, whenever each was written. */
export const same = (a, b) => SAID.every((field) => a[field] === b[field]);

/** Whether the work says something its record does not. One never touched has nothing to say. */
export const unsaved = (work) => Boolean(work.at) && !(work.base && same(plain(work), work.base.data));

/** The marks where one device changed a square since both were last alike, and the later device's where both did. */
const joinCells = (mine, theirs, from, mineIsLater) =>
  [...mine].map((m, i) => (m === theirs[i] || theirs[i] === from[i] ? m : m === from[i] ? theirs[i] : mineIsLater ? m : theirs[i])).join('');

/**
 * Joins two copies of one work, given what both last agreed on, or nothing when they never did: then every mark of either is
 * kept. `restarted` is when a copy was last started again from an empty cloth. The later start stands, and of the other
 * copy only what was stitched after it: its marks since the two agreed, if its last one is later than the start. A picture
 * finished on one device is finished.
 */
export function join(mine, theirs, agreed) {
  const blank = '.'.repeat(mine.cells.length);
  const dates = [mine.finished, theirs.finished].filter(Boolean).sort();
  const whole = {
    picture: mine.picture,
    done: mine.done || theirs.done,
    restarted: Math.max(mine.restarted, theirs.restarted),
    at: Math.max(mine.at, theirs.at),
    ...(dates.length && { finished: dates[0] }),
  };
  if (mine.restarted !== theirs.restarted) {
    const [kept, old] = mine.restarted > theirs.restarted ? [mine, theirs] : [theirs, mine];
    const from = agreed?.restarted === old.restarted ? agreed.cells : blank;
    const since = old.at > kept.restarted ? [...old.cells].map((m, i) => (m === from[i] ? '.' : m)) : [];
    return { ...whole, cells: [...kept.cells].map((m, i) => (m === '.' ? (since[i] ?? '.') : m)).join(''), ...Object.fromEntries(COUNTS.map((field) => [field, kept[field]])) };
  }
  const from = agreed?.restarted === mine.restarted ? agreed : null;
  const count = (field) => {
    const [a, b, was] = [mine[field], theirs[field], from?.[field] ?? 0];
    return a === was ? b : b === was ? a : Math.max(a, b);
  };
  return {
    ...whole,
    cells: joinCells(mine.cells, theirs.cells, from?.cells ?? blank, mine.at >= theirs.at),
    ...Object.fromEntries(COUNTS.map((field) => [field, count(field)])),
  };
}

/**
 * Joins this window's work with what another window of the device has kept since. `last` is the copy this window last read
 * or wrote. What is known of the record goes with whichever window learned something.
 */
export function beside(mine, theirs, last) {
  if (mine.cells.length !== theirs.cells.length) return theirs;
  const newer = (field) => (JSON.stringify(mine[field]) === JSON.stringify(last?.[field]) ? theirs[field] : mine[field]);
  return { ...join(mine, theirs, last), base: newer('base'), asked: newer('asked') };
}

/** A copy with a letter for each of `size` squares. One written wrong says nothing about them, and so changes none. */
const readable = (data, size, otherwise) => ({
  ...data,
  restarted: data.restarted ?? 0,
  cells: data.cells.length === size && /^[.xo]*$/.test(data.cells) ? data.cells : (otherwise ?? '.'.repeat(size)),
});

/**
 * The work with a record's marks taken in; the same work when the record has nothing newer. `size` is how many squares the
 * picture has. `spare` is for a second record of the picture, whose marks are taken but which is not the one kept in step.
 */
export function take(work, { id, version, data }, size, spare = false) {
  const known = work?.base?.id === id ? work.base : null;
  if (known && version <= known.version) return work;
  const agreedOn = () => {
    // This device's own word: it is in the record, or was sent before the record was started again.
    if (work?.asked && (same(work.asked, data) || ((data.restarted ?? 0) > work.asked.restarted && work.asked.at <= data.restarted))) return work.asked;
    return known && readable(known.data, size);
  };
  const agreed = agreedOn();
  const theirs = readable(data, size, agreed?.cells);
  const mine = work && readable(work, size, agreed?.cells);
  const next = mine ? join(mine, theirs, agreed) : plain(theirs);
  // `data` as it was written, so that one written wrong differs from the work and is put right by the next send.
  return { ...next, ...(spare ? { base: work?.base, asked: work?.asked } : { base: { id, version, data } }) };
}

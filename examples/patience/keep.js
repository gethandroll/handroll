// What the phone keeps between visits: the games in progress, the choices, and which deal comes next. One JSON text in
// localStorage, written as each card moves, so a game closed at any moment comes back as it was. Finished games are records.
const KEY = 'patience';
/** How many won daily games are kept. One not finished is kept until it is. */
const WON_DAYS = 31;
/** How many games left for another are kept to go back to, beside the one left last. */
const LEFT = 5;
/** The text as this window last read or wrote it: any other came from another window. */
let seen = null;

const FRESH = {
  free: null, // the game on the table that is no day's
  days: {}, // unfinished and finished daily games, by day
  day: null, // the day on the table, or null for `free`
  left: [], // games left for a new deal or started again, newest first: { game, day, again }
  next: null, // how many solved deals have been dealt
  met: false, // a first card has been moved
  set: { draw: 1, random: false, left: false, four: false, numbers: true, back: 'ink' },
};

const stored = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export function load() {
  seen = stored();
  try {
    const kept = JSON.parse(seen ?? '{}');
    return { ...structuredClone(FRESH), ...kept, set: { ...FRESH.set, ...kept.set } };
  } catch {
    return structuredClone(FRESH);
  }
}

/** Whether another window has saved since this one last read or saved: what this one holds is then old, and must not be written. */
export function behind() {
  const text = stored();
  return text !== null && text !== seen;
}

/** Whether it was written. A browser that refuses, as one set to keep nothing does, still plays. */
export function save(kept) {
  const won = Object.keys(kept.days).filter((day) => kept.days[day].won && day !== kept.day);
  for (const day of won.sort().slice(0, -WON_DAYS)) delete kept.days[day];
  const text = JSON.stringify(kept);
  try {
    localStorage.setItem(KEY, text);
    seen = text;
    return true;
  } catch {
    return false;
  }
}

/**
 * Puts a game among those to go back to. The one just left is always kept. Of the ones before it, when there are too many,
 * the one with the fewest moves goes, and is given back; null when there is room.
 */
export function leave(kept, one) {
  const before = kept.left.map(({ game }) => game.moves.length);
  const gone = before.length > LEFT ? kept.left.splice(before.lastIndexOf(Math.min(...before)), 1)[0] : null;
  kept.left.unshift(one);
  return gone;
}

// What the phone keeps between visits: the game behind each door, the choices, and finished hands not yet saved as records.
// One JSON text in localStorage for each person who plays on this device, written at every move, so a hand closed at any
// moment comes back as it was, and to whoever played it.
const KEY = 'knocktwice:';
/** Whose games were shown last: shown again when nothing says who is signed in. */
const LAST = 'knocktwice-last';
let key;
/** The text as this window last read or wrote it: any other came from another window. */
let seen = null;

const FRESH = {
  door: null, // the door that is open, or null in the hallway; `lesson` is the hand that teaches
  games: {}, // by door: { id, rule, target, score, n, seed, dealer, moves, rows, hands }, `hands` the points of each finished one
  unsaved: [], // finished hands whose record is not known to be written, each with when that was last `tried` and `why` it was refused
  met: false, // the lesson, or a hand, has been played to its end
  set: { rule: 'classic', target: 100, by: 'rank', four: true, quick: false },
};

const read = (name) => {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
};
const stored = () => (key ? read(key) : null);

/** The id of whoever's games were shown last, null for the owner. */
export const lastPerson = () => JSON.parse(read(LAST) ?? 'null');

/** What is kept for a person, by their id, null for the owner; without one, for the same person as before. */
export function load(person) {
  if (person !== undefined) {
    key = `${KEY}${person}`;
    try {
      localStorage.setItem(LAST, JSON.stringify(person));
    } catch {
      // Then the owner is taken for the last one.
    }
  }
  seen = stored();
  try {
    const kept = JSON.parse(seen ?? '{}');
    return { ...structuredClone(FRESH), ...kept, set: { ...FRESH.set, ...kept.set } };
  } catch {
    return structuredClone(FRESH);
  }
}

/** Whether another window has saved since this one last read or saved: what this one holds is then old. */
export function behind() {
  const text = stored();
  return text !== null && text !== seen;
}

/** Whether it was written. A browser that refuses, as one set to keep nothing does, still plays. */
export function save(kept) {
  const text = JSON.stringify(kept);
  try {
    localStorage.setItem(key, text);
    seen = text;
    return true;
  } catch {
    return false;
  }
}

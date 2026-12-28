// What the phone keeps between visits: every deal under way, the choices, and how far the sheets have come. One JSON text
// in localStorage, written at each move, so a deal closed at any moment comes back as it was. Cleared sheets are records.
import { dealNamed } from './deals.js';

const KEY = 'herbarium';
/** The text as this window last read or wrote it: any other came from another window. */
let seen = null;

const FRESH = {
  on: 's1', // the deal on the table
  sheet: 1, // the first sheet not yet cleared
  games: {}, // by a deal's name: { moves, hints, won }; dropped once cleared and left
  picks: {}, // how many deals have been asked for on each layout
  owed: [], // cleared sheets no record could be made of yet, tried again each time the app opens
  met: false, // a first pair has been taken
  set: { dim: true, facts: true },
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
    const kept = { ...structuredClone(FRESH), ...JSON.parse(seen ?? '{}') };
    if (!dealNamed(`s${kept.sheet}`)) kept.sheet = 1;
    return { ...kept, set: { ...FRESH.set, ...kept.set } };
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
  for (const name of Object.keys(kept.games)) if (name !== kept.on && (kept.games[name].won || !kept.games[name].moves.length)) delete kept.games[name];
  const text = JSON.stringify(kept);
  try {
    localStorage.setItem(KEY, text);
    seen = text;
    return true;
  } catch {
    return false;
  }
}

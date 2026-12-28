// What this phone keeps by itself, as one JSON text in localStorage: the games not finished, the one just finished, those
// the score book has not taken yet, and who played last. It is written before anything moves on the screen, so an app closed
// at any moment opens where it was and no throw can be had twice.
const KEY = 'five-bones';

const FRESH = {
  games: [], // not finished, the one played last first (rules.js)
  over: null, // the game just finished, as { id, data }, until it is left
  out: {}, // finished games the score book has not taken yet, by id: { data, why? }, `why` when it refused one
  names: [], // who has played on this phone, the last first
  lineup: null, // the players of the last game, in order
};

/** The text as this window last read or wrote it: any other was written by another window. */
let seen = null;
let kept = structuredClone(FRESH);
/** Whether the last thing written is there to be read again. */
let holds = true;

const stored = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** Reads what another window may have written, and says whether there was any. */
export function catchUp() {
  const text = stored();
  if (text === null || text === seen) return false;
  seen = text;
  try {
    kept = { ...structuredClone(FRESH), ...JSON.parse(text) };
  } catch {
    kept = structuredClone(FRESH);
  }
  return true;
}
catchUp();

export const now = () => kept;

/** Writes what `make` gives for what is kept now. */
export function put(make) {
  catchUp();
  kept = { ...kept, ...make(kept) };
  const text = JSON.stringify(kept);
  try {
    localStorage.setItem(KEY, text);
    seen = text;
    holds = true;
  } catch {
    // No room, or not allowed: the game goes on, and is lost when the app is closed. The page says so.
    holds = false;
  }
}

export const isKept = () => holds;

/** Calls back when another window has written. */
export const onOther = (tell) => addEventListener('storage', (e) => (e.key === KEY || e.key === null) && catchUp() && tell());

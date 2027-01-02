// What this phone keeps between visits, as one JSON text in localStorage, written the moment it changes: who plays, their
// points, the round under way, the words already seen, the choices. Packs people write are records, so they are on every
// device. Each person signed in on this phone has their own: `who` is their id, and the owner's is empty.
const APP = 'sorethumb';
const WHO = `${APP}.who`;

const FRESH = {
  players: [1, 2, 3, 4].map((id) => ({ id, name: '' })),
  next: 5, // the id of the next player to join
  points: {}, // by player
  off: [], // packs not played with
  help: 'pack', // what the sore thumb is told
  thumbs: 1,
  minutes: 0, // to talk, or 0 for as long as they like
  buzz: true,
  seen: {}, // the words shown since each pack began again, by pack
  round: null, // the round under way, or the last one while its end is on the screen
  met: false, // a round has been played to its end
  texts: {}, // what was typed as a pack and is not known to be saved, by the pack's id, or `new`: name, words, and the version it was typed over
};

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // No room, or not allowed: the game goes on and is not there next time.
  }
};

let who = read(WHO) ?? '';
const key = () => `${APP}:${who}`;

export function load() {
  const kept = { ...structuredClone(FRESH), ...read(key()) };
  // One text that cannot be read must not keep the others, or the packs, from being opened.
  kept.texts = Object.fromEntries(Object.entries(kept.texts ?? {}).filter(([, text]) => typeof text?.name === 'string' && typeof text.words === 'string'));
  return kept;
}
export const save = (kept) => write(key(), kept);
/** Whether what another window wrote is this person's. */
export const mine = (changed) => changed === key();

/** Tells who is signed in. True when it is somebody else than before, whose own things are to be loaded. */
export function signedIn(id) {
  if (who === (id ?? '')) return false;
  who = id ?? '';
  write(WHO, who);
  return true;
}

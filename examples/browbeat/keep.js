// What this phone keeps between visits, as one JSON text in localStorage, written the moment it changes: a round in the
// middle, the cards already seen, the choices. Decks people write are records, so they are on every device.
const KEY = 'browbeat';

const FRESH = {
  seconds: 60,
  by: 'tilt', // or 'touch', when someone chose it
  seen: {}, // the cards shown since each deck began again, by deck
  stars: [],
  hidden: [],
  teams: { names: ['Team 1', 'Team 2', 'Team 3', 'Team 4'], scores: [0, 0, 0, 0], count: 0, turn: 0 },
  round: null, // the round under way
  result: null, // the round just ended, until the next one or a deck is chosen
  met: false, // a round has been played to its end
  draft: null, // a deck being written
};

export function load() {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { ...structuredClone(FRESH), ...kept };
  } catch {
    return structuredClone(FRESH);
  }
}

export function save(kept) {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // No room, or not allowed: the game goes on and is not there next time.
  }
}

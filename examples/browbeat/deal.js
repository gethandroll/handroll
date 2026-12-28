// Which card comes next. No card comes back until the whole deck has been seen, however many rounds and days that takes,
// and never twice in one round.

const key = (card) => card.toLowerCase();

/** The cards of a deck not seen since it was last begun again. */
export function unseen(cards, seen) {
  const gone = new Set(seen.map(key));
  return cards.filter((card) => !gone.has(key(card)));
}

/**
 * Takes a card at random. `seen` is what has been shown of this deck, and `round` what this round has shown.
 * Gives the card and the new `seen`; the card is null when this round has shown the whole deck.
 */
export function draw(cards, seen, round, random = Math.random) {
  let left = unseen(cards, seen);
  if (!left.length) {
    // The deck begins again, without the cards of this round.
    seen = round;
    left = unseen(cards, seen);
  }
  if (!left.length) return { card: null, seen };
  const card = left[Math.floor(random() * left.length)];
  return { card, seen: [...seen, card] };
}

export const MOST_CARDS = 400;
export const LONGEST = 40;

/** What someone typed as a deck: a card a line, or commas between, with blanks and repeats left out. */
export function readCards(text) {
  const cards = new Map();
  for (const part of text.split(/[\n,]/)) {
    const card = part.trim().replace(/\s+/g, ' ');
    if (card && !cards.has(key(card))) cards.set(key(card), card);
  }
  return [...cards.values()];
}

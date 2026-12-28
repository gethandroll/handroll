// What the phone says to someone learning, or who asks for a hint: Vera's advice on the player's own view, in words.
import { best, meldsIn, nameOf, pointsOf, rankOf, RANKS, suitOf, SUITS } from './gin.js';
import { advise } from './players.js';

const the = (card) => `the ${nameOf(card).toLowerCase()}`;
/** How often, from 0 to 1, in words. */
const often = (part) => (part > 0.94 ? 'almost every time' : part < 0.06 ? 'almost never' : `about ${Math.round(part * 10)} times in 10`);
const plural = (rank) => `${RANKS[rank].toLowerCase()}${rank === 5 ? 'es' : 's'}`;

/** The set or run a card would be in, in words, or null. */
function joins(card, hand) {
  const meld = best([...hand, card]).melds.find((m) => m.includes(card));
  if (!meld) return null;
  return rankOf(meld[0]) === rankOf(meld[1]) ? `makes ${meld.length === 4 ? 'four' : 'a set of'} ${plural(rankOf(card))}` : `makes a run of ${SUITS[suitOf(card)]}`;
}

/** Whether a card has a neighbour or its like among others, which may still become a set or run. */
const hopes = (card, others) => others.some((c) => rankOf(c) === rankOf(card) || (suitOf(c) === suitOf(card) && Math.abs(c - card) < 3));

/** The move to make now, and why. */
export function hint(view, who, learning = false) {
  const { move: better, card: low, count, wins } = advise(view);
  // Someone learning knocks as soon as they may, to see how a hand ends.
  const move = learning && count !== undefined ? `k${low}` : better;
  const { hand, pile, phase } = view;
  const up = pile[pile.length - 1];
  if (phase === 'stock') return { move, text: 'You both passed, so draw from the pack.' };
  if (move === 'b') return { move, text: 'All eleven cards are in sets and runs. That is big gin!' };
  if (phase !== 'throw') {
    if (move === 'u') return { move, text: `Take ${the(up)}: it ${joins(up, hand) ?? 'counts less than what you can throw for it'}.` };
    const why = hopes(up, hand) ? `${the(up)} finishes nothing yet, and taking it shows ${who} what you collect` : `${the(up)} goes with nothing you hold`;
    return { move, text: `${why[0].toUpperCase()}${why.slice(1)}. ${phase === 'offer' ? 'Pass' : 'Draw from the pack'}.` };
  }
  const card = Number(move.slice(1));
  if (learning && move[0] === 'k' && count) return { move, text: `Your loose cards can count ${count} now, so you may knock. That ends the hand: both sides show their cards, and the one with less loose wins.` };
  if (move[0] === 'k') return { move, text: count ? `Knock. Your loose cards will count ${count}, and that should beat ${who} ${often(wins)}.` : 'Nothing is loose. That is gin!' };
  const others = best(hand).loose.filter((c) => c !== card);
  const points = pointsOf(card);
  let text = meldsIn(hand).some((m) => m.includes(card))
    ? `Throw ${the(card)}: the rest is worth more without it.`
    : hopes(card, others)
      ? `Throw ${the(card)}: of what is loose it helps you least.`
      : `Throw ${the(card)}: it goes with nothing and counts ${points}.`;
  if (count !== undefined) text += ` You could knock with ${count}: that would beat ${who} ${often(wins)}, but an undercut costs you 25 and more, so going on looks better.`;
  return { move, text };
}

/** The two things to know before the first card, for the hand that teaches. */
export function opening(hand) {
  const { melds, loose, count } = best(hand);
  const done = melds.length ? 'The ones with a bar under them are done.' : 'You have none yet.';
  return [
    `These ten cards are yours. Collect sets, like three kings, and runs, like 4 5 6 of one suit. ${done}`,
    `The other ${loose.length} are loose. Loose cards count against you: their number, a face 10, an ace 1. Yours count ${count}. Get to 10 or less and you may knock.`,
  ];
}

/** How to do what the hint says, for someone doing it the first time. */
export function how(move) {
  if (move === 'p') return '';
  if (move === 's') return 'Tap the pack, or the button below.';
  if (move === 'u') return 'Tap it, or the button below.';
  if (move[0] === 't') return 'Tap it to lift it, then tap it again.';
  return 'Tap the button twice: knock, knock.';
}

/** What the end of the hand that teaches says. */
export function lesson(end) {
  if (end.how === 'none') return 'The pack ran out, so nobody scores. That is rare.';
  if (end.how === 'undercut') return 'An undercut: whoever did not knock had as little loose, or less. That wins the difference and 25 more.';
  if (end.how === 'knock') return 'The difference is the score. With nothing loose at all it is gin, which wins 25 more. A game goes to 100.';
  return 'Gin: nothing loose at all. It wins what the other side has loose, and 25 more. A game goes to 100.';
}


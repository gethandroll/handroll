// The phone as a player. It is given the dice on the table, the throws left and its own sheet, and nothing else: there is
// no way in here to the secret the dice come from (fair.js), so it plays the odds as anyone does.
import { BOXES, EXTRA, isExtra, scoreOf } from './rules.js';

/** How the phone plays, and what each way scores on average, over 20,000 games alone. */
export const LEVELS = [
  { id: 'easy', name: 'Easy', average: 189 },
  { id: 'steady', name: 'Steady', average: 215 },
  { id: 'sharp', name: 'Sharp', average: 244 },
];

/** What Sharp thinks an open box is worth keeping for later, so that it does not spend a good one on a poor throw. */
export const WORTH = { ones: 6.5, twos: 8, threes: 6, fours: 11.5, fives: 13, sixes: 17, trio: 22.5, quartet: 14.5, trio_duo: 20, short_run: 27, long_run: 25, five_bones: 10, anything: 28 };
/** And what a point more or less than three of a number is worth to it beside the point itself, for the bonus. */
export const PULL = 2;

const NONE = Object.fromEntries(BOXES.map(({ id }) => [id, 0]));

/** What filling a box with these dice is worth to a way of playing. */
const worthOf = (id, face, score, worth, pull) => score - worth[id] + (face ? pull * (score - 3 * face) : 0);
const best = (list, value) => list.reduce((a, b) => (value(b) > value(a) ? b : a));

// Five dice or fewer whose order does not matter: 462 handfuls, the smaller first and each with its place in the list.
const nameOf = (dice) => dice.toSorted().join('');
const HANDS = [[]];
for (let from = 0, n = 1; n <= 5; n++) {
  const to = HANDS.length;
  for (; from < to; from++) for (let f = HANDS[from].at(-1) ?? 1; f <= 6; f++) HANDS.push([...HANDS[from], f]);
}
const PLACE = new Map(HANDS.map((dice, i) => [nameOf(dice), i]));
const FIVES = HANDS.findIndex((dice) => dice.length === 5); // where the handfuls of five begin
/** For each handful with fewer than five dice, the six it can become with one more. */
const NEXT = HANDS.slice(0, FIVES).map((dice) => [1, 2, 3, 4, 5, 6].map((f) => PLACE.get(nameOf([...dice, f]))));
/** Every way to keep some of five dice, as places, the most kept first. */
const KEEPS = Array.from({ length: 32 }, (_, bits) => [0, 1, 2, 3, 4].filter((i) => bits & (1 << i))).sort((a, b) => b.length - a.length);
/** For each handful of five, the handfuls that can be kept from it. */
const FROM = HANDS.slice(FIVES).map((dice) => [...new Set(KEEPS.map((places) => PLACE.get(nameOf(places.map((i) => dice[i])))))]);
/** For each handful of five, what it scores in every box. */
const SCORES = HANDS.slice(FIVES).map((dice) => BOXES.map(({ id }) => scoreOf(id, dice)));

/** From what each five dice is worth, what each handful kept is worth on average once the others are thrown. */
function hopes(worths) {
  const hope = new Float64Array(HANDS.length);
  hope.set(worths, FIVES);
  for (let i = FIVES - 1; i >= 0; i--) for (const next of NEXT[i]) hope[i] += hope[next] / 6;
  return hope;
}

/** The best places to keep: every way the throws left can fall, weighed by its chance, with the best box at the end of each. */
function weigh(dice, left, sheet, worth, pull) {
  const open = BOXES.flatMap(({ id, face }, i) => (sheet[id] === undefined ? [{ id, face, i }] : []));
  let hope = hopes(
    SCORES.map((scores, h) => {
      let most = -Infinity;
      for (const { id, face, i } of open) most = Math.max(most, worthOf(id, face, scores[i], worth, pull));
      return most + (isExtra(HANDS[FIVES + h], sheet) ? EXTRA : 0);
    }),
  );
  if (left === 2) hope = hopes(FROM.map((from) => from.reduce((most, i) => Math.max(most, hope[i]), -Infinity)));
  return best(KEEPS, (places) => hope[PLACE.get(nameOf(places.map((i) => dice[i])))]);
}

/** What someone new to the game does: goes on with the number there is most of. */
function most(dice) {
  const face = best([6, 5, 4, 3, 2, 1], (f) => dice.filter((d) => d === f).length);
  return [0, 1, 2, 3, 4].filter((i) => dice[i] === face);
}

/**
 * What the phone does with the dice on the table: `{ keep }`, the places to keep before it throws again, or `{ box }`.
 * @param {number[]} dice The five dice as they lie.
 * @param {number} left The throws it still has.
 * @param {Record<string, number>} sheet The boxes it has filled.
 * @param {string} level One of LEVELS.
 */
export function decide(dice, left, sheet, level) {
  const open = BOXES.filter(({ id }) => sheet[id] === undefined);
  const [worth, pull] = level === 'sharp' ? [WORTH, PULL] : [NONE, 0];
  const box = best(open, ({ id, face }) => worthOf(id, face, scoreOf(id, dice), worth, pull)).id;
  if (!left) return { box };
  if (level === 'easy' && scoreOf(box, dice) >= 25 && !['trio', 'quartet', 'anything'].includes(box)) return { box };
  const keep = level === 'easy' ? most(dice) : weigh(dice, left, sheet, worth, pull);
  return keep.length === 5 ? { box } : { keep };
}

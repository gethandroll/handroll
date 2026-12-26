// The dealer. Its promise, which the app states: the three pieces of a hand can always all be placed, in some order, on
// the cloth as it is when they are dealt. It is told three things and nothing else: the game's seed, how many hands came
// before, and the cloth. It is never given a score or a best, so it cannot lean on them.
//
// The game gets harder by the number of hands dealt and by nothing else. At first the draw is gentle, and of two hands that
// fit the smaller is dealt; later the draw turns to large and awkward pieces, and the first hand that fits is dealt.
import { SHAPES, SIZE, cleared, masksOf } from './board.js';

export const HAND = 3;

/** How often each shape is drawn, at the start of a game and once it is as hard as it gets. */
const FAMILY = [
  // shapes, first hand, hardest
  [[0], 8, 0], // single
  [[1, 2], 14, 1], // pairs
  [[3, 4], 18, 3], // strips of three
  [[5, 6], 10, 7], // strips of four
  [[7, 8], 2, 9], // strips of five
  [[9], 11, 5], // square of four
  [[10], 0.5, 11], // square of nine
  [[11, 12], 2, 10], // blocks of six
  [[13, 14, 15, 16], 18, 5], // small corners
  [[17, 18, 19, 20], 1, 13], // large corners
  [[21, 22, 23, 24, 25, 26, 27, 28], 9, 14], // hooks
  [[29, 30, 31, 32], 3, 11], // tees
  [[33, 34, 35, 36], 1.5, 13], // steps
];
/** Hands for which the draw stays as it starts and the smaller of two that fit is dealt. */
export const GENTLE = 25;
/** The hand from which the pieces are as large and awkward as they get. */
export const HARDEST = 100;

/** A stream of numbers in [0, 1) that is the same for the same two whole numbers (mulberry32). */
export function chance(/** @type {number} */ seed, /** @type {number} */ part) {
  let a = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(part + 1, 0xc2b2ae35);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Each shape's share of the draw in the hand numbered `deal`. */
export function weights(/** @type {number} */ deal) {
  const late = Math.min(1, Math.max(0, deal - GENTLE) / (HARDEST - GENTLE));
  const share = SHAPES.map(() => 0);
  for (const [shapes, first, last] of FAMILY) for (const s of shapes) share[s] = (first + (last - first) * late) / shapes.length;
  return share;
}

function draw(/** @type {number[]} */ share, /** @type {() => number} */ next) {
  let at = next() * share.reduce((a, b) => a + b, 0);
  for (let s = 0; s < share.length; s++) if ((at -= share[s]) < 0) return s;
  return 0;
}

/** Whether every shape of a hand can be placed, in some order, with the rows and columns that fill on the way coming off. */
export function placeable(/** @type {number} */ lo, /** @type {number} */ hi, /** @type {number[]} */ hand) {
  if (!hand.length) return true;
  return hand.some((shape, i) => {
    if (hand.indexOf(shape) !== i) return false; // the same shape again: already tried
    const rest = hand.filter((_, j) => j !== i);
    return SHAPES[shape].spots.some((s) => {
      if (s.lo & lo || s.hi & hi) return false;
      if (!rest.length) return true;
      const [a, b] = cleared(lo | s.lo, hi | s.hi);
      return placeable(a, b, rest);
    });
  });
}

/** How many squares a hand would cover. */
const sizeOf = (/** @type {number[]} */ hand) => hand.reduce((sum, shape) => sum + SHAPES[shape].cells.length, 0);

/** How many hands are drawn blind before the dealer builds one that fits piece by piece. */
const TRIES = 24;

/**
 * The hand numbered `deal` (from 0) of the game `seed`, for this cloth. Hands are drawn in an order the seed fixes, and
 * only those that can all be placed count: the first is dealt, or for the first hands of a game the smaller of the first two.
 * Two people on the same cloth of the day are dealt the same pieces, until one has a cloth that such a hand would not fit.
 */
export function dealHand(/** @type {number} */ seed, /** @type {number} */ deal, /** @type {number[]} */ cells) {
  const next = chance(seed, deal);
  const share = weights(deal);
  const [lo, hi] = masksOf(cells);
  /** @type {number[] | undefined} */
  let first;
  for (let i = 0; i < TRIES; i++) {
    const hand = Array.from({ length: HAND }, () => draw(share, next));
    // Three of one shape make a dull hand.
    if (hand.every((shape) => shape === hand[0]) || !placeable(lo, hi, hand)) continue;
    if (deal >= GENTLE) return hand;
    if (first) return sizeOf(hand) < sizeOf(first) ? hand : first;
    first = hand;
  }
  if (first) return first;
  // A crowded cloth. Each piece is drawn from those that fit after the last was placed, so the hand fits by the way it was
  // made. There is always one: with no line full there are at least eight bare squares, and a single fits any.
  const hand = [];
  let [a, b] = [lo, hi];
  while (hand.length < HAND) {
    const open = SHAPES.map((shape) => shape.spots.filter((s) => !(s.lo & a) && !(s.hi & b)));
    const shape = draw(
      share.map((w, s) => (open[s].length ? w : 0)),
      next,
    );
    const spot = open[shape][Math.floor(next() * open[shape].length)];
    hand.push(shape);
    [a, b] = cleared(a | spot.lo, b | spot.hi);
  }
  return hand;
}

/**
 * The cloth of the day before a piece is placed: one small shape sewn into each quarter, turned a quarter each time, so
 * that it looks like a quilt block. No line is full.
 */
export function patternFor(/** @type {number} */ seed) {
  const next = chance(seed, -2);
  const half = SIZE / 2;
  for (;;) {
    const motif = [[Math.floor(next() * half), Math.floor(next() * half)]];
    while (motif.length < 4) {
      const [r, c] = motif[Math.floor(next() * motif.length)];
      const [dr, dc] = [[0, 1], [1, 0], [0, -1], [-1, 0]][Math.floor(next() * 4)];
      const square = [r + dr, c + dc];
      if (square.some((n) => n < 0 || n >= half) || motif.some(([a, b]) => a === square[0] && b === square[1])) continue;
      motif.push(square);
    }
    const cells = Array.from({ length: SIZE * SIZE }, () => 0);
    const fabric = Math.floor(next() * 4);
    for (let quarter = 0; quarter < 4; quarter++)
      for (const [r, c] of motif) {
        let [y, x] = [r, c];
        for (let q = 0; q < quarter; q++) [y, x] = [x, SIZE - 1 - y];
        cells[y * SIZE + x] = (quarter + 1) * 8 + ((fabric + (quarter % 2) * 4) % 8);
      }
    const lines = Array.from({ length: SIZE }, (_, i) => i);
    // At most five of a line's eight, so that a day never starts one piece from a clear by luck.
    if (lines.every((i) => lines.filter((j) => cells[i * SIZE + j]).length <= 5 && lines.filter((j) => cells[j * SIZE + i]).length <= 5)) return cells;
  }
}

// The rules of a game: place, clear, score, deal, lose, undo, keep. A game is a plain object that a move replaces and never
// changes, so the one before is there for the undo and the whole can be written down as it is.
import { SHAPES, SIZE, fits, fullLines, sewn, spotsFor, squaresOf } from './board.js';
import { HAND, dealHand, patternFor } from './dealer.js';

/** Pieces that may go by without a clear before a run ends, and the most a run multiplies by. */
export const RUN_PIECES = 3;
export const RUN_MOST = 5;
/** Points for leaving the whole cloth bare. */
export const BARE = 100;

/** Points for lines cleared by one piece, before the run: 10, 30, 60, 100, 150. */
export const linePoints = (/** @type {number} */ lines) => 5 * lines * (lines + 1);

/**
 * @typedef {object} Game
 * @property {string} day The date of a cloth of the day, or '' for an endless game.
 * @property {number} seed
 * @property {number[]} cells The cloth (board.js).
 * @property {(number | null)[]} hand The three slots: a shape, or null once placed.
 * @property {number} deal Which hand this is, from 0.
 * @property {number} stamp The number the last piece was sewn on under.
 * @property {number} score
 * @property {number} run Clears in the run under way, 0 for none.
 * @property {number} since Pieces placed since the last clear.
 * @property {number} placed Pieces placed.
 * @property {number} lines Rows and columns cleared.
 * @property {boolean} counted Whether this game's score was taken as the day's first try.
 * @property {boolean} undone Whether the game's one undo is used.
 * @property {Game | null} before The game before the last piece, or null.
 */

/** @returns {Game} */
export function newGame(/** @type {number} */ seed, day = '') {
  const cells = day ? patternFor(seed) : Array.from({ length: SIZE * SIZE }, () => 0);
  return {
    day,
    seed,
    cells,
    hand: dealHand(seed, 0, cells),
    deal: 0,
    stamp: day ? 4 : 0,
    score: 0,
    run: 0,
    since: 0,
    placed: 0,
    lines: 0,
    counted: false,
    undone: false,
    before: null,
  };
}

/** The seed of a day's cloth, the same on every phone. */
export const daySeed = (/** @type {string} */ day) => Number(day.replaceAll('-', ''));

/** What a run multiplies a clear by. */
export const times = (/** @type {number} */ run) => Math.min(RUN_MOST, Math.max(1, run));

/**
 * Places the piece of a slot. Null when it does not fit there, or the slot is empty, and then nothing has happened. Else the
 * next game and what the move did, for the screen and the sound.
 */
export function place(/** @type {Game} */ game, /** @type {number} */ slot, /** @type {number} */ row, /** @type {number} */ col) {
  const shape = game.hand[slot];
  if (shape == null || !fits(game.cells, shape, row, col)) return null;
  const stamp = game.stamp + 1;
  const full = sewn(game.cells, shape, row, col, stamp * 8 + SHAPES[shape].fabric);
  const lines = fullLines(full);
  const count = lines.rows.length + lines.cols.length;
  const off = squaresOf(lines).map((i) => ({ i, value: full[i] }));
  const cells = count ? full.map((v, i) => (off.some((o) => o.i === i) ? 0 : v)) : full;

  // Rows and columns come off together: one that crosses another counts in both.
  const run = count ? game.run + 1 : game.since + 1 >= RUN_PIECES ? 0 : game.run;
  const bare = count > 0 && cells.every((v) => !v);
  const points = SHAPES[shape].cells.length + linePoints(count) * times(run) + (bare ? BARE : 0);

  let hand = game.hand.map((s, i) => (i === slot ? null : s));
  let deal = game.deal;
  const dealt = hand.every((s) => s === null);
  if (dealt) hand = dealHand(game.seed, ++deal, cells);

  /** @type {Game} */
  const next = {
    ...game,
    cells,
    hand,
    deal,
    stamp,
    score: game.score + points,
    run,
    since: count ? 0 : game.since + 1,
    placed: game.placed + 1,
    lines: game.lines + count,
    before: game.undone ? null : { ...game, before: null },
  };
  return { game: next, did: { slot, shape, row, col, full, ...lines, count, off, points, run, bare, dealt, over: over(next) } };
}

/** Which slots hold a piece that fits somewhere now. One that does not may fit once another has cleared a line. */
export const usable = (/** @type {Game} */ game) => game.hand.map((shape) => shape != null && spotsFor(game.cells, shape).length > 0);

/** A game is lost only when not one piece left in the hand fits anywhere. */
export const over = (/** @type {Game} */ game) => !usable(game).includes(true);

/** Takes back the last piece, once a game: the cloth, the hand, the score and the run. Null when it cannot. */
export const undo = (/** @type {Game} */ game) => (game.before && !game.undone ? { ...game.before, undone: true } : null);

const whole = (/** @type {unknown} */ n, most = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && Number(n) >= 0 && Number(n) <= most;

/** A game as it was kept, or null when what is there is not one: from another version, cut short or changed by hand. */
export function revive(/** @type {any} */ kept) {
  if (!kept || typeof kept !== 'object') return null;
  const { day, seed, cells, hand, undone, before } = kept;
  if (typeof day !== 'string' || typeof undone !== 'boolean' || typeof kept.counted !== 'boolean') return null;
  if (![seed, kept.deal, kept.stamp, kept.score, kept.run, kept.since, kept.placed, kept.lines].every((n) => whole(n))) return null;
  if (!Array.isArray(cells) || cells.length !== SIZE * SIZE || !cells.every((v) => whole(v))) return null;
  if (!Array.isArray(hand) || hand.length !== HAND || !hand.every((s) => s === null || whole(s, SHAPES.length - 1)) || hand.every((s) => s === null)) return null;
  const past = before == null ? null : revive(before);
  if (before != null && !past) return null;
  return /** @type {Game} */ ({ ...kept, before: past });
}

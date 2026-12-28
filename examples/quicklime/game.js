// A puzzle under way, or a free world: what is poured, what is left to pour, and whether it is solved. The app and the tests
// play it the same way, a tick at a time, and what a player did is kept as pens, from which the same game can be run again.
import { build } from './build.js';
import { HEIGHT, HZ, WIDTH } from './engine.js';
import { NUMBER, SUBSTANCES } from './substances.js';

/** How often the goals are looked at, and how long they must all be true, in ticks. */
const LOOK = 6;
const KEEP = HZ;
/** A recorded answer ends this long after its last stroke if nothing has come of it. */
export const PATIENCE = 60 * HZ;

/**
 * Where the finger is during one tick: the substance, the brush and the place, or null when it is up.
 * @typedef {{ with: string, r: number, x: number, y: number } | null} Pen
 */

/** @param {any} engine @param {any} puzzle A puzzle, or for free play only `{ build }`. */
export function createGame(engine, puzzle, seed = 1) {
  const free = !puzzle.goals;
  const goals = puzzle.goals ?? [];
  let left = { ...puzzle.give };
  let ticks = 0;
  let held = 0;
  let solved = false;
  /** What had been poured when the goals were first all met: what a finger still pours after that is not counted. */
  let cost = 0;
  let last = null;
  let filled = 0;
  let log = [];
  let met = goals.map(() => 0);

  const start = () => {
    if (puzzle.build) build(engine, puzzle.build, seed);
    for (const box of puzzle.open?.length ? [[0, 0, 208, 288]] : []) engine.shut(box);
    for (const box of puzzle.open ?? []) engine.shut(box, false);
    for (const box of puzzle.closed ?? []) engine.shut(box);
  };
  start();

  /** What a goal has now, and how far that is on the way, 0 to 1. */
  function measure(goal) {
    if (goal.hotter !== undefined || goal.colder !== undefined) {
      const now = engine.mean(goal.in, goal.of ? NUMBER[[goal.of].flat()[0]] : 0);
      const want = goal.hotter ?? goal.colder;
      return { now, part: (goal.hotter !== undefined ? now >= want : now <= want) ? 1 : Math.min(0.99, Math.max(0, (now - 20) / (want - 20))) };
    }
    const now = [goal.of].flat().reduce((sum, id) => sum + engine.count(NUMBER[id], goal.in), 0);
    if (goal.least !== undefined) return { now, part: Math.min(1, now / goal.least) };
    return { now, part: now <= goal.most ? 1 : Math.min(0.99, (goal.most + 1) / now) };
  }

  const sum = () => Object.values(used()).reduce((a, b) => a + b, 0);
  const used = () => Object.fromEntries(Object.entries(puzzle.give ?? {}).map(([id, most]) => [id, most - left[id]]));

  return {
    /** Runs a tick with the finger where `pen` says. Gives how awake the world is, as the engine's `step` does. @type {(pen: Pen) => number} */
    tick(pen) {
      if (pen && (free || left[pen.with] > 0)) {
        const from = last && last.with === pen.with ? last : pen;
        filled = engine.pour(NUMBER[pen.with], from.x, from.y, pen.x, pen.y, pen.r, free ? undefined : left[pen.with]);
        if (!free) left[pen.with] -= filled;
      } else filled = 0;
      if (!free && !solved && (pen?.x !== last?.x || pen?.y !== last?.y || pen?.with !== last?.with || pen?.r !== last?.r))
        log.push(pen ? [ticks, NUMBER[pen.with], pen.r, pen.x, pen.y] : [ticks]);
      last = pen;
      const awake = engine.step();
      ticks++;
      if (!free && !solved && ticks % LOOK === 0) {
        met = goals.map((goal) => measure(goal).part);
        const all = met.every((part) => part >= 1);
        if (all && !held) cost = sum();
        held = all ? held + LOOK : 0;
        solved = held >= KEEP;
      }
      // Goals that are met but not yet for long enough keep the clock going in a world that is already still.
      return awake || (held && !solved ? 1 : 0);
    },
    goals: () => goals.map((goal, i) => ({ ...goal, ...measure(goal), met: met[i] >= 1 })),
    /** How long the goals have all been met, 0 to 1. */
    get holding() { return Math.min(1, held / KEEP); },
    get solved() { return solved; },
    get ticks() { return ticks; },
    get left() { return left; },
    /** How many cells the last tick poured: none, for a finger over stone or past the stripes. */
    get filled() { return filled; },
    used,
    /** How many cells it has taken. */
    spent: () => (solved ? cost : sum()),
    /** What was done, for `replay`. */
    get log() { return log; },
    /** Everything, to go back to with `restore`. */
    snapshot: () => ({ state: engine.snapshot(), left: { ...left }, ticks, held, cost, log: log.length }),
    /** The same with the log itself, for another day. */
    whole: () => ({ state: engine.snapshot(), left: { ...left }, ticks, held, cost, log: structuredClone(log) }),
    restore(kept) {
      engine.restore(kept.state);
      left = { ...kept.left };
      ({ ticks, held, cost } = kept);
      // From this game its length is enough; from a game of another day, all of it.
      log = Array.isArray(kept.log) ? [...kept.log] : log.slice(0, kept.log);
      // Kept with the finger down, the log ends in a pour, and the next tick has to write that it stopped.
      last = penOf(log.at(-1));
      solved = false;
      met = goals.map((goal) => measure(goal).part);
    },
  };
}

/** The longest recorded game that is shown, in ticks: an hour. And the widest brush there is. */
const LONGEST = 3600 * HZ;
export const WIDEST = 12;

/**
 * Reads the log of a solve's record, which something else than this app may have written. Gives the moves, or null for one
 * that this app could not have made: a brush as wide as the world would hold the page up for ever.
 */
export function readLog(text, puzzle) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    return null;
  }
  const within = (n, most) => Number.isInteger(n) && n >= 0 && n <= most;
  let before = 0;
  const fine = (move) => {
    if (!Array.isArray(move) || !within(move[0], LONGEST) || move[0] < before) return false;
    before = move[0];
    if (move.length === 1) return true;
    const [, k, r, x, y] = move;
    return move.length === 5 && within(k, SUBSTANCES.length - 1) && Object.hasOwn(puzzle.give, SUBSTANCES[k].id) && within(r, WIDEST) && within(x, WIDTH - 1) && within(y, HEIGHT - 1);
  };
  return Array.isArray(log) && log.length && log.every(fine) ? log : null;
}

/** The pen that a move of a log is. */
const penOf = (move) => (move?.length > 1 ? { with: SUBSTANCES[move[1]].id, r: move[2], x: move[3], y: move[4] } : null);

/** Gives the pen of each tick of a recorded game. */
export function replay(log) {
  let at = 0;
  let pen = null;
  return (tick) => {
    while (at < log.length && log[at][0] <= tick) pen = penOf(log[at++]);
    return pen;
  };
}

/**
 * Gives the pen of each tick of an answer written by hand: strokes such as
 * `{ at: 30, with: 'water', r: 5, from: [40, 20], to: [90, 20], for: 60 }`, with ticks for `at` and `for`.
 */
export function strokes(answer) {
  return (tick) => {
    for (const { at, with: id, r = 4, from, to = from, for: long = 1 } of answer) {
      if (tick < at || tick >= at + long) continue;
      const part = long > 1 ? (tick - at) / (long - 1) : 0;
      return { with: id, r, x: Math.round(from[0] + (to[0] - from[0]) * part), y: Math.round(from[1] + (to[1] - from[1]) * part) };
    }
    return null;
  };
}

/** The tick after which an answer has nothing more to do. */
export const ends = (answer) => Math.max(0, ...answer.map((s) => s.at + (s.for ?? 1)));

/** Plays an answer to its end. Gives the tick it was solved at, or null, and the game. */
export function tryAnswer(engine, puzzle, answer, seed = 1) {
  const game = createGame(engine, puzzle, seed);
  const pen = strokes(answer);
  const until = ends(answer) + PATIENCE;
  while (!game.solved && game.ticks < until) if (!game.tick(pen(game.ticks)) && game.ticks > ends(answer)) break;
  return { solved: game.solved ? game.ticks : null, game };
}

// The computer player, off the page's thread so the board answers while it thinks. It loads the engine (engine.ts, made
// into WebAssembly and kept as text in engine-wasm.js, since an example's files are text) and answers the page's questions,
// one message each: { id, ask, ... } in, { id, answer } or { id, part } or { id, error } out.
import { WASM } from './engine-wasm.js';
import { level } from './levels.js';
import { chance, choose, habits, odds } from './people.js';
import { after, fromOf, Game, nameOf, read, START, toOf, write } from './rules.js';

const PIECES = 'PNBRQKpnbrqk';
const BECOMES = ' nbrq';
const EVER = 1e9;
/** For so many moves the strongest players vary what they play. */
const OPENING = 8;

const number = (move) => fromOf(move) | (toOf(move) << 6) | (move[4] ? BECOMES.indexOf(move[4]) << 12 : 0);
const text = (m) => nameOf(m & 63) + nameOf((m >> 6) & 63) + BECOMES[m >> 12].trim();

/** The engine from its bytes, with positions and moves given as rules.js writes them. */
export function engine(bytes) {
  const e = new WebAssembly.Instance(new WebAssembly.Module(bytes), { engine: { now: () => performance.now() } }).exports;
  const lineOf = () => Array.from({ length: e.lineLength() }, (_, i) => text(e.lineMove(i)));
  return {
    raw: e,
    set(fen, moves = []) {
      const p = read(fen);
      e.clear();
      p.board.forEach((piece, sq) => piece && e.put(PIECES.indexOf(piece), sq));
      e.ready(p.turn === 'b' ? 1 : 0, ['K', 'Q', 'k', 'q'].reduce((n, c, i) => n + (p.castle.includes(c) ? 1 << i : 0), 0), p.ep, p.half);
      for (const m of moves) e.play(number(m));
    },
    /** The best move within so many nodes and milliseconds: { move, score, line }. `move` is '' when there is none. */
    best(nodes, ms = EVER) {
      const m = e.search(60, nodes, ms);
      return m ? { move: text(m), score: e.score(), line: lineOf() } : { move: '', score: 0, line: [] };
    },
    /** Every legal move, and its scores at each of the depths: { moves, looks }. A look that takes too long is the one before. */
    looks(depths, ms = EVER) {
      const n = e.roots();
      const moves = Array.from({ length: n }, (_, i) => text(e.rootMove(i)));
      const until = performance.now() + ms;
      const looks = [];
      for (const depth of depths) {
        const done = e.scan(depth, 500, EVER, looks.length ? until - performance.now() : EVER);
        const by = new Map(Array.from({ length: n }, (_, i) => [text(e.rootMove(i)), e.rootScore(i)]));
        looks.push(done ? moves.map((m) => by.get(m)) : looks[looks.length - 1]);
      }
      return { moves, looks };
    },
  };
}

/** The move a level makes. `roll`, from 0 to 1, is the chance in it. */
export function reply(brain, { fen = START, moves, level: id, roll = Math.random() }) {
  const { way, depths, nodes } = level(id);
  brain.set(fen, moves);
  brain.raw.forget();
  if (!way) {
    if (moves.length >= OPENING) return brain.best(nodes, 900).move;
    // Always the best move would be the same game every time: early on, any move about as good will do.
    const { moves: all, looks } = brain.looks([1, 3], 700);
    const last = looks[looks.length - 1];
    const good = all.filter((_, i) => last[i] >= Math.max(...last) - 25);
    return good[Math.floor(roll * good.length) % good.length];
  }
  const position = moves.reduce(after, read(fen));
  const seen = brain.looks(depths, 700);
  if (seen.moves.length === 1) return seen.moves[0];
  return choose(seen.moves, odds(habits(position, seen.moves, seen.looks, moves), way), roll);
}

/** How much each look takes when a game is gone through: a first pass over all of it, then a longer one where it matters. */
const QUICK = 20_000;
const LONG = 100_000;

/**
 * Goes through a game, a move at a time, so the worker can answer something else between two. Gives, for each position, the
 * score for White, and for each move what it cost its player in chances to win, from 0 to 1.
 */
export async function* readThrough(brain, { fen = START, moves }) {
  const game = new Game([], fen);
  const looks = [];
  brain.raw.forget();
  for (let i = 0; i <= moves.length; i++) {
    const { end } = game;
    if (end) looks.push({ move: '', line: [], score: end.how === 'mate' ? -30_000 : 0 });
    else {
      // Without the moves before it: a position that came up once already is not yet a draw, and the search takes it for one.
      brain.set(write(game.now));
      looks.push(brain.best(QUICK));
    }
    if (i < moves.length) game.add(moves[i]);
    yield { done: i + 1, of: moves.length + 1 };
  }
  const costOf = (i) => (looks[i].move === moves[i] ? 0 : Math.max(0, chance(looks[i].score) - chance(-looks[i + 1].score)));
  // The dearest moves of each side are looked at again for longer, so that nobody is told off for a mistake of the engine's.
  const costs = moves.map((_, i) => costOf(i));
  for (const side of [0, 1]) {
    const worst = costs.map((cost, i) => ({ cost, i })).filter(({ cost, i }) => i % 2 === side && cost > 0.05).sort((a, b) => b.cost - a.cost).slice(0, 6);
    for (const { i } of worst) {
      for (const k of [i, i + 1])
        if (looks[k].move && !looks[k].long) {
          brain.set(write(game.positions[k]));
          looks[k] = { ...brain.best(LONG), long: true };
        }
      yield { done: moves.length + 1, of: moves.length + 1 };
    }
  }
  return {
    scores: looks.map(({ score }, i) => (i % 2 === (read(fen).turn === 'b' ? 1 : 0) ? score : -score)),
    costs: moves.map((_, i) => costOf(i)),
    looks: looks.map(({ move, score, line }) => ({ move, score, line })),
  };
}

const breath = () => new Promise((resolve) => setTimeout(resolve));

const ASKS = {
  move: (brain, about) => reply(brain, about),
  best(brain, { fen = START, moves = [], nodes = 150_000, ms = 700 }) {
    brain.set(fen, moves);
    return brain.best(nodes, ms);
  },
  async game(brain, about, tell) {
    const reading = readThrough(brain, about);
    for (;;) {
      const { done, value } = await reading.next();
      if (done) return value;
      tell(value);
      await breath();
    }
  },
};

if (typeof WorkerGlobalScope !== 'undefined') {
  let brain;
  onmessage = async ({ data: { id, ask, ...about } }) => {
    try {
      brain ??= engine(Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0)));
      postMessage({ id, answer: await ASKS[ask](brain, about, (part) => postMessage({ id, part })) });
    } catch (error) {
      postMessage({ id, error: String(error?.message ?? error) });
    }
  };
}

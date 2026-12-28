// How a level picks its move. A weak player does not play a good move and now and then a random one: they see what is in
// front of them, take what they can, and miss what comes two moves later. So the engine scores every legal move at four
// depths, from "how it looks at once" to "after three more moves", and each level weighs those looks, and habits such as
// taking back or running from an attack, the way players of one strength did in thousands of real games.
// scripts/longgame/people.py fitted the weights (each level's `way`, in levels.js) and says how close each level comes to its players.
import { after, attackers, fromOf, inCheck, kingOf, other, sideOf, toOf } from './rules.js';

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
/** The chance of winning that a score stands for, from 0 to 1. A pawn up is about 0.59. */
export const chance = (score) => 1 / (1 + Math.exp(-0.00368208 * Math.max(-3000, Math.min(3000, score))));

const steps = (a, b) => Math.max(Math.abs((a >> 3) - (b >> 3)), Math.abs((a & 7) - (b & 7)));
const middle = (sq) => 3.5 - Math.max(Math.abs((sq & 7) - 3.5), Math.abs((sq >> 3) - 3.5));

/** What a player goes by, for each move: `looks` are the engine's scores of it at each depth, and `last` the moves before. */
export function habits(position, moves, looks, last = []) {
  const { board, turn, full } = position;
  const them = other(turn);
  const tops = looks.map((scores) => Math.max(...scores.map(chance)));
  const most = looks.map((scores) => Math.max(...scores));
  const theirs = last[last.length - 1];
  const mine = last[last.length - 2];
  const king = kingOf(board, them);
  const forward = turn === 'w' ? 1 : -1;
  const threatened = new Map();
  const inDanger = (sq) => {
    if (!threatened.has(sq)) {
      const by = attackers(board, sq, them);
      const worth = VALUE[board[sq].toLowerCase()];
      threatened.set(sq, by.length > 0 && worth > 0 && (!attackers(board, sq, turn, true) || by.some((a) => VALUE[board[a].toLowerCase()] < worth && board[a].toLowerCase() !== 'k')));
    }
    return threatened.get(sq);
  };
  return moves.map((move, i) => {
    const [from, to] = [fromOf(move), toOf(move)];
    const type = board[from].toLowerCase();
    const took = board[to] || (type === 'p' && to === position.ep ? 'p' : '');
    const next = after(position, move);
    const by = attackers(next.board, to, them);
    const worth = VALUE[(move[4] ?? type)];
    const hangs = type !== 'k' && by.length > 0 && (!attackers(next.board, to, turn, true) || by.some((a) => VALUE[next.board[a].toLowerCase()] < worth && next.board[a].toLowerCase() !== 'k'));
    const castles = type === 'k' && Math.abs(to - from) === 2;
    const home = from >> 3 === (turn === 'w' ? 0 : 7);
    return [
      ...looks.map((scores, d) => tops[d] - chance(scores[i])),
      // The same in pieces: a rook ahead or two is all one in chances, and a player still tells them apart.
      ...looks.map((scores, d) => Math.min(5, (most[d] - scores[i]) / 1000)),
      took ? VALUE[took.toLowerCase()] / 9 : 0,
      took ? 1 : 0,
      theirs && toOf(theirs) === to && took ? 1 : 0,
      inCheck(next) ? 1 : 0,
      castles ? 1 : 0,
      move[4] && move[4] !== 'q' ? 1 : 0,
      full <= 12 && home && (type === 'n' || type === 'b') ? 1 : 0,
      type === 'p' ? 1 : 0,
      type === 'k' && !castles ? 1 : 0,
      type === 'q' ? 1 : 0,
      full <= 10 && type === 'q' ? 1 : 0,
      ((to >> 3) - (from >> 3)) * forward < 0 ? 1 : 0,
      steps(from, to) / 7,
      inDanger(from) ? 1 : 0,
      hangs ? Math.max(0, worth - (took ? VALUE[took.toLowerCase()] : 0)) / 9 : 0,
      mine && toOf(mine) === from ? 1 : 0,
      mine && toOf(mine) === from && fromOf(mine) === to ? 1 : 0,
      (middle(to) - middle(from)) / 3,
      (steps(from, king) - steps(to, king)) / 7,
      theirs ? steps(to, toOf(theirs)) / 7 : 0,
      type === 'p' && full > 25 ? 1 : 0,
      type === 'p' && [0, 7].includes(from & 7) ? 1 : 0,
      sideOf(took) && by.length === 0 ? 1 : 0,
    ];
  });
}

/** The chance of each move for a player with these weights. */
export function odds(rows, way) {
  const pull = rows.map((row) => row.reduce((sum, x, i) => sum + x * way[i], 0));
  const top = Math.max(...pull);
  const parts = pull.map((p) => Math.exp(p - top));
  const all = parts.reduce((a, b) => a + b);
  return parts.map((p) => p / all);
}

/** One of the moves, by their odds. `roll` is from 0 to 1. */
export function choose(moves, chances, roll) {
  let left = roll;
  for (let i = 0; i < moves.length; i++) if ((left -= chances[i]) < 0) return moves[i];
  return moves[chances.indexOf(Math.max(...chances))];
}

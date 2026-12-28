// Says in words why a move went wrong and what the better one does. The engine only gives scores and lines of moves; what
// a learner can use is which piece fell, who attacked it and who should have guarded it. That is read off the board here,
// from the move played, the best answer to it and the move the engine prefers. No page and no engine: only positions.
import { after, attackers, fromOf, inCheck, kingOf, legal, NAMES, nameOf, other, san, sideOf, toOf } from './rules.js';

const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const worth = (piece) => WORTH[piece.toLowerCase()];
const word = (piece) => NAMES[piece.toLowerCase()];
/** Scores past this are a mate, and say how many moves away it is. */
const MATE = 29800;
/** Moves to a mate, for the side the score is for: 2 is "mate in 2", -1 is being mated by the next move. Null: no mate. */
export const mateIn = (score) => (Math.abs(score) < MATE ? null : Math.sign(score) * Math.ceil((30000 - Math.abs(score)) / 2));

/** By how much a score must be better than the pieces said to be won, in hundredths of a pawn. */
const MARGIN = 100;
const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const number = (n) => COUNTS[n] ?? String(n);
const listed = (names) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const capital = (text) => text[0].toUpperCase() + text.slice(1);

/** What a move takes, with taking in passing: a piece's letter, or ''. */
export const takes = (position, move) => {
  const to = toOf(move);
  if (position.board[to]) return position.board[to];
  return position.board[fromOf(move)].toLowerCase() === 'p' && to === position.ep ? (position.turn === 'w' ? 'p' : 'P') : '';
};

/** What `side` has gained along a line of moves, once no more is taken: { gain, at, lost, won }, `at` counting the moves. */
export function toll(position, line, side) {
  let gain = 0;
  let settled = { gain: 0, at: 0, lost: [], won: [] };
  const [lost, won] = [[], []];
  let now = position;
  for (let i = 0; i < line.length; i++) {
    const move = line[i];
    const took = takes(now, move);
    const mine = now.turn === side;
    if (took) {
      gain += mine ? worth(took) : -worth(took);
      (mine ? won : lost).push(took);
    }
    if (move[4]) gain += (mine ? 1 : -1) * (worth(move[4]) - 1);
    now = after(now, move);
    const next = line[i + 1];
    // A score is only counted where the next move neither takes, nor queens, nor answers a check.
    if (!next || !(takes(now, next) || next[4] || inCheck(now))) if (gain !== settled.gain) settled = { gain, at: i + 1, lost: [...lost], won: [...won] };
  }
  return settled;
}

/** What the side to move is ahead by in pieces. */
const ahead = ({ board, turn }) => board.reduce((sum, p) => sum + (p && p.toLowerCase() !== 'k' ? (sideOf(p) === turn ? worth(p) : -worth(p)) : 0), 0);

/** The best captures of both sides from here on: { value, line }, `value` for the side to move once they are over. */
function captures(position, low, high, depth) {
  const checked = inCheck(position);
  const now = ahead(position);
  if (depth <= 0) return { value: now, line: [] };
  let best = { value: checked ? -100 : now, line: [] };
  if (best.value >= high) return best;
  const prize = (m) => {
    const took = takes(position, m);
    return (took ? 10 * worth(took) - worth(position.board[fromOf(m)]) / 10 : 0) + (m[4] ? worth(m[4]) : 0);
  };
  // In check anything that ends it goes, else only what takes or queens. The dearest prize first.
  const moves = legal(position).filter((m) => checked || prize(m));
  for (const move of moves.sort((a, b) => prize(b) - prize(a))) {
    const { value, line } = captures(after(position, move), -high, -Math.max(low, best.value), depth - 1);
    if (-value > best.value) best = { value: -value, line: [move, ...line] };
    if (best.value >= high) break;
  }
  return best;
}
/** A line of moves with the captures that follow it, until neither side gains by another. Before that nothing is counted. */
export const settled = (position, line) => [...line, ...captures(line.reduce(after, position), -200, 200, 8).line];

/** What pieces of one kind and another are called together: "a rook and two pawns". */
const some = (pieces) => listed(pieces.map(([type, n]) => `${n === 1 ? 'a' : number(n)} ${NAMES[type]}${n === 1 ? '' : 's'}`));

/**
 * What a line of moves comes to for `side`, by what stands on the board after it against what stood there before: { won,
 * paid, made }, each in words or ''. Pieces traded for their like are in none of them. `made` is what its pawns became.
 * Null when it comes out no better.
 */
export function haul(position, line, side) {
  const end = line.reduce(after, position).board;
  const count = (board, type, of) => board.filter((p) => p === (of === 'w' ? type.toUpperCase() : type)).length;
  const lost = (of) => {
    const less = Object.fromEntries([...'qrbnp'].map((type) => [type, count(position.board, type, of) - count(end, type, of)]));
    const made = [...'qrbn'].filter((type) => less[type] < 0).map((type) => [type, -less[type]]);
    // A pawn that became something is not a pawn lost.
    for (const [type, n] of made) [less[type], less.p] = [0, less.p - n];
    return { less, made };
  };
  const [mine, theirs] = [lost(side), lost(other(side))];
  const net = [...'qrbnp'].map((type) => [type, theirs.less[type] - mine.less[type]]);
  const value = (list) => list.reduce((sum, [type, n]) => sum + n * worth(type), 0);
  const gained = ({ made }) => made.reduce((sum, [type, n]) => sum + n * (worth(type) - 1), 0);
  if (theirs.made.length || value(net) + gained(mine) < 1) return null;
  return { won: some(net.filter(([, n]) => n > 0)), paid: some(net.filter(([, n]) => n < 0).map(([type, n]) => [type, -n])), made: some(mine.made) };
}
/** The same as what one does, or with an 's' what a move does: "win a rook for a knight", "gets a queen and wins a pawn". */
const doing = ({ won, paid, made }, s = '') => `${[made && `get${s} ${made}`, won && `win${s} ${won}`].filter(Boolean).join(' and ')}${paid ? ` for ${paid}` : ''}`;

export const saying = (got) => `In the end it ${doing(got, 's')}.`;
/** What a puzzle's answer comes to, told once it is found. Empty where the pieces do not say it. */
export function ending(position, line) {
  const got = line.length > 1 && haul(position, settled(position, line), position.turn);
  return got ? saying(got) : '';
}
/** What there is for the one to move, in a sentence that does not say which moves get it, nor what they win if not `told`. */
export function onOffer(position, line, told = true) {
  const end = line.reduce(after, position);
  if (inCheck(end) && !legal(end).length) return line.length === 1 ? 'You had checkmate in one move here.' : 'There is a checkmate to find here.';
  const got = told && haul(position, settled(position, line), position.turn);
  return got ? `There is a way to ${doing(got)} here.` : 'There is something better here.';
}

/** Whether a piece can really be won where it stands: nothing guards it, or something worth less attacks it. */
const winnable = (board, sq) => {
  const side = sideOf(board[sq]);
  const by = attackers(board, sq, other(side));
  return by.length > 0 && (!attackers(board, sq, side, true) || by.some((a) => worth(board[a]) < worth(board[sq])));
};

/** The pieces of the other side that the one on `sq` now attacks and that are worth going for. */
function targets(board, sq) {
  const side = sideOf(board[sq]);
  const found = [];
  for (let to = 0; to < 64; to++) {
    if (sideOf(board[to]) !== other(side) || !attackers(board, to, side).includes(sq)) continue;
    const type = board[to].toLowerCase();
    if (type === 'k' || (type !== 'p' && (worth(board[to]) > worth(board[sq]) || !attackers(board, to, other(side), true)))) found.push(to);
  }
  return found.sort((a, b) => worth(board[b]) - worth(board[a]));
}

/** The first two pieces of the other side that a queen, rook or bishop on `sq` sees one behind the other: [front, back] or null. */
function lined(board, sq) {
  const type = board[sq].toLowerCase();
  const ways = { b: [-9, -7, 7, 9], r: [-8, -1, 1, 8], q: [-9, -7, 7, 9, -8, -1, 1, 8] }[type] ?? [];
  for (const d of ways) {
    const met = [];
    for (let at = sq, to = sq + d; to >= 0 && to < 64 && Math.abs((to & 7) - (at & 7)) < 2 && met.length < 2; at = to, to += d) if (board[to]) met.push(to);
    if (met.length === 2 && met.every((m) => sideOf(board[m]) !== sideOf(board[sq])) && !(board[met[0]].toLowerCase() === 'p') && worth(board[met[1]]) > 1) return met;
  }
  return null;
}

/**
 * The story of one mistake, told to the player who made it.
 *   position  before the move; `played` the move; `answers` the other side's best line after it
 *   best      the move the engine prefers, and `line` how it goes on from there, `best` first
 *   before    the score with the best move, and `now` with the one played, both for the player
 *   them      what to call the other side: "Duck", "Black", "Sam"
 * Gives { title, what, better, answer }: a few words, one or two sentences on what went wrong, one on the better move, and
 * the square the trouble is on.
 */
export function explain({ position, played, answers, best, line, before, now, them }) {
  const me = position.turn;
  const { board } = position;
  const next = after(position, played);
  const [reply] = answers;
  const moved = word(board[fromOf(played)]);
  const landed = toOf(played);
  const wrote = (at, move) => san(at, move);
  const better = `Better was ${san(position, best)}: ${reason(position, best, before)}.`;
  const say = (title, what, square, plain) => ({ title, what, better: plain ?? better, square: square ?? landed });

  const [won, lost] = [mateIn(before), mateIn(now)];
  if (won > 0 && !(lost > 0)) {
    const first = wrote(position, best);
    return say(
      won === 1 ? 'Missed mate' : `Missed mate in ${number(won)}`,
      won === 1 ? 'You could have won the game on the spot.' : `You had a mate that ${them} could not stop, ${number(won)} moves long.`,
      kingOf(board, other(me)),
      won === 1 ? `${first} is checkmate.` : `Start with ${first}. ${spoken(position, line)}`,
    );
  }
  if (won > 0 && lost > won) return say('The long way round', `You were still winning, but there was a mate in ${number(won)}.`, kingOf(board, other(me)), won === 1 ? `${wrote(position, best)} is checkmate.` : `Start with ${wrote(position, best)}.`);
  if (lost !== null && lost < 0 && !(won < 0)) {
    const n = -lost;
    const first = reply ? wrote(next, reply) : '';
    const home = kingOf(next.board, me);
    const mate = n === 1 && reply ? after(next, reply) : null;
    const back = mate && [0, 7].includes(home >> 3) && 'rq'.includes((mate.board[toOf(reply)] ?? '').toLowerCase()) && toOf(reply) >> 3 === home >> 3 && [7, 8, 9].filter((d) => next.board[home + (home < 8 ? d : -d)] === (me === 'w' ? 'P' : 'p')).length > 1;
    return say(
      n === 1 ? 'Let in mate' : `Let in mate in ${number(n)}`,
      n === 1 ? `${them} can play ${first}, and that is checkmate.${back ? ' Your king is shut in on the back row by its own pawns.' : ''}` : `${them} can now force checkmate in ${number(n)} moves, starting with ${first}.`,
      home,
    );
  }

  // The engine's line can stop short of the answer that matters. So pieces are only said to be won or lost where the start of
  // it and all of it come to the same, and where its score is as good as being that much ahead, and a little more.
  const start = ahead(position);
  /** What both counts say is won, with nothing paid for it: a trade that comes out ahead is too near to call. */
  const sure = (one, two) => (one && two && !one.paid && !one.made && doing(one) === doing(two) ? doing(one).replace(/^win /, '') : null);
  const wins = (pieces) => before >= 100 * (start + pieces) + MARGIN;
  const loses = (pieces) => -now >= 100 * (pieces - start) + MARGIN;
  const [soon, late] = [3, 8].map((n) => settled(next, answers.slice(0, n)));
  const cost = toll(next, soon, me);
  // What was won by the move itself counts too: giving a queen for a rook costs four, not nine.
  const own = (takes(position, played) ? worth(takes(position, played)) : 0) + (played[4] ? worth(played[4]) - 1 : 0);
  const net = Math.max(cost.gain, toll(next, late, me).gain) + own;
  /** The pieces it leaves the player short of, in words, where that is sure. */
  const [gone, then] = [soon, late].map((moves) => haul(position, [played, ...moves], other(me)));
  const short = loses(-net) ? sure(gone, then) : null;

  const [plan, whole] = [3, 8].map((n) => settled(position, line.slice(0, n)));
  const gain = Math.min(toll(position, plan, me).gain, toll(position, whole, me).gain);
  const prized = gain > 1 && wins(gain) ? sure(...[plan, whole].map((moves) => haul(position, moves, me))) : null;
  const took = reply ? takes(next, reply) : '';

  /** What the better move would have won, when that is the story. */
  const passedUp = () => {
    const prize = takes(position, best);
    // The engine's scores must bear it out: a piece won and soon lost again is no piece won.
    if (gain - Math.max(0, net) < 1 || before - now < 60 * Math.min(5, gain)) return null;
    const sq = toOf(best);
    // Nothing guards it, so less is asked of the score.
    if (prize && wins(Math.max(1, worth(prize) - 2)) && !attackers(after(position, best).board, sq, other(me), true))
      return say(`Missed a free ${word(prize)}`, `${capital(them)}’s ${word(prize)} on ${nameOf(sq)} was there to take: nothing guarded it.`, sq, `${wrote(position, best)} wins it.`);
    if (prize && wins(1) && worth(board[fromOf(best)]) < worth(prize))
      return say('Missed a good trade', `Your ${word(board[fromOf(best)])} could take a ${word(prize)}, which is worth more, even if ${them} takes back.`, sq);
    const hit = targets(after(position, best).board, sq);
    if (hit.length > 1 && wins(1)) return say('Missed a fork', `Your ${word(board[fromOf(best)])} could have attacked the ${listed(hit.slice(0, 3).map((to) => word(board[to])))} at once.`, sq, `${wrote(position, best)} does it, and that is hard to answer.`);
    return say('Missed a chance', prized ? `There was a way to win ${prized} here.` : 'There was a much better move here.', sq, `Start with ${wrote(position, best)}. ${spoken(position, line)}`);
  };
  // The larger half of a mistake is told: what fell, or what was there to win.
  const missed = passedUp();
  if (missed && gain >= 3 && gain > -net && !takes(position, played)) return missed;

  const bare = took && !attackers(next.board, toOf(reply), me).length;
  const sunk = reply && net < 0 && loses(bare ? 0 : 1);
  /** What the move took, where the answer takes back. Worth as much or more, it is a trade and no loss. */
  const grabbed = reply && toOf(reply) === landed ? takes(position, played) : '';
  if (sunk && took && !(grabbed && worth(grabbed) >= worth(took))) {
    const sq = toOf(reply);
    const it = `${word(took)} on ${nameOf(sq)}`;
    const taker = next.board[fromOf(reply)];
    const guards = attackers(next.board, sq, me);
    const were = attackers(board, sq, me);
    const by = `${word(taker)} on ${nameOf(fromOf(reply))}`;
    if (grabbed)
      return say('Took too much', `You took the ${word(grabbed)} on ${nameOf(sq)}, but the ${by} was guarding it. That gives a ${word(took)} for a ${word(grabbed)}.`, sq);
    if (!guards.length) {
      if (sq === landed) return say(`Lost a ${word(took)}`, `The ${by} attacks ${nameOf(sq)}, and nothing of yours guards it. So your ${word(took)} can simply be taken.`, sq);
      if (were.includes(fromOf(played))) return say('Left its post', `The ${moved} was the only piece guarding your ${it}. Once it moved away, ${them} can take it for nothing.`, sq);
      if (!attackers(board, sq, other(me)).includes(fromOf(reply)) && fromOf(reply) !== toOf(played))
        return say('Opened a door', `Moving the ${moved} opened a line for the ${by}. It now takes your ${it}, which nothing guards.`, sq);
      return say(`Left a ${word(took)} hanging`, `Your ${it} was already under attack from the ${by}, with nothing guarding it. This move did not help it.`, sq);
    }
    if (worth(taker) < worth(took)) {
      const start = sq === landed ? `You put your ${word(took)} on ${nameOf(sq)}, where a ${word(taker)} can take it.` : `Your ${it} was attacked by a ${word(taker)}.`;
      return say('A poor trade', `${start} You can take back, but a ${word(took)} is worth more than a ${word(taker)}, so guarding it is not enough.`, sq);
    }
    const hitters = attackers(next.board, sq, other(me)).length;
    if (hitters > guards.length) return say('Outnumbered', `${them} attacks ${nameOf(sq)} with ${number(hitters)} pieces and you guard it with ${number(guards.length)}.`, sq);
  }
  if (sunk) {
    const there = after(next, reply);
    const to = toOf(reply);
    const jumps = `${wrote(next, reply)}`;
    const hit = targets(there.board, to);
    const falls = answers.slice(1).findIndex((_, i) => i % 2 && takes(answers.slice(0, i + 1).reduce(after, next), answers[i + 1]));
    const at = falls < 0 ? next : answers.slice(0, falls + 1).reduce(after, next);
    const fell = falls < 0 ? null : takes(at, answers[falls + 1]);
    const where = falls < 0 ? -1 : toOf(answers[falls + 1]);
    if (hit.length > 1 && hit.includes(where) && !winnable(there.board, to))
      return say('Walked into a fork', `${them} has ${jumps}. That ${word(there.board[to])} attacks your ${listed(hit.slice(0, 3).map((sq) => word(there.board[sq])))} at once, and it is hard to save both.`, to);
    const row = lined(there.board, to);
    if (row && row.includes(where)) {
      const [front, back] = row.map((sq) => word(there.board[sq]));
      if (worth(there.board[row[1]]) > worth(there.board[row[0]])) return say('Pinned', `After ${jumps} your ${front} on ${nameOf(row[0])} is stuck: your ${back} stands right behind it on the same line.`, row[0]);
      return say('Caught in a line', `After ${jumps} your ${front} has to step aside, and the ${back} behind it is open to attack.`, row[0]);
    }
    if (inCheck(there) && fell && !took) return say('A check that costs', `${them} has ${jumps}, check. While you deal with that, your ${word(fell)} is in danger.`, to);
    if (fell && worth(fell) > 1 && !took && loses(Math.min(-net, worth(fell)))) return say(`A ${word(fell)} in trouble`, `After ${jumps} your ${word(fell)} is hard to save.`, where);
    if (short) return say(net <= -2 ? 'Lost material' : 'Lost a pawn', `${spoken(next, soon.slice(0, cost.at), them)} That leaves you ${short} worse off.`, to);
  }

  /** The first piece the other side takes, by its answer or the move after. Null: none falls. */
  const firstFall = () => {
    let at = next;
    for (const [i, move] of answers.slice(0, 3).entries()) {
      const fell = i % 2 ? '' : takes(at, move);
      if (fell) {
        const how = i ? `${capital(them)} has ${wrote(next, reply)}, then takes your ${word(fell)} with ${wrote(at, move)}` : `${capital(them)} takes your ${word(fell)} with ${wrote(at, move)}`;
        const back = answers[i + 1];
        const swapped = back && toOf(back) === toOf(move) ? ', and you take back' : '';
        return `${how}${swapped}${short ? `, which leaves you ${short} worse off` : ''}`;
      }
      at = after(at, move);
    }
    return null;
  };

  if (missed) return missed;
  const pushed = answers.find((m, i) => i % 2 === 0 && m[4]);
  if (pushed) return say('Let a pawn through', `${capital(them)}’s pawn can no longer be stopped from becoming a ${NAMES[pushed[4]]} on ${nameOf(toOf(pushed))}.`, toOf(pushed));
  const falls = firstFall();
  const thread = now < -150 && before > -100;
  if (thread && !falls) return say('Lost the thread', `Nothing falls at once, but ${them} is now better placed${reply ? `, starting with ${wrote(next, reply)}` : ''}.`, landed);
  if (thread) return say('Lost the thread', `${falls}. ${capital(them)} is now better placed.`, landed);
  return say('A step the wrong way', `${falls ?? 'Nothing falls at once'}. But a better move does more here: ${reason(position, best, before)}.`, landed);
}

/** The first moves of a line, as a sentence. */
export function spoken(position, line, them) {
  const moves = [];
  let at = position;
  for (const move of line.slice(0, 6)) {
    moves.push(san(at, move));
    at = after(at, move);
  }
  return moves.length < 2 ? '' : `${them ? `${capital(them)} plays` : 'It goes'} ${moves.join(', ')}.`;
}

/** Whether a pawn of the other side stands in front of a pawn, or beside its way. */
function blocked(board, sq) {
  const side = sideOf(board[sq]);
  const foe = side === 'w' ? 'p' : 'P';
  return board.some((p, at) => p === foe && Math.abs((at & 7) - (sq & 7)) < 2 && (side === 'w' ? at >> 3 > sq >> 3 : at >> 3 < sq >> 3));
}

/** What a good move is for, in a few words: "it takes the rook on a8". `before` is the score it leads to. */
export function reason(position, best, before = 0) {
  const { board, turn } = position;
  const [from, to] = [fromOf(best), toOf(best)];
  const type = board[from].toLowerCase();
  const next = after(position, best);
  const took = takes(position, best);
  if (type === 'k' && Math.abs(to - from) === 2) return 'it tucks your king away and brings a rook into play';
  const danger = [];
  for (let sq = 0; sq < 64; sq++) if (sideOf(board[sq]) === turn && board[sq].toLowerCase() !== 'k' && winnable(board, sq)) danger.push(sq);
  danger.sort((a, b) => worth(board[b]) - worth(board[a]));
  if (inCheck(position)) return type === 'k' ? 'the king steps out of the check to a safer square' : took ? 'it takes the piece giving check' : 'it blocks the check';
  if (took && worth(took) > 1) return `it takes the ${word(took)} on ${nameOf(to)}`;
  const [sore] = danger;
  if (sore !== undefined && worth(board[sore]) > 1) {
    if (sore === from) return `it moves your ${word(board[sore])} out of danger${inCheck(next) ? ', with check' : ''}`;
    if (!winnable(next.board, sore)) return took ? `it takes the attacker of your ${word(board[sore])}` : `it protects your ${word(board[sore])} on ${nameOf(sore)}`;
  }
  if (took) return 'it takes a pawn';
  const hit = targets(next.board, to);
  if (hit.length > 1) return `it attacks the ${listed(hit.slice(0, 2).map((sq) => word(board[sq])))} at once`;
  if (hit.length && board[hit[0]].toLowerCase() !== 'k') return `it attacks the ${word(board[hit[0]])} on ${nameOf(hit[0])}`;
  if (inCheck(next)) return 'it gives check and keeps the attack going';
  const few = board.filter(Boolean).length <= 14;
  if (type === 'p' && few && !blocked(next.board, to)) return 'no pawn can stop this one on its way to becoming a queen';
  if (type === 'p' && !few && [2, 3, 4, 5].includes(to & 7) && [3, 4].includes(to >> 3)) return 'it takes hold of the middle of the board';
  if (type === 'p') return to >> 3 === (turn === 'w' ? 6 : 1) || to >> 3 === (turn === 'w' ? 5 : 2) ? 'it brings the pawn close to becoming a queen' : 'it gains room for your pieces';
  const reach = (b, sq) => legal({ ...position, board: b, ep: -1, castle: '' }, sq).length;
  if ((type === 'n' || type === 'b') && from >> 3 === (turn === 'w' ? 0 : 7)) return `it brings a ${word(board[from])} off the back row and into the game`;
  if (reach(next.board, to) > reach(board, from) + 1) return `from there the ${word(board[from])} can go to more squares`;
  return before > -60 ? 'it keeps everything guarded' : 'it holds out longest';
}

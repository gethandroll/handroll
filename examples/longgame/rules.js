// The rules of chess, with no page, clock or chance: positions, legal moves, how a game ends, and how moves are written.
// The page, the friend's game and the tests use these. The engine has its own, faster and in WebAssembly, so the board
// still plays for two when the engine cannot start.
//
// A position is { board, turn, castle, ep, half, full }. `board` has 64 places from a1 (0) to h8 (63), each '' or a
// letter as FEN writes it: capitals are White. A move is written as chess programs do: from, to and what a pawn becomes,
// as in "e2e4" and "e7e8q".

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export const nameOf = (sq) => 'abcdefgh'[sq & 7] + (1 + (sq >> 3));
export const squareOf = (name) => name.charCodeAt(0) - 97 + 8 * (name.charCodeAt(1) - 49);
/** Whose a piece is: 'w', 'b', or null for an empty square. */
export const sideOf = (piece) => (piece ? (piece < 'a' ? 'w' : 'b') : null);
export const other = (side) => (side === 'w' ? 'b' : 'w');
export const fromOf = (move) => squareOf(move);
export const toOf = (move) => squareOf(move.slice(2));

export function read(fen) {
  const [rows, turn = 'w', castle = '-', ep = '-', half = 0, full = 1] = fen.trim().split(/\s+/);
  const board = [];
  for (const row of rows.split('/').reverse())
    for (const c of row) {
      if (c >= '1' && c <= '8') for (let i = 0; i < Number(c); i++) board.push('');
      else board.push(c);
    }
  if (board.length !== 64) throw new Error(`Not a position: ${fen}`);
  return { board, turn, castle: castle === '-' ? '' : castle, ep: ep === '-' ? -1 : squareOf(ep), half: Number(half), full: Number(full) };
}

export function write({ board, turn, castle, ep, half, full }) {
  const rows = [];
  for (let r = 7; r >= 0; r--) rows.push(board.slice(r * 8, r * 8 + 8).map((p) => p || '1').join('').replace(/1+/g, (n) => n.length));
  return `${rows.join('/')} ${turn} ${castle || '-'} ${ep < 0 ? '-' : nameOf(ep)} ${half} ${full}`;
}

const STEPS = { n: [-17, -15, -10, -6, 6, 10, 15, 17], b: [-9, -7, 7, 9], r: [-8, -1, 1, 8] };
STEPS.q = STEPS.k = [...STEPS.b, ...STEPS.r];
/** Whether a step stays on the board and does not run round its edge. */
const steps = (from, to) => to >= 0 && to < 64 && Math.abs((from & 7) - (to & 7)) <= 2;

/** The squares from which `side` attacks a square, or, with `any`, whether there is one: true or false. */
export function attackers(board, sq, side, any = false) {
  const found = [];
  const mine = (type) => (side === 'w' ? type.toUpperCase() : type);
  const up = side === 'w' ? -8 : 8;
  for (const d of [up - 1, up + 1]) if (steps(sq, sq + d) && board[sq + d] === mine('p')) found.push(sq + d);
  for (const [type, far] of [['n', 1], ['k', 1], ['b', 7], ['r', 7]])
    for (const d of STEPS[type]) {
      let to = sq;
      for (let i = 0; i < far; i++) {
        if (!steps(to, to + d)) break;
        to += d;
        const p = board[to];
        if (!p) continue;
        if (p === mine(type) || (far > 1 && p === mine('q'))) found.push(to);
        break;
      }
      if (any && found.length) return true;
    }
  return any ? found.length > 0 : found;
}

export const kingOf = (board, side) => board.indexOf(side === 'w' ? 'K' : 'k');
export const inCheck = ({ board, turn }) => attackers(board, kingOf(board, turn), other(turn), true);

/** The moves that follow how pieces go, those too that leave one's own king attacked, which legal() takes out. */
export function loose({ board, turn, castle, ep }) {
  const moves = [];
  const add = (from, to) => {
    const m = nameOf(from) + nameOf(to);
    if (board[from].toLowerCase() === 'p' && (to < 8 || to > 55)) for (const p of 'qrbn') moves.push(m + p);
    else moves.push(m);
  };
  for (let from = 0; from < 64; from++) {
    const p = board[from];
    if (sideOf(p) !== turn) continue;
    const type = p.toLowerCase();
    if (type === 'p') {
      const up = turn === 'w' ? 8 : -8;
      if (!board[from + up]) {
        add(from, from + up);
        if (from >> 3 === (turn === 'w' ? 1 : 6) && !board[from + 2 * up]) add(from, from + 2 * up);
      }
      for (const d of [up - 1, up + 1]) if (steps(from, from + d) && (sideOf(board[from + d]) === other(turn) || from + d === ep)) add(from, from + d);
      continue;
    }
    for (const d of STEPS[type]) {
      let to = from;
      do {
        if (!steps(to, to + d)) break;
        to += d;
        if (sideOf(board[to]) !== turn) add(from, to);
      } while (!board[to] && type !== 'n' && type !== 'k');
    }
  }
  const home = turn === 'w' ? 4 : 60;
  const safe = (sq) => !attackers(board, sq, other(turn), true);
  if (castle.includes(turn === 'w' ? 'K' : 'k') && !board[home + 1] && !board[home + 2] && safe(home) && safe(home + 1)) add(home, home + 2);
  if (castle.includes(turn === 'w' ? 'Q' : 'q') && !board[home - 1] && !board[home - 2] && !board[home - 3] && safe(home) && safe(home - 1)) add(home, home - 2);
  return moves;
}

const CORNERS = { 0: 'Q', 7: 'K', 56: 'q', 63: 'k', 4: 'KQ', 60: 'kq' };

/** The position after a move that is known to be legal. */
export function after({ board: was, turn, castle, ep, half, full }, move) {
  const board = was.slice();
  const [from, to] = [fromOf(move), toOf(move)];
  const piece = board[from];
  const type = piece.toLowerCase();
  const quiet = type !== 'p' && !board[to];
  if (type === 'p' && to === ep) board[to ^ 8] = '';
  board[to] = move[4] ? (turn === 'w' ? move[4].toUpperCase() : move[4]) : piece;
  board[from] = '';
  if (type === 'k' && Math.abs(to - from) === 2) {
    const corner = to > from ? to + 1 : to - 2;
    board[(from + to) / 2] = board[corner];
    board[corner] = '';
  }
  for (const sq of [from, to]) for (const right of CORNERS[sq] ?? '') castle = castle.replace(right, '');
  const passed = (from + to) / 2;
  // Said only when a pawn may really take, not one its king holds back, so that the same position is written the same way.
  const taker = turn === 'w' ? 'p' : 'P';
  const them = other(turn);
  const can = (sq) => {
    if (!steps(to, sq) || sq >> 3 !== to >> 3 || board[sq] !== taker) return false;
    const then = board.slice();
    then[passed] = taker;
    then[sq] = then[to] = '';
    return !attackers(then, kingOf(then, them), turn, true);
  };
  const ready = type === 'p' && Math.abs(to - from) === 16 && [to - 1, to + 1].some(can);
  return { board, turn: other(turn), castle, ep: ready ? passed : -1, half: quiet ? half + 1 : 0, full: full + (turn === 'b' ? 1 : 0) };
}

/** Whether a move of loose() leaves one's own king safe. */
const isSafe = (position, move) => {
  const { board } = after(position, move);
  return !attackers(board, kingOf(board, position.turn), other(position.turn), true);
};
/** Every legal move, or those of one square. */
export const legal = (position, from) => loose(position).filter((m) => (from === undefined || fromOf(m) === from) && isSafe(position, m));
/** Whether there is a legal move at all, which is known long before every one is found. */
const canMove = (position) => loose(position).some((m) => isSafe(position, m));

/** How many ways the game can go on for `depth` moves, to compare with the published counts. */
export function perft(position, depth) {
  const moves = legal(position);
  return depth === 1 ? moves.length : moves.reduce((n, m) => n + perft(after(position, m), depth - 1), 0);
}

/** Whether no moves at all could end in mate: bare kings, one light piece, or bishops that all go on one colour. */
export function bare(board) {
  const left = board.flatMap((p, sq) => (p && p.toLowerCase() !== 'k' ? [[p.toLowerCase(), ((sq >> 3) + sq) & 1]] : []));
  if (left.length < 2) return left.every(([p]) => p === 'n' || p === 'b');
  return left.every(([p, colour]) => p === 'b' && colour === left[0][1]);
}

/** What makes two positions the same for the rule of three. */
const same = (position) => write(position).split(' ').slice(0, 4).join(' ');

/**
 * A game as it is played: the positions from the first to now, and the moves between them. `add` answers false for a move
 * that is not legal or comes after the end.
 */
export class Game {
  constructor(moves = [], fen = START) {
    this.fen = fen;
    this.positions = [read(fen)];
    this.moves = [];
    for (const m of moves) if (!this.add(m)) break;
  }
  get now() {
    return this.positions[this.positions.length - 1];
  }
  get turn() {
    return this.now.turn;
  }
  add(move) {
    if (this.end || !loose(this.now).includes(move) || !isSafe(this.now, move)) return false;
    this.positions.push(after(this.now, move));
    this.moves.push(move);
    this.known = undefined;
    return true;
  }
  back(n = 1) {
    for (; n && this.moves.length; n--) {
      this.moves.pop();
      this.positions.pop();
    }
    this.known = undefined;
  }
  /** How the board ended the game: { how, winner }, with winner null for a draw, or null while it goes on. */
  get end() {
    if (this.known !== undefined) return this.known;
    const { now } = this;
    const key = same(now);
    let end = null;
    if (!canMove(now)) end = inCheck(now) ? { how: 'mate', winner: other(now.turn) } : { how: 'stalemate', winner: null };
    else if (bare(now.board)) end = { how: 'bare', winner: null };
    else if (now.half >= 100) end = { how: 'fifty', winner: null };
    // It takes eight quiet moves to come back twice, and nothing before the last taking or pawn can be the same.
    else if (now.half >= 8 && this.positions.slice(-1 - now.half).filter((p) => same(p) === key).length >= 3) end = { how: 'three', winner: null };
    return (this.known = end);
  }
  get written() {
    return this.moves.map((m, i) => san(this.positions[i], m));
  }
}

/** A move as score sheets write it: Nf3, exd5, O-O, e8=Q+. */
export function san(position, move) {
  const { board } = position;
  const [from, to] = [fromOf(move), toOf(move)];
  const type = board[from].toLowerCase();
  const next = after(position, move);
  const ending = inCheck(next) ? (legal(next).length ? '+' : '#') : '';
  if (type === 'k' && Math.abs(to - from) === 2) return (to > from ? 'O-O' : 'O-O-O') + ending;
  const takes = board[to] || (type === 'p' && to === position.ep) ? 'x' : '';
  if (type === 'p') return (takes && nameOf(from)[0]) + takes + nameOf(to) + (move[4] ? `=${move[4].toUpperCase()}` : '') + ending;
  const rivals = legal(position).filter((m) => toOf(m) === to && fromOf(m) !== from && board[fromOf(m)] === board[from]).map(fromOf);
  let which = '';
  if (rivals.length) {
    if (rivals.every((sq) => (sq & 7) !== (from & 7))) which = nameOf(from)[0];
    else if (rivals.every((sq) => sq >> 3 !== from >> 3)) which = nameOf(from)[1];
    else which = nameOf(from);
  }
  return type.toUpperCase() + which + takes + nameOf(to) + ending;
}

/** The move that a score sheet's word stands for, or null. */
export function unsan(position, text) {
  const plain = (s) => s.replace(/[+#?!]/g, '').replace(/0/g, 'O');
  return legal(position).find((m) => plain(san(position, m)) === plain(text)) ?? null;
}

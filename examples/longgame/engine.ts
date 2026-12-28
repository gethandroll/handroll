// Long Game's chess engine, in AssemblyScript: board, moves, evaluation and search. Written for this app, under the
// examples' MIT licence. scripts/longgame/engine.mjs compiles it to engine-wasm.js, which engine.js runs in a worker.
//
// Squares count from a1 = 0 to h8 = 63. A piece is its type (pawn 0, knight 1, bishop 2, rook 3, queen 4, king 5), plus
// 6 when black. A move is from | to << 6 | promotion << 12 (a type, or 0), so it fits in 16 bits. Scores are in
// hundredths of a pawn for the side to move.
/* oxlint-disable no-loss-of-precision -- a u64 here is 64 whole bits, not JavaScript's number */
import { WEIGHTS } from './engine-weights';

/** The clock, in milliseconds, given by the worker. */
declare function now(): f64;

const MATE: i32 = 30000;
const INF: i32 = 32000;
const PLIES: i32 = 96;
const LINES: i32 = 400; // the longest game kept for repetitions, search included

// ---------- The board ----------

const pieces = new StaticArray<u64>(12);
const taken = new StaticArray<u64>(2); // squares each side stands on
const on = new StaticArray<i8>(64); // the piece on a square, or -1
let side: i32 = 0;
let castle: i32 = 0; // 1 white short, 2 white long, 4 black short, 8 black long
let ep: i32 = -1; // the square a pawn can be taken on in passing, or -1
let half: i32 = 0;
let hash: u64 = 0;
let at: i32 = 0; // how many moves are on the stack below

const wasCastle = new StaticArray<i32>(LINES);
const wasEp = new StaticArray<i32>(LINES);
const wasHalf = new StaticArray<i32>(LINES);
const wasHash = new StaticArray<u64>(LINES);
const wasTaken = new StaticArray<i32>(LINES);

const keys = new StaticArray<u64>(12 * 64 + 16 + 8 + 1);
const KEY_CASTLE = 768;
const KEY_EP = 784;
const KEY_SIDE = 792;

const knightFrom = new StaticArray<u64>(64);
const kingFrom = new StaticArray<u64>(64);
const pawnFrom = new StaticArray<u64>(128); // by side, then square
const lower = new StaticArray<u64>(256); // by square, then line: rank, file, and the two diagonals
const upper = new StaticArray<u64>(256);
const ahead = new StaticArray<u64>(128); // the squares in front of a pawn, on its file and the two beside it
const beside = new StaticArray<u64>(8); // the files beside a file
const keeps = new StaticArray<i32>(64); // the castling rights left when a piece moves from or to a square

const FILE_A: u64 = 0x0101010101010101;
function bit(sq: i32): u64 { return (<u64>1) << sq; }
function first(b: u64): i32 { return <i32>ctz(b); }
function count(b: u64): i32 { return <i32>popcnt(b); }
function pieceBits(i: i32): u64 { return unchecked(pieces[i]); }

let seed: u64 = 0x9e3779b97f4a7c15;
function random(): u64 {
  seed ^= seed >> 12;
  seed ^= seed << 25;
  seed ^= seed >> 27;
  return seed * 0x2545f4914f6cdd1d;
}

function ray(sq: i32, dr: i32, df: i32, far: i32): u64 {
  let b: u64 = 0;
  let r = (sq >> 3) + dr;
  let f = (sq & 7) + df;
  for (let n = 0; n < far && r >= 0 && r < 8 && f >= 0 && f < 8; n++, r += dr, f += df) b |= bit(r * 8 + f);
  return b;
}

function makeTables(): void {
  for (let i = 0; i < keys.length; i++) keys[i] = random();
  for (let f = 0; f < 8; f++) beside[f] = (f > 0 ? FILE_A << (f - 1) : 0) | (f < 7 ? FILE_A << (f + 1) : 0);
  for (let sq = 0; sq < 64; sq++) {
    for (let dr = -2; dr <= 2; dr++)
      for (let df = -2; df <= 2; df++) {
        if (dr * dr + df * df == 5) knightFrom[sq] |= ray(sq, dr, df, 1);
        if (dr * dr <= 1 && df * df <= 1 && (dr || df)) kingFrom[sq] |= ray(sq, dr, df, 1);
      }
    for (let s = 0; s < 2; s++) {
      const dr = s ? -1 : 1;
      pawnFrom[s * 64 + sq] = ray(sq, dr, -1, 1) | ray(sq, dr, 1, 1);
      ahead[s * 64 + sq] = ray(sq, dr, 0, 7);
      if (sq & 7) ahead[s * 64 + sq] |= ray(sq - 1, dr, 0, 7);
      if ((sq & 7) < 7) ahead[s * 64 + sq] |= ray(sq + 1, dr, 0, 7);
    }
    lower[sq * 4] = ray(sq, 0, -1, 7);
    upper[sq * 4] = ray(sq, 0, 1, 7);
    lower[sq * 4 + 1] = ray(sq, -1, 0, 7);
    upper[sq * 4 + 1] = ray(sq, 1, 0, 7);
    lower[sq * 4 + 2] = ray(sq, -1, -1, 7);
    upper[sq * 4 + 2] = ray(sq, 1, 1, 7);
    lower[sq * 4 + 3] = ray(sq, -1, 1, 7);
    upper[sq * 4 + 3] = ray(sq, 1, -1, 7);
    keeps[sq] = 15;
  }
  keeps[0] = 13;
  keeps[4] = 12;
  keeps[7] = 14;
  keeps[56] = 7;
  keeps[60] = 3;
  keeps[63] = 11;
}
makeTables();

/** What a piece that slides sees along one line: up to and with the first piece each way. */
function line(i: i32, all: u64): u64 {
  const down = unchecked(lower[i]);
  const up = unchecked(upper[i]);
  const above = up & all;
  // From the nearest piece below to the nearest above: 2^(above + 1) - 2^below.
  return (down | up) & (((above & (0 - above)) << 1) - ((<u64>1 << 63) >> clz((down & all) | 1)));
}
function rookFrom(sq: i32, all: u64): u64 { return line(sq * 4, all) | line(sq * 4 + 1, all); }
function bishopFrom(sq: i32, all: u64): u64 { return line(sq * 4 + 2, all) | line(sq * 4 + 3, all); }

/** Whether a side attacks a square. */
function attacks(by: i32, sq: i32): bool {
  const p = by * 6;
  if (unchecked(pawnFrom[(by ^ 1) * 64 + sq]) & pieceBits(p)) return true;
  if (unchecked(knightFrom[sq]) & pieceBits(p + 1)) return true;
  if (unchecked(kingFrom[sq]) & pieceBits(p + 5)) return true;
  const all = unchecked(taken[0]) | unchecked(taken[1]);
  const queen = pieceBits(p + 4);
  if (rookFrom(sq, all) & (pieceBits(p + 3) | queen)) return true;
  return (bishopFrom(sq, all) & (pieceBits(p + 2) | queen)) != 0;
}
function inCheck(s: i32): bool { return attacks(s ^ 1, first(pieceBits(s * 6 + 5))); }

function add(p: i32, sq: i32): void {
  unchecked((pieces[p] |= bit(sq)));
  unchecked((taken[p >= 6 ? 1 : 0] |= bit(sq)));
  unchecked((on[sq] = <i8>p));
  hash ^= unchecked(keys[p * 64 + sq]);
}
function lift(p: i32, sq: i32): void {
  unchecked((pieces[p] ^= bit(sq)));
  unchecked((taken[p >= 6 ? 1 : 0] ^= bit(sq)));
  unchecked((on[sq] = -1));
  hash ^= unchecked(keys[p * 64 + sq]);
}

/** Makes a move. Answers false, with the board as it was, when it leaves its own king in check. */
function make(m: i32): bool {
  const from = m & 63;
  const to = (m >> 6) & 63;
  const p = <i32>unchecked(on[from]);
  const type = p % 6;
  let t = <i32>unchecked(on[to]);
  unchecked((wasCastle[at] = castle));
  unchecked((wasEp[at] = ep));
  unchecked((wasHalf[at] = half));
  unchecked((wasHash[at] = hash));
  half++;
  if (t >= 0) {
    lift(t, to);
    half = 0;
  }
  if (type == 0) {
    half = 0;
    if (to == ep) {
      t = side ? 0 : 6;
      lift(t, to ^ 8);
    }
  }
  unchecked((wasTaken[at] = t));
  at++;
  lift(p, from);
  add(m >> 12 ? side * 6 + (m >> 12) : p, to);
  if (type == 5 && (to - from == 2 || from - to == 2)) {
    const corner = to > from ? to + 1 : to - 2;
    lift(side * 6 + 3, corner);
    add(side * 6 + 3, (from + to) >> 1);
  }
  if (ep >= 0) hash ^= unchecked(keys[KEY_EP + (ep & 7)]);
  ep = -1;
  // Kept only when a pawn can take there, so the same position has the same hash.
  if (type == 0 && (to ^ from) == 16 && unchecked(pawnFrom[side * 64 + ((from + to) >> 1)]) & pieceBits((side ^ 1) * 6)) {
    ep = (from + to) >> 1;
    hash ^= unchecked(keys[KEY_EP + (ep & 7)]);
  }
  hash ^= unchecked(keys[KEY_CASTLE + castle]);
  castle &= unchecked(keeps[from]) & unchecked(keeps[to]);
  hash ^= unchecked(keys[KEY_CASTLE + castle]);
  side ^= 1;
  hash ^= unchecked(keys[KEY_SIDE]);
  if (inCheck(side ^ 1)) {
    unmake(m);
    return false;
  }
  return true;
}

function unmake(m: i32): void {
  const from = m & 63;
  const to = (m >> 6) & 63;
  at--;
  side ^= 1;
  ep = unchecked(wasEp[at]);
  const p = <i32>unchecked(on[to]);
  const mine = m >> 12 ? side * 6 : p;
  lift(p, to);
  add(mine, from);
  if (mine % 6 == 5 && (to - from == 2 || from - to == 2)) {
    const corner = to > from ? to + 1 : to - 2;
    lift(side * 6 + 3, (from + to) >> 1);
    add(side * 6 + 3, corner);
  }
  const t = unchecked(wasTaken[at]);
  if (t >= 0) add(t, mine % 6 == 0 && to == ep ? to ^ 8 : to);
  castle = unchecked(wasCastle[at]);
  half = unchecked(wasHalf[at]);
  hash = unchecked(wasHash[at]);
}

// ---------- Moves ----------

const moves = new StaticArray<i32>(PLIES * 256);
const ranks = new StaticArray<i32>(PLIES * 256); // how early to try each
let end: i32 = 0;

function push(m: i32): void { unchecked((moves[end++] = m)); }
function pushAll(from: i32, to: u64): void {
  for (; to; to &= to - 1) push(from | (first(to) << 6));
}
function pushPawn(from: i32, to: i32): void {
  const m = from | (to << 6);
  if (to >= 8 && to < 56) return push(m);
  for (let t = 4; t > 0; t--) push(m | (t << 12));
}

/** Writes the moves of the side to move to `moves` from `start`, those that leave the king in check too, and gives where they end. */
function list(start: i32, onlyTakes: bool): i32 {
  end = start;
  const p = side * 6;
  const theirs = unchecked(taken[side ^ 1]);
  const all = theirs | unchecked(taken[side]);
  const goal = onlyTakes ? theirs : ~unchecked(taken[side]);
  const step = side ? -8 : 8;
  for (let b = pieceBits(p); b; b &= b - 1) {
    const sq = first(b);
    for (let t = unchecked(pawnFrom[side * 64 + sq]) & (theirs | (ep >= 0 ? bit(ep) : 0)); t; t &= t - 1) pushPawn(sq, first(t));
    const to = sq + step;
    if (all & bit(to)) continue;
    const last = to < 8 || to >= 56;
    if (onlyTakes) {
      if (last) push(sq | (to << 6) | (4 << 12));
      continue;
    }
    pushPawn(sq, to);
    if (sq >> 3 == (side ? 6 : 1) && !(all & bit(to + step))) push(sq | ((to + step) << 6));
  }
  for (let b = pieceBits(p + 1); b; b &= b - 1) pushAll(first(b), unchecked(knightFrom[first(b)]) & goal);
  for (let b = pieceBits(p + 2) | pieceBits(p + 4); b; b &= b - 1) pushAll(first(b), bishopFrom(first(b), all) & goal);
  for (let b = pieceBits(p + 3) | pieceBits(p + 4); b; b &= b - 1) pushAll(first(b), rookFrom(first(b), all) & goal);
  const king = first(pieceBits(p + 5));
  pushAll(king, unchecked(kingFrom[king]) & goal);
  if (!onlyTakes) {
    const rights = (castle >> (side * 2)) & 3;
    const by = side ^ 1;
    if (rights & 1 && !(all & ((<u64>0x60) << (side * 56))) && !attacks(by, king) && !attacks(by, king + 1)) push(king | ((king + 2) << 6));
    if (rights & 2 && !(all & ((<u64>0x0e) << (side * 56))) && !attacks(by, king) && !attacks(by, king - 1)) push(king | ((king - 2) << 6));
  }
  return end;
}

function leaves(depth: i32, ply: i32): f64 {
  if (!depth) return 1;
  let n: f64 = 0;
  const stop = list(ply * 256, false);
  for (let i = ply * 256; i < stop; i++) {
    const m = moves[i];
    if (!make(m)) continue;
    n += leaves(depth - 1, ply + 1);
    unmake(m);
  }
  return n;
}
/** How many ways the game can go on for `depth` moves: what the published counts are compared with. */
export function perft(depth: i32): f64 { return leaves(depth, 0); }

// ---------- What a position is worth ----------

// Each feature of a position has a weight for the middlegame and one for the endgame, in engine-weights.ts. `feature`
// is where they are added up, and the one place scripts/longgame/weights.mjs reads them from.
let mid: i32 = 0;
let late: i32 = 0;
export const TRACE_AT = memory.data(4 * 512);
const TRACE = false; // scripts/longgame/weights.mjs compiles it as true
function feature(i: i32, n: i32): void {
  mid += n * <i32>load<i16>(WEIGHTS + (i << 2));
  late += n * <i32>load<i16>(WEIGHTS + (i << 2), 2);
  if (TRACE) store<i32>(TRACE_AT + (i << 2), load<i32>(TRACE_AT + (i << 2)) + n);
}

export const FEATURES = 512;
const MOBILE_N = 384;
const MOBILE_B = 393;
const MOBILE_R = 407;
const MOBILE_Q = 422;
const PASSED = 450;
const ALONE = 458;
const DOUBLED = 459;
const PAIR = 460;
const OPEN = 461;
const HALF_OPEN = 462;
const SHIELD = 463; // 4: pawns in front of the king
const SAFE_PASSER = 467;
const HIT_BY_PAWN = 468;
const HIT_BY_PIECE = 469;
const LOOSE = 470;
const KING_NEAR = 471; // 8: the distance of the kings to a passed pawn, by the difference
const BLOCKED = 479;
const PRESSURE = 480; // 24: how much is aimed at the king
const TEMPO = 504;

function sideValue(s: i32, sign: i32): i32 {
  const p = s * 6;
  const o = (s ^ 1) * 6;
  const all = unchecked(taken[0]) | unchecked(taken[1]);
  const mine = unchecked(taken[s]);
  const pawns = pieceBits(p);
  const foePawns = pieceBits(o);
  const flip = s ? 0 : 56; // the tables read as a board does, from the eighth rank down
  const foeKing = first(pieceBits(o + 5));
  const ring = unchecked(kingFrom[foeKing]) | bit(foeKing);
  const foeHits = s ? ((foePawns << 7) & 0x7f7f7f7f7f7f7f7f) | ((foePawns << 9) & 0xfefefefefefefefe) : ((foePawns >> 9) & 0x7f7f7f7f7f7f7f7f) | ((foePawns >> 7) & 0xfefefefefefefefe);
  const free = ~(mine | foeHits);
  let phase = 0;
  let aimed = 0;
  let aims = 0;
  let hits: u64 = 0;
  let pawnHits: u64 = 0;

  for (let b = pawns; b; b &= b - 1) {
    const sq = first(b);
    feature(sq ^ flip, sign);
    pawnHits |= unchecked(pawnFrom[s * 64 + sq]);
    const file = sq & 7;
    if (!(unchecked(beside[file]) & pawns)) feature(ALONE, sign);
    const front = unchecked(ahead[s * 64 + sq]);
    if (front & (FILE_A << file) & pawns) feature(DOUBLED, sign);
    else if (!(front & foePawns)) {
      const far = s ? 7 - (sq >> 3) : sq >> 3;
      feature(PASSED + far, sign);
      if (unchecked(pawnFrom[(s ^ 1) * 64 + sq]) & pawns) feature(SAFE_PASSER, sign);
      const next = s ? sq - 8 : sq + 8;
      if (bit(next) & all) feature(BLOCKED, sign);
      if (far > 3) {
        const gap = apart(foeKing, next) - apart(first(pieceBits(p + 5)), next);
        feature(KING_NEAR + min(7, max(0, gap + 3)), sign);
      }
    }
  }
  hits = pawnHits;
  for (let b = pieceBits(p + 1); b; b &= b - 1) {
    const sq = first(b);
    const to = unchecked(knightFrom[sq]);
    feature(64 + (sq ^ flip), sign);
    feature(MOBILE_N + count(to & free), sign);
    hits |= to;
    phase++;
    if (to & ring) { aims++; aimed += 2 * count(to & ring); }
  }
  for (let b = pieceBits(p + 2); b; b &= b - 1) {
    const sq = first(b);
    const to = bishopFrom(sq, all ^ pieceBits(p + 4));
    feature(128 + (sq ^ flip), sign);
    feature(MOBILE_B + count(to & free), sign);
    hits |= to;
    phase++;
    if (to & ring) { aims++; aimed += 2 * count(to & ring); }
  }
  if (count(pieceBits(p + 2)) > 1) feature(PAIR, sign);
  for (let b = pieceBits(p + 3); b; b &= b - 1) {
    const sq = first(b);
    const to = rookFrom(sq, all ^ pieceBits(p + 3) ^ pieceBits(p + 4));
    feature(192 + (sq ^ flip), sign);
    feature(MOBILE_R + count(to & free), sign);
    const file = FILE_A << (sq & 7);
    if (!(file & pawns)) feature(file & foePawns ? HALF_OPEN : OPEN, sign);
    hits |= to;
    phase += 2;
    if (to & ring) { aims++; aimed += 3 * count(to & ring); }
  }
  for (let b = pieceBits(p + 4); b; b &= b - 1) {
    const sq = first(b);
    const to = rookFrom(sq, all) | bishopFrom(sq, all);
    feature(256 + (sq ^ flip), sign);
    feature(MOBILE_Q + count(to & free), sign);
    hits |= to;
    phase += 4;
    if (to & ring) { aims++; aimed += 5 * count(to & ring); }
  }
  if (aims > 1) feature(PRESSURE + min(23, aimed >> 1), sign);
  const king = first(pieceBits(p + 5));
  feature(320 + (king ^ flip), sign);
  const step = unchecked(kingFrom[king]);
  const shield = unchecked(ahead[s * 64 + king]) & (step | (s ? step >> 8 : step << 8));
  feature(SHIELD + min(3, count(shield & pawns)), sign);
  const things = unchecked(taken[s ^ 1]) & ~pieceBits(o) & ~pieceBits(o + 5);
  if (pawnHits & things) feature(HIT_BY_PAWN, sign * count(pawnHits & things));
  if (hits & (pieceBits(o + 3) | pieceBits(o + 4)) & ~pawnHits) feature(HIT_BY_PIECE, sign * count(hits & (pieceBits(o + 3) | pieceBits(o + 4)) & ~pawnHits));
  if (hits & things & ~foeHits) feature(LOOSE, sign * count(hits & things & ~foeHits));
  return phase;
}

/** How many king's steps between two squares. */
function apart(a: i32, b: i32): i32 { return max(abs((a >> 3) - (b >> 3)), abs((a & 7) - (b & 7))); }

let phaseNow: i32 = 0;
/** What the position is worth to the side to move, with nothing looked ahead. */
export function evaluate(): i32 {
  mid = 0;
  late = 0;
  if (TRACE) memory.fill(TRACE_AT, 0, 4 * 512);
  phaseNow = min(24, sideValue(0, 1) + sideValue(1, -1));
  feature(TEMPO, side ? -1 : 1);
  let v = (mid * phaseNow + late * (24 - phaseNow)) / 24;
  // With no pawns left, a lead of less than a rook seldom wins.
  if (abs(v) < 400 && !pieceBits(v > 0 ? 0 : 6)) v /= 4;
  // Against a king alone, the way to mate is to drive it to a corner with one's own king close by.
  const lone = unchecked(taken[v > 0 ? 1 : 0]);
  if ((lone & (lone - 1)) == 0 && abs(v) > 300) {
    const king = first(lone);
    const out = 6 - min(king & 7, 7 - (king & 7)) - min(king >> 3, 7 - (king >> 3));
    const drive = out * 20 + (7 - apart(king, first(pieceBits(v > 0 ? 5 : 11)))) * 10;
    v += v > 0 ? drive : -drive;
  }
  return side ? -v : v;
}
export function phase(): i32 { return phaseNow; }

// ---------- Search ----------

const WORTH: StaticArray<i32> = [100, 320, 330, 500, 950, 20000];
const TABLE_BITS = 17;
const TABLE = memory.data(16 << TABLE_BITS, 16); // the key, then the move, score, depth and kind of bound
const killers = new StaticArray<i32>(PLIES * 2);
const history = new StaticArray<i32>(12 * 64);
const best = new StaticArray<i32>(PLIES * PLIES); // the line each ply expects
const bestLength = new StaticArray<i32>(PLIES + 1);
const REDUCE = new StaticArray<i32>(64 * 64);
for (let d = 1; d < 64; d++) for (let n = 1; n < 64; n++) REDUCE[d * 64 + n] = <i32>(0.6 + (Math.log(<f64>d) * Math.log(<f64>n)) / 2.1);

let nodes: i32 = 0;
let nodeLimit: i32 = 0;
let deadline: f64 = 0;
let stopped: bool = false;

/** The least valuable piece of `s` that attacks a square, given what stands on the board, or 0. */
function cheapest(s: i32, sq: i32, all: u64): u64 {
  const p = s * 6;
  let b = unchecked(pawnFrom[(s ^ 1) * 64 + sq]) & pieceBits(p) & all;
  if (b) return b & (0 - b);
  b = unchecked(knightFrom[sq]) & pieceBits(p + 1) & all;
  if (b) return b & (0 - b);
  const slant = bishopFrom(sq, all) & all;
  b = slant & pieceBits(p + 2);
  if (b) return b & (0 - b);
  const straight = rookFrom(sq, all) & all;
  b = straight & pieceBits(p + 3);
  if (b) return b & (0 - b);
  b = (slant | straight) & pieceBits(p + 4);
  if (b) return b & (0 - b);
  return unchecked(kingFrom[sq]) & pieceBits(p + 5) & all;
}

const swaps = new StaticArray<i32>(34);
/** What a move wins or loses once every trade on its square is played out. */
function trade(m: i32): i32 {
  const to = (m >> 6) & 63;
  let from = bit(m & 63);
  let all = unchecked(taken[0]) | unchecked(taken[1]);
  let s = side;
  let t = <i32>unchecked(on[to]);
  let p = <i32>unchecked(on[m & 63]) % 6;
  let n = 0;
  if (p == 0 && to == ep) {
    all ^= bit(to ^ 8);
    t = 0;
  }
  swaps[0] = t >= 0 ? unchecked(WORTH[t % 6]) : 0;
  if (m >> 12) {
    p = m >> 12;
    swaps[0] += unchecked(WORTH[p]) - 100;
  }
  while (n < 32) {
    n++;
    unchecked((swaps[n] = unchecked(WORTH[p]) - swaps[n - 1]));
    all ^= from;
    s ^= 1;
    from = cheapest(s, to, all);
    if (!from) break;
    p = <i32>unchecked(on[first(from)]) % 6;
    // A king cannot take what is still guarded.
    if (p == 5 && cheapest(s ^ 1, to, all ^ from)) break;
  }
  while (--n) unchecked((swaps[n - 1] = -max(-swaps[n - 1], swaps[n])));
  return swaps[0];
}
export function see(m: i32): i32 { return trade(m); }

/** Whether nobody can win any more: bare kings, or a king and one light piece against a king. */
function dead(): bool {
  if (pieceBits(0) | pieceBits(6) | pieceBits(3) | pieceBits(9) | pieceBits(4) | pieceBits(10)) return false;
  return count(pieceBits(1) | pieceBits(2) | pieceBits(7) | pieceBits(8)) < 2;
}
/** Whether the position stood on the board before. In a search, once is enough to call it drawn. */
function repeated(): bool {
  for (let i = at - 4, stop = at - half; i >= stop && i >= 0; i -= 2) if (unchecked(wasHash[i]) == hash) return true;
  return false;
}

function tick(): void {
  nodes++;
  if (nodes >= nodeLimit || ((nodes & 1023) == 0 && now() > deadline)) stopped = true;
}

/** Puts the best of the moves left at `i`, and gives it. */
function pick(i: i32, stop: i32): i32 {
  let b = i;
  for (let k = i + 1; k < stop; k++) if (unchecked(ranks[k]) > unchecked(ranks[b])) b = k;
  const m = unchecked(moves[b]);
  if (b != i) {
    const r = unchecked(ranks[b]);
    unchecked((moves[b] = moves[i]));
    unchecked((ranks[b] = ranks[i]));
    unchecked((moves[i] = m));
    unchecked((ranks[i] = r));
  }
  return m;
}

function rankMoves(start: i32, stop: i32, known: i32, ply: i32): void {
  for (let i = start; i < stop; i++) {
    const m = unchecked(moves[i]);
    const to = (m >> 6) & 63;
    const t = <i32>unchecked(on[to]);
    let r = 0;
    if (m == known) r = 1 << 30;
    else if (t >= 0 || m >> 12 == 4) {
      const gain = trade(m);
      r = (gain >= 0 ? 1 << 24 : -(1 << 24)) + gain * 16 + (t >= 0 ? unchecked(WORTH[t % 6]) : 0) - (<i32>unchecked(on[m & 63]) % 6);
    } else if (m == unchecked(killers[ply * 2])) r = (1 << 23) + 1;
    else if (m == unchecked(killers[ply * 2 + 1])) r = 1 << 23;
    else r = unchecked(history[<i32>unchecked(on[m & 63]) * 64 + to]);
    unchecked((ranks[i] = r));
  }
}

/** Plays out the takes, so that no score is given in the middle of a trade. */
function settle(alpha: i32, beta: i32, ply: i32): i32 {
  tick();
  if (stopped) return 0;
  const checked = inCheck(side);
  let top = -INF;
  if (ply >= PLIES - 1) return evaluate();
  if (!checked) {
    top = evaluate();
    if (top >= beta) return top;
    if (top > alpha) alpha = top;
  }
  const start = ply * 256;
  const stop = list(start, !checked);
  rankMoves(start, stop, 0, ply);
  let tried = 0;
  const stand = top;
  for (let i = start; i < stop; i++) {
    const m = pick(i, stop);
    if (!checked) {
      if (unchecked(ranks[i]) < 0) break; // it only loses material
      const t = <i32>unchecked(on[(m >> 6) & 63]);
      if (stand + (t >= 0 ? unchecked(WORTH[t % 6]) : 100) + 200 < alpha && !(m >> 12)) continue;
    }
    if (!make(m)) continue;
    tried++;
    const v = -settle(-beta, -alpha, ply + 1);
    unmake(m);
    if (stopped) return 0;
    if (v > top) {
      top = v;
      if (v > alpha) alpha = v;
      if (v >= beta) break;
    }
  }
  return checked && !tried ? ply - MATE : top;
}

function look(alpha: i32, beta: i32, depth: i32, ply: i32, mayPass: bool): i32 {
  unchecked((bestLength[ply] = ply));
  if (ply) {
    if (half >= 100 || dead() || repeated()) return 0;
    alpha = max(alpha, ply - MATE);
    beta = min(beta, MATE - ply - 1);
    if (alpha >= beta) return alpha;
  }
  const checked = inCheck(side);
  if (checked) depth++;
  if (depth <= 0 || ply >= PLIES - 2) return settle(alpha, beta, ply);
  tick();
  if (stopped) return 0;

  const wide = beta - alpha > 1;
  const slot = TABLE + ((<usize>(hash & ((1 << TABLE_BITS) - 1))) << 4);
  let known = 0;
  if (load<u64>(slot) == hash) {
    known = load<u16>(slot, 8);
    let v = <i32>load<i16>(slot, 10);
    if (v > MATE - 200) v -= ply;
    else if (v < 200 - MATE) v += ply;
    const kind = load<u8>(slot, 13);
    if (!wide && <i32>load<i8>(slot, 12) >= depth && (kind == 0 || (kind == 1 ? v >= beta : v <= alpha))) return v;
  }

  const stand = checked ? -INF : evaluate();
  if (!wide && !checked && abs(beta) < MATE - 200) {
    if (depth <= 6 && stand - 85 * depth >= beta) return stand;
    const p = side * 6;
    if (mayPass && depth >= 3 && stand >= beta && pieceBits(p + 1) | pieceBits(p + 2) | pieceBits(p + 3) | pieceBits(p + 4)) {
      const oldEp = ep;
      const oldHalf = half;
      unchecked((wasHash[at] = hash));
      if (ep >= 0) hash ^= unchecked(keys[KEY_EP + (ep & 7)]);
      ep = -1;
      half = 0;
      side ^= 1;
      hash ^= unchecked(keys[KEY_SIDE]);
      at++;
      const v = -look(-beta, 1 - beta, depth - 3 - depth / 4, ply + 1, false);
      at--;
      side ^= 1;
      ep = oldEp;
      half = oldHalf;
      hash = unchecked(wasHash[at]);
      if (stopped) return 0;
      if (v >= beta) return v > MATE - 200 ? beta : v;
    }
  }
  if (!known && depth >= 5) depth--;

  const start = ply * 256;
  const stop = list(start, false);
  rankMoves(start, stop, known, ply);
  let top = -INF;
  let topMove = 0;
  let tried = 0;
  let kind: u8 = 2; // no move was better than alpha
  for (let i = start; i < stop; i++) {
    const m = pick(i, stop);
    const r = unchecked(ranks[i]);
    const quiet = r < 1 << 22 && r > -(1 << 23);
    if (quiet && !wide && !checked && tried && top > 200 - MATE) {
      if (depth <= 3 && tried > 4 + depth * depth * 3) continue;
      if (depth <= 4 && stand + 90 + 85 * depth <= alpha) continue;
    }
    if (!make(m)) continue;
    tried++;
    let v = 0;
    if (tried == 1) v = -look(-beta, -alpha, depth - 1, ply + 1, true);
    else {
      let less = 0;
      if (depth >= 3 && tried > 3 && r < 1 << 22 && !checked) {
        less = unchecked(REDUCE[min(63, depth) * 64 + min(63, tried)]);
        if (wide && less) less--;
        if (less && inCheck(side)) less--;
        less = min(depth - 2, less);
      }
      v = -look(-alpha - 1, -alpha, depth - 1 - less, ply + 1, true);
      if (v > alpha && less) v = -look(-alpha - 1, -alpha, depth - 1, ply + 1, true);
      if (v > alpha && v < beta) v = -look(-beta, -alpha, depth - 1, ply + 1, true);
    }
    unmake(m);
    if (stopped) return 0;
    if (v <= top) continue;
    top = v;
    topMove = m;
    if (v <= alpha) continue;
    alpha = v;
    kind = 0;
    unchecked((best[ply * PLIES + ply] = m));
    for (let k = ply + 1; k < unchecked(bestLength[ply + 1]); k++) unchecked((best[ply * PLIES + k] = best[(ply + 1) * PLIES + k]));
    unchecked((bestLength[ply] = max(ply + 1, bestLength[ply + 1])));
    if (v < beta) continue;
    kind = 1;
    if (<i32>unchecked(on[(m >> 6) & 63]) < 0) {
      if (unchecked(killers[ply * 2]) != m) {
        unchecked((killers[ply * 2 + 1] = killers[ply * 2]));
        unchecked((killers[ply * 2] = m));
      }
      const h = <i32>unchecked(on[m & 63]) * 64 + ((m >> 6) & 63);
      unchecked((history[h] += depth * depth));
      if (unchecked(history[h]) > 1 << 20) for (let k = 0; k < 768; k++) unchecked((history[k] >>= 1));
    }
    break;
  }
  if (!tried) return checked ? ply - MATE : 0;
  let v = top;
  if (v > MATE - 200) v += ply;
  else if (v < 200 - MATE) v -= ply;
  store<u64>(slot, hash);
  store<u16>(slot, <u16>topMove, 8);
  store<i16>(slot, <i16>v, 10);
  store<i8>(slot, <i8>min(depth, 100), 12);
  store<u8>(slot, kind, 13);
  return top;
}

// ---------- What the worker calls ----------

export function clear(): void {
  for (let i = 0; i < 12; i++) pieces[i] = 0;
  taken[0] = 0;
  taken[1] = 0;
  for (let i = 0; i < 64; i++) on[i] = -1;
  hash = 0;
  at = 0;
}
export function put(p: i32, sq: i32): void { add(p, sq); }
export function ready(toMove: i32, rights: i32, passing: i32, quiet: i32): void {
  side = toMove;
  castle = rights;
  half = quiet;
  ep = passing >= 0 && pawnFrom[(side ^ 1) * 64 + passing] & pieces[side * 6] ? passing : -1;
  hash ^= keys[KEY_CASTLE + castle];
  if (side) hash ^= keys[KEY_SIDE];
  if (ep >= 0) hash ^= keys[KEY_EP + (ep & 7)];
}
/** Plays a move of the game, so that repetitions are known. Only the last hundred can matter. */
export function play(m: i32): bool {
  if (!make(m)) return false;
  if (at >= 200) {
    for (let i = 0; i < 100; i++) wasHash[i] = wasHash[i + 100];
    at -= 100;
  }
  return true;
}
/** Forgets what earlier searches learned, so the same question has the same answer. */
export function forget(): void {
  memory.fill(TABLE, 0, 16 << TABLE_BITS);
  for (let i = 0; i < killers.length; i++) killers[i] = 0;
  for (let i = 0; i < history.length; i++) history[i] = 0;
}

let found: i32 = 0;
let foundScore: i32 = 0;
let foundDepth: i32 = 0;
let foundLength: i32 = 0;
const foundLine = new StaticArray<i32>(PLIES);

/** Looks deeper and deeper until the depth, the nodes or the milliseconds run out, and gives the best move, or 0. */
export function search(depth: i32, limit: i32, ms: f64): i32 {
  start(limit, ms);
  found = 0;
  foundDepth = 0;
  foundLength = 0;
  let alpha = -INF;
  let beta = INF;
  let wider = 30;
  for (let d = 1; d <= depth; d++) {
    if (d > 4) {
      alpha = foundScore - wider;
      beta = foundScore + wider;
    }
    const v = look(max(alpha, -INF), min(beta, INF), d, 0, false);
    if (stopped && found) break;
    if (v <= alpha || v >= beta) {
      wider *= 4;
      if (wider > 1000) wider = INF;
      if (d > 4) {
        d--;
        continue;
      }
    }
    wider = 30;
    if (!bestLength[0]) break; // no move to play
    found = best[0];
    foundScore = v;
    foundDepth = d;
    foundLength = bestLength[0];
    for (let i = 0; i < foundLength; i++) foundLine[i] = best[i];
    if (abs(v) > MATE - 200 && MATE - abs(v) <= d) break;
  }
  return found;
}
function start(limit: i32, ms: f64): void {
  nodes = 0;
  nodeLimit = limit;
  deadline = now() + ms;
  stopped = false;
}
export function score(): i32 { return foundScore; }
export function reached(): i32 { return foundDepth; }
export function looked(): i32 { return nodes; }
export function lineLength(): i32 { return foundLength; }
export function lineMove(i: i32): i32 { return foundLine[i]; }

const rootMoves = new StaticArray<i32>(256);
const rootScores = new StaticArray<i32>(256);
let rootCount: i32 = 0;
/** Lists the legal moves for `scan`, and gives how many there are. */
export function roots(): i32 {
  rootCount = 0;
  const stop = list(0, false);
  for (let i = 0; i < stop; i++) {
    const m = moves[i];
    if (!make(m)) continue;
    unmake(m);
    rootMoves[rootCount++] = m;
  }
  return rootCount;
}
export function rootMove(i: i32): i32 { return rootMoves[i]; }
export function rootScore(i: i32): i32 { return rootScores[i]; }
/**
 * Scores every legal move, each looked at `depth` deep after it is played. A move more than `span` below the best is only
 * known to be at least that bad.
 */
export function scan(depth: i32, span: i32, limit: i32, ms: f64): bool {
  start(limit, ms);
  let top = -INF;
  // The moves that were best the last time first, so that the rest are measured against a good one.
  for (let i = 1; i < rootCount; i++)
    for (let k = i; k > 0 && rootScores[k] > rootScores[k - 1]; k--) {
      const m = rootMoves[k];
      const s = rootScores[k];
      rootMoves[k] = rootMoves[k - 1];
      rootScores[k] = rootScores[k - 1];
      rootMoves[k - 1] = m;
      rootScores[k - 1] = s;
    }
  for (let i = 0; i < rootCount; i++) {
    make(rootMoves[i]);
    const v = -look(-INF, top == -INF ? INF : span - top, depth, 1, true);
    unmake(rootMoves[i]);
    if (stopped) return false;
    rootScores[i] = v;
    if (v > top) top = v;
  }
  return true;
}

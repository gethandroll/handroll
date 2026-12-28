// Gin rummy's rules. Touches no page, clock or Math.random, so the same seed and moves always give the same hand.
//
// A card is a number from 0 to 51: suit * 13 + rank, rank 0 the ace, which is only ever low. Seat 0 is the player and
// seat 1 the one behind the door. A move is a short string, which is also how a hand is saved:
//   "p"        pass on the first face-up card
//   "s", "u"   draw from the stock, or take the face-up card
//   "t17"      throw card 17
//   "k17"      knock, throwing card 17 face down; with nothing left over it is gin
//   "b"        big gin: all eleven cards are in sets and runs, and none is thrown

export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
export const RANKS = ['Ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King'];
export const BONUS = { gin: 25, big: 31, undercut: 25 };
/** With this many cards left in the stock after a throw, nobody has won the hand and it is dealt again. */
export const LAST = 2;
/** `classic`: knock with 10 or less. `upcard`: the first face-up card says how much, an ace meaning gin. `gin`: no knocking. */
export const RULES = ['classic', 'upcard', 'gin'];

export const suitOf = (card) => Math.floor(card / 13);
export const rankOf = (card) => card % 13;
export const pointsOf = (card) => Math.min((card % 13) + 1, 10);
export const nameOf = (card) => `${RANKS[rankOf(card)]} of ${SUITS[suitOf(card)]}`;
export const sum = (cards) => cards.reduce((n, card) => n + pointsOf(card), 0);
const last = (list) => list[list.length - 1];
const without = (cards, card) => cards.filter((c) => c !== card);

/** A seeded stream of numbers in [0, 1): mulberry32. */
export function stream(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 52 cards in the order a seed shuffles them. */
export function shuffled(seed) {
  const cards = Array.from({ length: 52 }, (_, i) => i);
  const next = stream(seed);
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

// ---------- Sets and runs ----------

let least; // the smallest count found so far
let throwing; // whether one loose card may be thrown

/**
 * Looks at the lowest card left in the first suit that has any: it is loose, or begins a run, or is in a set with later
 * suits. A set or run with an earlier card was tried when that card was looked at, so every way is tried once.
 */
function search(s0, s1, s2, s3, loose, high) {
  if (loose - (throwing ? 10 : 0) >= least) return;
  const suit = s0 ? 0 : s1 ? 1 : s2 ? 2 : s3 ? 3 : 4;
  if (suit === 4) {
    least = Math.min(least, throwing ? loose - high : loose);
    return;
  }
  const cards = suit === 0 ? s0 : suit === 1 ? s1 : suit === 2 ? s2 : s3;
  const bit = cards & -cards;
  const go = (taken, also1, also2, also3, more, top) =>
    search(suit === 0 ? s0 & ~taken : 0, suit === 1 ? s1 & ~taken : s1 & ~also1, suit === 2 ? s2 & ~taken : s2 & ~also2, suit === 3 ? s3 & ~taken : s3 & ~also3, loose + more, top);
  if (cards & (bit << 1) && cards & (bit << 2)) {
    let run = bit | (bit << 1) | (bit << 2);
    go(run, 0, 0, 0, 0, high);
    for (let next = bit << 3; cards & next; next <<= 1) go((run |= next), 0, 0, 0, 0, high);
  }
  const a = suit < 1 ? s1 & bit : 0;
  const b = suit < 2 ? s2 & bit : 0;
  const c = suit < 3 ? s3 & bit : 0;
  if (a && b && c) go(bit, bit, bit, bit, 0, high);
  if (a && b) go(bit, bit, bit, 0, 0, high);
  if (a && c) go(bit, bit, 0, bit, 0, high);
  if (b && c) go(bit, 0, bit, bit, 0, high);
  const points = Math.min(32 - Math.clz32(bit), 10);
  go(bit, 0, 0, 0, points, Math.max(high, points));
}

function begin(cards, mayThrow) {
  const suits = [0, 0, 0, 0];
  for (const card of cards) suits[suitOf(card)] |= 1 << rankOf(card);
  least = Infinity;
  throwing = mayThrow;
  search(suits[0], suits[1], suits[2], suits[3], 0, 0);
  return least;
}

/** What the loose cards count, with the cards laid out the best way. */
export const deadwood = (cards) => begin(cards, false);
/** The same once the best card to throw is gone. */
export const afterThrow = (cards) => begin(cards, true);

/** Every set and run that can be made from some cards. */
export function meldsIn(cards) {
  const has = new Set(cards);
  const found = [];
  for (let rank = 0; rank < 13; rank++) {
    const same = [0, 1, 2, 3].map((s) => s * 13 + rank).filter((c) => has.has(c));
    if (same.length === 4) for (const one of same) found.push(without(same, one));
    if (same.length > 2) found.push(same);
  }
  for (const card of [...cards].sort((a, b) => a - b)) {
    const run = [card];
    while (rankOf(last(run)) < 12 && has.has(last(run) + 1)) {
      run.push(last(run) + 1);
      if (run.length > 2) found.push(run.slice());
    }
  }
  return found;
}

/** Every way to lay some cards out: sets and runs that share no card, and what is loose. */
export function spreads(cards) {
  const melds = meldsIn(cards);
  const ways = [];
  const go = (from, taken, used) => {
    const loose = cards.filter((c) => !used.has(c));
    ways.push({ melds: taken, loose, count: sum(loose) });
    for (let i = from; i < melds.length; i++) if (!melds[i].some((c) => used.has(c))) go(i + 1, [...taken, melds[i]], new Set([...used, ...melds[i]]));
  };
  go(0, [], new Set());
  return ways;
}

const isSet = (meld) => rankOf(meld[0]) === rankOf(meld[1]);

/** Whether a card can be added to a set or run. */
export function fits(card, meld) {
  if (isSet(meld)) return meld.length === 3 && rankOf(card) === rankOf(meld[0]);
  if (suitOf(card) !== suitOf(meld[0])) return false;
  return card === meld[0] - 1 || card === last(meld) + 1;
}

/**
 * The best way to lay some cards out. Of two that count the same, the one that leaves the other side fewest cards to lay
 * off, among cards not in `gone`; then the one with fewer, longer runs.
 */
export function best(cards, gone = []) {
  const count = deadwood(cards);
  const known = new Set([...cards, ...gone]);
  let pick;
  let worst = Infinity;
  for (const way of spreads(cards)) {
    if (way.count !== count) continue;
    let open = 0;
    for (let c = 0; c < 52; c++) if (!known.has(c) && way.melds.some((m) => fits(c, m))) open++;
    const cost = open * 100 + way.melds.length * 10 + way.loose.length;
    if (cost < worst) [pick, worst] = [way, cost];
  }
  return pick;
}

/**
 * Lays loose cards off on the knocker's sets and runs, each where it goes. A run is served first: a card on a run lets the
 * next one follow, and nothing follows on a set.
 */
export function layOff(loose, melds) {
  const on = melds.map((m) => m.slice());
  const laid = [];
  let left = loose.slice();
  for (let found = true; found; ) {
    found = false;
    for (const card of left) {
      const fitting = on.map((m, i) => i).filter((i) => fits(card, on[i]));
      const i = fitting.find((n) => !isSet(on[n])) ?? fitting[0];
      if (i === undefined) continue;
      on[i] = [...on[i], card].sort((a, b) => a - b);
      laid.push({ card, on: i });
      left = without(left, card);
      found = true;
      break;
    }
  }
  return { laid, loose: left, count: sum(left) };
}

/** The best the other side can do against a knock: which sets and runs to keep, and what to lay off. */
export function defend(cards, melds) {
  let pick;
  for (const way of spreads(cards)) {
    const off = layOff(way.loose, melds);
    if (!pick || off.count < pick.count || (off.count === pick.count && off.laid.length < pick.laid.length)) pick = { melds: way.melds, ...off };
    if (!pick.count && !pick.laid.length) break;
  }
  return pick;
}

/**
 * How a hand ends. `cards` are the knocker's own once they have thrown, all eleven for big gin.
 * `shown[seat]` is what each lays down: `melds`, `loose`, `count`, and for the one who did not knock what was `laid` off.
 */
export function settle(cards, others, by, gone = []) {
  const mine = best(cards, gone);
  const gin = mine.count === 0;
  const theirs = gin ? { ...best(others), laid: [] } : defend(others, mine.melds);
  const how = gin ? (cards.length === 11 ? 'big' : 'gin') : theirs.count <= mine.count ? 'undercut' : 'knock';
  const bonus = BONUS[how] ?? 0;
  const winner = how === 'undercut' ? 1 - by : by;
  const shown = by === 0 ? [mine, theirs] : [theirs, mine];
  return { how, by, winner, bonus, points: Math.abs(theirs.count - mine.count) + bonus, shown };
}

// ---------- A hand, from the deal to the end ----------

/**
 * Deals ten cards each, turns one up, and offers it to the one who did not deal.
 * `phase`: `offer` take or pass the first card; `stock` both passed, so draw from the stock; `draw`; `throw`; `over`.
 * `log` is what everyone at the table has seen: who drew from where, took or threw which card, and passed.
 */
export function deal(seed, dealer, rule = 'classic') {
  const cards = shuffled(seed);
  const upcard = cards[20];
  const limit = rule === 'gin' ? 0 : rule === 'classic' ? 10 : rankOf(upcard) ? pointsOf(upcard) : 0;
  return {
    hands: [cards.slice(0, 10), cards.slice(10, 20)],
    pile: [upcard],
    stock: cards.slice(21).reverse(),
    dealer,
    limit,
    turn: 1 - dealer,
    phase: 'offer',
    took: null, // the face-up card just taken, which may not be thrown straight back
    drew: null, // the card just drawn, from either place
    log: [],
    end: null,
  };
}

/** The hand after a move, or null when the rules forbid it. The hand given is not changed. */
export function play(g, move) {
  const { turn: seat, phase } = g;
  if (phase === 'over') return null;
  const hand = g.hands[seat];
  const next = { ...g, hands: g.hands.slice(), log: g.log.slice() };
  const seen = (act, card) => next.log.push(card === undefined ? { seat, act } : { seat, act, card });

  if (phase !== 'throw') {
    if (move === 'p') {
      if (phase !== 'offer') return null;
      seen('pass');
      next.turn = 1 - seat;
      if (seat === g.dealer) next.phase = 'stock';
      return next;
    }
    if (move === 's' && phase !== 'offer') {
      next.stock = g.stock.slice(0, -1);
      next.drew = last(g.stock);
      seen('stock');
    } else if (move === 'u' && phase !== 'stock') {
      next.pile = g.pile.slice(0, -1);
      next.drew = next.took = last(g.pile);
      seen('take', next.took);
    } else return null;
    next.hands[seat] = [...hand, next.drew];
    next.phase = 'throw';
    return next;
  }

  if (move === 'b') {
    if (deadwood(hand)) return null;
    seen('big');
    next.end = settle(hand, g.hands[1 - seat], seat, g.pile);
    next.phase = 'over';
    return next;
  }
  const card = Number(move.slice(1));
  if (!/^[tk]\d+$/.test(move) || !hand.includes(card) || card === g.took) return null;
  const kept = without(hand, card);
  if (move[0] === 'k' && deadwood(kept) > g.limit) return null;
  next.hands[seat] = kept;
  next.pile = [...g.pile, card];
  next.took = next.drew = null;
  if (move[0] === 'k') {
    seen('knock', card);
    next.end = settle(kept, g.hands[1 - seat], seat, next.pile);
    next.phase = 'over';
    return next;
  }
  seen('throw', card);
  next.turn = 1 - seat;
  next.phase = 'draw';
  if (g.stock.length <= LAST) {
    next.end = { how: 'none', by: null, winner: null, bonus: 0, points: 0, shown: next.hands.map((h) => best(h)) };
    next.phase = 'over';
  }
  return next;
}

/** Who deals after a hand: whoever lost it, and after one nobody won the same one again. */
export const nextDealer = (end, dealer) => (end.winner === null ? dealer : 1 - end.winner);

/** Every hand from the deal to the last move, or null if one of the moves is not allowed. */
export function replay(seed, dealer, rule, moves) {
  const all = [deal(seed, dealer, rule)];
  for (const move of moves) {
    const next = play(last(all), move);
    if (!next) return null;
    all.push(next);
  }
  return all;
}

/** Every move the rules allow now. */
export function movesOf(g) {
  if (g.phase === 'offer') return ['u', 'p'];
  if (g.phase === 'stock') return ['s'];
  if (g.phase === 'draw') return ['s', 'u'];
  if (g.phase === 'over') return [];
  const hand = g.hands[g.turn];
  const moves = hand.filter((c) => c !== g.took).map((c) => `t${c}`);
  for (const c of hand) if (c !== g.took && deadwood(without(hand, c)) <= g.limit) moves.push(`k${c}`);
  if (!deadwood(hand)) moves.push('b');
  return moves;
}

/** The card to throw to knock with least, or null when no knock is allowed. */
export function knockWith(g) {
  if (g.phase !== 'throw') return null;
  const hand = g.hands[g.turn];
  let pick = null;
  let low = g.limit + 1;
  for (const c of hand) {
    const count = c === g.took ? Infinity : deadwood(without(hand, c));
    // Of two that leave the same, the higher card goes.
    if (count < low || (count === low && pick !== null && pointsOf(c) > pointsOf(pick))) [pick, low] = [c, count];
  }
  return pick;
}

/**
 * All that one seat may know: its own cards, the pile, how many cards are left, and what was done in the open. A new
 * object with nothing else in it, and the only thing a player in players.js is ever given.
 */
export function viewOf(g, seat, score = [0, 0], target = 100) {
  return {
    hand: g.hands[seat].slice(),
    pile: g.pile.slice(),
    left: g.stock.length,
    phase: g.phase,
    limit: g.limit,
    took: g.took,
    log: g.log.map(({ seat: by, act, card }) => ({ mine: by === seat, act, card })),
    score: [score[seat], score[1 - seat]],
    target,
  };
}

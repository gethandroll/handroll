// Klondike's rules. Touches no page, clock or Math.random, so the same deal and moves always give the same table.
//
// A card is a number from 0 to 51: suit * 13 + rank, rank 0 the ace. Suits are ♠ ♥ ♣ ♦, so an odd suit is red.
// A move is a short string, which is also how a game is saved:
//   "d"          turn cards from the stock, or turn the waste back over when the stock is empty
//   "wf", "w3"   the waste's top card to its foundation, or to column 3
//   "5f"         column 5's last card to its foundation
//   "52"         from column 5 to column 2: the one run that fits there, since a run holds each rank once
//   "b4"         from a foundation (a ♠, b ♥, c ♣, e ♦) back down to column 4

export const SUITS = ['spades', 'hearts', 'clubs', 'diamonds'];
export const RANKS = ['Ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King'];
const HOMES = 'abce';

export const suitOf = (card) => Math.floor(card / 13);
export const rankOf = (card) => card % 13;
export const isRed = (card) => suitOf(card) % 2 === 1;
export const nameOf = (card) => `${RANKS[rankOf(card)]} of ${SUITS[suitOf(card)]}`;
const last = (list) => list[list.length - 1];

/** A seeded stream of numbers in [0, 1): mulberry32. */
function stream(seed) {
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

/** How many ways the suits can change places with every red card still red to a black one, so the game plays the same. */
export const DRESSES = 8;

/** The cards with their suits changed about: a game won one way is won the same way in each of the eight dresses. */
export function dressed(cards, dress) {
  const suits = [0, 1, 2, 3];
  if (dress & 1) [suits[0], suits[2]] = [suits[2], suits[0]];
  if (dress & 2) [suits[1], suits[3]] = [suits[3], suits[1]];
  if (dress & 4) [suits[0], suits[1], suits[2], suits[3]] = [suits[1], suits[0], suits[3], suits[2]];
  return cards.map((card) => suits[suitOf(card)] * 13 + rankOf(card));
}

/**
 * The table a pack is dealt to. `cols` are the seven columns, each with its cards face `down` and face `up`; `home` holds
 * how many cards of each suit are on its foundation; `stock` and `waste` end with their top card.
 */
export function deal(cards, draw) {
  const cols = [];
  let at = 0;
  for (let c = 0; c < 7; c++) {
    cols.push({ down: cards.slice(at, at + c), up: [cards[at + c]] });
    at += c + 1;
  }
  return { draw, cols, home: [0, 0, 0, 0], stock: cards.slice(at).reverse(), waste: [], passes: 0, score: 0 };
}

export const isWon = (t) => t.home.every((n) => n === 13);
/** Whether a card can go up to its foundation next. */
export const fitsHome = (t, card) => t.home[suitOf(card)] === rankOf(card);
/** Whether a card, with what lies on it, can go down on column `c`. */
export function fitsColumn(t, card, c) {
  const on = last(t.cols[c].up);
  return on === undefined ? rankOf(card) === 12 : rankOf(on) === rankOf(card) + 1 && isRed(on) !== isRed(card);
}

/** Where in a column's run the cards that fit column `to` begin, or -1. */
const runFor = (t, from, to) => (from === to ? -1 : t.cols[from].up.findIndex((card) => fitsColumn(t, card, to)));

/**
 * The table after a move, or null when the rules forbid it. The table given is not changed.
 * Points: 10 for a card to a foundation, 5 from the waste to a column, 5 for a card turned over, 15 back for one taken off
 * a foundation, and for going through the stock again: 100 each time drawing one, 20 each time after the third drawing three.
 */
export function play(t, move) {
  const [from, to] = move;
  if (move !== 'd' && !'f1234567'.includes(to ?? ' ')) return null;
  const next = { ...t, cols: t.cols.slice(), home: t.home.slice() };
  const points = (n) => (next.score = Math.max(0, next.score + n));

  if (move === 'd') {
    if (t.stock.length) {
      const n = Math.min(t.draw, t.stock.length);
      next.stock = t.stock.slice(0, -n);
      next.waste = [...t.waste, ...t.stock.slice(-n).reverse()];
    } else {
      if (!t.waste.length) return null;
      next.stock = t.waste.slice().reverse();
      next.waste = [];
      next.passes++;
      if (t.draw === 1) points(-100);
      else if (next.passes > 3) points(-20);
    }
    return next;
  }

  let cards;
  if (from === 'w') {
    if (!t.waste.length) return null;
    cards = [last(t.waste)];
    next.waste = t.waste.slice(0, -1);
  } else if (HOMES.includes(from)) {
    const suit = HOMES.indexOf(from);
    if (!t.home[suit] || to === 'f') return null;
    cards = [suit * 13 + t.home[suit] - 1];
    next.home[suit]--;
    points(-15);
  } else {
    const col = t.cols[from - 1];
    if (!col?.up.length) return null;
    const at = to === 'f' ? col.up.length - 1 : runFor(t, from - 1, to - 1);
    if (at < 0) return null;
    cards = col.up.slice(at);
    const left = { down: col.down, up: col.up.slice(0, at) };
    if (!at && col.down.length) {
      left.up = [last(col.down)];
      left.down = col.down.slice(0, -1);
      points(5);
    }
    next.cols[from - 1] = left;
  }

  if (to === 'f') {
    if (!fitsHome(t, cards[0])) return null;
    next.home[suitOf(cards[0])]++;
    points(10);
  } else {
    const col = next.cols[to - 1];
    if (!fitsColumn(t, cards[0], to - 1)) return null;
    next.cols[to - 1] = { down: col.down, up: [...col.up, ...cards] };
    if (from === 'w') points(5);
  }
  return next;
}

/** Every table of a game, the deal first, for undo. A move that does not play ends it there: a damaged save opens at the last good table. */
export function replay(cards, draw, moves) {
  const tables = [deal(cards, draw)];
  for (const move of moves) {
    const next = play(last(tables), move);
    if (!next) break;
    tables.push(next);
  }
  return tables;
}

/** The pile a card is in, as moves name it, and how many cards lie on it there; null for one face down or not to be moved. */
export function placeOf(t, card) {
  if (last(t.waste) === card) return { from: 'w', above: 0 };
  if (t.home[suitOf(card)] === rankOf(card) + 1) return { from: HOMES[suitOf(card)], above: 0 };
  for (let c = 0; c < 7; c++) {
    const at = t.cols[c].up.indexOf(card);
    if (at >= 0) return { from: String(c + 1), above: t.cols[c].up.length - 1 - at };
  }
  return null;
}

/** The moves that take this card, with what lies on it, somewhere: its foundation first, then the columns from the left. */
export function movesOf(t, card) {
  const place = placeOf(t, card);
  if (!place) return [];
  const home = !place.above && !HOMES.includes(place.from) && fitsHome(t, card) ? [`${place.from}f`] : [];
  const columns = t.cols.flatMap((_, c) => (String(c + 1) !== place.from && fitsColumn(t, card, c) ? [`${place.from}${c + 1}`] : []));
  return [...home, ...columns];
}

/**
 * What a tap on a card does: up to its foundation if it can go, else to the first column from the left that takes it. A king
 * that already stands alone at the top of its column stays: another empty column is no better. Null when nothing takes it.
 */
export function tapped(t, card) {
  const [move] = movesOf(t, card);
  if (!move) return null;
  const col = t.cols[move[0] - 1];
  return move[1] !== 'f' && rankOf(card) === 12 && col && !col.down.length ? null : move;
}

/** Each card of the stock and waste that turning alone can bring to the top of the waste, with how many turns it takes. */
export function reachable(t) {
  const found = new Map();
  let { stock, waste } = t;
  // To the end of this pass, and once through from the start: after that the same cards come round again.
  for (let turns = 0, passes = 0; passes < 2 && stock.length + waste.length; turns++) {
    if (waste.length && !found.has(last(waste))) found.set(last(waste), turns);
    if (stock.length) {
      const n = Math.min(t.draw, stock.length);
      waste = [...waste, ...stock.slice(-n).reverse()];
      stock = stock.slice(0, -n);
    } else {
      stock = waste.slice().reverse();
      waste = [];
      passes++;
    }
  }
  return found;
}

/**
 * Whether a card is never wanted off its foundation again: all it could hold in a column is up already, and so is all that
 * those cards could hold.
 */
const settled = (t, card) => {
  const [suit, rank] = [suitOf(card), rankOf(card)];
  return t.home[(suit + 1) % 4] >= rank && t.home[(suit + 3) % 4] >= rank && t.home[(suit + 2) % 4] >= rank - 1;
};

/** How many tables to look through for a way on before giving the game the benefit of the doubt. */
const LOOK = 60_000;

/**
 * Ways to get on from here, the most useful first; an empty list means the game cannot be won from here, though cards may
 * still move. To get on is to turn a card face up or to play one from the stock or waste: neither can be taken back by
 * play, and a game is won only by doing both until there are none left. Each way gives its first move and, for one that
 * needs more than that, `steps`. Null when the search ran out before it could tell.
 */
export function waysOn(t) {
  const talon = reachable(t);
  const ways = [];
  const seen = new Set();
  let queue = [{ t, first: null, steps: 0 }];
  const key = (x) => x.home.join() + '|' + x.cols.map((c) => `${c.down.length}:${c.up}`).sort().join('|');
  const add = (way) => ways.some((w) => w.move === way.move && w.turns === way.turns) || ways.push(way);
  seen.add(key(t));

  // An ace or a two is never wanted in a column, so putting it up is always right.
  t.cols.forEach((col, c) => {
    const card = last(col.up);
    if (card !== undefined && rankOf(card) < 2 && fitsHome(t, card)) add({ move: `${c + 1}f`, steps: 1, turns: 0 });
  });

  while (queue.length) {
    const later = [];
    for (const { t: x, first, steps } of queue) {
      const from = (move, turns = 0) => ({ move: first ?? move, steps: steps + 1, turns: first ? 0 : turns });
      const quiet = [];
      for (let a = 0; a < 7; a++) {
        const { up, down } = x.cols[a];
        if (!up.length) continue;
        const turnsOne = (at) => at === 0 && down.length > 0;
        if (fitsHome(x, last(up))) {
          if (turnsOne(up.length - 1)) add(from(`${a + 1}f`));
          else quiet.push(`${a + 1}f`);
        }
        for (let b = 0; b < 7; b++) {
          const at = runFor(x, a, b);
          if (at < 0) continue;
          if (turnsOne(at)) add(from(`${a + 1}${b + 1}`));
          else if (at > 0 || x.cols[b].up.length) quiet.push(`${a + 1}${b + 1}`);
        }
      }
      for (const [card, turns] of talon) {
        const to = fitsHome(x, card) ? 'f' : x.cols.findIndex((_, c) => fitsColumn(x, card, c)) + 1;
        if (to) add(from(`w${to}`, turns));
      }
      for (let s = 0; s < 4; s++) {
        const card = s * 13 + x.home[s] - 1;
        if (x.home[s] && !settled(x, card)) for (let c = 0; c < 7; c++) if (fitsColumn(x, card, c)) quiet.push(`${HOMES[s]}${c + 1}`);
      }
      // A card that can go up for good goes first: no table without it there gets any further.
      const up = quiet.find(([from, to]) => to === 'f' && settled(x, last(x.cols[from - 1].up)));
      for (const move of up ? [up] : quiet) {
        const next = play(x, move);
        const id = key(next);
        if (seen.has(id)) continue;
        seen.add(id);
        later.push({ t: next, first: first ?? move, steps: steps + 1 });
      }
    }
    if (ways.length) break;
    if (seen.size > LOOK) return null;
    queue = later;
  }
  const done = !talon.size && t.cols.every((col) => !col.down.length);
  if (!ways.length && done) {
    const move = t.cols.findIndex((col) => col.up.length && fitsHome(t, last(col.up)));
    if (move >= 0) ways.push({ move: `${move + 1}f`, steps: 1, turns: 0 });
  }
  return ways.sort((a, b) => a.steps - b.steps || (a.move[0] === 'w') - (b.move[0] === 'w') || a.turns - b.turns);
}

/** The moves that end the game by putting everything up, once every card in the columns is face up; null when that alone will not. */
export function finish(t) {
  if (isWon(t) || t.cols.some((col) => col.down.length)) return null;
  const moves = [];
  for (let turned = 0; !isWon(t); ) {
    const c = t.cols.findIndex((col) => col.up.length && fitsHome(t, last(col.up)));
    const move = c >= 0 ? `${c + 1}f` : t.waste.length && fitsHome(t, last(t.waste)) ? 'wf' : 'd';
    turned = move === 'd' ? turned + 1 : 0;
    const next = turned > 60 ? null : play(t, move);
    if (!next) return null;
    moves.push(move);
    t = next;
  }
  return moves;
}

// A solved deal's win is shipped as one letter a move, with spaces that only break up a long line. A run of turns is one letter that says how many.
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#%&()*+,-./;<=>?@[]^_{|}~';
const PLAIN = [...'w1234567'].flatMap((from) => [...'f1234567'].map((to) => from + to)).filter(([from, to]) => from !== to);

export function packed(moves) {
  let text = '';
  for (let i = 0; i < moves.length; i++) {
    let turns = 0;
    while (moves[i + turns] === 'd') turns++;
    text += LETTERS[turns ? PLAIN.length + turns - 1 : PLAIN.indexOf(moves[i])];
    i += Math.max(0, turns - 1);
  }
  return text;
}

export const unpacked = (text) =>
  [...text.replaceAll(' ', '')].flatMap((letter) => {
    const at = LETTERS.indexOf(letter);
    return at < PLAIN.length ? [PLAIN[at]] : Array(at - PLAIN.length + 1).fill('d');
  });

/** A win found drawing three, as moves for a game that draws `draw`: the same cards are played, with other turns between. */
export function winFor(cards, draw, moves) {
  const out = [];
  let three = deal(cards, 3);
  let t = deal(cards, draw);
  const go = (move) => {
    t = play(t, move);
    out.push(move);
  };
  for (const move of moves) {
    if (move[0] === 'w') while (last(t.waste) !== last(three.waste)) go('d');
    three = play(three, move);
    if (move !== 'd') go(move);
  }
  return out;
}

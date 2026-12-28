// The three behind the doors, and the advice a player can ask for. Each is given a view (viewOf in gin.js): its own cards
// and what everyone at the table has seen, never the other hand or the order of the stock. Its chance comes from the view
// too, so the same view always gets the same answer.
import { afterThrow, BONUS, deadwood, pointsOf, rankOf, settle, stream, suitOf } from './gin.js';

/**
 * How each plays. The numbers were tried against each other. Over 4,000 games to 100 against a player who throws what leaves
 * least and knocks at once, Pip wins 59%, Otto 73% and Vera 76%; Otto beats Pip 67%, Vera beats Pip 69% and Otto 64%.
 * `hope`     how much a card that could still come is worth, against points in hand now
 * `fear`     how much it minds throwing a card the other side may want
 * `leak`     how much better the face-up card must be than an unknown one, since taking it shows what it is after
 * `recall`   whether it learns from what the other side took, threw and left lying
 * `knock`    when it knocks: `now`, as soon as it may; `gin`, only with `late` cards left or fewer, or for more than `enough`
 *            points; `odds`, when a knock brings `wait` points on average, and more the nearer gin is
 */
export const PLAYERS = {
  pip: { hope: 0.7, fear: 0, leak: 0, recall: false, knock: 'now' },
  otto: { hope: 1.5, fear: 4, leak: 0.5, recall: false, knock: 'gin', late: 14, enough: 60 },
  vera: { hope: 1.2, fear: 3, leak: 0.5, recall: true, knock: 'odds', wait: 2 },
};

/** How likely the other side is to hold each card, as far as this view can tell: 0 for cards it cannot have, 1 for those it was seen to take. */
export function odds(view, recall = true) {
  const p = new Float64Array(52).fill(1);
  const known = new Set();
  const lean = (card, rank, near, far) => {
    for (let s = 0; s < 4; s++) p[s * 13 + rankOf(card)] *= rank;
    for (const [by, much] of [[1, near], [2, far]])
      for (const c of [card - by, card + by]) if (c >= 0 && c < 52 && suitOf(c) === suitOf(card)) p[c] *= much;
  };
  let top = null;
  let turns = 0;
  for (const { mine, act, card } of view.log) {
    if (!mine) {
      if (act === 'take') known.add(card);
      if (act === 'throw') {
        known.delete(card);
        turns++;
      }
      if (recall) {
        if (act === 'take') lean(card, 2.2, 2.2, 1.4);
        if (act === 'throw') lean(card, 0.6, 0.65, 0.85);
        if (act === 'stock' && top !== null) lean(top, 0.75, 0.75, 0.9);
      }
    }
    if (act === 'throw') top = card;
  }
  if (recall) for (let c = 0; c < 52; c++) p[c] *= Math.max(0.35, 1 - (0.05 * turns * (pointsOf(c) - 3)) / 7);
  for (const c of [...view.hand, ...view.pile, ...known]) p[c] = 0;
  // Ten cards in all: the unknown ones are shared out over the cards not yet seen.
  const open = 10 - known.size;
  for (let round = 0; round < 3; round++) {
    let all = 0;
    for (const x of p) all += x;
    if (all) for (let c = 0; c < 52; c++) p[c] = Math.min(0.95, (p[c] * open) / all);
  }
  for (const c of known) p[c] = 1;
  return p;
}

/** How likely a card is to complete or lengthen a set or run on the other side. */
function wanted(card, p) {
  const rank = rankOf(card);
  let not = 1;
  const pair = (a, b) => (not *= 1 - p[a] * p[b]);
  const same = [0, 1, 2, 3].map((s) => s * 13 + rank).filter((c) => c !== card);
  pair(same[0], same[1]);
  pair(same[0], same[2]);
  pair(same[1], same[2]);
  if (rank > 1) pair(card - 1, card - 2);
  if (rank > 0 && rank < 12) pair(card - 1, card + 1);
  if (rank < 11) pair(card + 1, card + 2);
  return 1 - not;
}

/** What ten cards count now, less what the cards still to come would take off on average. */
function worth(kept, p, { hope }, draws) {
  const now = deadwood(kept);
  if (!now) return { now, value: 0, gin: 1 };
  let gain = 0;
  let gin = 0;
  let all = 0;
  for (let c = 0; c < 52; c++) {
    const free = p.unseen[c] ? 1 - p[c] : 0;
    if (!free) continue;
    const then = afterThrow([...kept, c]);
    all += free;
    gain += free * Math.max(0, now - then);
    if (!then) gin += free;
  }
  return { now, value: now - (hope * Math.min(1, draws / 4) * gain) / (all || 1), gin: gin / (all || 1) };
}

/** Hands the other side may hold: the cards it was seen to take, others by their odds, a few too many and the worst thrown. */
function* guesses(view, p, many, next) {
  const sure = [];
  const free = [];
  for (let c = 0; c < 52; c++) if (p[c] === 1) sure.push(c);
  else if (p[c]) free.push(c);
  const turns = view.log.filter((e) => !e.mine && e.act === 'throw').length;
  for (let i = 0; i < many; i++) {
    // The longer they have played the more cards they have picked from.
    const extra = Math.min(free.length, 10 - sure.length + Math.min(8, Math.round(turns * 0.8)));
    const drawn = free
      .map((c) => [Math.log(next() || 1e-9) / p[c], c])
      .sort((a, b) => b[0] - a[0])
      .slice(0, extra)
      .map(([, c]) => c);
    let hand = [...sure, ...drawn];
    while (hand.length > 10) {
      let low = Infinity;
      let out;
      for (const c of hand) {
        const count = deadwood(hand.filter((x) => x !== c)) - pointsOf(c) / 100;
        if (count < low) [out, low] = [c, count];
      }
      hand = hand.filter((x) => x !== out);
    }
    yield hand;
  }
}

/** What knocking with these cards would bring on average, and how often it would win. */
function payoff(kept, view, p, next) {
  let points = 0;
  let wins = 0;
  const many = 40;
  for (const hand of guesses(view, p, many, next)) {
    const end = settle(kept, hand, 0, view.pile);
    points += end.winner === 0 ? end.points : -end.points;
    if (end.winner === 0) wins++;
  }
  return { points: points / many, wins: wins / many };
}

const seedOf = (view) => [...view.hand, ...view.pile, view.left].reduce((h, n) => Math.imul(h ^ (n + 1), 16777619), 2166136261);

/** The cards this view cannot place: neither in hand, on the pile, nor in it. */
function look(view, recall) {
  const p = odds(view, recall);
  p.unseen = new Uint8Array(52).fill(1);
  for (const c of [...view.hand, ...view.pile]) p.unseen[c] = 0;
  return p;
}

/** Each card that may be thrown, best first, with why. */
function throws(hand, took, p, how, left) {
  const draws = left / 2;
  return hand
    .filter((c) => c !== took)
    .map((card) => {
      const kept = hand.filter((c) => c !== card);
      const { now, value, gin } = worth(kept, p, how, draws);
      const risk = how.fear ? wanted(card, p) : 0;
      return { card, kept, now, gin, risk, cost: value + how.fear * risk - pointsOf(card) / 1000 };
    })
    .sort((a, b) => a.cost - b.cost || b.card - a.card);
}

/** Whether to knock with this throw rather than play on. */
function knocks(one, view, p, how) {
  if (one.now > view.limit) return false;
  if (!one.now) return true;
  if (how.knock === 'now') return true;
  const draws = view.left / 2;
  const next = stream(seedOf(view));
  if (how.knock === 'gin') {
    // Waits until the stock runs low, and then too while gin is likely; sooner only for a very large score.
    const likely = 1 - (1 - one.gin) ** Math.min(draws, 5);
    return (view.left <= how.late && likely < 0.1) || payoff(one.kept, view, p, next).points > how.enough;
  }
  const { points, wins } = payoff(one.kept, view, p, next);
  // One knock from the end of the game, being likely to win is all that counts.
  if (view.score[0] + points >= view.target && wins > 0.6) return true;
  return points > how.wait + one.gin * BONUS.gin * 1.5;
}

/** The move one of them makes. */
export function decide(view, name) {
  const how = PLAYERS[name];
  const p = look(view, how.recall);
  const { hand, phase } = view;
  if (phase === 'stock') return 's';
  if (phase === 'throw') {
    if (!deadwood(hand)) return 'b';
    const list = throws(hand, view.took, p, how, view.left);
    const low = list.reduce((a, b) => (b.now < a.now ? b : a));
    if (knocks(low, view, p, how)) return `k${low.card}`;
    return `t${list[0].card}`;
  }
  return takes(view, p, how) ? 'u' : phase === 'offer' ? 'p' : 's';
}

/** Whether the face-up card is better than an unknown one. */
function takes(view, p, how) {
  const { hand, pile, left } = view;
  const up = pile[pile.length - 1];
  const [first] = throws([...hand, up], up, p, how, left);
  if (first.now === 0) return true;
  // What a card from the stock is likely to leave, at the same look ahead.
  let mean = 0;
  let all = 0;
  const now = deadwood(hand);
  for (let c = 0; c < 52; c++) {
    const free = p.unseen[c] ? 1 - p[c] : 0;
    if (!free) continue;
    all += free;
    mean += free * Math.min(now, afterThrow([...hand, c]));
  }
  return first.now + how.leak < mean / (all || 1);
}

/**
 * What Vera would do with the player's own view: the `move`, and for a knock that is allowed the `card` to throw, what it would leave (`count`)
 * and how often it would win against hands the other side may hold (`wins`, 0 to 1).
 */
export function advise(view) {
  const move = decide(view, 'vera');
  if (view.phase !== 'throw' || move === 'b') return { move };
  const p = look(view, true);
  const list = throws(view.hand, view.took, p, PLAYERS.vera, view.left);
  const low = list.reduce((a, b) => (b.now < a.now ? b : a));
  if (low.now > view.limit) return { move };
  return { move, card: low.card, count: low.now, wins: low.now ? payoff(low.kept, view, p, stream(seedOf(view))).wins : 1 };
}

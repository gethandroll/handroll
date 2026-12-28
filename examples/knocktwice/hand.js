// How the player's hand lies: two rows, sorted by the phone or arranged by the player. Touches no page.
import { best, rankOf, suitOf } from './gin.js';

const LONGEST = 7;

/** Loose cards in order, those alike side by side: by `rank`, from the ace up, or by `suit`. */
function looseGroups(cards, by) {
  const [first, then] = by === 'suit' ? [suitOf, rankOf] : [rankOf, suitOf];
  const groups = [];
  for (const card of [...cards].sort((a, b) => first(a) - first(b) || then(a) - then(b))) {
    const group = groups[groups.length - 1];
    if (group && first(group[0]) === first(card)) group.push(card);
    else groups.push([card]);
  }
  return groups;
}

/**
 * The hand sorted: sets and runs first, then the loose cards, in two rows no longer than they must be. Each row is a list
 * of groups, and only whole cards are moved up to fill the first.
 */
export function sorted(cards, by = 'rank') {
  const { melds, loose } = best(cards);
  const groups = [...melds.sort((a, b) => b.length - a.length || a[0] - b[0]), ...looseGroups(loose, by)];
  const rows = [[], []];
  const count = (row) => row.reduce((n, g) => n + g.length, 0);
  const half = Math.ceil(cards.length / 2);
  // All sets and runs above and all loose cards below, when neither row is then too long.
  const melded = cards.length - loose.length;
  const tidy = melded > 0 && melded <= LONGEST && loose.length <= LONGEST;
  groups.forEach((group, i) => {
    const up = tidy ? i < melds.length : !rows[1].length && count(rows[0]) + group.length <= Math.max(half, melds.length && i < melds.length ? LONGEST : half);
    rows[up ? 0 : 1].push(group);
  });
  // Loose cards of one suit or rank may be parted, to keep the rows even.
  while (!tidy && count(rows[1]) > cards.length - half && loose.includes(rows[1][0][0])) {
    const [first] = rows[1];
    const end = rows[0][rows[0].length - 1];
    if (first.parted) end.push(first.shift());
    else rows[0].push([first.shift()]);
    first.parted = true;
    if (!first.length) rows[1].shift();
  }
  return rows;
}

/** The player's own order kept as cards come and go: gone cards leave it, new ones join the end of the shorter row. */
export function kept(rows, cards) {
  const next = rows.map((row) => row.filter((c) => cards.includes(c)));
  for (const card of cards) if (!next.flat().includes(card)) next[next[1].length <= next[0].length ? 1 : 0].push(card);
  return next;
}

/** The order after a card is put before place `at` of row `to`. */
export function moved(rows, card, to, at) {
  const from = rows.findIndex((row) => row.includes(card));
  const was = rows[from].indexOf(card);
  const next = rows.map((row) => row.filter((c) => c !== card));
  next[to].splice(from === to && was < at ? at - 1 : at, 0, card);
  return next;
}

/**
 * Where each card lies in a space `width` wide: `x`, `y`, and how much of it shows. Groups stand a little apart, until a
 * row is so long that its cards must overlap.
 */
export function placed(rows, width, { w, h, gap, between }) {
  const at = new Map();
  rows.forEach((row, r) => {
    const groups = row.map((g) => (Array.isArray(g) ? g : [g]));
    const cards = groups.flat();
    if (!cards.length) return;
    const own = Array.isArray(row[0]);
    const spaces = own ? groups.length - 1 : 0;
    // A long row keeps its width for the cards.
    const full = (w + gap) * (cards.length - 1) + w + spaces * between > width;
    const part = full && spaces ? Math.min(between, 16 / spaces) : between;
    const step = Math.min(w + gap, (width - w - spaces * part) / Math.max(1, cards.length - 1));
    const long = w + step * (cards.length - 1) + spaces * part;
    let x = (width - long) / 2;
    for (const group of groups) {
      for (const card of group) {
        at.set(card, { x, y: r * (h + gap), row: r, shows: step });
        x += step;
      }
      if (own) x += part;
    }
  });
  return at;
}

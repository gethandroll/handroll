// Where everything lies on a table of a given size, and which hands are dealt. Touches no page.
import { rankOf } from './gin.js';
import { placed } from './hand.js';

const RATIO = 1.4;

/**
 * Sizes and places in pixels for a table `width` by `height`. Upright, from the top: the door with the other's cards, the
 * two piles, a line of words and buttons, and the hand in two rows by the thumb. On its side, the door and piles are at the
 * left and the hand at the right.
 */
export function layout(width, height) {
  const aside = width > height * 1.25 && height < 480;
  const wide = aside ? Math.min(width * 0.56, 560) : Math.min(width, 620);
  const pad = 8;
  const gap = aside ? 6 : 9;
  const line = aside ? 50 : 56; // the count and the small buttons over the hand
  const high = aside ? (height - line - pad - 2 * gap) / 2 : Math.min((height - line - 3 * gap) / 4.1, 150);
  const w = Math.floor(Math.min((wide - 2 * pad) / 5.65, high / RATIO, 104));
  const h = Math.round(w * RATIO);
  const left = aside ? width - wide : (width - wide) / 2;
  const hand = { x: left + pad, y: height - 2 * h - 2 * gap, width: wide - 2 * pad };
  const tools = hand.y - line;
  const room = aside ? left : width;
  const under = aside ? height : tools;
  // The piles keep clear of the line under them, by a third of what is spare, at most half a card.
  const free = under - h - 22;
  const small = aside ? 0.62 : 0.6;
  const spare = Math.max(0, free - h * small - 76);
  const y = Math.round(free - Math.min(h * 0.5, spare / 4));
  const middle = room / 2;
  const apart = Math.max(14, w * 0.3);
  const door = y - Math.round(h * small * 0.34) - 6;
  return {
    aside,
    w,
    h,
    gap,
    small,
    room,
    hand,
    tools: { x: hand.x, y: tools, width: hand.width, height: line },
    stock: { x: Math.round(middle - w - apart / 2), y },
    pile: { x: Math.round(middle + apart / 2), y },
    door, // how far down the door comes: the other's cards end over the piles
    above: door - Math.round(h * small * 0.78), // what the other's cards leave of it for the eyes and the words
  };
}

/** The other's hand: ten backs in a fan that never touches the sides, pushed out under the door. */
function fan(cards, l) {
  const at = new Map();
  const w = l.w * l.small;
  const h = l.h * l.small;
  const step = Math.min(w * 0.62, (l.room - 40 - w) / Math.max(1, cards.length - 1));
  const long = w + step * (cards.length - 1);
  cards.forEach((card, i) => {
    const off = i - (cards.length - 1) / 2;
    at.set(card, { x: (l.room - long) / 2 + i * step, y: (l.above < 26 ? -1.5 * h : l.above) + Math.abs(off) ** 2 * 0.5, scale: l.small, turn: off * 1.6, up: false, z: 100 + i, pile: 'theirs' });
  });
  return at;
}

/** A thrown card lies a little askew, always the same way for the same card. */
const askew = (card) => ((card * 37) % 11) - 5;

/**
 * Where each card lies. `rows` is the player's hand as laid out. At the end of a hand `shown` holds both sides as rows of
 * groups, `[mine, theirs]`, and the cards of the other side lie open in the upper part.
 */
export function places(g, l, rows, shown = null) {
  const at = new Map();
  g.stock.forEach((card, i) => at.set(card, { ...l.stock, y: l.stock.y - Math.floor(i / 8) * 2, up: false, z: i, buried: i < g.stock.length - 2, pile: 'stock' }));
  g.pile.forEach((card, i) => at.set(card, { ...l.pile, turn: i === g.pile.length - 1 ? askew(card) / 2 : askew(card), up: true, z: i, buried: i < g.pile.length - 3, pile: 'pile' }));
  const mine = placed(shown ? shown[0] : rows, l.hand.width, { w: l.w, h: l.h, gap: l.gap, between: 14 });
  for (const [card, p] of mine) at.set(card, { x: l.hand.x + p.x, y: l.hand.y + p.y, up: true, z: 200 + Math.round(p.x), shows: p.shows, row: p.row, pile: 'mine' });
  if (!shown) {
    for (const [card, p] of fan(g.hands[1], l)) at.set(card, p);
    return at;
  }
  const scale = l.aside ? 0.5 : Math.min(0.95, (l.hand.y - 230) / (2 * l.h + 20));
  const size = Math.max(0.45, scale);
  const theirs = placed(shown[1], (l.room - 20) / size, { w: l.w, h: l.h, gap: l.gap, between: 14 });
  for (const [card, p] of theirs) at.set(card, { x: 10 + p.x * size, y: 8 + p.y * size, scale: size, up: true, z: 200 + Math.round(p.x), pile: 'theirs' });
  at.under = 8 + (2 * l.h + l.gap) * size;
  return at;
}

/** Both sides as rows of groups for the end of a hand, with the first `upTo` cards that were laid off put on the sets and runs they went to. */
export function showdown(end, upTo = Infinity) {
  const { shown, by } = end;
  const all = shown.flatMap((way) => way.laid ?? []);
  const laid = all.slice(0, upTo);
  const still = all.slice(upTo).map((l) => l.card);
  return shown.map((way, seat) => {
    const melds = way.melds.map((meld, i) => (seat === by ? [...meld, ...laid.filter((l) => l.on === i).map((l) => l.card)].sort((a, b) => a - b) : meld));
    const loose = (seat === by ? way.loose : [...way.loose, ...still]).sort((a, b) => rankOf(a) - rankOf(b));
    // With hardly a set or run the loose cards take both rows.
    const half = loose.length > 7 ? Math.ceil(loose.length / 2) : loose.length;
    const groups = [...melds, loose.slice(0, half), loose.slice(half)].filter((group) => group.length);
    const count = (row) => row.reduce((n, group) => n + group.length, 0);
    // Split between two groups so that the longer row is as short as it can be.
    const longest = (cut) => Math.max(count(groups.slice(0, cut)), count(groups.slice(cut)));
    let cut = 1;
    for (let i = 2; i < groups.length; i++) if (longest(i) < longest(cut)) cut = i;
    return [groups.slice(0, cut), groups.slice(cut)];
  });
}

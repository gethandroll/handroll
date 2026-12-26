// Which deal comes next, and where each card lies on a table of a given size. Touches no page.
import { dressed, DRESSES, shuffled, unpacked, winFor } from './rules.js';
import { DEALS } from './deals.js';

/** Solved deals, counting each in its eight dresses. */
export const SOLVED = DEALS.length * DRESSES;

/**
 * A deal by its name: "s1234" is solved deal 1234 of SOLVED, and "r567" a shuffle from the seed 567 that nobody has solved.
 * Null for a name that is neither.
 */
export function dealNamed(name) {
  const n = Number(name.slice(1));
  if (!Number.isInteger(n) || n < 1) return null;
  if (name[0] === 'r') return { cards: shuffled(n), win: null };
  if (name[0] !== 's' || n > SOLVED) return null;
  const [seed, moves] = DEALS[(n - 1) % DEALS.length].split(/:(.*)/s);
  const cards = dressed(shuffled(Number(seed)), Math.floor((n - 1) / DEALS.length));
  return { cards, win: (draw) => winFor(cards, draw, unpacked(moves)) };
}

// Steps through every solved deal before one comes again: STEP shares no factor with SOLVED, which is 8 times a round number.
const STEP = 1237;
export const solvedAt = (n) => `s${((n * STEP) % SOLVED) + 1}`;

/** The day as people write it here, not in Greenwich. */
export const dayOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** A day's deal: the same on every phone, with no connection, for any day. Days go through the solved deals in order. */
export function dealOfDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return solvedAt(Date.UTC(y, m - 1, d) / 86_400_000);
}

const RATIO = 1.42;
/** How much of a card shows below the one lying on it, in card widths: enough for its rank and suit when it is face up. */
const SHOWS = { up: 0.56, down: 0.2 };

/**
 * Where the piles go and how large a card is, in pixels, on a table `width` by `height`. Upright, the stock and the
 * foundations are over the columns; on a phone on its side they stand beside them: whichever gives the larger card.
 * `left` puts the stock at the left, for a left hand.
 */
export function layout(width, height, { left = false } = {}) {
  const pad = Math.max(4, Math.min(16, width * 0.014));
  // The largest card that fits so many across, and so many card heights down: room for a long column before it closes up.
  const size = (across, down) => {
    const gap = Math.max(3, Math.min(14, (width / across) * 0.08));
    return { gap, w: Math.floor(Math.min(132, (width - 2 * pad + gap) / across - gap, (height - 2 * pad) / (down * RATIO))) };
  };
  const upright = size(7, 4.8);
  const beside = size(10.8, 3.1);
  const onSide = beside.w > upright.w * 1.1;
  const { gap, w } = onSide ? beside : upright;
  const h = Math.round(w * RATIO);
  const step = w + gap;
  const start = (width - (onSide ? 10.8 : 7) * step + gap) / 2;
  const at = (n) => Math.round(start + n * step);
  // What a tall phone has to spare goes to longer steps between the cards, and to bringing the table nearer the thumb.
  const spare = Math.max(0, onSide ? 0 : height - 2 * pad - gap * 2 - 2 * h - 5 * w * SHOWS.down - 9 * w * SHOWS.up);
  const shows = { down: w * SHOWS.down, up: w * SHOWS.up + Math.min(w * 0.12, spare / 18) };
  const top = pad + Math.min(h * 0.6, spare / 6);
  const under = top + h + gap * 2;
  const piles = onSide
    ? {
        stock: { x: at(left ? 0 : 9.8), y: top },
        waste: { x: at(left ? 0 : 9.8), y: under, dx: 0, dy: Math.min(w * 0.56, (height - pad - under - h) / 2) },
        home: [0, 1, 2, 3].map((s) => ({ x: at((left ? 8.8 : 0) + (s % 2)), y: s < 2 ? top : under })),
        cols: [0, 1, 2, 3, 4, 5, 6].map((c) => ({ x: at((left ? 1.4 : 2.4) + c), y: top })),
      }
    : {
        stock: { x: at(left ? 0 : 6), y: top },
        waste: { x: at(left ? 2 : 5), y: top, dx: step / 2, dy: 0 },
        home: [0, 1, 2, 3].map((s) => ({ x: at((left ? 3 : 0) + s), y: top })),
        cols: [0, 1, 2, 3, 4, 5, 6].map((c) => ({ x: at(c), y: under })),
      };
  return { w, h, gap, shows, bottom: height - pad, ...piles };
}

/** How far apart a column's cards lie. One too long for the table closes up, its face-down cards first. */
export function spacing({ h, bottom, cols, shows }, { down, up }) {
  const room = bottom - cols[0].y - h;
  const ups = Math.max(0, up.length - 1);
  let shownDown = shows.down;
  let shownUp = shows.up;
  if (down.length * shownDown + ups * shownUp > room) shownDown = Math.max(3, Math.min(shownDown, (room - ups * shownUp) / down.length));
  if (down.length * shownDown + ups * shownUp > room) shownUp = Math.max(4, (room - down.length * shownDown) / ups);
  return { down: shownDown, up: shownUp };
}

/**
 * Each card's place: its pile, `x` and `y`, whether it is face up, `shows`, how much of its height is seen, `aside` when
 * another covers its right side, and `buried` when others lie squarely on it.
 */
export function places(t, l) {
  const at = new Map();
  const put = (card, pile, x, y, up, more) => at.set(card, { pile, x, y, up, shows: l.h, aside: false, buried: false, ...more });
  t.stock.forEach((card, i) => put(card, 'stock', l.stock.x, l.stock.y, false, { buried: i < t.stock.length - 2 }));
  const fanned = t.draw === 3 ? 3 : 1;
  const hidden = Math.max(0, t.waste.length - fanned);
  const last = t.waste.length - 1;
  t.waste.forEach((card, i) => {
    const n = Math.max(0, i - hidden);
    put(card, 'waste', l.waste.x - (last - hidden - n) * l.waste.dx, l.waste.y + n * l.waste.dy, true, {
      shows: i < last && l.waste.dy ? l.waste.dy : l.h,
      aside: i < last && i >= hidden && l.waste.dx > 0,
      buried: i < hidden,
    });
  });
  t.home.forEach((n, s) => {
    for (let r = 0; r < n; r++) put(s * 13 + r, `home${s}`, l.home[s].x, l.home[s].y, true, { buried: r < n - 2 });
  });
  t.cols.forEach((col, c) => {
    const { x } = l.cols[c];
    let { y } = l.cols[c];
    const apart = spacing(l, col);
    for (const card of col.down) {
      put(card, `col${c}`, x, y, false);
      y += apart.down;
    }
    col.up.forEach((card, i) => {
      put(card, `col${c}`, x, y, true, { shows: i === col.up.length - 1 ? l.h : apart.up });
      y += apart.up;
    });
  });
  return at;
}

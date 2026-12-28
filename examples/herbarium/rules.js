// The rules, with no page and no clock. A table is a list with, for each place of the layout, the flower lying there or
// null. A move is `[a, b]`, two places cleared, or `{ mix: seed }`, the flowers left dealt again.

/** Numbers from 0 to 1 that are the same for the same seed. */
export function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** A seed from a text. */
export const seedOf = (text) => [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

export function shuffled(list, roll) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const lies = (table) => (i) => table[i] !== null;

/** The tiles that hold place `i`: those on it, or else those on both its long sides; none when it is free. */
export function heldBy(layout, table, i) {
  const there = lies(table);
  const over = layout.over[i].filter(there);
  if (over.length) return { why: 'under', tiles: over };
  const left = layout.left[i].filter(there);
  const right = layout.right[i].filter(there);
  return left.length && right.length ? { why: 'between', tiles: [...left, ...right] } : null;
}

export const isFree = (layout, table, i) => {
  const there = lies(table);
  return i in table && there(i) && !layout.over[i].some(there) && !(layout.left[i].some(there) && layout.right[i].some(there));
};
export const freeOf = (layout, table) => table.flatMap((_, i) => (isFree(layout, table, i) ? [i] : []));
export const count = (table) => table.filter((t) => t !== null).length;

/** Every pair that can be taken now. */
export function pairsOf(layout, table) {
  const free = freeOf(layout, table);
  return free.flatMap((a, k) => free.slice(k + 1).flatMap((b) => (table[a] === table[b] ? [[a, b]] : [])));
}

/**
 * An order in which the places of `table` can all be cleared two at a time, whatever lies there, or null when chance finds
 * none. A deal is this order with a pair of the same flowers laid at each step, which is why it can always be finished.
 */
function clearing(layout, table, roll) {
  for (let tries = 0; tries < 60; tries++) {
    const left = [...table];
    const order = [];
    for (let n = count(left); n; n -= 2) {
      const free = freeOf(layout, left);
      if (free.length < 2) break;
      const a = free.splice(Math.floor(roll() * free.length), 1)[0];
      const b = free[Math.floor(roll() * free.length)];
      left[a] = left[b] = null;
      order.push([a, b]);
    }
    if (order.length * 2 === count(table)) return order;
  }
  return null;
}

/** Lays pairs of `flowers`, a list with one entry for each pair, along a clearing order. */
function laid(layout, order, flowers) {
  const table = layout.places.map(() => null);
  order.forEach(([a, b], i) => (table[a] = table[b] = flowers[i]));
  return table;
}

/** A deal: its table, and one way to clear it. Each flower comes four times; with an odd number of pairs, the last twice. */
export function deal(layout, flowers, seed) {
  const roll = dice(seed);
  const win = clearing(
    layout,
    layout.places.map(() => ''),
    roll,
  );
  const pairs = win.map((_, i) => flowers[i >> 1]);
  return { table: laid(layout, win, shuffled(pairs, roll)), win };
}

/**
 * The flowers left, dealt again so that they can all be cleared. They stay on the places they have when some order clears
 * those; when none does, as with two tiles on top of each other, they move to the places a whole deal would clear last.
 */
export function mix(layout, table, seed) {
  const roll = dice(seed);
  const kinds = {};
  for (const t of table) if (t !== null) kinds[t] = (kinds[t] ?? 0) + 1;
  const pairs = shuffled(
    Object.entries(kinds).flatMap(([t, n]) => Array.from({ length: n / 2 }, () => t)),
    roll,
  );
  const whole = () =>
    clearing(
      layout,
      layout.places.map(() => ''),
      roll,
    ).slice(-pairs.length);
  return laid(layout, clearing(layout, table, roll) ?? whole(), pairs);
}

/** The table after a move, or null when the rules forbid it. */
export function play(layout, table, move) {
  if (!Array.isArray(move)) return Number.isInteger(move?.mix) && count(table) ? mix(layout, table, move.mix) : null;
  const [a, b] = move;
  if (a === b || !isFree(layout, table, a) || !isFree(layout, table, b) || table[a] !== table[b]) return null;
  return table.map((t, i) => (i === a || i === b ? null : t));
}

/** Every table from the deal on, as far as the moves are allowed. */
export function replay(layout, first, moves) {
  const tables = [first];
  for (const move of moves) {
    const next = play(layout, tables.at(-1), move);
    if (!next) break;
    tables.push(next);
  }
  return tables;
}

/**
 * Looks for a way to clear a table: a list of pairs, null when there is none, or undefined when it gave up after `most`
 * tables. It knows nothing of how the deal was made.
 */
export function solve(layout, start, most = 20_000) {
  const { over, left, right } = layout;
  const names = [...new Set(start)].filter((t) => t !== null);
  const kind = start.map((t) => names.indexOf(t));
  const here = Uint8Array.from(start, (t) => (t === null ? 0 : 1));
  const remain = names.map((_, k) => kind.filter((q) => q === k).length);
  const some = (list, there) => {
    for (const i of list) if (there[i]) return true;
    return false;
  };
  const open = (there, i) => there[i] === 1 && !some(over[i], there) && !(some(left[i], there) && some(right[i], there));

  /**
   * Whether the table could be cleared if a tile once free could be used again for every other of its kind. What cannot be
   * cleared even so cannot be cleared at all.
   */
  const hopeful = () => {
    const there = here.slice();
    const out = names.map(() => []);
    for (let more = true; more; ) {
      more = false;
      for (let i = 0; i < there.length; i++) {
        if (there[i] !== 1 || !open(there, i) || out[kind[i]].includes(i)) continue;
        const met = out[kind[i]];
        met.push(i);
        if (met.length > 1) {
          for (const m of met) there[m] = 0;
          more = true;
        }
      }
    }
    return !there.includes(1);
  };

  const dead = new Set();
  const way = [];
  let seen = 0;
  let stop = 0; // after how many tables this try gives up
  let stray = () => 0;
  const take = (a, b) => {
    here[a] = here[b] = 0;
    remain[kind[a]] -= 2;
    way.push([a, b]);
  };
  const back = (to) => {
    while (way.length > to) {
      const [a, b] = way.pop();
      here[a] = here[b] = 1;
      remain[kind[a]] += 2;
    }
  };
  /** true: cleared, with the way in `way`. false: no way. undefined: gave up. */
  const search = () => {
    const from = way.length;
    let free;
    // Flowers whose every tile is free go at once: taking them can do no harm.
    for (let more = true; more; ) {
      more = false;
      free = names.map(() => []);
      for (let i = 0; i < here.length; i++) if (open(here, i)) free[kind[i]].push(i);
      free.forEach((at, k) => {
        if (!at.length || at.length !== remain[k]) return;
        for (let n = 0; n < at.length; n += 2) take(at[n], at[n + 1]);
        more = true;
      });
    }
    if (!here.includes(1)) return true;
    const key = here.join('');
    let found = false;
    if (!dead.has(key)) {
      if (++seen > stop) return undefined;
      if (hopeful()) {
        const pairs = free.flatMap((at) => at.flatMap((a, n) => at.slice(n + 1).map((b) => ({ a, b, opens: 0 }))));
        // First the pairs that let the most go free.
        for (const pair of pairs) {
          here[pair.a] = here[pair.b] = 0;
          for (let i = 0; i < here.length; i++) if (open(here, i)) pair.opens++;
          pair.opens += stray();
          here[pair.a] = here[pair.b] = 1;
        }
        for (const { a, b } of pairs.sort((p, q) => q.opens - p.opens)) {
          const to = way.length;
          take(a, b);
          found = search();
          if (found !== false) return found;
          back(to);
        }
      }
      dead.add(key);
    }
    back(from);
    return false;
  };
  // A search that has gone astray high up can stay there for ever, so it starts again, a little otherwise, with more time
  // each time. What it has proved hopeless stays so.
  let found;
  for (let tries = 0, time = 250; found === undefined && seen < most; tries++, time *= 1.5) {
    back(0);
    const roll = dice(tries);
    if (tries) stray = () => roll() * 3;
    stop = Math.min(most, seen + time);
    found = search();
  }
  return found ? way : found === false ? null : undefined;
}

// What comes down the street: the spills of a street and of a day, made up once and then only read, by the rules that roll
// them out and by the screen that announces them. So what is announced is what comes. Also the street of a day.
import { COLS, CLOTH, FRUIT, HZ, LETTERS, ORDER, ROWS, STREETS, TWISTS } from './data.js';

/** A generator of numbers from 0 to 1, the same on every phone. */
export function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** `o3l1` as [['orange', 3], ['lemon', 1]]. */
const mix = (line) => [...line.matchAll(/([a-zA-Z])([\d.]*)/g)].map(([, letter, weight]) => [LETTERS[letter], Number(weight || 1)]);

/** The most fruit one spill holds, so that a long day gets tougher fruit and not more than a phone draws. */
const MOST = 260;

/**
 * One spill: `{groups: [{type, n, gap, at, gate}], tough}`. A group is `n` of one fruit, `gap` ticks apart, from tick `at`, in
 * at gate number `gate`, or by turns at each when it is -1. `tough` multiplies what each fruit takes.
 */
function spill(line, budget, gates, tough, next) {
  const parts = mix(line);
  const total = parts.reduce((sum, [, weight]) => sum + weight, 0);
  const groups = [];
  let at = 0;
  parts.forEach(([type, weight], i) => {
    const { value, prize } = FRUIT[type];
    const n = prize ? Math.max(1, Math.round(weight)) : Math.max(1, Math.round((budget * weight) / total / value));
    // Small fruit comes thick, big fruit apart; a long line comes faster, so that a spill lasts about as long early and late.
    const gap = prize ? 8 * HZ : Math.max(3, Math.round(Math.min(value * 16 + 6, (15 * HZ) / n)));
    // In two halves when there is enough of it: a head and a tail, with the next fruit between.
    const halves = n >= 8 && parts.length > 1 ? [Math.ceil(n / 2), Math.floor(n / 2)] : [n];
    halves.forEach((count, half) => groups.push({ type, n: count, gap, at: at + half * (6 * HZ + i * 40), gate: gates > 1 && count === 1 ? Math.floor(next() * gates) : -1 }));
    at += Math.round(2.4 * HZ);
  });
  const count = groups.reduce((sum, g) => sum + g.n, 0);
  if (count > MOST) for (const g of groups) g.n = Math.max(1, Math.floor((g.n * MOST) / count));
  return { groups, tough: count > MOST ? (tough * count) / MOST : tough };
}

/** How many of each fruit a spill brings, most first: what the screen announces. */
export function counted({ groups }) {
  const all = new Map();
  for (const g of groups) all.set(g.type, (all.get(g.type) ?? 0) + g.n);
  return [...all].sort((a, b) => b[1] - a[1]);
}

/** The spill numbered `k` from 0 of a street, or null past its last. */
export function streetSpill(street, k) {
  const line = street.spills[k];
  if (!line) return null;
  const [first, growth] = street.budget;
  let budget = first;
  for (let i = 0; i < k; i++) budget *= growth;
  const [from, more] = street.ripe ?? [0, 1];
  let tough = 1;
  for (let i = from; i <= k; i++) tough *= more;
  return spill(line, budget, street.gates.length, tough, random(hash(street.id) + k));
}

const DAY_LETTERS = ['o', 'l', 'c', 'g', 'n', 'p', 'b', 'r', 'm'];

/** The spill numbered `k` of a day, which has no last one: it grows until the cloth is lost. */
export function daySpill(day, k) {
  const next = random(day.seed + 7919 * (k + 1));
  let budget = 13;
  for (let i = 0; i < k; i++) budget *= i < 12 ? 1.2 : 1.16;
  // A new fruit joins every spill, and each brings two or three kinds. Every eighth brings a prize one.
  const known = DAY_LETTERS.slice(0, 2 + k);
  const pick = () => known[Math.floor(next() * known.length)];
  const kinds = new Set([k > 0 && k < DAY_LETTERS.length ? known.at(-1) : pick(), pick()]);
  if (k > 6) kinds.add(pick());
  const line = [...kinds].map((letter) => letter + (1 + Math.floor(next() * 3))).join('');
  const prize = k % 8 === 7 ? (k % 16 === 7 ? 'K' : 'J') + Math.floor((k + 1) / 8) : '';
  let tough = 1;
  for (let i = 9; i < k; i++) tough *= i < 16 ? 1.08 : 1.17;
  return spill(prize + line, budget, day.gates.length, tough, next);
}

/** The steps a map leaves the fruit: from every gate a way down, and at least three open steps in each row. */
function fair(map, gates) {
  if (map.some((row) => [...row].filter((c) => c === '.').length < 3)) return false;
  let open = new Set(gates);
  for (const row of map) {
    const here = new Set();
    for (const c of open) {
      if (row[c] !== '.') continue;
      for (let i = c; i >= 0 && row[i] === '.'; i--) here.add(i);
      for (let i = c; i < COLS && row[i] === '.'; i++) here.add(i);
    }
    if (!here.size) return false;
    open = here;
  }
  return gates.every((c) => map[0][c] === '.');
}

/** The street of a day, `2026-12-27`: its houses, fountain and gates, the stalls on sale, and what is different today. */
export function dayStreet(date) {
  const seed = hash(`marmalanche ${date}`);
  const next = random(seed);
  const gates = [[3], [1], [5], [1, 5], [0, 4], [2, 6]][Math.floor(next() * 6)];
  let map;
  do {
    const cells = Array.from({ length: ROWS }, () => Array(COLS).fill('.'));
    // Terraces of two to four houses, some of them two rows deep.
    for (let i = 0, n = 5 + Math.floor(next() * 3); i < n; i++) {
      const row = Math.floor(next() * ROWS);
      const width = 1 + Math.floor(next() * 3);
      const side = next();
      const col = side < 0.4 ? 0 : side < 0.8 ? COLS - width : 1 + Math.floor(next() * (COLS - 2 - width));
      for (let r = row; r < Math.min(ROWS, row + 1 + Math.floor(next() * 2)); r++) for (let c = col; c < col + width; c++) cells[r][c] = '#';
    }
    cells[2 + Math.floor(next() * (ROWS - 3))][1 + Math.floor(next() * (COLS - 2))] = 'o';
    map = cells.map((row) => row.join(''));
  } while (!fair(map, gates));
  // Crates every day, one of the two that squash or cut, and four of the rest.
  const first = next() < 0.5 ? 'mallet' : 'slicer';
  const rest = ORDER.filter((s) => s !== 'crate' && s !== first);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const sale = new Set([first, 'crate', ...rest.slice(0, 4)]);
  const twist = TWISTS.filter((t) => (t.rule !== 'party' || sale.has('corks')) && (t.rule !== 'scorch' || sale.has('pan')) && (t.rule !== 'frost' || sale.has('gelato')) && (t.rule !== 'tailwind' || sale.has('slicer') || sale.has('fan')));
  return { id: date, seed, map, gates, coins: 300, stalls: ORDER.filter((s) => sale.has(s)), twist: twist[Math.floor(next() * twist.length)] };
}

export const streetById = (id) => STREETS.find((s) => s.id === id);

/** One to three stars for a street that was kept, by the cloth left. A second chance or the gentle hill earns one. */
export const stars = (cloth, helped) => (cloth <= 0 ? 0 : helped ? 1 : cloth >= CLOTH - 2 ? 3 : cloth >= CLOTH / 2 ? 2 : 1);

const inside = (type) => 1 + (FRUIT[type].into ? FRUIT[type].into[1] * inside(FRUIT[type].into[0]) : 0);
/** The most fruit anyone can have stopped on a day after so many spills, with all that bursts out of it. */
export function mostOf(date, count) {
  const day = dayStreet(date);
  let sum = 0;
  for (let k = 0; k < Math.min(count, 99); k++) for (const { type, n } of daySpill(day, k).groups) sum += n * inside(type);
  return sum;
}

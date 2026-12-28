// Whether two bookings are the same thing entered twice: by what they are, not by who wrote them. Typed by hand or read from
// a mail, in any case and spacing, a flight is its number, its confirmation, where it goes and about when.
import { daysBetween, dateOf, dayNumber } from './time.js';

export const bare = (v) => String(v ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const wordsOf = (v) => String(v ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** Whether one says all that the other does, word by word: "Lisbon" and "Lisbon Airport". */
export const within = (a, b) => {
  const [short, long] = [wordsOf(a), wordsOf(b)].sort((x, y) => x.length - y.length);
  return short.length > 0 && long.some((_, i) => short.every((word, n) => long[i + n] === word));
};
const travels = (d) => d.type === 'flight' || d.type === 'train';
const NEAR = 3; // days an airline moves a flight by, and it is still the same one

/** A key without the number that tells a second one from the first: what `flight/K7/LHR-LIS` and `flight/K7/LHR-LIS-2` share. */
const rootOf = (key) => (/^(flight|train)\//.test(key) ? key.replace(/-\d+$/, '') : key.replace(/\/[^/]*$/, ''));
/** Whether somebody has said that these are two: their keys differ by that number alone. */
export const apart = (a, b) => !!a.key && !!b.key && a.key !== b.key && rootOf(a.key) === rootOf(b.key);

/** The airports in a flight's key. */
const legOf = (d) => (d.type === 'flight' ? /\/([A-Z]{3}-[A-Z]{3})(?:-\d+)?$/.exec(d.key ?? '')?.[1] : undefined);
const placeSame = (a, b, side) => {
  const [x, y] = [a[`${side}_code`], b[`${side}_code`]];
  if (x && y) return x === y;
  if (a[side] && b[side]) return within(a[side], b[side]);
  return true;
};

export function sameThing(a, b) {
  if (a.type !== b.type || apart(a, b) || !a.start || !b.start) return false;
  if (a.key && a.key === b.key) return true;
  const [x, y] = [legOf(a), legOf(b)];
  if (x && y && x !== y) return false;
  const days = Math.abs(daysBetween(dateOf(a.start), dateOf(b.start)));
  if (Number.isNaN(dayNumber(dateOf(a.start))) || !(days <= NEAR)) return false;
  const [c, e] = [bare(a.confirmation), bare(b.confirmation)];
  const title = bare(a.title) === bare(b.title);
  if (c && e && c !== e) return false;
  if (travels(a)) {
    const route = placeSame(a, b, 'from') && placeSame(a, b, 'to');
    // Two of one number a day apart are two journeys, unless one confirmation covers them.
    if (c && c === e) return route || (title && days === 0);
    return title && /\d/.test(a.title) && route && days === 0;
  }
  if (c && c === e) return title || within(a.title, b.title) || a.start === b.start;
  return title && days === 0;
}

const slug = (v) => (String(v ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase().match(/[A-Z0-9]+/g) ?? []).join('-').slice(0, 24);
/** The key an agent would give it, or null for one with no confirmation number. */
export function keyFor(d) {
  const number = slug(d.confirmation).replaceAll('-', '');
  if (!number) return null;
  if (!travels(d)) return `${d.type}/${number}/1`;
  const leg = [d.from_code ?? slug(d.from), d.to_code ?? slug(d.to)].filter(Boolean).join('-');
  return leg ? `${d.type}/${number}/${leg}` : null;
}
/** The next key beside `key` that none of `bookings` has: LHR-LIS-2, and for what has no route 2 after 1. */
export function nextKey(key, bookings) {
  const used = new Set(bookings.map((b) => b.data.key));
  const root = rootOf(key);
  for (let n = 2; ; n++) {
    const next = `${root}${/^(flight|train)\//.test(key) ? '-' : '/'}${n}`;
    if (!used.has(next)) return next;
  }
}
/** The key of one typed by hand: its own, unless it is another thing under the number of one that is there. */
export function ownKey(data, bookings) {
  const key = keyFor(data);
  const taken = key && bookings.some((b) => b.data.key === key && !sameThing({ ...data, key: undefined }, { ...b.data, key: undefined }));
  return taken ? nextKey(key, bookings) : key;
}

// Days and the ways a chore comes round. A day is text, "2026-12-27", and is counted by the calendar: no hours in it, so
// no phone in another time zone and no change of the clocks can move it. Which day it is now is asked of one zone, the
// home's (`dayIn`).

const DAY = 86_400_000;
const pad = (n, to = 2) => String(n).padStart(to, '0');
const utc = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  const at = new Date(0);
  at.setUTCFullYear(y, m - 1, d); // Date.UTC reads the years 0 to 99 as 1900 to 1999
  return at;
};
const text = (at) => `${pad(at.getUTCFullYear(), 4)}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;

/** Whether it is a day of the calendar: 2026-02-31 is not. */
export const isDay = (day) => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && day > '1000' && text(utc(day)) === day;
export const addDays = (day, n) => text(new Date(utc(day).getTime() + n * DAY));
/** Days from one to the other: 1 from today to tomorrow. */
export const between = (from, to) => Math.round((utc(to) - utc(from)) / DAY);
/** 0 is Sunday. */
export const weekday = (day) => utc(day).getUTCDay();
/** The first day of the week `day` is in, where a week begins on `first` (0 is Sunday). */
export const weekOf = (day, first = 1) => addDays(day, -((weekday(day) - first + 7) % 7));
export const monthOf = (day) => `${day.slice(0, 7)}-01`;
/** The day `n` months on from the month `day` is in, on `date`, or on that month's last day where it is shorter. */
export function inMonth(day, n, date) {
  const [y, m] = day.split('-').map(Number);
  const first = utc(`${pad(y, 4)}-${pad(m)}-01`);
  first.setUTCMonth(first.getUTCMonth() + n);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return `${text(first).slice(0, 7)}-${pad(Math.min(date, last.getUTCDate()))}`;
}

const clocks = new Map();
/** The clock of a zone, or of this phone where the zone's name is not one. */
function clock(zone) {
  if (!clocks.has(zone)) {
    const options = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' };
    let made;
    try {
      made = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: zone });
    } catch {
      made = new Intl.DateTimeFormat('en-GB', options);
    }
    clocks.set(zone, made);
  }
  return clocks.get(zone);
}
export function isZone(zone) {
  try {
    return typeof zone === 'string' && !!new Intl.DateTimeFormat('en-GB', { timeZone: zone });
  } catch {
    return false;
  }
}
const parts = (zone, ms) => Object.fromEntries(clock(zone).formatToParts(ms).map((p) => [p.type, p.value]));
export const dayIn = (zone, ms) => {
  const p = parts(zone, ms);
  return `${p.year.padStart(4, '0')}-${p.month}-${p.day}`;
};
export const hourIn = (zone, ms) => Number(parts(zone, ms).hour);

// ---- how a chore comes round ----

const whole = (n, low, high) => (Number.isInteger(n) && n >= low && n <= high ? n : null);

/**
 * A chore's `repeat` as the rules use it, or null when it says nothing they can follow. `days`: every n days from the
 * start. `weeks`: on `days` of the week, every n weeks. `months`: on `date`, every n months. `after`: n days after it was
 * last done. `once`: on the start and not again. `needed`: whenever somebody sees that it is time.
 */
export function repeatOf(repeat, start) {
  const { how, n = 1, days, date } = repeat ?? {};
  if (!whole(n, 1, 365)) return null;
  if (how === 'days' || how === 'after') return { how, n };
  if (how === 'once' || how === 'needed') return { how };
  if (how === 'weeks') {
    const on = [...new Set((Array.isArray(days) ? days : []).filter((d) => whole(d, 0, 6) !== null))].sort();
    return { how, n, days: on.length ? on : [weekday(start)] };
  }
  if (how === 'months') return { how, n, date: whole(date, 1, 31) ?? Number(start.slice(8)) };
  return null;
}
/** Whether it comes on days of the calendar, done or not. */
export const fixed = (rule) => rule.how === 'days' || rule.how === 'weeks' || rule.how === 'months';

/** The last day at or before `day` that a fixed rule gives, or null. */
export function lastSlot(rule, start, day) {
  if (day < start) return null;
  if (rule.how === 'days') return addDays(day, -(between(start, day) % rule.n));
  if (rule.how === 'weeks') {
    // Weeks are told apart from Monday whatever day the home begins them on, so that setting never moves a chore.
    const first = weekOf(start);
    for (let d = day, left = rule.n * 7; d >= start && left >= 0; d = addDays(d, -1), left--) {
      if (rule.days.includes(weekday(d)) && (between(first, weekOf(d)) / 7) % rule.n === 0) return d;
    }
    return null;
  }
  const months = (Number(day.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(day.slice(5, 7)) - Number(start.slice(5, 7));
  for (let n = months - (months % rule.n); n >= 0; n -= rule.n) {
    const d = inMonth(start, n, rule.date);
    if (d <= day && d >= start) return d;
  }
  return null;
}
/** The first day after `day` that a fixed rule gives. */
export function nextSlot(rule, start, day) {
  if (day < start) day = addDays(start, -1);
  if (rule.how === 'days') return addDays(day, rule.n - ((between(start, day) + rule.n) % rule.n));
  if (rule.how === 'weeks') {
    const first = weekOf(start);
    let d = addDays(day, 1);
    while (!(rule.days.includes(weekday(d)) && (between(first, weekOf(d)) / 7) % rule.n === 0)) d = addDays(d, 1);
    return d;
  }
  const months = (Number(day.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(day.slice(5, 7)) - Number(start.slice(5, 7));
  for (let n = Math.max(0, months - (((months % rule.n) + rule.n) % rule.n)); ; n += rule.n) {
    const d = inMonth(start, n, rule.date);
    if (d > day && d >= start) return d;
  }
}

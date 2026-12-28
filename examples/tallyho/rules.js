// Tallyho's rules, with no page: what a counter stands at, its goal, and its history by day.
//
// A tally is `{counter, at, n}`: so many, at a time, by the clock and midnight of where the phone was. Nothing is ever
// added up in a record: what a counter shows is the sum of its tallies since it last started over, so two phones that
// count at once, or one that was offline, only ever add to it. Starting over is a tally of its own and takes nothing away.

const DAY = 86_400_000;
const HOUR = 3_600_000;
const two = (n) => String(n).padStart(2, '0');

// ---- days: `YYYY-MM-DD`, and never a number of milliseconds, since a day can have 23 hours or 25 ----

export const dayOf = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
const number = (day) => Date.parse(`${day}T00:00Z`) / DAY;
export const addDays = (day, n) => new Date((number(day) + n) * DAY).toISOString().slice(0, 10);
/** 0 for Monday to 6 for Sunday. */
export const weekday = (day) => (((number(day) + 3) % 7) + 7) % 7;
export const monthsOn = (day, n) => {
  const at = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + n;
  return `${Math.floor(at / 12)}-${two((at % 12) + 1)}-01`;
};
/** When the next day begins, by this phone's clock. */
export const midnightAfter = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
};

/** A time as it is written down: the wall clock here, and its distance from UTC. */
export function stamp(ms) {
  const d = new Date(ms);
  const off = -d.getTimezoneOffset();
  const size = Math.abs(off);
  return `${dayOf(ms)}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}${off < 0 ? '-' : '+'}${two(Math.floor(size / 60))}:${two(size % 60)}`;
}

/** Adds without the crumbs of 0.1 + 0.2. */
const round = (n) => Math.round(n * 1e6) / 1e6;
const byDays = (tallies) => tallies.reduce((days, t) => (days.has(t.day) ? days.get(t.day).push(t) : days.set(t.day, [t]), days), new Map());
const total = (tallies) => round(tallies.reduce((sum, t) => sum + t.n, 0));

// ---- reading records, which an agent may have written another way ----

const LOCAL = /^(\d{4}-\d{2}-\d{2})T.*[+-]\d{2}:?\d{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * One tally, read at `now`. What is counted has happened, so one dated ahead was written by a wrong clock, or by an agent
 * in error, and counts from when it was saved until its time has come. On the phone whose clock is ahead its own time
 * still holds, and so it does elsewhere when it is ahead of its saving by less than an hour.
 */
export function tallyOf(record, now) {
  const { counter, at, n, taps, reset, note } = record.data;
  const text = String(at ?? '').trim();
  // A day with no time is that day here, at noon, not midnight in London.
  let t = Date.parse(DATE.test(text) ? `${text}T12:00` : text);
  const known = t <= now || t <= Math.min(now, record.created) + HOUR;
  if (!known) t = Math.min(record.created, now);
  return {
    id: record.id,
    counter: String(counter ?? ''),
    t,
    day: (known && (LOCAL.exec(text)?.[1] ?? (DATE.test(text) ? text : null))) || dayOf(t),
    n: reset ? 0 : Number.isFinite(n) ? n : 1,
    taps: Number.isInteger(taps) && taps > 0 ? taps : 1,
    reset: reset === true,
    note: typeof note === 'string' ? note : '',
    created: record.created,
    by: record.created_by ?? null,
    pending: record.pending === true,
  };
}

export const INKS = 8;
const EVERY = ['day', 'week', 'month'];
export function counterOf(record) {
  const { name, step, goal, under, every, ink, order, away } = record.data;
  return {
    id: record.id,
    name: String(name ?? '').trim() || 'No name',
    step: step > 0 && Number.isFinite(step) ? step : 1,
    goal: goal > 0 || (under && goal === 0) ? goal : null,
    under: under === true,
    every: EVERY.includes(every) ? every : null,
    ink: Number.isInteger(ink) ? ((ink % INKS) + INKS) % INKS : 0,
    order: Number.isFinite(order) ? order : record.created,
    away: away === true,
  };
}
export const inOrder = (counters) => [...counters].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));

/** Each counter's tallies, oldest first. An agent may name a counter where its id belongs. */
export function sortedOut(counters, records, now) {
  const lists = new Map(counters.map((c) => [c.id, []]));
  const byName = new Map(counters.map((c) => [c.name.toLowerCase(), c.id]));
  for (const record of records) {
    const tally = tallyOf(record, now);
    (lists.get(tally.counter) ?? lists.get(byName.get(tally.counter.trim().toLowerCase())))?.push(tally);
  }
  for (const list of lists.values()) list.sort((a, b) => a.t - b.t || a.created - b.created || (a.id < b.id ? -1 : 1));
  return lists;
}

// ---- what it stands at ----

/** The first day of the stretch that `day` is in, for a counter that starts over by itself. Weeks begin on Monday. */
export function beginning(every, day) {
  if (every === 'day') return day;
  if (every === 'week') return addDays(day, -weekday(day));
  if (every === 'month') return `${day.slice(0, 7)}-01`;
  return '';
}

/** The tallies since the counter last started over, by hand or by itself. */
export function current(counter, tallies, now) {
  const since = tallies.findLastIndex((t) => t.reset) + 1;
  const from = beginning(counter.every, dayOf(now));
  return tallies.slice(since).filter((t) => t.day >= from);
}
export const standsAt = (counter, tallies, now) => total(current(counter, tallies, now));

/** How far to the goal: `{part, met, over, left}`, or null with none. For one to stay under, `met` is while it is not over. */
export function progress(counter, value) {
  const { goal, under } = counter;
  if (goal === null) return null;
  const left = round(goal - value);
  return { part: goal ? Math.min(1, Math.max(0, value / goal)) : value > 0 ? 1 : 0, met: under ? value <= goal : value >= goal, over: under && value > goal, left };
}

/**
 * The time to write on a new tally. After everything the counter has, so that starting over comes after what was
 * tapped before it, also when the other phone's clock is a little ahead of this one's.
 */
export function timeFor(tallies, now) {
  return Math.max(now, (tallies.at(-1)?.t ?? 0) + 1);
}

/**
 * What Undo takes back: the last thing a person did to this counter, in the last day and since it started over by itself,
 * or null. The last by when it was done, not by the time written on it: that can be yesterday's, put in now. What was
 * counted before somebody else started over is left alone: the counter would not show that it went.
 */
export function lastOwn(counter, tallies, by, now) {
  const from = beginning(counter.every, dayOf(now));
  const over = tallies.findLastIndex((t) => t.reset && t.by !== by) + 1;
  const own = tallies.slice(over).filter((t) => t.by === by && t.created > now - DAY && dayOf(t.created) >= from);
  return own.reduce((last, t) => (last && (last.pending - t.pending || last.created - t.created || last.t - t.t) > 0 ? last : t), null);
}
/** The tally less its last tap: `{n, taps}`, or null when that was all of it. */
export const lessOne = ({ n, taps }) => (taps > 1 ? { n: round(n - n / taps), taps: taps - 1 } : null);

// ---- history ----

/** What the bars of a chart are, `back` stretches ago: `{from, to, bars: [{key, day, hour}]}`, days inclusive. */
export function span(range, today, back = 0) {
  if (range === 'day') {
    const day = addDays(today, -back);
    return { from: day, to: day, bars: Array.from({ length: 24 }, (_, hour) => ({ key: two(hour), day, hour })) };
  }
  if (range === 'year') {
    const last = monthsOn(today, -12 * back);
    const bars = Array.from({ length: 12 }, (_, i) => monthsOn(last, i - 11)).map((day) => ({ key: day.slice(0, 7), day }));
    return { from: bars[0].day, to: addDays(monthsOn(last, 1), -1), bars };
  }
  const days = range === 'week' ? 7 : 30;
  const to = addDays(today, -days * back);
  const from = addDays(to, 1 - days);
  return { from, to, bars: Array.from({ length: days }, (_, i) => addDays(from, i)).map((day) => ({ key: day, day })) };
}
const hourOf = (t) => new Date(t).getHours();
/** The bars with their sums. A bar can be below nothing, when more was taken off than put on. */
export function charted(tallies, range, now, back = 0) {
  const frame = span(range, dayOf(now), back);
  const sums = new Map(frame.bars.map((b) => [b.key, 0]));
  const inside = tallies.filter((t) => t.day >= frame.from && t.day <= frame.to);
  for (const t of inside) {
    const key = range === 'day' ? two(hourOf(t.t)) : range === 'year' ? t.day.slice(0, 7) : t.day;
    sums.set(key, round(sums.get(key) + t.n));
  }
  return { ...frame, bars: frame.bars.map((b) => ({ ...b, sum: sums.get(b.key) })), total: total(inside) };
}

/** The whole of it in a few figures: `{total, days, best}`; `days` had something on them, and `best` is null when none is above nothing. Null while there is nothing. */
export function summary(tallies) {
  const past = tallies.filter((t) => !t.reset);
  if (!past.length) return null;
  const days = byDays(past);
  const best = [...days].map(([day, list]) => ({ day, sum: total(list) })).reduce((a, b) => (b.sum > a.sum ? b : a));
  return { total: total(past), days: days.size, best: best.sum > 0 ? best : null };
}

/** The history, newest day first: `[{day, sum, rows}]`. A row is one tally; one that started over says what it stood at. */
export function byDay(counter, tallies) {
  let value = 0;
  let from = null;
  const rows = tallies.map((t) => {
    const begins = beginning(counter.every, t.day);
    if (from !== null && begins !== from) value = 0;
    from = begins;
    const stood = value;
    value = t.reset ? 0 : round(value + t.n);
    return { ...t, stood };
  });
  return [...byDays(rows.reverse())].map(([day, list]) => ({ day, sum: total(list), rows: list }));
}

/** What was typed as a number, `1.5` or `1,5`, or null. */
export function typedNumber(text) {
  const plain = String(text).trim().replace(/^−/, '-');
  // One comma that is not before three digits is a decimal one.
  const point = /^[^.,]*,\d*$/.test(plain) && !/,\d{3}$/.test(plain) ? plain.replace(',', '.') : plain.replace(/(?<=\d),(?=\d{3})/g, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(point)) return null;
  const n = round(Number(point));
  return Math.abs(n) <= 1e9 ? n : null;
}

const cell = (v) => {
  const text = String(v);
  // A spreadsheet runs a cell that begins so as a formula.
  const safe = typeof v === 'string' && /^[=+\-@\t]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
/** Everything counted, for a spreadsheet. */
export const csv = (counters, lists, nameOf) =>
  ['Counter,Date,Time,Change,Started over,Note,By', ...counters.flatMap((c) => lists.get(c.id).map((t) => [c.name, t.day, stamp(t.t).slice(11, 19), t.n, t.reset ? 'yes' : '', t.note, nameOf(t.by)].map(cell).join(',')))].join('\r\n');

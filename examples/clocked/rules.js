// Clocked's rules: when a shift is, how long it counts, what it pays. No page, no storage and no clock of its own.
//
// A time is text such as "2026-03-28T22:00+01:00": the clock on the wall and its distance from UTC, to the minute. So a
// length is always the time that really passed, over midnight and over a change of the clocks, and the text still says
// what the person read on the wall, wherever they open it later. Money is in the currency's smallest unit, whole.

const pad = (n) => String(n).padStart(2, '0');

// ---- days, as numbers since 1970, so no time zone can move one ----

export const dayNumber = (date) => Date.parse(`${date}T00:00Z`) / 864e5;
export const dateOf = (number) => new Date(number * 864e5).toISOString().slice(0, 10);
export const addDays = (date, n) => dateOf(dayNumber(date) + n);
/** 0 for Sunday to 6 for Saturday. */
export const weekday = (date) => (((dayNumber(date) + 4) % 7) + 7) % 7;

// ---- times ----

const offsetHere = (ms) => -new Date(ms).getTimezoneOffset();
const offsetOf = (time) => (time[16] === '-' ? -1 : 1) * (Number(time.slice(17, 19)) * 60 + Number(time.slice(20, 22)));

/** The time at an instant, cut to its minute, as the wall clock here shows it or at a given distance from UTC. */
export function timeAt(ms, offset = offsetHere(ms)) {
  const minute = Math.floor(ms / 6e4);
  const far = Math.abs(offset);
  return `${new Date((minute + offset) * 6e4).toISOString().slice(0, 16)}${offset < 0 ? '-' : '+'}${pad(Math.floor(far / 60))}:${pad(far % 60)}`;
}

/** Whole minutes since 1970. */
export const minuteOf = (time) => Math.floor(Date.parse(time) / 6e4);
export const dateIn = (time) => time.slice(0, 10);
export const clockIn = (time) => time.slice(11, 16);
export const later = (time, minutes) => timeAt((minuteOf(time) + minutes) * 6e4);

/**
 * A date and a clock time typed by hand. `was` is the time they replace: untouched, it is kept as it is, and one from
 * another time zone stays in that zone. `after` is the start of a shift whose end this is: in the hour that comes twice
 * when the clocks go back, the end is the one after the start.
 */
export function typed(date, clock, was, after) {
  if (was && dateIn(was) === date && clockIn(was) === clock) return was;
  if (was && offsetOf(was) !== offsetHere(Date.parse(was))) return `${date}T${clock}${was.slice(16)}`;
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = clock.split(':').map(Number);
  const ms = new Date(y, m - 1, d, h, min).getTime();
  const time = timeAt(ms);
  if (after && minuteOf(time) <= minuteOf(after))
    for (const more of [30, 60, 120]) {
      const again = timeAt(ms + more * 6e4);
      if (again.slice(0, 16) === time.slice(0, 16) && minuteOf(again) > minuteOf(after)) return again;
    }
  return time;
}

// ---- pay periods ----

const daysIn = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/**
 * The period of a kind that a date is in, `{from, to}`, both days counted. `start` is the first day of any one period:
 * it places the periods of two and four weeks, and gives a month its first day, the last of a shorter month at most.
 */
export function periodOf(kind, date, { start = '2026-01-01', weekStart = 1 } = {}) {
  const day = dayNumber(date);
  const weeks = { '2weeks': 14, '4weeks': 28 }[kind];
  if (kind === 'week') {
    const from = day - ((weekday(date) - weekStart + 7) % 7);
    return { from: dateOf(from), to: dateOf(from + 6) };
  }
  if (weeks) {
    const from = day - ((((day - dayNumber(start)) % weeks) + weeks) % weeks);
    return { from: dateOf(from), to: dateOf(from + weeks - 1) };
  }
  const [y, m, d] = date.split('-').map(Number);
  if (kind === 'halfmonth')
    return d <= 15 ? { from: `${date.slice(0, 8)}01`, to: `${date.slice(0, 8)}15` } : { from: `${date.slice(0, 8)}16`, to: `${date.slice(0, 8)}${daysIn(y, m - 1)}` };
  const first = kind === 'month' ? 1 : Number(start.slice(8));
  const begins = (month) => {
    const at = new Date(Date.UTC(y, month, 1));
    return Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), Math.min(first, daysIn(at.getUTCFullYear(), at.getUTCMonth()))) / 864e5;
  };
  const month = begins(m - 1) <= day ? m - 1 : m - 2;
  return { from: dateOf(begins(month)), to: dateOf(begins(month + 1) - 1) };
}

/** The period before or after one. */
export const stepped = (kind, { from, to }, by, at) => periodOf(kind, by < 0 ? addDays(from, -1) : addDays(to, 1), at);

// ---- one shift ----

const toStep = (n, step, way) => (way === 'up' ? Math.ceil(n / step) : way === 'down' ? Math.floor(n / step) : Math.floor(n / step + 0.5)) * step;

/** Breaks cut to the shift they are in: what lies before its start or after its end is no break. `end` may be missing. */
export function fitted(breaks, start, end) {
  const [a, b] = [minuteOf(start), end ? minuteOf(end) : Infinity];
  return (breaks ?? []).flatMap((pause) => {
    if (!pause.at) return pause.minutes > 0 ? [pause] : [];
    const from = Math.max(a, minuteOf(pause.at));
    const minutes = Math.min(b, minuteOf(pause.at) + pause.minutes) - from;
    return minutes > 0 ? [{ ...pause, at: from === minuteOf(pause.at) ? pause.at : start, minutes }] : [];
  });
}

/**
 * The minutes of one shift: `raw` from start to end, `unpaid` breaks taken off, and `minutes`, what counts after its
 * rounding. `from` and `to` are the clock times it counts from and to. A running shift is counted to `now`.
 * Rounding "up" is always more time worked: an earlier start, a later end. "Down" is less.
 */
export function lengthOf(shift, now) {
  const { round, step = 15, way } = shift.terms ?? {};
  const end = shift.end ?? timeAt(now);
  let a = minuteOf(shift.start);
  let b = Math.max(a, minuteOf(end));
  const raw = b - a;
  let from = shift.start;
  let to = end;
  if (round === 'times' && shift.end) {
    // The steps are those of the clock on the wall.
    const back = { up: 'down', down: 'up' };
    const [p, q] = [offsetOf(shift.start), offsetOf(end)];
    a = toStep(a + p, step, back[way] ?? way) - p;
    b = Math.max(a, toStep(b + q, step, way) - q);
    from = timeAt(a * 6e4, p);
    to = timeAt(b * 6e4, q);
  }
  let unpaid = 0;
  let paid = 0;
  for (const pause of fitted(shift.breaks, shift.start, shift.end)) {
    if (pause.paid) paid += pause.minutes;
    else unpaid += pause.minutes;
  }
  const pausing = shift.break_from && !shift.end ? Math.max(0, minuteOf(end) - Math.max(a, minuteOf(shift.break_from))) : 0;
  if (shift.break_paid) paid += pausing;
  else unpaid += pausing;
  let minutes = Math.max(0, b - a - unpaid);
  if (round === 'total' && shift.end) minutes = toStep(minutes, step, way);
  return { raw, unpaid, paid, pausing, minutes, from, to };
}

/** What minutes at an hourly rate come to, the overtime among them at `over` percent. Rounded once, half a cent up. */
export const payFor = (rate, plain, extra = 0, over = 150) => Math.floor((rate * (plain * 100 + extra * over)) / 6000 + 0.5);

/**
 * Every shift with what it counts and pays, oldest first: `{shift, date, minutes, over, cents, extra, ...lengthOf}`.
 * A shift belongs whole to the day it started, so days, weeks and periods are plain sums of these rows. Overtime is
 * counted for each job by itself: minutes past the day's limit, or past the week's limit of plain minutes. `clash` is
 * another shift that has some of the same time, which is then paid twice, and `shared` how many minutes of it.
 */
export function ledger(shifts, { weekStart = 1, now = 0 } = {}) {
  const plain = new Map();
  const left = (key, limit) => (limit ? Math.max(0, limit - (plain.get(key) ?? 0)) : Infinity);
  const rows = shifts
    .filter((s) => Number.isFinite(Date.parse(s.start)) && (!s.end || Number.isFinite(Date.parse(s.end))))
    .sort((a, b) => minuteOf(a.start) - minuteOf(b.start) || (a.id < b.id ? -1 : 1))
    .map((shift) => {
      const { rate = 0, day_limit, week_limit, over: percent = 150 } = shift.terms ?? {};
      const length = lengthOf(shift, now);
      const date = dateIn(shift.start);
      const day = `${shift.job} ${date}`;
      const week = `${shift.job} week ${periodOf('week', date, { weekStart }).from}`;
      const usual = Math.min(length.minutes, left(day, day_limit), left(week, week_limit));
      for (const key of [day, week]) plain.set(key, (plain.get(key) ?? 0) + usual);
      const over = length.minutes - usual;
      const extra = shift.extra ?? 0;
      return { shift, date, ...length, over, extra, cents: payFor(rate, usual, over, percent) + extra };
    });
  const began = (row) => minuteOf(row.shift.start);
  let open = [];
  for (const row of rows) {
    open = open.filter((other) => began(other) + other.raw > began(row));
    for (const other of open) {
      const shared = Math.min(began(other) + other.raw, began(row) + row.raw) - began(row);
      if (shared <= 0) continue;
      for (const [one, two] of [[row, other], [other, row]]) if (!(one.shared >= shared)) Object.assign(one, { shared, clash: two.shift });
    }
    open.push(row);
  }
  return rows;
}

/** The sums of some rows of a ledger. */
export function sumOf(rows) {
  const sum = { count: rows.length, minutes: 0, over: 0, extra: 0, cents: 0, unpaid: 0 };
  for (const row of rows) for (const key of ['minutes', 'over', 'extra', 'cents', 'unpaid']) sum[key] += row[key];
  return sum;
}

export const within = (rows, { from, to }) => rows.filter((row) => row.date >= from && row.date <= to);

// ---- putting right ----

const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** The lengths of a job's last finished shifts, start to end. */
const lengths = (shift, shifts) =>
  shifts
    .filter((s) => s.end && s.job === shift.job && s.id !== shift.id)
    .sort((a, b) => minuteOf(b.start) - minuteOf(a.start))
    .slice(0, 10)
    .map((s) => minuteOf(s.end) - minuteOf(s.start))
    .filter((n) => n > 0);

/**
 * For a running shift that has run far longer than this job's usual, when it probably ended: the usual length after its
 * start, or eight hours when there is no usual yet. Null while nothing looks forgotten.
 */
export function forgotten(shift, shifts, now) {
  const past = lengths(shift, shifts);
  const usual = past.length >= 3 ? middle(past) : null;
  const ran = minuteOf(timeAt(now)) - minuteOf(shift.start);
  return ran >= (usual === null ? 720 : usual + 240) ? { end: later(shift.start, usual ?? 480), usual: usual !== null } : null;
}

/** The minutes a job's own rule takes off a shift from `start` to `end` that has no other break. */
const ownBreak = (start, end, { auto_break: minutes = 0, auto_after: after = 0 } = {}) => (minuteOf(end) - minuteOf(start) > Math.max(after, minutes) ? minutes : 0);

/** Whether a finished shift goes without the break its job's rule would take off: the person took it out, so it stays out. */
export const declined = (shift, job) => Boolean(shift.end && !fitted(shift.breaks, shift.start, shift.end).length && ownBreak(shift.start, shift.end, job));

/**
 * What a shift is with an end, however it got one: a tap, another time, a switch of job, a form or a move to another job.
 * A break still going on ends with it, breaks are cut to the shift, and the job's own break is taken off when there is no
 * other. With `without` that rule is left alone and the breaks stay as they are: the person took it out, or has it before
 * them in a form. The answer is the fields to save; null takes one away.
 */
export function ended(shift, end, job, without = false) {
  const at = minuteOf(end) < minuteOf(shift.start) ? shift.start : end;
  const going = shift.break_from ? [{ at: shift.break_from, minutes: minuteOf(at) - minuteOf(shift.break_from), ...(shift.break_paid && { paid: true }) }] : [];
  const breaks = fitted([...(shift.breaks ?? []).filter((b) => without || !b.auto), ...going], shift.start, at);
  const own = !breaks.length && !without && ownBreak(shift.start, at, job);
  if (own) breaks.push({ minutes: own, auto: true });
  return { end: at, breaks: breaks.length ? breaks : null, break_from: null, break_paid: null };
}

/** A shift back at work from a break. */
export const resumed = (shift, time) => ({ breaks: ended({ ...shift, breaks: shift.breaks?.filter((b) => !b.auto) }, time).breaks, break_from: null, break_paid: null });

// ---- money, as typed ----

/**
 * An amount typed by hand, as whole cents, or null when it is none or is not clear. `digits` is how many the currency has
 * after the point, and `point` the sign the person's language writes for it. With ".", "1,500" is fifteen hundred and
 * "17.125" is refused: it has a digit too many. The other way round counts only where the cents show it: "12,50".
 */
export function centsOf(text, digits = 2, point = '.') {
  // A currency before or after, and the spaces and apostrophes some languages part thousands with.
  const bare = text.replace(/^[^\d.,-]+|[^\d.,]+$/g, '').replace(/(?<=\d)[\s'’](?=\d{3}(?!\d))/g, '');
  const read = (decimal, group) => {
    const found = new RegExp(`^(\\d{0,9}|\\d{1,3}(?:\\${group}\\d{3}){1,2})(?:\\${decimal}(\\d{0,${digits}}))?$`).exec(bare);
    return found && /\d/.test(bare) ? { whole: found[1].replaceAll(group, ''), rest: found[2] ?? '' } : null;
  };
  const [mine, other] = point === ',' ? [',', '.'] : ['.', ','];
  const turned = read(other, mine);
  const found = read(mine, other) ?? (turned?.rest ? turned : null);
  return found && Number((found.whole || '0') + found.rest.padEnd(digits, '0'));
}

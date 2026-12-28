// Times as a traveller has them: the local time of a place, "2026-06-01T09:40", beside that place's IANA zone. What is
// counted (how long, how long until) is counted between instants, so midnight, the date line and a change of the clocks
// come out right. A date with no time, "2026-06-01", is some time that day.

export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

const formats = new Map();
function formatOf(zone) {
  if (!formats.has(zone)) {
    let format = null;
    try {
      format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {} // a zone this phone has never heard of
    formats.set(zone, format);
  }
  return formats.get(zone);
}

/** Whether this phone has the zone's rules. */
export const knows = (zone) => typeof zone === 'string' && zone !== '' && formatOf(zone) !== null;

export const dateOf = (local) => local.slice(0, 10);
export const timed = (local) => local.length > 10;
/** A date as a count of days. NaN for one no calendar has, such as February 30. */
export function dayNumber(date) {
  const ms = Date.parse(`${date}T00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(date) ? ms / DAY : NaN;
}
export const dateAt = (day) => new Date(day * DAY).toISOString().slice(0, 10);
export const addDays = (date, n) => dateAt(dayNumber(date) + n);
export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

/** How far the zone's clocks are ahead of UTC at an instant, in milliseconds. */
export function offsetAt(ms, zone) {
  const p = Object.fromEntries(formatOf(zone).formatToParts(ms).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** The local time in a zone at an instant. */
export const localAt = (ms, zone) => new Date(ms + offsetAt(ms, zone)).toISOString().slice(0, 16);

/**
 * The instant of a local time, or null when the zone is unknown or no calendar has the date. A time the clocks skip is
 * taken as much later as they jump. Of a time that comes twice the first is meant, unless it must be later than `after`.
 */
export function instantOf(local, zone, after = -Infinity) {
  const asked = `${local} ${zone} ${after}`;
  if (!instants.has(asked)) {
    if (instants.size > 5000) instants.clear();
    instants.set(asked, reckon(local, zone, after));
  }
  return instants.get(asked);
}
// A zone's rules answer slowly, and what is next asks for the same few times over and over.
const instants = new Map();
function reckon(local, zone, after) {
  if (!knows(zone) || Number.isNaN(dayNumber(dateOf(local)))) return null;
  const wall = Date.parse(`${timed(local) ? local : `${local}T00:00`}Z`);
  if (Number.isNaN(wall)) return null;
  const [before, later] = [offsetAt(wall - DAY, zone), offsetAt(wall + DAY, zone)];
  const real = [...new Set([before, later])]
    .map((offset) => wall - offset)
    .filter((ms) => offsetAt(ms, zone) === wall - ms)
    .sort((a, b) => a - b);
  return real.find((ms) => ms > after) ?? real[0] ?? wall - before;
}

/** The name people know a zone by: "America/New_York" is "New York". */
export const zoneName = (zone) => zone.split('/').pop().replaceAll('_', ' ');

/** "8 h 5 min", "45 min", "3 days 4 h". */
export function span(ms) {
  const minutes = Math.max(0, Math.round(ms / MINUTE));
  const [days, hours, rest] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60];
  if (days) return [`${days} ${days === 1 ? 'day' : 'days'}`, hours && `${hours} h`].filter(Boolean).join(' ');
  return [hours && `${hours} h`, (rest || !hours) && `${rest} min`].filter(Boolean).join(' ');
}

/** How far off a day is, by the calendar of a place: "today", "tomorrow", "in 12 days". The one way days are counted. */
export function daysTo(date, now, zone) {
  const days = daysBetween(dateOf(localAt(now, zone)), date);
  return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}
/** How long until an instant: hours when it is near, and days by the calendar from ten on. */
export function until(at, now, zone) {
  if (at - now < MINUTE) return 'now';
  if (at - now < 10 * DAY) return `in ${span(Math.floor((at - now) / MINUTE) * MINUTE)}`;
  return daysTo(dateOf(localAt(at, zone)), now, zone);
}

/** How this phone's language writes a time and a day. The app's words are English, so its days are too. */
export function writer(locale = globalThis.navigator?.language) {
  let use = 'en-GB';
  try {
    if (locale?.startsWith('en')) use = new Intl.DateTimeFormat(locale).resolvedOptions().locale;
  } catch {}
  const say = (options) => {
    const format = new Intl.DateTimeFormat(use, { ...options, timeZone: 'UTC' });
    return (local) => (Number.isNaN(dayNumber(dateOf(local))) ? local : format.format(Date.parse(`${dateOf(local)}T00:00Z`)));
  };
  // On a clock of 24 hours as a timetable has it: 09:40.
  const { hour12 } = new Intl.DateTimeFormat(use, { hour: 'numeric' }).resolvedOptions();
  const clock = new Intl.DateTimeFormat(use, { hour: hour12 ? 'numeric' : '2-digit', minute: '2-digit', timeZone: 'UTC', ...(!hour12 && { hourCycle: 'h23' }) });
  /** `{time: "9:40", half: "am"}`, `half` empty on a clock of 24 hours. */
  const parts = (local) => {
    const all = clock.formatToParts(Date.parse(`${local}Z`));
    const half = all.find((p) => p.type === 'dayPeriod')?.value ?? '';
    return {
      time: all
        .filter((p) => p.type !== 'dayPeriod')
        .map((p) => p.value)
        .join('')
        .trim(),
      half,
    };
  };
  return {
    parts,
    time: (local) => {
      const { time, half } = parts(local);
      return half ? `${time}\u00a0${half}` : time;
    },
    day: say({ weekday: 'short', day: 'numeric', month: 'short' }),
    dayLong: say({ weekday: 'long', day: 'numeric', month: 'long' }),
    dayYear: say({ day: 'numeric', month: 'short', year: 'numeric' }),
    weekday: say({ weekday: 'long' }),
    month: say({ month: 'long' }),
    money: (amount, currency) => {
      try {
        return new Intl.NumberFormat(use, { style: 'currency', currency }).format(amount);
      } catch {
        return `${amount} ${currency}`;
      }
    },
  };
}

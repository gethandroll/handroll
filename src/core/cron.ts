// Cron schedules: the one module that knows cron. A schedule is five fields (minute, hour, day of month, month, day of
// week) and an IANA time zone, and its times are on that zone's wall clock. Effect's `Cron` does the parsing and the
// arithmetic, through a change of the clocks in both directions; this file adds the rules Handroll puts on a schedule
// and the words the owner reads.
import * as Cron from 'effect/Cron';
import * as DateTime from 'effect/DateTime';
import * as Option from 'effect/Option';
import { LIMITS } from '../contract';

const DAY_MINUTES = 24 * 60;

/** A schedule as the library holds it. Throws a `RangeError` for anything but five fields and a named zone. */
function parse(cron: string, tz: string): Cron.Cron {
  if (cron.trim().split(/\s+/).length !== 5) {
    throw new RangeError('A schedule has five fields: minute, hour, day of month, month, day of week. For example "30 7 * * 1-5"');
  }
  // A named zone only: an offset such as "+02:00" does not follow the clocks of a place.
  const zone = Option.getOrUndefined(DateTime.zoneMakeNamed(tz));
  if (!zone || !/^[A-Za-z]/.test(tz)) throw new RangeError(`"${tz}" is not an IANA time zone. Use a name like "Europe/London" or "UTC"`);
  try {
    return Cron.parseUnsafe(cron, zone);
  } catch (error) {
    throw new RangeError(`"${cron}" is not a schedule: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const next = (schedule: Cron.Cron, after: number) => Cron.next(schedule, after).getTime();

/**
 * Why `cron` in `tz` is not a schedule a script may have, as a sentence the one who wrote it can act on; undefined when
 * it is one. It must be five fields and a named zone, and no two of its times may be less than
 * `LIMITS.schedule_gap_minutes` apart.
 *
 * The gap is read from the minute and hour fields: every day the schedule runs has the same times, so the least gap
 * is the least distance between neighbours in that list of minutes of the day, the last one wrapping to the first of
 * the next day. The day, month and weekday fields only choose days, and the wrap counts as if two days in a row were
 * chosen. A change of the clocks can move two times of one day nearer once a year; that is not counted. A schedule
 * with no day at all, such as the 31st of February, is refused because the library cannot find its next time.
 */
export function checkCron(cron: string, tz: string): string | undefined {
  let schedule: Cron.Cron;
  try {
    schedule = parse(cron, tz);
  } catch (error) {
    return (error as RangeError).message;
  }
  const all = (set: ReadonlySet<number>, size: number) => (set.size ? [...set] : Array.from({ length: size }, (_, i) => i));
  // Sorted: a list such as "30,0" or "22,3" is read in the order it was written.
  const times = all(schedule.hours, 24)
    .flatMap((hour) => all(schedule.minutes, 60).map((minute) => hour * 60 + minute))
    .sort((a, b) => a - b);
  const gap = Math.min(...times.map((time, i) => (times[i + 1] ?? times[0] + DAY_MINUTES) - time));
  if (gap < LIMITS.schedule_gap_minutes) {
    return `Two runs of "${cron}" are ${gap} ${gap === 1 ? 'minute' : 'minutes'} apart. A schedule may run at most once every ${LIMITS.schedule_gap_minutes} minutes: give one minute and the hours or days you want, like "30 * * * *" for every hour or "0 7 * * *" for every day`;
  }
  try {
    next(schedule, Date.UTC(2026, 0, 1));
  } catch {
    return `"${cron}" never runs: no day has that day of the month in that month, like the 31st of February`;
  }
}

/** The first time strictly after `after` (unix milliseconds) that `cron` runs, on the wall clock of `tz`. Throws a `RangeError` for what `checkCron` refuses as not a schedule. */
export const nextTime = (cron: string, tz: string, after: number): number => next(parse(cron, tz), after);

/**
 * The milliseconds from `at` to the closest time `cron` runs, before or after it on the wall clock of `tz`; 0 when `at` is
 * one of its times. The library's `prev` and `next` both pass over the instant they are given, so asked alone they put
 * a visit made exactly on time a whole period away. Throws a `RangeError` for what `checkCron` refuses as not a schedule.
 */
export function distance(cron: string, tz: string, at: number): number {
  const schedule = parse(cron, tz);
  if (next(schedule, at - 1) === at) return 0;
  return Math.min(next(schedule, at) - at, at - Cron.prev(schedule, at).getTime());
}

const list = (items: string[]) => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(items);
const at = (hour: number, minute: number) => `${hour}:${String(minute).padStart(2, '0')}`;
const DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

/** "every hour, at half past": the minute of an hour, said as a person would. */
const pastTheHour = (minute: number) =>
  minute === 0
    ? 'on the hour'
    : minute === 15
      ? 'at quarter past'
      : minute === 30
        ? 'at half past'
        : minute === 45
          ? 'at quarter to'
          : `at ${minute} minutes past`;

/** The days of the week a schedule runs on, said after "on"; undefined for a set with no short way to say it. */
function onDays(days: number[]) {
  if (days.length === 0) return 'every day';
  if (days.join() === '1,2,3,4,5') return 'on weekdays';
  if (days.join() === '0,6') return 'on weekends';
  return `on ${list(days.map((day) => DAYS[day]))}`;
}

/** The next three times, on the wall clock of `tz`: "next on Jan 1, Feb 1 and Mar 1, 2027 at 3:15". */
function nextThree(schedule: Cron.Cron, tz: string, now: number) {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  });
  const times: { date: string; year: string; clock: string }[] = [];
  for (let time = now, i = 0; i < 3; i++) {
    time = next(schedule, time);
    const part = Object.fromEntries(format.formatToParts(time).map((p) => [p.type, p.value]));
    times.push({ date: `${part.month} ${part.day}`, year: part.year, clock: at(Number(part.hour), Number(part.minute)) });
  }
  const same = (key: 'year' | 'clock') => times.every((t) => t[key] === times[0][key]);
  if (same('year') && same('clock')) return `next on ${list(times.map((t) => t.date))}, ${times[0].year} at ${times[0].clock}`;
  return `next on ${list(times.map((t) => `${t.date}, ${t.year} at ${t.clock}`))}`;
}

/**
 * What the owner reads for `cron` in `tz`: "every day at 7:30", "on weekdays at 7:30", "every hour, at half past", a
 * named day or days of the week at one or more times, in 24 hour time. An expression with no words here is told by
 * its next three times after `now`. Throws a `RangeError` for what is not a schedule.
 */
export function cronWords(cron: string, tz: string, now: number): string {
  const schedule = parse(cron, tz);
  const [minutes, hours, weekdays] = [schedule.minutes, schedule.hours, schedule.weekdays].map((set) => [...set]);
  // An empty set is a field left as `*`. Only a single minute, any month and any day of the month have words.
  if (minutes.length === 1 && schedule.months.size === 0 && schedule.days.size === 0) {
    if (hours.length === 0 && weekdays.length === 0) return `every hour, ${pastTheHour(minutes[0])}`;
    if (hours.length > 0) return `${onDays(weekdays)} at ${list(hours.map((hour) => at(hour, minutes[0])))}`;
  }
  return nextThree(schedule, tz, now);
}

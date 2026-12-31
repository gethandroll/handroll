import { CoreError } from '../contract';

// A day in a demo's sample, counted from the one it is opened on: a text that is wholly `{today}`, `{today-3}` or
// `{today+2}`. The visitor's browser puts in the day, in its own time zone (client/visitor.js). Here it is only checked.

const DAY = /^\{today(?:([+-])(\d{1,4}))?\}$/;
export const DAYS_MAX = 3650;

/** `data` as a visitor who opens it at `now` gets it, in UTC. 422 `invalid` for a text that begins as such a day and is none. */
export function withDays(data: unknown, now: number): unknown {
  if (Array.isArray(data)) return data.map((item) => withDays(item, now));
  if (data && typeof data === 'object') return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, withDays(value, now)]));
  if (typeof data !== 'string' || !data.startsWith('{today')) return data;
  const [, sign, n = '0'] = DAY.exec(data) ?? [];
  if (!DAY.test(data) || Number(n) > DAYS_MAX)
    throw new CoreError(422, 'invalid', `sample.json: "${data.slice(0, 40)}" is no day. Write {today}, {today-3} or {today+3}, at most ${DAYS_MAX} days away.`);
  const day = new Date(now);
  day.setUTCDate(day.getUTCDate() + (sign === '-' ? -1 : 1) * Number(n));
  return day.toISOString().slice(0, 10);
}

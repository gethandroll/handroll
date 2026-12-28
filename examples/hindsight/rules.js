// What a day is, and which days come back. A day is a date on the calendar, "2026-12-26", and never a moment: it stays
// the day it was wherever the phone travels.

const pad = (n, size = 2) => String(n).padStart(size, '0');
const utc = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(0).setUTCFullYear(y, m - 1, d); // Date.UTC reads the year 1 as 1901
};
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);

export const isDay = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text ?? '') && Number.isFinite(utc(text)) && fromUtc(utc(text)) === text;
export const dayFrom = (y, m, d) => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
export const yearOf = (day) => Number(day.slice(0, 4));
export const monthOf = (day) => Number(day.slice(5, 7));
export const dateOf = (day) => Number(day.slice(8));
export const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysIn = (y, m) => (m === 2 ? (leap(y) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31);
/** The day itself, or for one no calendar has, such as February 30, the last of its month. Null for what is no date at all. */
export function settled(day) {
  if (isDay(day)) return day;
  const [, y, m, d] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '')?.map(Number) ?? [];
  if (!y) return null;
  const month = Math.min(Math.max(m, 1), 12);
  return dayFrom(y, month, Math.min(Math.max(d, 1), daysIn(y, month)));
}

/** The date on this device's calendar at a moment, or on the calendar of `zone`; a zone the device does not know is left aside. */
export function dayAt(ms, zone) {
  if (zone) {
    try {
      const parts = new Intl.DateTimeFormat('en-u-ca-gregory-nu-latn', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ms);
      const of = (type) => parts.find((p) => p.type === type).value;
      return `${of('year').padStart(4, '0')}-${of('month')}-${of('day')}`;
    } catch {}
  }
  const d = new Date(ms);
  return dayFrom(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export const addDays = (day, n) => fromUtc(utc(day) + n * 86_400_000);
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / 86_400_000);
/** The same date some months on or back, or the month's last day where it is too short. */
export function addMonths(day, n) {
  const at = yearOf(day) * 12 + monthOf(day) - 1 + n;
  const [y, m] = [Math.floor(at / 12), (at % 12) + 1];
  return dayFrom(y, m, Math.min(dateOf(day), daysIn(y, m)));
}
/** 0 for Sunday. */
export const weekdayOf = (day) => new Date(utc(day)).getUTCDay();
/** A date in words, from the calendar date alone. */
export const words = (day, options, locale) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(utc(day));

export const NIGHT_ENDS = 4;
/**
 * The day the app opens on. Written in bed at half past midnight, a line is about the day just lived, so until four
 * the app opens on yesterday if nothing is written there yet. The page says so, with the new day one tap away.
 */
export function writingDay(ms, written) {
  const today = dayAt(ms);
  const before = addDays(today, -1);
  return new Date(ms).getHours() < NIGHT_ENDS && !written(before) && !written(today) ? before : today;
}

/**
 * The days that are `day` in another year, newest first. February 29 is kept company every year: in a year without one
 * its lines come back on the 28th, and on the 29th itself a year without one gives its 28th.
 */
export function otherYears(day, days) {
  const [y, md] = [yearOf(day), day.slice(5)];
  const same = (d) => {
    if (yearOf(d) === y) return false;
    const other = d.slice(5);
    if (other === md) return true;
    if (md === '02-28' && other === '02-29') return !leap(y);
    return md === '02-29' && other === '02-28' && !leap(yearOf(d));
  };
  return [...days].filter(same).sort().reverse();
}

/** The distances every line is promised back at, besides its years. Two dates can fall on one day at the end of a month. */
const PROMISED = [
  ['A week ago', (day) => addDays(day, 7)],
  ['A month ago', (day) => addMonths(day, 1)],
  ['100 days ago', (day) => addDays(day, 100)],
];
const ROUND = [
  ['Half a year ago', 182],
  ['500 days ago', 500],
  ['1,000 days ago', 1000],
];
/**
 * What comes back besides other years, so there is something from the second day on: all that was promised for today,
 * and up to three with rounder distances, this week in another year, and until there are any, the last time and the first.
 */
export function echoes(today, days) {
  const has = new Set(days);
  const out = [];
  const add = (label, day) => has.has(day) && !out.some((e) => e.day === day) && out.push({ label, day });
  for (const [label, back] of PROMISED) for (let n = 1; n <= 100; n++) if (back(addDays(today, -n)) === today) add(label, addDays(today, -n));
  for (const [label, n] of ROUND) if (out.length < 3) add(label, addDays(today, -n));
  const past = [...has].filter((d) => d < today).sort();
  if (out.length < 2 && !otherYears(today, past).length)
    for (const n of [-1, 1, -2, 2, -3, 3]) for (const day of otherYears(addDays(today, n), past)) if (out.length < 3 && daysBetween(day, today) > 300) add(`This week in ${yearOf(day)}`, day);
  if (out.length < 2 && past.length) {
    const age = (day) => daysBetween(day, today);
    const last = past.at(-1);
    add(age(last) === 1 ? 'The day before' : `The last time you wrote, ${age(last)} days ago`, last);
    if (age(past[0]) <= 31) add(`Your first line, ${age(past[0])} days ago`, past[0]);
  }
  return out;
}

/** When a line written on `day` is shown again: the next three times still ahead of `today`. */
export function comesBack(day, today) {
  const year = (n) => {
    const y = yearOf(day) + n;
    return day.slice(5) === '02-29' && !leap(y) ? `${pad(y, 4)}-02-28` : `${pad(y, 4)}${day.slice(4)}`;
  };
  const next = yearOf(today) - yearOf(day);
  return [...PROMISED.map(([, on]) => on(day)), year(Math.max(1, next)), year(Math.max(1, next) + 1)].filter((d) => d > today).slice(0, 3);
}

/** Letters alone, so that "cafe" finds "Café". */
export const fold = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase();

/** What is looked for: single words, and "words in quotes" as they stand. */
const asked = (query) => [...fold(query.replace(/[“”]/g, '"')).matchAll(/"([^"]+)"|[^\s"]+/g)].map((m) => m[1] ?? m[0]);
/** The dates a figure such as 2021-07-03, 2021-07 or 3/7/2021 can mean; with slashes, the day or the month may come first. */
function written(word) {
  if (/^\d{4}-\d{2}(-\d{2})?$/.test(word)) return [word];
  const [, a, b, y] = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(word) ?? [];
  return y ? [dayFrom(y, a, b), dayFrom(y, b, a)] : [];
}
/**
 * The days on which every word looked for is found, in what was written or in the date, newest first. `entries` are
 * `{day, text, date}`, where `date` is the day in words. "march 2024" finds a month and "2024 lighthouse" a word in a year.
 */
export function find(entries, query) {
  const looked = asked(query);
  if (!looked.length) return [];
  return entries
    .filter((e) => {
      const text = fold(e.text);
      const date = fold(e.date).split(/[^\p{L}\p{N}]+/u);
      return looked.every((w) => text.includes(w) || written(w).some((d) => e.day.startsWith(d)) || date.some((d) => (/^\d+$/.test(w) ? d === w : w.length > 2 && d.startsWith(w))));
    })
    .sort((a, b) => (a.day < b.day ? 1 : -1));
}

/** The text in pieces, `[words, found]`, to mark what was looked for. It folds letter by letter, so the pieces are the text's own. */
export function marked(text, query) {
  const looked = asked(query);
  const letters = [...text];
  const from = []; // for each folded character, the letter it came from
  let folded = '';
  letters.forEach((letter, i) => {
    const f = fold(letter);
    folded += f;
    for (let k = 0; k < f.length; k++) from.push(i);
  });
  const hit = letters.map(() => false);
  for (const word of looked) for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + 1)) for (let k = 0; k < word.length; k++) hit[from[at + k]] = true;
  const out = [];
  letters.forEach((letter, i) => {
    if (out.length && out.at(-1)[1] === hit[i]) out.at(-1)[0] += letter;
    else out.push([letter, hit[i]]);
  });
  return out;
}

export const QUESTIONS = [
  'What will you remember about today?',
  'What surprised you?',
  'Who did you talk to?',
  'What did you eat that was worth it?',
  'What made you laugh?',
  'What did you put off?',
  'What did the sky do?',
  'What went better than you feared?',
  'What is stuck in your head?',
  'What did you notice for the first time?',
  'Where did you walk?',
  'What would you do again tomorrow?',
  'What did somebody say?',
  'What are you waiting for?',
  'What was the best ten minutes?',
  'What did you fix, or break?',
  'What did you spend money on?',
  'What would you tell yourself this morning?',
  'What smelled good?',
  'What did you change your mind about?',
  'Who was kind?',
];
/** A question for a day: another each day, and the next when asked for one. */
export const questionFor = (day, more = 0) => QUESTIONS[(((daysBetween('2026-01-01', day) * 5 + more) % QUESTIONS.length) + QUESTIONS.length) % QUESTIONS.length];

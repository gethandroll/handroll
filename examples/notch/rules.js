// Notch's rules, with no page: what is due on a day, what was kept, and an honest run.
//
// A mark is a record of its own, `{habit, day}`, for a day of the calendar where the phone was. No run is ever written
// down: it is worked out from the marks each time, so a mark put in later, taken out or made on another phone is counted.
//
// The run. A habit on set days counts the due days that were kept, one after another; a habit done so many times a week
// counts the weeks. Today, or this week, is open until it is over, and breaks nothing. A day off, a pause and a day that
// is not due are passed over. One miss is forgiven: it adds nothing, and the run goes on. When a second comes within seven
// due days (or weeks) of it, the run starts again after the first. In a habit made strict, a miss ends the run at once.

const DAY = 86_400_000;
const two = (n) => String(n).padStart(2, '0');

// ---- days: `YYYY-MM-DD`, and never a number of milliseconds, since a day can have 23 hours or 25 ----

export const dayOf = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
const number = (day) => Date.parse(`${day}T00:00Z`) / DAY;
export const addDays = (day, n) => new Date((number(day) + n) * DAY).toISOString().slice(0, 10);
export const between = (from, to) => number(to) - number(from);
/** 1 for Monday to 7 for Sunday. */
export const weekday = (day) => ((((number(day) + 3) % 7) + 7) % 7) + 1;
export const mondayOf = (day) => addDays(day, 1 - weekday(day));
export const midnightAfter = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
};
export const daysIn = (month) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

/** The day a text names, as an agent may have written it (`2026-3-9`, or a whole time), or null. */
export function dayFrom(text) {
  const [, y, m, d] = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(String(text ?? '')) ?? [];
  if (!y || Number(d) < 1 || Number(m) < 1 || Number(m) > 12) return null;
  const day = `${y}-${two(Number(m))}-${two(Number(d))}`;
  return Number(d) <= daysIn(day) ? day : null;
}

// ---- reading records, which an agent may have written another way ----

export const INKS = 8;
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
const whole = (n, least, most) => (Number.isFinite(n) ? Math.min(most, Math.max(least, Math.round(n))) : null);

/** One plan: `{from, days, times, target}`, with either `days`, the weekdays it is due, or `times` a week. */
function planOf(plan) {
  const days = Array.isArray(plan?.days) ? [...new Set(plan.days.map((d) => (d === 0 ? 7 : d)).filter((d) => EVERY_DAY.includes(d)))].sort((a, b) => a - b) : [];
  const times = days.length ? null : whole(plan?.times, 1, 7);
  return { from: dayFrom(plan?.from) ?? '', days: days.length || times ? days : EVERY_DAY, times, target: whole(plan?.target, 1, 999) ?? 1 };
}
export function habitOf(record) {
  const { name, ink, plans, unit, strict, order, since, away } = record.data;
  const made = (Array.isArray(plans) ? plans : []).map(planOf).sort((a, b) => (a.from < b.from ? -1 : 1));
  return {
    id: record.id,
    name: String(name ?? '').trim() || 'No name',
    ink: Number.isInteger(ink) ? ((ink % INKS) + INKS) % INKS : 0,
    plans: made.length ? made : [planOf(null)],
    unit: typeof unit === 'string' ? unit.trim() : '',
    strict: strict === true,
    order: Number.isFinite(order) ? order : record.created,
    since: dayFrom(since) ?? dayOf(record.created),
    away: away === true,
    by: record.created_by ?? null,
  };
}
export const inOrder = (habits) => [...habits].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));

/** Each habit with what was done: `days` by day, `{n, off, marks: [{id, n, off}]}`, and `pauses`, `[{id, from, to}]`. An agent may name a habit where its id belongs. */
export function gathered(habits, marks, pauses) {
  const out = new Map(habits.map((h) => [h.id, { ...h, days: new Map(), pauses: [] }]));
  const byName = new Map(habits.map((h) => [h.name.toLowerCase(), h.id]));
  const of = (name) => out.get(name) ?? out.get(byName.get(String(name ?? '').trim().toLowerCase()));
  for (const { id, data } of marks) {
    const habit = of(data.habit);
    const day = dayFrom(data.day);
    if (!habit || !day) continue;
    const at = habit.days.get(day) ?? { n: 0, off: false, marks: [] };
    const mark = { id, off: data.off === true, n: data.off === true ? 0 : data.n > 0 ? data.n : 1 };
    at.off ||= mark.off;
    at.n += mark.n;
    at.marks.push(mark);
    habit.days.set(day, at);
  }
  for (const { id, data } of pauses) {
    const from = dayFrom(data.from);
    if (from) of(data.habit)?.pauses.push({ id, from, to: dayFrom(data.to) });
  }
  return [...out.values()];
}

// ---- one day ----

/** The plan in force on a day. A change of plan holds from the day it was made, and what was before it stays as it was. */
export const planOn = (habit, day) => habit.plans.findLast((p) => p.from <= day) ?? habit.plans[0];
export const pausedOn = (habit, day) => habit.pauses.some((p) => p.from <= day && (!p.to || day <= p.to));
export const doneOn = (habit, day) => (habit.days.get(day)?.n ?? 0) >= planOn(habit, day).target;
const offOn = (habit, day) => habit.days.get(day)?.off === true;
/** The day it began: when it was made, or the first mark before that. */
export const startOf = (habit) => [...habit.days.keys()].reduce((first, day) => (day < first ? day : first), habit.since);

/**
 * The plan a day is judged by. A week that has so many times a week in it is judged once, by the last plan in force in it:
 * whatever was changed inside it, it is one week with one target.
 */
export function judgedBy(habit, day, today) {
  const own = planOn(habit, day);
  const sunday = addDays(mondayOf(day), 6);
  const last = planOn(habit, sunday < today ? sunday : today);
  return last.times || own.times ? last : own;
}

/** How a week stands for a habit of so many times a week: `{done, times}`. */
export function weekOf(habit, day, today) {
  const monday = mondayOf(day);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  return { done: days.filter((d) => doneOn(habit, d)).length, times: judgedBy(habit, day, today).times };
}

/** Whether a day asks for the habit: `due`, `free` (another day of it, or its week is full), `off`, `paused` or `before` it began. */
export function askedOn(habit, day, today) {
  if (pausedOn(habit, day)) return 'paused';
  if (offOn(habit, day) && !doneOn(habit, day)) return 'off';
  if (day < startOf(habit)) return 'before';
  const plan = judgedBy(habit, day, today);
  if (!plan.times) return plan.days.includes(weekday(day)) ? 'due' : 'free';
  const { done, times } = weekOf(habit, day, today);
  return done - (doneOn(habit, day) ? 1 : 0) < times ? 'due' : 'free';
}

// ---- the run ----

/** What the run is counted in: each due day, or each week, as `{days, kept, open}` and `free` when it neither counts nor breaks. */
function stretches(habit, today) {
  const out = [];
  const start = startOf(habit);
  let week = null;
  for (let day = start; day <= today; day = addDays(day, 1)) {
    const plan = judgedBy(habit, day, today);
    const excused = !doneOn(habit, day) && (offOn(habit, day) || pausedOn(habit, day));
    if (!plan.times) {
      if (!plan.days.includes(weekday(day))) continue;
      const kept = doneOn(habit, day);
      out.push({ weekly: false, days: [day], kept, open: day === today && !kept, free: excused });
      continue;
    }
    const monday = mondayOf(day);
    if (week?.monday !== monday) out.push((week = { weekly: true, monday, times: plan.times, days: [], done: 0, excused: 0 }));
    week.days.push(day);
    if (doneOn(habit, day)) week.done++;
    if (excused) week.excused++;
  }
  for (const w of out.filter((s) => s.weekly)) {
    const now = w.monday === mondayOf(today);
    // With fewer days left than times, all of them are enough.
    w.kept = w.done > 0 && w.done >= Math.min(w.times, now ? w.times : 7 - w.excused);
    w.open = !w.kept && now;
    // A day off, paused or from before it began stands in for one done, and no more: else a day off would be worth more
    // than the day done, and putting that in would make a run shorter.
    w.free = !w.kept && !w.open && w.done + w.excused + Math.max(0, between(w.monday, start)) >= w.times;
  }
  return out;
}

/** Two misses closer than this, in due days or weeks, are not both in one run. */
export const GRACE = 7;

/**
 * `{now, best, weekly, forgiven, last, left, states}`: the run today and the longest, counted in weeks if `weekly`;
 * `forgiven` the misses inside the run today; `last` the day of one that is still held against the run, or null, and
 * `left` for how many due days or weeks more another miss would start the run again after it; `states` by day: 'kept',
 * 'missed', 'forgiven' or 'open'. A weekly habit's missed week names no day.
 *
 * A run is the longest stretch up to a day with no two misses within seven of each other, so putting in a day of the past
 * never makes it shorter. Days and weeks cannot be added: a habit once counted in the other has that part left out.
 */
export function runOf(habit, today) {
  const weekly = Boolean(planOn(habit, today).times);
  const states = new Map();
  for (const day of habit.days.keys()) if (doneOn(habit, day)) states.set(day, 'kept');
  const all = stretches(habit, today);
  for (const s of all) if (s.open && !s.weekly) states.set(s.days[0], 'open');
  const counted = all.slice(all.findLastIndex((s) => s.weekly !== weekly) + 1).filter((s) => !s.free && !s.open);
  const misses = []; // the places of those in the run so far
  let run = 0;
  let best = 0;
  let from = 0;
  const kept = (a, b) => counted.slice(a, b).filter((s) => s.kept).length;
  counted.forEach((s, i) => {
    if (s.kept) return void (best = Math.max(best, ++run));
    const before = misses.at(-1);
    if (habit.strict) from = i + 1;
    else if (before !== undefined && i - before < GRACE) from = before + 1;
    misses.push(i);
    run = kept(from, i);
  });
  while (counted[from] && !counted[from].kept) from++;
  const inside = misses.filter((i) => i >= from);
  const missed = (s, word) => !weekly && states.set(s.days[0], word);
  for (const i of misses) missed(counted[i], inside.includes(i) ? 'forgiven' : 'missed');
  const left = inside.length ? Math.max(0, GRACE - (counted.length - inside.at(-1))) : 0;
  return { now: run, best, weekly, forgiven: inside.length, last: left ? counted[inside.at(-1)].days.at(-1) : null, left, states };
}

/** What a day of the past was, for the grids: the run's word for it, or 'off', 'paused', 'part' (begun, not enough), 'free' or 'before'. */
export function stateOn(habit, states, day) {
  const state = states.get(day);
  if (state === 'kept') return state;
  if (pausedOn(habit, day)) return 'paused';
  if (offOn(habit, day)) return 'off';
  if (habit.days.get(day)?.n > 0) return 'part';
  return state ?? (day < startOf(habit) ? 'before' : 'free');
}

/** The share of the last 30 days', or 12 weeks', due stretches that were kept: `{kept, due}`. What is still open is not counted. */
export function lately(habit, today) {
  const { times } = planOn(habit, today);
  const from = addDays(today, times ? -84 : -29);
  const counted = stretches(habit, today).filter((s) => s.weekly === Boolean(times) && s.days[0] >= from && !s.free && !s.open);
  return { kept: counted.filter((s) => s.kept).length, due: counted.length };
}

const written = ({ from, days, times, target }) => ({ ...(from && { from }), ...(times ? { times } : { days }), target });
/** The plans with a new one from today. One made today is replaced, and one that says the same changes nothing. */
export function replanned(habit, plan, today) {
  const { days, times, target } = planOn(habit, today);
  // Days and weeks are counted apart, so with a change from one to the other all that was done is counted anew.
  if (Boolean(plan.times) !== Boolean(times)) return [written(planOf(plan))];
  const next = planOf({ ...plan, from: today });
  if (JSON.stringify([days, times, target]) === JSON.stringify([next.days, next.times, next.target])) return null;
  const kept = habit.plans.filter((p) => p.from < today);
  // Before anything was done, a change is a correction: there is no past for the old plan to hold.
  const past = kept.length && ([...habit.days.keys()].some((d) => d < today) || habit.since < today);
  return [...(past ? kept : []), next].map(written);
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** A plan in words. */
export function planText({ days, times, target }, unit) {
  const when = times ? (times === 7 ? 'Every day' : times === 1 ? 'Once a week' : `${times} times a week`) : days.length === 7 ? 'Every day' : days.join() === '1,2,3,4,5' ? 'Weekdays' : days.join() === '6,7' ? 'Weekends' : days.map((d) => WEEKDAYS[d - 1]).join(', ');
  return target > 1 ? `${when}, ${target} ${unit || 'times'} a day` : when;
}

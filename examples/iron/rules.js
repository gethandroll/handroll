// What Iron works out: weights in two units, what was lifted last time, what a tick does, and what got better. Nothing here
// touches the page or the records.
//
// A set is `{key, type, weight, unit, reps, seconds, metres, done}`. Its weight stays as it was typed, with its unit, and is
// only ever converted to be shown or compared: so a log read in pounds for a year has not moved when it is kilograms again.

export const DAY = 86_400_000;
const LB = 0.45359237;

export const round = (n, places = 1) => Math.round((n + Number.EPSILON) * 10 ** places) / 10 ** places;
export const inUnit = (weight, from, to) => (from === to ? weight : from === 'lb' ? weight * LB : weight / LB);
export const kilos = (set) => inUnit(set.weight ?? 0, set.unit ?? 'kg', 'kg');
/** A set's weight as a number in `unit`: as typed if it was typed in it, else to one decimal. */
export const weightIn = (set, unit) => (set.weight === undefined ? undefined : (set.unit ?? 'kg') === unit ? set.weight : round(inUnit(set.weight, set.unit ?? 'kg', unit)));

/** What a set of each kind of exercise holds, in the order it is typed. The first is what it cannot do without, but for bodyweight. */
export const FIELDS = { weight: ['weight', 'reps'], body: ['weight', 'reps'], assisted: ['weight', 'reps'], time: ['weight', 'seconds'], distance: ['metres', 'seconds'] };
const NEEDED = { weight: ['weight', 'reps'], body: ['reps'], assisted: ['weight', 'reps'], time: ['seconds'], distance: ['metres'] };
/** A kilogram value in `unit`, to a quarter where it is one and else to one decimal: 61.25 is a weight people load, 61.23 is 135 lb. */
export function even(kg, unit) {
  const n = inUnit(kg, 'kg', unit);
  const quarter = Math.round(n * 4) / 4;
  return Math.abs(n - quarter) < 0.01 ? quarter : round(n);
}

/** The first field a set still needs before it can be ticked. */
export const missing = (tracks, set) => NEEDED[tracks].find((f) => (f === 'weight' ? set[f] === undefined : !(set[f] > 0)));

export const works = (set) => set.type !== 'warmup';
export const doneSets = (entry) => entry.sets.filter((s) => s.done);
const counted = (entry) => entry.sets.filter((s) => s.done && works(s));

/** The most that could be lifted once, by Epley's formula. Past twelve repetitions it says little, so more count as twelve. */
export const single = (set) => (!(set.reps > 0) ? 0 : set.reps === 1 ? kilos(set) : kilos(set) * (1 + Math.min(set.reps, 12) / 30));
/** The weight of a set in which something was lifted: a try with no repetition is none. */
const lifted = (set) => (set.reps > 0 ? kilos(set) : 0);

// ---- what got better ----

/** What is compared for each kind: `of` a set, `least` is by how much more counts as more, and `name` is what a new one is called. */
export const MEASURES = {
  weight: [
    { id: 'heaviest', name: 'Heaviest yet', of: lifted, least: 0.06, what: 'weight' },
    { id: 'single', name: 'Best set yet', of: single, least: 0.06, what: 'weight' },
  ],
  body: [
    { id: 'added', name: 'Most weight added yet', of: lifted, least: 0.06, what: 'weight' },
    { id: 'reps', name: 'Most reps yet', of: (s) => s.reps ?? 0, least: 1, what: 'reps' },
  ],
  assisted: [{ id: 'help', name: 'Least help yet', of: (s) => (s.reps > 0 && s.weight !== undefined ? 1000 - kilos(s) : 0), least: 0.06, what: 'help' }],
  time: [
    { id: 'time', name: 'Longest yet', of: (s) => s.seconds ?? 0, least: 1, what: 'seconds' },
    { id: 'held', name: 'Most weight held yet', of: (s) => (s.seconds > 0 ? kilos(s) : 0), least: 0.06, what: 'weight' },
  ],
  distance: [{ id: 'far', name: 'Farthest yet', of: (s) => s.metres ?? 0, least: 1, what: 'metres' }],
};

/** What is compared of an exercise. Lifted with no weight on it ever, a machine with its pin out, its reps are. */
export function measuresOf(entries, tracks) {
  if (tracks !== 'weight' || !entries.some(({ entry }) => counted(entry).length) || entries.some(({ entry }) => counted(entry).some((s) => lifted(s) > 0))) return MEASURES[tracks];
  return [MEASURES.body.find((m) => m.id === 'reps')];
}

/** Where a set is in its workout. A set's own key is unique in its exercise only. */
export const spot = (entry, set) => `${entry.key}/${set.key}`;

/** The best of each measure over some entries of one exercise, with the set it was. */
export function bests(entries, measures) {
  return measures.map((m) => {
    let best = { value: 0 };
    for (const { entry, workout } of entries) for (const set of counted(entry)) if (m.of(set) > best.value) best = { value: m.of(set), set, entry, workout };
    return { ...m, ...best };
  });
}

/** Every time an exercise was done, the oldest first: `{workout, entry}`. */
export const timesDone = (workouts, exercise) =>
  [...workouts]
    .sort((a, b) => a.data.start - b.data.start)
    .flatMap((workout) => workout.data.exercises.filter((e) => e.exercise === exercise && doneSets(e).length).map((entry) => ({ workout, entry })));

/**
 * The new bests of every workout: a map of its key to names by `spot`. An exercise has one at most in a workout, on one set,
 * however many times it was beaten that day; the first time an exercise is done there is nothing to beat. Worked out each
 * time from the sets, so correcting an old one puts everything after it right.
 */
export function newBests(workouts) {
  const out = new Map();
  const top = new Map();
  for (const workout of [...workouts].sort((a, b) => a.data.start - b.data.start)) {
    const flags = {};
    const entries = new Map();
    for (const entry of workout.data.exercises) {
      if (!counted(entry).length) continue;
      const id = `${entry.exercise} ${entry.tracks}`;
      entries.set(id, [...(entries.get(id) ?? []), { entry, workout }]);
    }
    for (const [id, mine] of entries) {
      const before = top.get(id);
      const now = bests(mine, MEASURES[mine[0].entry.tracks]);
      const i = before ? now.findIndex((m, n) => m.value >= before[n].value + m.least && (before[n].value > 0 || m.what === 'weight')) : -1;
      if (i >= 0) flags[spot(now[i].entry, now[i].set)] = now[i].name;
      top.set(id, before ? now.map((m, n) => (m.value > before[n].value ? m : before[n])) : now);
    }
    out.set(workout.key, flags);
  }
  return out;
}

/** What a chart shows of a measure: the best of it each time the exercise was done, `best` where it beat all before. */
export function series(times, m) {
  let top = 0;
  return times.flatMap(({ workout, entry }) => {
    const value = Math.max(0, ...counted(entry).map(m.of));
    if (!value) return [];
    const best = top > 0 && value >= top + m.least;
    top = Math.max(top, value);
    return [{ t: workout.data.start, value, best }];
  });
}

/** The weight moved in all sets together, each time. */
export function volumes(times) {
  const of = ({ entry }) => counted(entry).reduce((n, s) => n + kilos(s) * (s.reps ?? 0), 0);
  let top = 0;
  return times.flatMap((time) => {
    const value = of(time);
    if (!value) return [];
    const best = top > 0 && value > top + 0.06;
    top = Math.max(top, value);
    return [{ t: time.workout.data.start, value, best }];
  });
}

/** How much better an exercise is than some weeks ago: the best of the last `days` beside the best of those before. */
export function gain(workouts, exercise, tracks, now, days = 42) {
  const from = now - days * DAY;
  const all = timesDone(workouts, exercise).filter(({ entry }) => entry.tracks === tracks && counted(entry).length);
  const measures = measuresOf(all, tracks);
  const [old, late] = [all.filter((t) => t.workout.data.start < from), all.filter((t) => t.workout.data.start >= from)];
  // Newly taken up: its first day is what it is measured from.
  const base = old.length ? old : late.slice(0, 1);
  if (!base.length || !late.length) return null;
  const [was, is] = [bests(base, measures), bests(late, measures)];
  const i = is.findIndex((m, n) => m.value >= was[n].value + m.least && was[n].value > 0);
  return i < 0 ? null : { ...is[i], was: was[i], since: (was[i].workout ?? base[0].workout).data.start, share: is[i].value / was[i].value - 1 };
}

// ---- a workout ----

const newKey = () => crypto.randomUUID().slice(0, 8);
const kept = (set, tracks) => {
  const out = { key: newKey() };
  if (set.type) out.type = set.type;
  for (const f of FIELDS[tracks]) if (set[f] !== undefined) out[f] = set[f];
  if (out.weight !== undefined) out.unit = set.unit ?? 'kg';
  return out;
};
export { newKey };

/** What was done the last time, before `before`: that entry's ticked sets. */
export function lastTime(workouts, exercise, before = Infinity) {
  let found = null;
  for (const w of workouts) {
    if (!(w.data.start < before) || w.data.end === undefined || (found && w.data.start <= found.workout.data.start)) continue;
    const entry = w.data.exercises.find((e) => e.exercise === exercise && doneSets(e).length);
    if (entry) found = { workout: w, entry, sets: doneSets(entry) };
  }
  return found;
}

/** Beside each set of an entry, the set of last time it goes with: the same number among the warm-ups, or among the rest. */
export function beside(entry, last) {
  const past = { true: last?.sets.filter(works) ?? [], false: last?.sets.filter((s) => !works(s)) ?? [] };
  const at = { true: 0, false: 0 };
  return entry.sets.map((s) => past[works(s)][at[works(s)]++] ?? null);
}

/**
 * An exercise put into a workout: with the sets of its routine, filled with the numbers of last time. Weights are last
 * time's. So are reps and times, unless the routine now asks for others than it did then: `goal` keeps what it asked.
 */
export function planned({ exercise, name, tracks, rest, pair, sets, note }, last) {
  const same = last && last.entry.tracks === tracks;
  const asked = sets?.length ? sets : same ? last.sets : [{}, {}, {}];
  const entry = { key: newKey(), exercise, name, tracks, sets: asked.map((s) => kept(s, tracks)) };
  if (rest !== undefined) entry.rest = rest;
  if (pair) entry.pair = pair;
  if (note ?? last?.entry.note) entry.note = note ?? last.entry.note;
  if (sets?.length) {
    const past = beside(entry, same ? last : null);
    // Past the end of last time's sets, the last of them goes on.
    const spare = same ? last.sets.filter(works).at(-1) : undefined;
    const aim = tracks === 'time' ? 'seconds' : 'reps';
    entry.sets = entry.sets.map((s, i) => {
      const from = past[i] ?? (works(s) ? spare : null);
      const goal = s[aim];
      const put = from ? { ...kept({ ...from, type: s.type }, tracks), key: s.key } : s;
      if (goal !== undefined) Object.assign(put, { goal }, from?.goal !== goal && { [aim]: goal });
      return put;
    });
  }
  return entry;
}

export const blankSet = (entry) => {
  const like = entry.sets.filter(works).at(-1) ?? entry.sets.at(-1) ?? {};
  return kept({ ...like, type: undefined }, entry.tracks);
};

/**
 * The sets below that a change to a field goes into as well: still to do, of the same type, and with nothing there yet or,
 * for a weight, the same as this one had. So straight sets change together, and sets meant to differ stay.
 */
export function goesBelow(entry, key, field) {
  const i = entry.sets.findIndex((s) => s.key === key);
  const set = entry.sets[i];
  const like = (s) => s[field] === undefined || (field === 'weight' && s.weight === set.weight && s.unit === set.unit);
  return entry.sets.slice(i + 1).filter((s) => !s.done && s.type === set.type && like(s)).map((s) => s.key);
}

const NUMBERS = { weight: ['weight', 'unit'], reps: ['reps'], seconds: ['seconds'], metres: ['metres'] };
/**
 * Types a value into a field of a set, and into `below`, the sets `goesBelow` named when the typing began. `was` is the
 * exercise as it was then. With no value, everything typed so far is taken back out of the sets below; the set itself is
 * left empty, but for one that is ticked: it was done, so it has the number it had again.
 */
export function putIn(entry, was, key, field, value, unit, below) {
  const back = (set) => {
    const old = was.sets.find((s) => s.key === set.key) ?? {};
    for (const f of NUMBERS[field]) {
      if (old[f] === undefined) delete set[f];
      else set[f] = old[f];
    }
  };
  const put = (set) => Object.assign(set, { [field]: value }, field === 'weight' && { unit });
  const set = entry.sets.find((s) => s.key === key);
  if (!set) return;
  const empty = value === undefined;
  const others = entry.sets.filter((s) => below.includes(s.key) && !s.done);
  if (set.done && missing(entry.tracks, { ...set, [field]: value }) === field) {
    for (const s of [set, ...others]) back(s);
    return;
  }
  if (empty) for (const f of NUMBERS[field]) delete set[f];
  else put(set);
  for (const s of others) (empty ? back : put)(s);
}

const open = (entry) => entry.sets.find((s) => !s.done);
/** The exercises done in turns with this one, itself among them, in their order. */
export const turns = (workout, entry) => (entry.pair ? workout.exercises.filter((e) => e.pair === entry.pair) : [entry]);

/** Makes a superset of an exercise and the one after it, or, where they are in one, ends it between them. */
export function pairUp(list, i) {
  const [a, b] = [list[i], list[i + 1]];
  if (!a.pair || a.pair !== b.pair) {
    // Two that are in supersets already make one of all.
    const [pair, other] = [a.pair ?? b.pair ?? newKey(), b.pair];
    for (const e of list) if (e === a || e === b || (other && e.pair === other)) e.pair = pair;
    return;
  }
  const { pair } = a;
  const parts = [list.slice(0, i + 1), list.slice(i + 1)].map((part) => part.filter((e) => e.pair === pair));
  for (const part of parts) {
    const own = newKey();
    for (const e of part) {
      if (part.length > 1) e.pair = own;
      else delete e.pair;
    }
  }
}

/**
 * The set to do next: the one after the last ticked, in the same exercise or the next of its superset; with that exercise
 * done, the first left after it, and then any left before.
 */
export function nextUp(workout) {
  const ticked = workout.exercises.flatMap((entry) => entry.sets.filter((s) => s.done).map((set) => ({ entry, set })));
  const last = ticked.reduce((a, b) => (a && a.set.done > b.set.done ? a : b), null);
  const list = workout.exercises;
  if (!last) {
    const entry = list.find(open);
    return entry ? { entry, set: open(entry) } : null;
  }
  const group = turns(workout, last.entry);
  const from = group.indexOf(last.entry);
  const inTurn = [...group.slice(from + 1), ...group.slice(0, from + 1)].filter(open);
  // The one that is furthest behind in the round is next.
  const count = (e) => e.sets.filter((s) => s.done).length;
  const least = Math.min(...inTurn.map(count));
  const at = list.indexOf(last.entry);
  const entry = inTurn.find((e) => count(e) === least) ?? [...list.slice(at + 1), ...list.slice(0, at)].find(open);
  return entry ? { entry, set: open(entry) } : null;
}

/** Whether a rest follows a tick: not between the exercises of a superset, only when each has had its turn. */
export function restAfter(workout, entry) {
  const count = (e) => e.sets.filter((s) => s.done).length;
  return turns(workout, entry).every((e) => e === entry || !open(e) || count(e) >= count(entry));
}

/** Where a rest is: seconds left, or how long it has been over. The end is a time on the clock, so a phone asleep changes nothing. */
export function restAt(workout, now) {
  const { rest_from: from, rest_to: to } = workout;
  if (from === undefined || to === undefined || workout.end !== undefined) return null;
  const left = to - now;
  return left > 0 ? { left: Math.ceil(left / 1000), share: Math.min(1, left / Math.max(1, to - from)) } : { over: Math.floor((now - to) / 1000) };
}

/** A workout as it is kept once finished: what was not ticked is not part of it. */
export function finished(workout, end) {
  const { rest_from: _, rest_to: __, ...rest } = workout;
  return { ...rest, end: Math.max(end, workout.start), exercises: workout.exercises.map((e) => ({ ...e, sets: doneSets(e) })).filter((e) => e.sets.length) };
}

/** When a forgotten workout most likely ended: at its last tick. */
export const lastTick = (workout) => Math.max(workout.start, ...workout.exercises.flatMap((e) => e.sets.map((s) => s.done ?? 0)));

export function totals(workout) {
  let [sets, volume, reps] = [0, 0, 0];
  for (const e of workout.exercises)
    for (const s of counted(e)) {
      sets++;
      reps += s.reps ?? 0;
      if (e.tracks === 'weight' || e.tracks === 'body') volume += kilos(s) * (s.reps ?? 0);
    }
  return { sets, volume, reps };
}

/** A routine's exercises, from a workout or for one: no ticks. */
export const asPlan = (exercises) => exercises.map(({ note: _, ...e }) => ({ ...e, sets: e.sets.map((s) => kept(s, e.tracks)) }));

/** Whether a workout has other exercises or another number of sets than the routine it came from. */
export function strayed(workout, routine) {
  const shape = (list) => JSON.stringify(list.map((e) => [e.exercise, e.sets.filter(works).length, e.pair ? 1 : 0]));
  return shape(workout.exercises.filter((e) => doneSets(e).length)) !== shape(routine.exercises);
}

// ---- plates ----

export const PLATES = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] };
export const BARS = { kg: 20, lb: 45 };
/** The plates for one side of the bar, the heaviest first, and what they cannot make up. */
export function platesFor(total, bar, unit) {
  let left = (total - bar) / 2;
  const plates = [];
  for (const p of PLATES[unit]) while (left >= p - 1e-9 && plates.length < 12) {
    plates.push(p);
    left = round(left - p, 4);
  }
  return { plates, over: left > 1e-9 ? round(left, 3) : 0, short: total < bar };
}

// ---- words ----

export const clock = (seconds) => {
  const s = Math.max(0, Math.round(seconds));
  const two = (n) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
};
export const lasted = (ms) => {
  const m = Math.max(0, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};
/** Minutes and seconds from what is typed: 130 is 1:30, and 90 is a minute and a half. */
export function secondsOf(text) {
  const digits = String(text).replace(/\D/g, '').slice(-6);
  if (!digits) return undefined;
  const n = Number(digits);
  return Math.min(86_400, Math.floor(n / 10_000) * 3600 + Math.floor((n % 10_000) / 100) * 60 + (n % 100));
}
/** A number as it is typed, with a comma or a point. */
export function numberOf(text, top) {
  const t = String(text).replace(',', '.').trim();
  if (!/^\d*\.?\d*$/.test(t) || !/\d/.test(t)) return undefined;
  return Math.min(top, round(Number(t), 3));
}
const MILE = 1609.344;
export const metresTo = (metres, unit) => round(metres / (unit === 'mi' ? MILE : 1000), 2);
/** A distance as typed, in metres, up to the thousand kilometres a set can hold. */
export const metresFrom = (n, unit) => Math.min(1_000_000, round(n * (unit === 'mi' ? MILE : 1000), 2));

// ---- days ----

export const dayStart = (t) => new Date(t).setHours(0, 0, 0, 0);
export function addDays(t, n) {
  const d = new Date(t);
  d.setDate(d.getDate() + n);
  return d.getTime();
}
/** The first moment of the week a time is in. `first` is 0 for Sunday, 1 for Monday. */
export const weekStart = (t, first = 1) => addDays(dayStart(t), -((new Date(t).getDay() - first + 7) % 7));

// ---- the list of exercises ----

const words = (text) => text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
/** The exercises that have every word typed, by name or another name, the best match and the most done first. */
export function search(list, text, times = new Map()) {
  const asked = words(text);
  const score = (e) => {
    let best = Infinity;
    [e.name, ...(e.also ?? [])].forEach((name, i) => {
      const has = words(name);
      const all = `${name} ${e.equipment ?? ''} ${e.muscle ?? ''}`;
      const wide = i ? has : words(all);
      if (!asked.every((a) => wide.some((w) => w.startsWith(a) || (a.length > 3 && w.replace(/s$/, '') === a.replace(/s$/, ''))))) {
        if (has.join('').includes(asked.join('')) && asked.join('').length > 4) best = Math.min(best, 3); // skull crusher, skullcrusher
        return;
      }
      const exact = has.length === asked.length && asked.every((a) => has.includes(a));
      best = Math.min(best, exact ? 0 : has.length - asked.length + (asked.every((a) => has.some((w) => w.startsWith(a))) ? 1 : 6));
    });
    return best;
  };
  return list
    .map((e) => ({ e, s: asked.length ? score(e) : 0, n: times.get(e.id) ?? 0 }))
    .filter((x) => x.s < Infinity)
    .sort((a, b) => Number(b.n > 0) - Number(a.n > 0) || a.s - b.s || b.n - a.n || Number(b.e.also?.length > 0) - Number(a.e.also?.length > 0) || (a.e.name < b.e.name ? -1 : 1))
    .map((x) => x.e);
}

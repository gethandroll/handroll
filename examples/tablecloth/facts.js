// The multiplication facts, how each stands, and which are asked next. No clock, no page, no chance: a day comes in as a
// number, and what is random comes from a seed.
//
// The cloth goes from 2 to 12, or to 10 where school stops there. Anything times 1 needs no learning, and without that row
// and column every square is larger. 6 × 7 and 7 × 6 are one thing to know, so they are one fact, "6x7", asked either way
// round. It fills both squares.
//
// How a fact is learned. The first time a fact is asked on a day is the one that tells what the child knew: later that day
// the answer may only be fresh in mind. It is "known" that day when that first answer is right and came without a long
// think. Known on 3 different days, it is sewn on, and what is sewn on stays: `days` only ever grows.
//
// When a fact is asked again is a matter of its own. `step` is a place in GAPS: up one each time it is known when due, down
// one for a right answer that took long, back to 0 for a wrong one. So a fact forgotten after it was sewn on is asked the
// next day, as a new one would be.
//
// A right answer whose time is not known says nothing of that: the day does not count, `step` stays, and the fact is asked
// again the next day.

export const LOWEST = 2;
export const HIGHEST = 12;
/** Different days a fact must be known on to be sewn on. */
export const DAYS = 3;
/** Days until a fact is asked again, by its step from 1. At step 0 it is the next day. */
export const GAPS = [1, 2, 4, 8, 16, 32];
/** Seconds an answer may take and still be known by heart, unless a grown-up chose otherwise. */
export const BY_HEART = 6;
/** Tables in the order most children find them, easiest first. */
export const EASIEST = [2, 10, 5, 3, 4, 9, 6, 8, 11, 7, 12];

export const factId = (a, b) => (a <= b ? `${a}x${b}` : `${b}x${a}`);
export const pairOf = (id) => id.split('x').map(Number);

/** Every fact of a cloth that goes to `upto`. */
export function factsOf(upto) {
  const all = [];
  for (let a = LOWEST; a <= upto; a++) for (let b = a; b <= upto; b++) all.push(factId(a, b));
  return all;
}

/** Tables as chosen, and all of them where nothing sensible was. */
export function tablesOf(tables, upto) {
  const chosen = [...new Set(Array.isArray(tables) ? tables : [])].filter((t) => Number.isInteger(t) && t >= LOWEST && t <= upto).sort((x, y) => x - y);
  return chosen.length ? chosen : Array.from({ length: upto - LOWEST + 1 }, (_, i) => LOWEST + i);
}

/** The facts practised: those with a chosen table on either side. */
export const inPlay = (tables, upto) => factsOf(upto).filter((id) => pairOf(id).some((n) => tables.includes(n)));

/** The day a time was, on the clock of where it was written: a whole number of days, so days can be subtracted. NaN when it is no time. */
export function dayOf(at) {
  const m = /^(\d{4})-(\d\d)-(\d\d)T/.exec(at);
  return m && Number.isFinite(Date.parse(at)) ? Date.UTC(+m[1], m[2] - 1, +m[3]) / 864e5 : NaN;
}

/** Whether an answer was right. One with nothing said is a "show me". */
export const isRight = ({ a, b, said }) => said === a * b;
/** Whether it was right and came as something known by heart does. A time that was not written down proves nothing. */
export const isKnown = (answer, byHeart) => isRight(answer) && answer.seconds > 0 && answer.seconds <= byHeart;

/** How a fact nobody has asked stands. */
const NEW = { asked: 0, right: 0, days: 0, step: 0, missed: false, first: null, last: null, due: null, times: [], lately: [] };
export const standing = (states, id) => states.get(id) ?? NEW;
export const isSewn = (state) => state.days >= DAYS;

/**
 * How every fact stands after some rounds, oldest first: `{ day, byHeart, answers }`. For each fact asked: `asked` and
 * `right` count its answers, `days` the days it was known, `last` is the day it was last asked and `due` the day it should
 * be next, `missed` whether it was missed that last day, `times` the seconds of its last right answers and `lately` its last
 * first answers of a day, whether known.
 */
export function learn(rounds) {
  const states = new Map();
  for (const { day, byHeart, answers } of rounds)
    for (const answer of answers) {
      const id = factId(answer.a, answer.b);
      let s = states.get(id);
      if (!s) states.set(id, (s = { ...NEW, times: [], lately: [] }));
      const right = isRight(answer);
      const known = isKnown(answer, byHeart);
      s.asked++;
      if (right) {
        s.right++;
        if (answer.seconds > 0) s.times = [...s.times.slice(-4), answer.seconds];
      }
      if (s.last === null || day > s.last) {
        const due = s.due === null || day >= s.due;
        const timed = !right || answer.seconds > 0;
        if (known) s.days++;
        // Known again before it was due says less than known after the whole wait, so the next wait is no longer.
        if (known) s.step = due || !s.step ? Math.min(s.step + 1, GAPS.length) : s.step;
        else if (timed) s.step = right ? Math.max(0, s.step - 1) : 0;
        s.due = day + (s.step && timed ? GAPS[s.step - 1] : 1);
        if (timed) s.lately = [...s.lately.slice(-4), known];
        s.missed = !right;
        s.last = day;
        s.first ??= day;
      } else if (!right) {
        s.step = 0;
        s.missed = true;
        s.due = s.last + 1;
      }
    }
  return states;
}

/** Numbers from 0 to 1 that a seed gives, always the same ones. */
export function chance(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** How early a fact comes when it is new: by the easiest chosen table it is in, then by the size of the other number. */
function ease(id, tables) {
  const [a, b] = pairOf(id);
  return Math.min(...[[a, b], [b, a]].filter(([t]) => tables.includes(t)).map(([t, other]) => EASIEST.indexOf(t) * 100 + other));
}

/** Questions in a round. */
export const LENGTH = 12;
/** Facts a round is planned with. The last places are never the first asking of a fact, so that each miss can come back. */
const PLANNED = 10;
/**
 * Missed facts a round begins with at most. All five missed again, and one more fact, are twelve questions with each coming
 * back once: that one more is there so that no fact waits for ever while others go on being missed.
 */
export const MISSED = 5;
/** Facts not yet known that a child works on at a time, before new ones come only one to a round. */
const AT_ONCE = 5;

/**
 * Chooses the facts of a round, in the order they are begun: `{ seed, facts, first }`. The first are those missed when they
 * were last asked and due again, the one waiting longest first, up to five. The room that is left is shared by the others
 * that are due, the one longest overdue for its gap first, and new ones: up to five, fewer the more the child is still
 * working on, and none while a missed one is left out. Where that is not enough, the ones not known yet, and then the ones
 * asked longest ago.
 *
 * Every fourth day one new fact goes before the others that are due, whatever waits. A child with much to repeat would else
 * meet no more.
 * `first` is how many facts are begun whatever comes back: the missed ones, and one more.
 */
export function plan(states, { tables, upto, today, seed }) {
  const random = chance(seed);
  const all = inPlay(tables, upto).map((id) => ({ id, s: standing(states, id), r: random() }));
  const met = all.filter(({ s }) => s.asked);
  const fresh = all.filter(({ s }) => !s.asked).sort((x, y) => ease(x.id, tables) - ease(y.id, tables));
  const wait = ({ s }) => (today - s.last) / (s.due - s.last);
  const due = met.filter(({ s }) => s.due <= today).sort((x, y) => wait(y) - wait(x) || x.r - y.r);
  const again = due.filter(({ s }) => s.missed).sort((x, y) => x.s.last - y.s.last || x.r - y.r);
  const missed = again.slice(0, MISSED);
  const shaky = met.filter(({ s }) => !s.step).length;
  const room = PLANNED - missed.length;
  const dose = again.length > MISSED ? [] : fresh.slice(0, Math.min(Math.max(1, AT_ONCE - shaky), Math.floor(room / 2)));

  const chosen = [...missed];
  // Each group in an order of its own chance, but for the one that is sure of its place.
  const take = (list, most = PLANNED) => {
    const more = list.filter((one) => !chosen.includes(one)).slice(0, Math.max(0, most - chosen.length));
    chosen.push(...(chosen.length === missed.length ? [...more.slice(0, 1), ...shuffled(more.slice(1), random)] : shuffled(more, random)));
  };
  if (today % 4 === 0) take(fresh.slice(0, 1));
  const others = due.filter(({ s }) => !s.missed);
  take(others, PLANNED - dose.filter((one) => !chosen.includes(one)).length);
  take(dose);
  take(others);
  take(met.filter(({ s }) => !s.step).sort((x, y) => x.s.last - y.s.last || x.r - y.r));
  // Nothing has been asked yet, or hardly: a first round is all new.
  if (met.length < PLANNED) take(fresh);
  take([...met].sort((x, y) => x.s.last - y.s.last || x.s.step - y.s.step || x.r - y.r));
  take(fresh);

  // With nothing missed it starts on one the child has known, if there is one.
  const easy = missed.length ? -1 : chosen.findIndex(({ s }) => s.step > 0);
  if (easy > 0) chosen.unshift(...chosen.splice(easy, 1));
  return { seed, facts: chosen.map(({ id }) => id), first: missed.length && missed.length + 1 };
}

/** Times a fact is asked in one round at most. */
const OFTEN = 4;

/**
 * The next question of a round, as `[a, b]`, or null when it is over. It follows from the plan and the answers so far, so
 * a round opened again goes on where it was.
 *
 * A fact missed the first time it is asked comes back after two others, and once more after three others when it is right
 * then. One that was right after a long think comes back once. The round does not get longer for it: a planned fact waits for
 * another round instead. One is only begun while there is room for everything that must come back once.
 */
export function next({ seed, facts, first }, answers, byHeart) {
  const n = answers.length;
  if (n >= LENGTH) return null;
  const seen = new Map(); // by fact: how often asked, when last, how often it is still to come back, and from when
  answers.forEach((answer, i) => {
    const id = factId(answer.a, answer.b);
    const one = seen.get(id) ?? { id, times: 0, left: 0, from: 0 };
    const was = one.left;
    if (!isRight(answer)) one.left = 2;
    else if (isKnown(answer, byHeart)) one.left = Math.max(0, one.left - 1);
    else one.left = one.times ? Math.max(0, one.left - 1) : 1;
    one.times++;
    one.at = i;
    one.from = i + (one.left === 1 && was === 2 ? 4 : 3);
    one.owed = one.left > 0 && one.times === 1; // it has not come back at all yet
    seen.set(id, one);
  });
  const last = n ? factId(answers[n - 1].a, answers[n - 1].b) : null;
  const back = [...seen.values()].filter((one) => one.left && one.times < OFTEN && one.id !== last).sort((x, y) => y.owed - x.owed || x.from - y.from);
  const owed = [...seen.values()].filter((one) => one.owed).length;
  const at = facts.findIndex((id) => !seen.has(id));
  // After this question there is a place for it and for each that is owed one, with another question between.
  const begin = at >= 0 && LENGTH - n - 1 >= Math.max(2, owed + 1) ? facts[at] : undefined;
  const ready = back.find((one) => one.from <= n);

  const id =
    // The last places are for those that have not come back at all.
    (owed >= LENGTH - n ? back.find((one) => one.owed)?.id : undefined) ??
    (ready?.owed ? ready.id : undefined) ??
    (at < first ? begin : undefined) ??
    ready?.id ??
    begin ??
    back[0]?.id ??
    // All that was planned is known: the one asked longest ago.
    [...seen.values()].filter((one) => one.id !== last).sort((x, y) => x.at - y.at)[0].id;
  const [a, b] = pairOf(id);
  return chance(seed + n * 7919)() < 0.5 ? [a, b] : [b, a];
}

/**
 * A way to see a fact: rows of dots, and the easier facts it is made of. `rows` are the numbers of rows, one or two groups
 * of them, each of `across` dots; `hollow` rows after them are there to be taken away. `turned` says that the rows are the
 * second number of the question. `how` names the way, and `parts` are the products it goes by, in order.
 */
export function seen(a, b) {
  // The number that splits most easily makes the rows.
  const [rows, across] = [10, 2, 5, 11, 9, 3, 4, 6, 12, 8, 7].map((n) => (n === a ? [a, b] : n === b ? [b, a] : null)).find(Boolean);
  const made = (how, groups, hollow, parts) => ({ how, rows: groups, across, hollow, parts, turned: rows !== a, makes: a * b });
  if (rows === 10) return made('tens', [10], 0, [across]);
  if (rows === 5) return made('half', [5], 5, [10 * across]);
  if (rows === 9) return made('less', [9], 1, [10 * across, across]);
  if (rows === 2 || rows === 4 || rows === 8) return made('double', [rows / 2, rows / 2], 0, [(rows / 2) * across]);
  const base = rows === 3 ? 2 : rows > 10 ? 10 : 5;
  return made('more', [base, rows - base], 0, [base * across, (rows - base) * across]);
}

// When each card comes back. A card's dates are not kept anywhere: they are worked out from the answers given to it, in
// order, so two devices that hold the same answers show the same dates, and an answer taken back leaves no trace.
//
// The intervals are FSRS-6 by ts-fsrs, with the settings Anki starts with: 90% remembered, learning steps of 1 and 10
// minutes, 10 minutes after a miss. A study day begins at 4 in the morning, so a late evening is still today.
import { fsrs, StrategyMode } from './fsrs.js';

export const AGAIN = 1;
export const HARD = 2;
export const GOOD = 3;
export const EASY = 4;
export const [NEW, LEARNING, REVIEW, RELEARNING] = [0, 1, 2, 3];

const DAY = 86_400_000;
const MINUTE = 60_000;
/** A card due within this time is asked at once when nothing else is left. */
export const AHEAD = 20 * MINUTE;

// ---- days: whole numbers, counted from 1970 ----

/** The study day a moment is in, on this device's clock. */
export function dayOf(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY - (d.getHours() < 4 ? 1 : 0);
}
export const isoOf = (day) => new Date(day * DAY).toISOString().slice(0, 10);
/** A written day as a number, NaN for one that is none. Some browsers read 30 February as 2 March. */
export function dayFrom(iso) {
  const day = Math.round(Date.parse(`${iso}T00:00Z`) / DAY);
  return Number.isFinite(day) && isoOf(day) === iso ? day : Number.NaN;
}
/** When the next study day begins. */
export function morningAfter(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (d.getHours() < 4 ? 0 : 1), 4).getTime();
}

// ---- one card ----

const STEPS = { [NEW]: [1, 10], [LEARNING]: [1, 10], [REVIEW]: [10], [RELEARNING]: [10] };
const scheduler = fsrs({ enable_fuzz: false });
/** Minutes until a card still being learned is asked again. Hard on the first step is halfway to the second. */
scheduler.useStrategy(StrategyMode.LEARNING_STEPS, (_, state, at) => {
  const steps = STEPS[state];
  if (state === REVIEW) return { [AGAIN]: { scheduled_minutes: steps[0], next_step: 0 } };
  const step = Math.min(at, steps.length - 1);
  const hard = step > 0 ? steps[step] : steps.length > 1 ? Math.round((steps[0] + steps[1]) / 2) : steps[0] * 1.5;
  return {
    [AGAIN]: { scheduled_minutes: steps[0], next_step: 0 },
    [HARD]: { scheduled_minutes: hard, next_step: step },
    ...(step + 1 < steps.length && { [GOOD]: { scheduled_minutes: steps[step + 1], next_step: step + 1 } }),
  };
});

/** A card nobody has answered yet. `start` is what an imported card already had behind it. */
export function begin(start) {
  const card = { count: 0, phase: NEW, step: 0, s: 0, d: 0, last: null, due: null, at: null, first: null, reviewed: null, late: null, lapses: 0, misses: 0 };
  const [due, last] = [dayFrom(start?.due), dayFrom(start?.last)];
  // Dates that are none, such as 30 February, or a memory of no days: it is asked as a new card.
  if (!Number.isFinite(due) || !(start.stability > 0)) return card;
  const d = Math.min(10, Math.max(1, start.difficulty || 5));
  return { ...card, phase: REVIEW, s: start.stability, d, last: Number.isFinite(last) ? Math.min(last, due) : due, due, lapses: start.lapses ?? 0 };
}

/** The card after one answer, given at `at` on the study day `day`. */
export function next(card, grade, at, day) {
  const noon = (d) => new Date(d * DAY + DAY / 2);
  const step = (g) =>
    scheduler.next(
      {
        due: noon(day),
        stability: card.s,
        difficulty: card.d,
        elapsed_days: 0,
        scheduled_days: 0,
        learning_steps: card.step,
        reps: card.count,
        lapses: card.lapses,
        state: card.phase,
        last_review: card.last === null ? undefined : noon(Math.min(card.last, day)),
      },
      noon(day),
      g,
    ).card;
  const c = step(grade);
  let days = c.scheduled_days;
  // Easy is always at least a day more than Good, also for a card just learned.
  if (grade === EASY && card.phase !== REVIEW) days = Math.max(days, step(GOOD).scheduled_days + 1);
  return {
    count: card.count + 1,
    phase: c.state,
    step: c.learning_steps,
    s: c.stability,
    d: c.difficulty,
    last: day,
    due: days > 0 ? day + days : null,
    at: days > 0 ? null : at + (c.due.getTime() - noon(day).getTime()),
    first: card.phase === NEW ? day : card.first,
    reviewed: card.phase === REVIEW ? day : card.reviewed,
    late: card.phase === REVIEW && card.due < day ? day : card.late,
    lapses: c.lapses,
    misses: card.misses + (grade === AGAIN ? 1 : 0),
  };
}

const dueAt = (card, at, day) => (card.phase === NEW ? true : card.at !== null ? card.at <= at : card.due <= day);

/**
 * A card from everything answered on it. Each answer says how many came before it on the device that took it (`n`), so
 * the same showing answered on two devices is one answer, the earlier; unless the card was due again by then.
 */
export function fold(start, answers) {
  let card = begin(start);
  for (const a of [...answers].sort((x, y) => x.at - y.at || x.n - y.n)) {
    if (a.n < card.count && !(card.lastAt !== a.at && dueAt(card, a.at, a.day))) continue;
    card = { ...next(card, a.grade, a.at, a.day), lastAt: a.at };
  }
  return card;
}

/** How long until the card is asked again after each grade, as it is written on the buttons. */
export function waits(card, at, day) {
  return [AGAIN, HARD, GOOD, EASY].map((g) => {
    const after = next(card, g, at, day);
    return waitWords(after.at === null ? (after.due - day) * DAY : after.at - at);
  });
}
const short = (n) => String(n < 10 ? Math.round(n * 10) / 10 : Math.round(n));
export function waitWords(ms) {
  const days = ms / DAY;
  if (days < 1) return `${Math.max(1, Math.round(ms / MINUTE))} min`;
  if (days < 30) return days < 2 ? '1 day' : `${Math.round(days)} days`;
  if (days < 365) return `${short(days / 30.4)} mo`;
  return `${short(days / 365)} yr`;
}

// ---- all of them: what is asked today ----

/** Adds to the list a map holds under a key. */
const into = (map, key, item) => (map.has(key) ? map.get(key).push(item) : map.set(key, [item]));

const PACES = [50, 75, 100, 150, 200, 300, 500, 1000];
/** The most the app asks for by itself, however near the day a deck is needed: past it, it says that the time is too short. */
const MOST = { waiting: 200, fresh: 100 };
/** A short break leaves a few cards over, and those are simply asked. More than this were left over: it was a long one. */
const LEFT_OVER = 20;

/** The same order for a day, whichever device asks, and another the next day. */
function shuffled(id, day) {
  let h = 2166136261 ^ day;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h ^ (h >>> 15)) >>> 0;
}

/** The new cards decks needed by a day bring meanwhile: how many a day, and how many in all. */
function newcomers(cards, day, decks) {
  const unseen = new Map();
  const today = new Map();
  for (const { deck, card } of cards) {
    if (!dated(decks.get(deck), day)) continue;
    if (card.phase === NEW) unseen.set(deck, (unseen.get(deck) ?? 0) + 1);
    else if (card.first === day) today.set(deck, (today.get(deck) ?? 0) + 1);
  }
  return [...unseen].map(([deck, all]) => ({ all, aDay: newADay(decks.get(deck), all, today.get(deck) ?? 0, day) }));
}

/**
 * The day a backlog is gone at `pace` cards a day, or null when that is over `limit` days away. What comes due meanwhile
 * counts, and what comes back, also of the cards that are new until then.
 */
export function clearedOn(cards, day, pace, { doneToday = 0, limit = 730, decks = new Map() } = {}) {
  const coming = new Map();
  let waiting = [];
  for (const { card } of cards) {
    if (card.due === null) continue;
    if (card.due <= day) waiting.push(card);
    else if (card.due <= day + limit) into(coming, card.due, card);
  }
  waiting.sort((a, b) => (day - a.last) / a.s - (day - b.last) / b.s);
  for (const { all, aDay } of newcomers(cards, day, decks))
    for (let d = day, left = all; left > 0 && aDay > 0 && d <= day + limit; d++, left -= aDay) {
      const learned = next(next(begin(), GOOD, 0, d), GOOD, 0, d);
      for (let i = 0; i < Math.min(left, aDay); i++) into(coming, learned.due, learned);
    }
  for (let d = day; d <= day + limit; d++) {
    if (d > day) waiting.push(...(coming.get(d) ?? []));
    const today = waiting.splice(0, Math.max(0, pace - (d === day ? doneToday : 0)));
    if (!waiting.length) return d;
    for (const card of today) {
      const after = next(card, GOOD, 0, d);
      if (after.due <= day + limit) into(coming, after.due, after);
    }
  }
  return null;
}

/** Whether a deck is needed by a day still to come. */
const dated = (deck, day) => !!deck?.by && dayFrom(deck.by) > day;

/**
 * New cards a day for a deck: its own number, or for one needed by a day, enough to have seen all of them two days
 * before it. Never under ten: what is seen sooner is repeated more often by then.
 */
export function newADay(deck, unseen, today, day) {
  if (!dated(deck, day)) return deck?.new_a_day ?? 20;
  return Math.min(MOST.fresh, Math.max(10, Math.ceil((unseen + today) / Math.max(1, dayFrom(deck.by) - day - 2))));
}

/**
 * Puts cards in the order of a day after a break: the ones most likely still known first, as each is saved with one answer.
 * Among equals it is the deck needed soonest, so that the days gone through ahead are the days that come.
 */
function byMemory(due, day, byOf) {
  const keys = new Map(due.map((e) => [e, [(day - e.card.last) / e.card.s, byOf(e.deck)]]));
  return due.sort((a, b) => {
    const [x, y] = [keys.get(a), keys.get(b)];
    return x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0);
  });
}

/** Those of `due` a day of catching up asks: `quota` of the decks needed by a day, the nearest day first, then the ones most likely still known. */
function chosen(due, day, room, quota, byOf) {
  byMemory(due, day, byOf);
  const first = due.filter((e) => byOf(e.deck) < Infinity).sort((a, b) => byOf(a.deck) - byOf(b.deck));
  const picked = new Set(first.slice(0, Math.max(0, Math.min(room, quota))));
  for (const e of due) {
    if (picked.size >= room) break;
    picked.add(e);
  }
  return picked;
}

/**
 * The decks with cards still waiting when their day comes, at `pace` cards a day, `share` of them for decks needed by a
 * day. It goes through the days as `plan` will ask them, each card answered Good, up to the day nothing is left over.
 */
function tooLate(cards, day, pace, share, { decks, byOf, over, reviewed, urgentDone }) {
  const coming = new Map();
  const unseen = new Map();
  const begun = new Map();
  let waiting = [];
  let last = day;
  const learned = (card, d) => {
    let after = card;
    do after = next(after, GOOD, 0, d);
    while (after.at !== null);
    return after;
  };
  const later = (deck, card) => into(coming, card.due, { deck, card });
  const late = new Set(cards.filter((e) => e.card.due !== null && e.card.due < day).map((e) => e.deck));
  for (const { deck, card } of cards) {
    if (byOf(deck) < Infinity) last = Math.max(last, byOf(deck));
    if (card.first === day) begun.set(deck, (begun.get(deck) ?? 0) + 1);
    if (card.phase === NEW) unseen.set(deck, (unseen.get(deck) ?? 0) + 1);
    else if (card.at !== null) later(deck, learned(card, day));
    else if (card.due <= day) waiting.push({ deck, card });
    else later(deck, card);
  }
  const missed = new Set();
  for (let d = day; d < last; d++) {
    const now = d === day;
    if (!now) waiting.push(...(coming.get(d) ?? []));
    for (const [deck, left] of unseen) {
      if (!left || (late.has(deck) && byOf(deck) === Infinity)) continue;
      const before = now ? (begun.get(deck) ?? 0) : 0;
      const n = Math.min(left, Math.max(0, newADay(decks.get(deck), left, before, d) - before));
      const card = n && learned(begin(), d);
      for (let i = 0; i < n; i++) later(deck, card);
      unseen.set(deck, left - n);
    }
    const [done, dated] = now ? [reviewed, urgentDone] : [0, 0];
    const left = now ? over : waiting.filter((e) => e.card.due < d).length;
    // All of it is asked, and from then on nothing is left over from the day before.
    if (left <= LEFT_OVER || waiting.length + done <= Math.max(pace, PACES[0])) break;
    const asked = chosen(waiting, d, Math.max(0, pace - done), share - dated, byOf);
    waiting = waiting.filter((e) => !asked.has(e));
    for (const e of asked) {
      const after = next(e.card, GOOD, 0, d);
      if (after.due < last) later(e.deck, after);
    }
    for (const e of waiting) if (byOf(e.deck) === d + 1) missed.add(e.deck);
  }
  return [...missed];
}

/**
 * What there is to do now. `cards` are `{id, deck, card}` in the order they were made. `pace` is the person's own number
 * of cards a day while catching up, and `all` asks for everything today. `quick` leaves out what is only told and changes
 * nothing asked. `eager` is a deck whose new cards are asked although others wait. `kin` on an entry names the note it
 * shares with other cards. `kept` is what the day began with, as an earlier plan of it gave it in `paced`: the pace, and
 * how many cards of each deck. So a day asks what it said in the morning, in whatever order its cards are answered.
 */
export function plan(cards, { day, decks = new Map(), pace = null, all = false, quick = false, eager = null, kept = null }) {
  const learning = [];
  const due = [];
  const fresh = new Map();
  const begun = new Map();
  const met = new Set(); // notes with a card first seen today: another card of it would give the answer away
  const late = new Set(); // decks with cards left over this morning
  const byOf = (deck) => (dated(decks.get(deck), day) ? dayFrom(decks.get(deck).by) : Infinity);
  const did = new Map(); // the due cards answered today, by deck
  let reviewed = 0;
  let urgentDone = 0;
  let over = 0; // cards left over from earlier days, those answered today too: the plan of a day is the same all day
  for (const entry of cards) {
    const { card, deck } = entry;
    if (card.first === day) {
      begun.set(deck, (begun.get(deck) ?? 0) + 1);
      if (entry.kin) met.add(entry.kin);
    }
    if (card.reviewed === day) {
      reviewed++;
      did.set(deck, (did.get(deck) ?? 0) + 1);
      if (byOf(deck) < Infinity) urgentDone++;
    }
    if (card.late === day) {
      over++;
      late.add(deck);
    }
    if (card.phase === NEW) into(fresh, deck, entry);
    else if (card.at !== null) learning.push(entry);
    else if (card.due <= day) {
      due.push(entry);
      if (card.due < day) {
        over++;
        late.add(deck);
      }
    }
  }
  learning.sort((a, b) => a.card.at - b.card.at);

  let behind = null;
  let paced = null;
  let review = due;
  if (over > LEFT_OVER && due.length + reviewed > PACES[0]) {
    const short = (p, share) => tooLate(cards, day, p, share, { decks, byOf, over, reviewed, urgentDone });
    paced = kept;
    if (!paced) {
      // The slowest pace that is through within two weeks, and through each deck needed by a day before that day.
      const usual = pace ?? PACES.find((p) => clearedOn(cards, day, p, { doneToday: reviewed, limit: 14, decks }) !== null) ?? PACES.at(-1);
      const own = pace ?? (usual >= MOST.waiting || !short(usual, usual).length ? usual : (PACES.find((p) => p > usual && p <= MOST.waiting && !short(p, p).length) ?? MOST.waiting));
      // Those decks are given the least of the pace that brings them through, and the other decks go on beside them.
      let [low, high] = [0, short(own, 0).length ? own : 0];
      while (low < high) {
        const middle = (low + high) >> 1;
        if (short(own, middle).length) low = middle + 1;
        else high = middle;
      }
      const parts = Object.fromEntries(did);
      for (const { deck } of chosen(due, day, Math.max(0, own - reviewed), low - urgentDone, byOf)) parts[deck] = (parts[deck] ?? 0) + 1;
      paced = { pace: own, share: low, parts };
    }
    if (due.length + reviewed > paced.pace)
      behind = {
        waiting: due.length,
        pace: paced.pace,
        share: paced.share,
        until: all ? day : quick ? null : clearedOn(cards, day, paced.pace, { doneToday: reviewed, decks }),
        short: quick || all ? [] : short(paced.pace, paced.share),
      };
  }
  if (behind) {
    byMemory(due, day, byOf);
    const left = new Map(Object.entries(paced.parts).map(([deck, n]) => [deck, n - (did.get(deck) ?? 0)]));
    if (!all) review = due.filter((e) => left.get(e.deck) > 0 && left.set(e.deck, left.get(e.deck) - 1));
  } else due.sort((a, b) => a.card.due - b.card.due || shuffled(a.id, day) - shuffled(b.id, day));

  const unseen = [];
  let held = 0;
  for (const [deck, list] of fresh) {
    const by = dated(decks.get(deck), day);
    // While catching up, a deck with cards left over begins no new ones, unless it is needed by a day: then there is no later.
    if (behind && !all && late.has(deck) && !by && deck !== eager) {
      held += list.length;
      continue;
    }
    const today = begun.get(deck) ?? 0;
    let room = newADay(decks.get(deck), list.length, today, day) - today;
    const kept = [];
    for (const entry of list) {
      if (room <= 0) break;
      if (entry.kin && met.has(entry.kin)) {
        kept.push(entry);
        continue;
      }
      if (entry.kin) met.add(entry.kin);
      unseen.push(entry);
      room--;
    }
    if (by) unseen.push(...kept.slice(0, Math.max(0, room)));
  }
  // New cards that cannot all be seen before the day their deck is needed by.
  const crowded = [...fresh].filter(([deck, list]) => dated(decks.get(deck), day) && list.length + (begun.get(deck) ?? 0) > MOST.fresh * (byOf(deck) - day)).map(([deck]) => deck);
  return { learning, review, fresh: unseen, behind, paced, crowded, held, waiting: due.length, total: learning.length + review.length + unseen.length };
}

/** The card to ask now: one being learned whose time has come, then the rest with the new ones spread among them. */
export function pick({ learning, review, fresh }, at, turn = 0) {
  if (learning[0]?.card.at <= at) return learning[0];
  if (fresh.length && review.length) return turn % Math.max(2, Math.ceil((review.length + fresh.length) / fresh.length)) === 1 ? fresh[0] : review[0];
  return review[0] ?? fresh[0] ?? (learning[0]?.card.at <= at + AHEAD ? learning[0] : null);
}

/**
 * How many cards each of the next `days` days will ask, tomorrow first: the plans of those days themselves, each made as
 * if every card asked before it, those left of `today` too, was answered Good.
 */
export function forecast(cards, { day, days = 7, decks, pace = null, today }) {
  const copies = new Map(cards.map((entry) => [entry, { ...entry }]));
  const answered = ({ learning, review, fresh }, on, own = (e) => e) => {
    for (const entry of [...learning, ...review, ...fresh].map(own)) {
      do entry.card = next(entry.card, GOOD, 0, on);
      while (entry.card.at !== null);
    }
  };
  answered(today, day, (e) => copies.get(e));
  const then = [...copies.values()];
  return Array.from({ length: days }, (_, i) => {
    const plans = plan(then, { day: day + 1 + i, decks, pace, quick: true });
    answered(plans, day + 1 + i);
    return plans.total;
  });
}

/** Cards to repeat on each of the next `days` days, tomorrow first. A backlog is in it at its pace, as it will be asked. */
export function ahead(cards, day, days = 7, { behind = null, review = [], waiting = 0 } = {}) {
  const counts = Array(days).fill(0);
  for (const { card } of cards) if (card.due > day && card.due <= day + days) counts[card.due - day - 1]++;
  if (!behind) return counts;
  let left = waiting - review.length;
  return counts.map((n) => {
    const asked = Math.min(left + n, Math.max(behind.pace, left > 0 ? 0 : n));
    left += n - asked;
    return asked;
  });
}

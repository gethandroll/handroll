// What the trip's bookings mean at a moment: what is next, what each day holds, and what cannot be right. Nothing here
// touches the page, the records or the phone's clock.
import { sameThing } from './same.js';
import { DAY, MINUTE, addDays, dateOf, dayNumber, daysBetween, instantOf, knows, localAt, offsetAt, span, timed } from './time.js';

const HOUR = 60 * MINUTE;
export const TYPES = ['flight', 'train', 'stay', 'car', 'ticket', 'other'];
/** What each kind of booking is called, and what its two times are. */
export const WORDS = {
  flight: { name: 'Flight', start: 'Leaves', end: 'Lands', done: 'Landed' },
  train: { name: 'Train, bus or ferry', start: 'Leaves', end: 'Arrives', done: 'Arrived' },
  stay: { name: 'Stay', start: 'Check in from', end: 'Check out by', done: 'Checked in', back: 'Checked out' },
  car: { name: 'Car', start: 'Pick up', end: 'Bring back by', done: 'Picked up', back: 'Brought back' },
  ticket: { name: 'Ticket', start: 'Starts', end: 'Until', done: 'Done' },
  other: { name: 'Outing', start: 'Starts', end: 'Until', done: 'Done' },
};
export const moves = (type) => type === 'flight' || type === 'train';
const lasts = (type) => type === 'stay' || type === 'car';

/** A booking's two instants. `from` is null when this phone cannot tell it; `to` is null too when no end is known. */
export function spanOf({ start, start_zone, end, end_zone }) {
  const from = instantOf(start, start_zone);
  const to = end ? instantOf(end, end_zone ?? start_zone, from ?? undefined) : null;
  return { from, to };
}

/**
 * The place of a booking's start or its end: `{name, address}`, either of them missing where nobody wrote it. A car goes back to
 * where it came from unless another place is named, and then the first one's address is not the second one's.
 */
export function placeAtEnd(d, what) {
  const start = { name: moves(d.type) || d.type === 'car' ? d.from : undefined, address: d.address };
  if (what === 'start' || !(moves(d.type) || d.type === 'car')) return start;
  if (d.type === 'car' && !d.to) return { name: d.to_address ? undefined : d.from, address: d.to_address ?? d.address };
  return { name: d.to, address: d.to_address };
}

/** How long it takes, in milliseconds, or null when that cannot be told. */
export function lengthOf(data) {
  if (!data.end || !timed(data.start) || !timed(data.end)) return null;
  const { from, to } = spanOf(data);
  return from === null || to === null || to < from ? null : to - from;
}

/** The days between the date it leaves and the date it lands, each in its own place: 1 is "+1". */
export const shiftOf = ({ start, end }) => (end ? daysBetween(dateOf(start), dateOf(end)) : 0);

/** The first and last instant of a day in a place. */
const dayIn = (date, zone) => [instantOf(date, zone), instantOf(addDays(date, 1), zone)];

const together = (a, b) => !a.travellers?.length || !b.travellers?.length || a.travellers.some((id) => b.travellers.includes(id));

// What is next goes by the clock alone. Bookings do not tell where somebody is, so nothing here works that out or says it:
//
// - "Next" is the next thing with an appointed time that is not done: a ride, a table, a tour, a car, a check-out. A hotel is
//   never next, as that its check-in opens is no appointment. The place for the night is chosen by the date, in `nightOf`.
// - What has a day and no time comes after what has a time on that day. A check-out with no time is no appointment.
// - What has begun is "Now" until it ends or is marked done. A ride that has left leads until it lands.

/** When a flight or train ends. Where nobody wrote that, some hours after it leaves; with no time at all, with its day. */
function arrives(d) {
  const { from, to } = spanOf(d);
  if (!timed(d.start)) return Math.max(to ?? 0, dayIn(dateOf(d.start), d.start_zone)[1]);
  return timed(d.end ?? '') && to >= from ? to : Math.max(to ?? 0, from + 3 * HOUR);
}

/**
 * Whether its mark can be set: "Checked in" at any time, "Landed" while it is on the way, what is given back from the
 * evening before, and the rest from some hours before its time, or on its day.
 */
export function canTick({ data: d }, what, now) {
  const field = what === 'end' ? 'back' : 'done';
  if (!WORDS[d.type][field] || d[field]) return false;
  const { from, to } = spanOf(d);
  if (what === 'end') return to !== null && now >= to - 12 * HOUR;
  if (d.type === 'stay') return true;
  if (from === null) return false;
  if (moves(d.type)) return now >= from && now < arrives(d);
  return now >= from - (timed(d.start) ? 6 * HOUR : 0);
}

/**
 * Every appointment that is not marked done, in order: `{booking, what, local, zone, any, at, until, order}`. It is over at
 * `until`; a car that is late is still to be fetched or brought back for some hours. `any` is one with a day and no time.
 */
function momentsOf(bookings) {
  const out = [];
  for (const booking of bookings) {
    const { data: d } = booking;
    const { from, to } = spanOf(d);
    if (d.cancelled || from === null) continue;
    const add = (what, local, zone, at, until) => {
      const [first, end] = timed(local) ? [at, until] : dayIn(dateOf(local), zone);
      out.push({ booking, what, local, zone, any: !timed(local), at: first, until: end, order: timed(local) ? at : end - 1 });
    };
    const sane = to !== null && to >= from;
    if (d.type !== 'stay' && !d.done) {
      const ends = sane && timed(d.end) ? Math.max(to, from + 30 * MINUTE) : from + 90 * MINUTE;
      add('start', d.start, d.start_zone, from, moves(d.type) ? arrives(d) : d.type === 'car' ? from + 4 * HOUR : ends);
    }
    if (!sane || !lasts(d.type) || d.back || (d.type === 'stay' && !timed(d.end))) continue;
    add('end', d.end, d.end_zone ?? d.start_zone, to, d.type === 'car' ? to + 4 * HOUR : to);
  }
  // At one moment, what ends comes before what begins, and a written time before a day.
  return out.sort((a, b) => a.order - b.order || (b.what === 'end') - (a.what === 'end') || a.any - b.any || (a.booking.id < b.booking.id ? -1 : 1));
}

/** The same thing entered twice: said on the poster once. */
const twin = (a, b) => a.what === b.what && sameThing(a.booking.data, b.booking.data);

/** The zone the plan is in at `now`: that of the last thing that began or ended. */
export function zoneAt(bookings, now, home) {
  let best = null;
  for (const { data: d } of bookings) {
    const { from, to } = spanOf(d);
    if (d.cancelled || from === null) continue;
    const ends = moves(d.type) ? arrives(d) : to;
    for (const [at, zone] of [[d.type === 'stay' ? null : from, d.start_zone], [ends, d.end_zone ?? d.start_zone]])
      if (at !== null && at <= now && knows(zone) && !(best?.at > at)) best = { at, zone };
  }
  return best?.zone ?? (knows(home) ? home : (bookings.map((b) => b.data.start_zone).find(knows) ?? 'UTC'));
}

/** Until this hour of the morning last night goes on: who lands after midnight is still on the way to its bed. */
const NIGHT = 6 * HOUR;
/**
 * The night at `now`, by the date alone: `beds` are the places booked for it, `{booking, date}`, in the order they open. It is
 * tonight's by the date where the place is. One that is tonight's only by the date where they are, as its own day has not begun,
 * has the `date` of that night. `none` is whether to say that no stay is booked: neither date has one.
 */
export function nightOf(bookings, trip, now) {
  const zone = zoneAt(bookings, now, trip?.home_zone);
  const datesIn = (where) => (knows(where) ? [now - NIGHT, now].map((at) => dateOf(localAt(at, where))) : []);
  const theirs = datesIn(zone);
  const real = bookings.filter((b) => !b.data.cancelled);
  const beds = [];
  let booked = false;
  for (const booking of real) {
    const { data: d } = booking;
    if (d.type !== 'stay') continue;
    const first = dateOf(d.start);
    const last = d.end && dateOf(d.end) >= first ? dateOf(d.end) : addDays(first, 1);
    const covers = (dates) => dates.some((date) => first <= date && date < last);
    const there = datesIn(d.start_zone);
    const tonight = covers(there);
    if (!tonight && !covers(theirs)) continue;
    booked = true;
    // Its night may be over where it is, or this phone cannot tell its time.
    if (spanOf(d).from !== null && (tonight || there[1] < first)) beds.push({ booking, date: tonight ? null : first });
  }
  beds.sort((a, b) => spanOf(a.booking.data).from - spanOf(b.booking.data).from || (a.booking.id < b.booking.id ? -1 : 1));
  return {
    beds: beds.filter((b, n) => !beds.slice(0, n).some((one) => sameThing(one.booking.data, b.booking.data))),
    none: !booked && real.length > 0 && !!trip && trip.start <= theirs[1] && theirs[1] < trip.end,
  };
}

/**
 * What to show on top at `now`:
 * - `on`: `top` has begun, and is not over or marked done.
 * - `next`: `top` is the next appointment.
 * - `free`: there is none. `over`: the trip is. `empty`: there is no booking.
 * `later` are the ones after it, and `unknown` the bookings whose time this phone cannot tell.
 */
export function nextOf(bookings, trip, now) {
  const real = bookings.filter((b) => !b.data.cancelled);
  const unknown = real.filter((b) => spanOf(b.data).from === null);
  const zone = zoneAt(bookings, now, trip?.home_zone);
  const ahead = momentsOf(bookings).filter((m) => m.until > now);
  const begun = ahead.filter((m) => !m.any && m.at <= now);
  const on = begun.find((m) => moves(m.booking.data.type)) ?? begun.at(-1);
  const top = on ?? ahead[0] ?? null;
  const over = trip && isOver(trip, zone, now);
  const phase = on ? 'on' : top ? 'next' : over ? 'over' : real.length ? 'free' : 'empty';
  return { phase, top, zone, unknown, later: ahead.filter((m) => m !== top && !twin(m, top)).slice(0, 4) };
}

/** Whether the trip's last day is behind them, where they are. */
function isOver(trip, zone, now) {
  const last = trip.end < trip.start ? trip.start : trip.end;
  const end = instantOf(addDays(last, 1), zone);
  return end !== null && now >= end;
}

/**
 * The plan, a day at a time: `{date, rows, notes, free}`. A row is a thing to do that day, in the order they come; a note is
 * what the day also holds, such as the place booked for its night. The days of the trip are all there, others only with something in
 * them. A flight is on the day it leaves.
 */
export function daysOf(bookings, trip) {
  const days = new Map();
  const day = (date) => {
    if (!days.has(date)) days.set(date, { date, rows: [], notes: [], free: false });
    return days.get(date);
  };
  if (trip) for (let n = 0, long = Math.min(400, daysBetween(trip.start, trip.end)); n <= long; n++) day(addDays(trip.start, n));
  for (const booking of bookings) {
    const d = booking.data;
    const { from, to } = spanOf(d);
    const row = (what, local, at) => {
      const any = !timed(local);
      // What only ends on a day is first on it, and what else has no time is last.
      const when = any && what === 'start' ? Infinity : (at ?? Date.parse(`${dateOf(local)}T23:59Z`));
      day(dateOf(local)).rows.push({ booking, what, local, any, at: when });
    };
    row('start', d.start, from);
    if (!d.end || (from !== null && to !== null && to < from) || d.cancelled) continue;
    const nights = daysBetween(dateOf(d.start), dateOf(d.end));
    if (lasts(d.type)) row('end', d.end, to);
    if (d.type === 'stay') for (let n = 0; n < Math.min(nights, 120); n++) day(addDays(dateOf(d.start), n)).notes.push({ what: 'night', booking });
    if (moves(d.type) && nights !== 0) day(dateOf(d.end)).notes.push({ what: 'lands', booking });
  }
  const list = [...days.values()].filter(({ date }) => !Number.isNaN(dayNumber(date))).sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const one of list) {
    one.rows.sort((a, b) => (a.at === b.at ? 0 : a.at - b.at) || (a.booking.id < b.booking.id ? -1 : 1));
    one.free = !one.rows.some((r) => !r.booking.data.cancelled) && !one.notes.some((n) => n.what === 'lands');
  }
  // A date no calendar has is shown first, where it is seen and can be put right.
  const odd = bookings.filter((b) => Number.isNaN(dayNumber(dateOf(b.data.start))));
  return { days: list, odd };
}

/** Whether a check-in time goes with the departure: not after it, and not half a day before. */
export function fitsCheckin(d) {
  if (!d.checkin || !timed(d.checkin) || !timed(d.start)) return true;
  const [checkin, from] = [instantOf(d.checkin, d.start_zone), instantOf(d.start, d.start_zone)];
  return checkin === null || from === null || (checkin <= from && from - checkin <= 5 * HOUR);
}
const alike = (text) => (text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** What is still to be looked at: not what somebody has answered already, should it be written again. */
export const toCheck = (d) => (d.check && !alike(d.checked).includes(alike(d.check)) ? d.check : null);

/** What does not add up, by the booking's id, in words. It is pointed out, never refused. */
export function checksOf(bookings, trip) {
  const found = new Map();
  const say = (booking, text) => found.set(booking.id, [...(found.get(booking.id) ?? []), text]);
  const real = bookings.filter((b) => !b.data.cancelled).map((booking) => ({ booking, d: booking.data, ...spanOf(booking.data) }));
  for (const { booking, d, from, to } of real) {
    if (Number.isNaN(dayNumber(dateOf(d.start))) || (d.end && Number.isNaN(dayNumber(dateOf(d.end))))) {
      say(booking, 'No calendar has this date.');
      continue;
    }
    for (const zone of new Set([d.start_zone, d.end_zone ?? d.start_zone])) if (!knows(zone)) say(booking, `This phone does not know the time zone ${zone}, so it cannot count with it.`);
    const { end } = WORDS[d.type];
    if (from !== null && to !== null && to < from && (timed(d.end) || dateOf(d.end) < dateOf(d.start)))
      say(booking, moves(d.type) ? `${end} before it leaves. Check both dates and time zones.` : 'It ends before it begins.');
    const long = lengthOf(d);
    if (moves(d.type) && long > (d.type === 'flight' ? 20 : 48) * HOUR) say(booking, `${span(long)} is long for that. Check the dates and time zones.`);
    if (moves(d.type) && long === 0) say(booking, 'It arrives the moment it leaves. Check the times.');
    if (d.type === 'flight' && !d.end) say(booking, 'No landing time yet.');
    const checkin = d.checkin && instantOf(d.checkin, d.start_zone);
    if (checkin && timed(d.checkin) && from !== null && timed(d.start) && !fitsCheckin(d)) say(booking, checkin > from ? 'Check-in closes after it leaves: is that from an older time?' : `Check-in closes ${span(from - checkin)} before it leaves: is that from an older time?`);
    if (trip && trip.start <= trip.end) {
      const [first, last] = [dateOf(d.start), dateOf(d.end ?? d.start)];
      if (first < addDays(trip.start, -1) || last > addDays(trip.end, 1)) say(booking, 'Outside the days of the trip.');
    }
  }
  const pairs = real.filter((x) => x.from !== null).sort((a, b) => a.from - b.from || (a.booking.id < b.booking.id ? -1 : 1));
  pairs.forEach((a, i) => {
    for (const b of pairs.slice(i + 1)) {
      if (sameThing(a.d, b.d)) {
        say(b.booking, `Looks the same as ${a.d.title}. One booking or two?`);
        continue;
      }
      if (!together(a.d, b.d)) continue;
      if (a.d.type === 'stay' && b.d.type === 'stay' && a.to !== null && a.to > a.from && dateOf(b.d.start) < dateOf(a.d.end)) say(b.booking, `The same night as ${a.d.title}.`);
      // Two tickets for one journey, or one show.
      if (a.d.type === b.d.type && a.d.start === b.d.start && alike(a.d.title) === alike(b.d.title)) continue;
      if (lasts(a.d.type) || lasts(b.d.type) || !timed(a.d.start) || !timed(b.d.start)) continue;
      const end = a.to !== null && a.to >= a.from && timed(a.d.end) ? a.to : a.from;
      if (b.from < end || (b.from === a.from && end === a.from)) say(b.booking, `At the same time as ${a.d.title}.`);
    }
  });
  // A change from one flight or train to the next.
  const legs = pairs.filter((x) => moves(x.d.type) && timed(x.d.start));
  for (const [i, b] of legs.entries()) {
    const a = legs.slice(0, i).findLast((x) => together(x.d, b.d) && x.to !== null && timed(x.d.end) && x.to >= x.from);
    if (!a || sameThing(a.d, b.d)) continue;
    const gap = b.from - a.to;
    if (gap < 0) continue;
    const need = b.d.type === 'flight' ? (a.d.type === 'flight' ? 45 : 90) : 10;
    if (gap < need * MINUTE) say(b.booking, `Only ${span(gap)} to change from ${a.d.title}.`);
    else if (gap < DAY && a.d.to_code && b.d.from_code && a.d.to_code !== b.d.from_code) say(b.booking, `${a.d.title} lands at ${a.d.to_code}, and this leaves from ${b.d.from_code}.`);
  }
  return found;
}

/** The nights of the trip from `today` on with nowhere to sleep and nobody who says they have one, once there is at least one place to stay. A night on the way counts as slept. */
export function bareNights(bookings, trip, today = '') {
  const real = bookings.filter((b) => !b.data.cancelled);
  if (!trip || !real.some((b) => b.data.type === 'stay')) return [];
  const out = [];
  for (let n = 0, long = Math.min(120, daysBetween(trip.start, trip.end)); n < long; n++) {
    const date = addDays(trip.start, n);
    const slept = real.some(({ data: d }) => (d.type === 'stay' || moves(d.type)) && d.end && dateOf(d.start) <= date && dateOf(d.end) > date);
    if (!slept && date >= today && !trip.covered?.includes(date)) out.push(date);
  }
  return out;
}

/** What the bookings cost, by currency: never one sum of two. Counted in the smallest coin, so 0.1 and 0.2 are 0.3. */
export function costsOf(bookings) {
  const sums = new Map();
  for (const { data } of bookings) if (data.cost !== undefined && data.currency && !data.cancelled) sums.set(data.currency, (sums.get(data.currency) ?? 0) + Math.round(data.cost * 1000));
  return [...sums].map(([currency, n]) => ({ currency, amount: n / 1000 })).sort((a, b) => (a.currency < b.currency ? -1 : 1));
}

/** The same moment on another clock, `{local, days}`, or null where that clock shows the same: `days` is how many dates off. */
export function elsewhere(at, zone, other) {
  if (!knows(other) || !knows(zone) || offsetAt(at, zone) === offsetAt(at, other)) return null;
  const local = localAt(at, other);
  return { local, days: daysBetween(dateOf(localAt(at, zone)), dateOf(local)) };
}

/** The day and the zone a new booking most likely has: `day` is the one asked for, or worked on last. */
export function likely(bookings, trip, now, day) {
  const home = trip?.home_zone ?? 'UTC';
  const today = dateOf(localAt(now, zoneAt(bookings, now, home)));
  const start = day ?? (trip ? (today > trip.start && today <= trip.end ? today : trip.start) : today);
  return { start, zone: zoneOn(start, bookings, home) };
}
/** The last day that goes with a first: a stay is up to the next departure, a journey over the same day. */
export function endOf(type, start, bookings, trip) {
  if (moves(type)) return start;
  if (type !== 'stay') return undefined;
  const out = bookings.filter((b) => moves(b.data.type) && !b.data.cancelled).map((b) => dateOf(b.data.start));
  return out.filter((date) => date > start).sort()[0] ?? (trip && trip.end > start ? trip.end : addDays(start, 1));
}

const placeAt = (d, what) => (what === 'end' ? (d.end_zone ?? d.start_zone) : d.start_zone);
/** The zones a day of the plan goes through, in order: `before` is where they woke up. The last is where they are by its end. */
export function zonesOf(day, before) {
  const out = [];
  const add = (zone) => zone && out.at(-1) !== zone && out.push(zone);
  if (day.notes.some((n) => n.what === 'lands') || !day.rows.some((r) => !r.booking.data.cancelled)) add(before);
  for (const { booking } of day.notes.filter((n) => n.what === 'lands')) add(placeAt(booking.data, 'end'));
  for (const { booking, what } of day.rows) {
    const d = booking.data;
    if (d.cancelled) continue;
    add(placeAt(d, what));
    if (moves(d.type) && d.end && dateOf(d.end) === day.date) add(placeAt(d, 'end'));
  }
  return out;
}
/**
 * The zone they are in on a day, at a time of it by the clock on the wall there, or by its end when no time is given. Before a
 * flight that is the place they leave, after it the place it lands.
 */
export function zoneOn(date, bookings, home, time) {
  let zone = knows(home) ? home : 'UTC';
  const take = (one) => knows(one) && (zone = one);
  for (const day of daysOf(bookings, null).days) {
    if (day.date > date) break;
    if (day.date < date || !time) {
      take(zonesOf(day, zone).filter(knows).at(-1));
      continue;
    }
    for (const { booking } of day.notes.filter((n) => n.what === 'lands')) take(placeAt(booking.data, 'end'));
    for (const { booking, what, local, any } of day.rows) {
      const d = booking.data;
      if (d.cancelled) continue;
      const before = !any && time < local.slice(11);
      if (!before || moves(d.type)) take(placeAt(d, what));
      if (before) break;
      if (moves(d.type) && d.end && dateOf(d.end) === date) take(placeAt(d, 'end'));
    }
  }
  return zone;
}

// ---- packing ----

/** Lines pasted or typed, one thing each, without the marks of the list they came from. */
export const linesOf = (text) =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•–·]|\[[ xX]?\]|\d+[.)])*\s*(?:\[[ xX]?\]\s*)?/u, '').trim().slice(0, 200))
    .filter(Boolean);

/** Of some things, those not on a list yet, each once. */
export function newThings(texts, items) {
  const seen = new Set(items.map((i) => i.data.text.trim().toLowerCase()));
  return texts.filter((text) => !seen.has(text.toLowerCase()) && seen.add(text.toLowerCase()));
}

/** A price as people type it, "1,234.50" or "12,50", or null when it could mean two things. */
export function amountOf(text) {
  const typed = text.replace(/[\s'’]/g, '');
  if (!/^\d[\d.,]*$/.test(typed)) return null;
  const point = Math.max(typed.lastIndexOf('.'), typed.lastIndexOf(','));
  if (point < 0) return Number(typed);
  const [whole, rest] = [typed.slice(0, point), typed.slice(point + 1)];
  const one = !/[.,]/.test(whole);
  if (one && rest.length === 3 && whole !== '0') return null;
  // Every separator is of thousands: 1.234.567.
  if (!one && rest.length === 3 && !whole.includes(typed[point] === '.' ? ',' : '.')) return Number(typed.replace(/[.,]/g, ''));
  if (rest.length > 3 || !/^\d*$/.test(rest)) return null;
  return Number(`${whole.replace(/[.,]/g, '')}.${rest || 0}`);
}

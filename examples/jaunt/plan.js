// The plan: each day of the trip in order, today first, with what does not add up said where it is.
import { button, h, icon, redraw } from '/page.js';
import { code, forWhom, nameAt, plus } from '/now.js';
import { bareNights, checksOf, daysOf, moves, shiftOf, toCheck, WORDS, zoneAt, zonesOf } from '/rules.js';
import { about, bookings, say, store, theTrip, undoable } from '/state.js';
import { addDays, dateOf, localAt, timed, zoneName } from '/time.js';

const nights = (dates) => {
  const runs = [];
  for (const date of dates) {
    const run = runs.at(-1);
    if (run && addDays(run.at(-1), 1) === date) run.push(date);
    else runs.push([date]);
  }
  return runs.map((run) => (run.length > 1 ? `${say.day(run[0])} to ${say.day(run.at(-1))}` : say.day(run[0]))).join(', ');
};

function band({ booking, what, local, any }, wrong, headed, twins = false) {
  const d = booking.data;
  const words = WORDS[d.type];
  const { time, half } = any ? { time: 'Some time', half: '' } : say.parts(local);
  const under = [];
  if (moves(d.type)) {
    under.push(d.type === 'flight' ? `Flight ${d.title}` : d.title);
    if (d.end) {
      const far = d.end_zone && d.end_zone !== d.start_zone && ` ${zoneName(d.end_zone)} time`;
      const back = far && timed(d.start) && timed(d.end) && dateOf(d.end) === dateOf(d.start) && d.end < d.start && ', earlier that day';
      under.push([`${words.end.toLowerCase()} ${timed(d.end) ? say.time(d.end) : say.day(d.end)}`, plus(shiftOf(d)), far, back]);
    }
  } else if (d.type === 'stay' || d.type === 'car') under.push(d.type === 'stay' ? (what === 'start' ? 'Check in' : 'Check out') : `${what === 'start' ? 'Pick up' : 'Bring back'}${nameAt(d, what) ? `, ${nameAt(d, what)}` : ''}`);
  else if (d.end && timed(d.end) && dateOf(d.end) === dateOf(d.start)) under.push(`until ${say.time(d.end)}`);
  const zone = what === 'end' ? (d.end_zone ?? d.start_zone) : d.start_zone;
  if (!any && zone !== headed) under.unshift(`${zoneName(zone)} time`); // first, beside the time it is of
  if (d.travellers?.length) under.push(forWhom(d));
  // Two that look alike are told apart by what a ticket has of its own.
  else if (twins && (d.seat || d.confirmation)) under.push(d.seat ? `seat ${d.seat}` : d.confirmation);
  if (d.cancelled) under.push('cancelled');
  const title = moves(d.type) && (code(d, 'from') || code(d, 'to')) ? [h('span', {}, code(d, 'from') ?? '?'), ' ', h('span', { class: 'to' }, icon('next'), code(d, 'to') ?? '?')] : d.title;
  const flags = what === 'start' ? [toCheck(d) && 'To check', ...(wrong ?? [])].filter(Boolean) : [];
  return h(
    'a',
    { href: `#b/${booking.id}`, class: `band t-${d.type}${d.cancelled ? ' cancelled' : ''}${what === 'end' ? ' end' : ''}` },
    h('span', { class: `when${any ? ' any' : ''}` }, time, half && h('small', {}, half)),
    h('span', { class: 'grow' }, h('b', {}, title), under.length > 0 && h('small', {}, under.map((part, i) => [i ? ' · ' : '', part])), flags.map((text) => h('em', {}, text))),
    icon(d.type),
  );
}

export function planScreen(root, { now }) {
  const box = h('div', { class: 'plan' });
  root.append(box);
  let past = false;
  let first = true;
  return {
    update() {
      const trip = about();
      const list = bookings();
      const { days, odd } = daysOf(list, trip);
      const wrong = checksOf(list, trip);
      const here = zoneAt(list, now(), trip?.home_zone);
      const today = dateOf(localAt(now(), here));
      const bare = bareNights(list, trip, today);
      const before = days.filter((d) => d.date < today);
      const over = before.length === days.length;
      const shown = past || over ? days : days.filter((d) => d.date >= today);
      const home = trip?.home_zone;
      let woke = home;
      const sections = [];
      for (const day of days) {
        const zones = zonesOf(day, woke);
        woke = zones.at(-1) ?? woke;
        if (!shown.includes(day)) continue;
        // A day in two places says both, and each of its times says which it is.
        const headed = zones.length === 1 ? zones[0] : null;
        const names = zones.length > 1 || (headed && headed !== home) ? `${zones.map(zoneName).join(', then ')} time` : '';
        const nightly = day.notes.filter((n) => n.what === 'night' && !day.rows.some((r) => r.booking === n.booking && r.what === 'start'));
        sections.push(
          h(
            'section',
            { class: `day${day.date === today ? ' today' : ''}`, 'data-date': day.date },
            h('header', {}, h('b', { class: 'num' }, String(Number(day.date.slice(8)))), h('h2', {}, day.date === today ? `Today, ${say.weekday(day.date)}` : say.weekday(day.date), h('small', {}, say.month(day.date), names && ` · ${names}`)), h('a', { class: 'round', href: `#new/${day.date}`, 'aria-label': `Add to ${say.dayLong(day.date)}` }, icon('plus'))),
            day.notes.filter((n) => n.what === 'lands').map(({ booking: { data: d } }) => h('p', { class: 'aside' }, `${d.title} ${WORDS[d.type].end.toLowerCase()} ${timed(d.end) ? say.time(d.end) : ''}${headed ? '' : `, ${zoneName(d.end_zone ?? d.start_zone)} time`}`)),
            day.rows.map((r) => band(r, wrong.get(r.booking.id), headed, day.rows.some((o) => o !== r && o.what === r.what && o.local === r.local && o.booking.data.type === r.booking.data.type && o.booking.data.title === r.booking.data.title))),
            day.free && h('p', { class: 'free' }, 'Free'),
            nightly.map(({ booking }) => h('p', { class: 'aside' }, `For the night: ${booking.data.title}`)),
          ),
        );
      }
      redraw(
        box,
        h('h1', { class: 'pad' }, 'Plan'),
        odd.length > 0 && h('section', { class: 'day' }, h('header', {}, h('h2', {}, 'On a date no calendar has')), odd.map((b) => band({ booking: b, what: 'start', local: b.data.start, any: true }, wrong.get(b.id), null))),
        bare.length > 0 &&
          h(
            'div',
            { class: 'warn pad' },
            h('p', {}, `Nowhere to sleep yet: ${nights(bare)}.`),
            // A van, a friend's sofa: not everything to sleep in is booked.
            button('We have that covered', () => {
              const trip = theTrip();
              if (trip) undoable('Those nights are covered.', [store.change(trip, { patch: { covered: [...new Set([...(trip.data.covered ?? []), ...bare])].sort() }, was: { covered: trip.data.covered ?? null } })]);
            }, { class: 'btn quiet' }),
          ),
        before.length > 0 && !over && button(past ? 'Hide the days behind you' : `Show ${before.length} ${before.length === 1 ? 'day' : 'days'} behind you`, () => {
          past = !past;
          this.update();
        }, { class: 'btn quiet wide', 'aria-expanded': String(past) }),
        sections,
        !days.length && !odd.length && h('p', { class: 'hint pad' }, store.status().known ? 'Nothing in the plan yet.' : 'Not read yet.'),
        h('p', { class: 'pad' }, h('a', { class: 'btn', href: '#new' }, 'Add a booking')),
      );
      if (first && over && days.length) box.querySelector('.day')?.scrollIntoView();
      first = false;
    },
  };
}

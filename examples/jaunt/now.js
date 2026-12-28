// The poster on top: what is next, in the time of its place, with what is needed there. And a booking's own page, which
// says the same of any one of them.
import { button, copy, fit, h, icon, redraw, scene } from '/page.js';
import { asOne, asTwo, newer } from '/settle.js';
import { paperList } from '/papers.js';
import { numberOf } from '/phone.js';
import { bareNights, canTick, checksOf, elsewhere, fitsCheckin, lengthOf, moves, nextOf, nightOf, placeAtEnd, shiftOf, spanOf, toCheck, WORDS } from '/rules.js';
import { about, asks, bookings, FIELDS, HOLD, keep, leadsTo, papers, removing, say, store, travellerName, undoable, valueOf } from '/state.js';
import { dateOf, dayNumber, knows, localAt, daysTo, span, timed, until, zoneName } from '/time.js';

/** Where this phone keeps the day last added to or looked at: the next booking is most likely on it. */
export const DAY = 'jaunt.day';
export const ASK = 'Read the booking confirmations I give you and put them in my Jaunt app, by the app’s own rules for a booking.';

const apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
const mapOf = (place) => (apple ? 'https://maps.apple.com/?q=' : 'https://www.google.com/maps/search/?api=1&query=') + encodeURIComponent(place);

/** "+1 day" beside a time that is on another date than the one before it. */
export const plus = (n) => (n ? h('sup', { class: 'plus' }, `${n > 0 ? '+' : '−'}${Math.abs(n)}`) : null);
export const code = (d, side) => d[`${side}_code`] ?? d[side];

/** A time or a word in the poster's largest letters. */
function giant(text, half = '') {
  return fit(h('p', { class: `giant${half || /\d/.test(text) ? '' : ' word'}` }, text, half && h('small', {}, half)), text, { half });
}
/** One of a booking's two times, fitted to the narrowest place it stands in. */
const clock = (local, days) => {
  if (!timed(local)) return fit(h('p', { class: 'mid' }, 'Some time'), 'Some time', { most: 60, cap: '2.5rem' });
  const { time, half } = say.parts(local);
  return fit(h('p', { class: 'mid' }, time, half && h('small', {}, `\u00a0${half}`), plus(days)), time, { half: `${half}${days ? `+${days}` : ''}`, small: 0.5, most: 60, cap: '2.5rem' });
};
/** The same moment at home, and on this phone, where their clocks show another time. */
function otherClocks(at, zone, home) {
  const phone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const words = (other, name) => {
    const e = elsewhere(at, zone, other);
    return e && `${say.time(e.local)}${e.days ? ` ${e.days > 0 ? 'the next day' : 'the day before'}` : ''} ${name}`;
  };
  const there = home && words(home, 'at home');
  const mine = phone !== home && phone !== zone && words(phone, `in ${zoneName(phone)}, where this phone’s clock is`);
  return [there, mine].filter((x, i, all) => x && !(i && all[0]?.split(' ')[0] === x.split(' ')[0])).join(' · ');
}

/** Where to be: the route for what moves, else the place. */
function placeOf(d) {
  if (moves(d.type) && (d.from || d.from_code || d.to || d.to_code)) return [d.from ?? d.from_code ?? '?', d.to ?? d.to_code ?? '?'].join(' to ');
  return d.title;
}
const kickers = (d, what) => (d.type === 'stay' && what === 'end' ? 'Check-out' : d.type === 'flight' ? `Flight ${d.title}` : d.type === 'train' ? d.title : WORDS[d.type].name);

/**
 * What is asked for there. Under way (`on`) that is the end of it: where it left from is behind them. `false` is its start
 * alone, and null the end of a stay or a car, with neither.
 */
function facts(d, on, number) {
  const list = [];
  const add = (name, value) => value && list.push(h('div', {}, h('dt', {}, name), h('dd', {}, value)));
  const bare = (terminal) => terminal?.replace(/^terminal\s+/i, '');
  if (number) add('Confirmation', d.confirmation);
  if (on === false || on === undefined) {
    if (fitsCheckin(d)) add('Check in by', d.checkin && (timed(d.checkin) ? say.time(d.checkin) : say.day(d.checkin)));
    add('Terminal', bare(d.terminal));
  }
  if (on === true || on === undefined) add('Arrival terminal', bare(d.to_terminal));
  add('Seat', d.seat);
  add('For', d.travellers?.map((id) => travellerName(id)).filter(Boolean).join(', '));
  return list.length > 0 && h('dl', { class: 'facts' }, list);
}
/** The number for the desk, as large as it goes. A tap copies it. */
// Its digits are all as wide as the widest.
const number = (d) =>
  d.confirmation && button([h('small', {}, 'Confirmation, tap to copy'), fit(h('b', { class: 'number' }, d.confirmation), d.confirmation.replace(/\d/g, '4'), { most: 17, least: 6, cap: '6rem' })], () => copy(d.confirmation, 'Confirmation copied.'), { class: 'confirmation' });

/** The name of the place where a booking starts or ends, as a map finds it. */
export function nameAt(d, what) {
  const { name } = placeAtEnd(d, what);
  if (d.type !== 'flight') return name ?? null;
  const code_ = what === 'end' ? d.to_code : d.from_code;
  return name ? `${name}${/airport/i.test(name) ? '' : ' airport'}` : code_ ? `${code_} airport` : null;
}
/** Where to go for its start or its end: the place, a map, and the address to copy. Never the other end's. */
function where(d, what, title) {
  const { address } = placeAtEnd(d, what);
  const name = nameAt(d, what);
  const place = address ?? name;
  if (!place) return null;
  const found = address && !moves(d.type) && d.type !== 'other' ? `${name ?? d.title}, ${address}` : place;
  return h('div', { class: 'where' }, title && h('h2', {}, title), h('p', {}, address && name && name !== address ? [name, h('br'), address] : place), h('div', { class: 'row' }, h('a', { class: 'btn quiet', href: mapOf(found), target: '_blank', rel: 'noreferrer' }, 'Open in maps'), button('Copy address', () => copy(place, 'Address copied.'), { class: 'btn quiet' })));
}

/** Marks a booking as done, so that the next thing takes its place. On a hotel, "Checked in" is only a mark. */
export function doneButton(id, now, what = 'start') {
  const booking = store.get(id);
  if (!booking) return null;
  const { data: d } = booking;
  const field = what === 'end' ? 'back' : 'done';
  const label = WORDS[d.type][field];
  if (!canTick(booking, what, now)) return null;
  return button([icon('tick'), h('span', {}, label)], () => mark(id, field), { class: 'btn solid' });
}
function mark(id, field) {
  const record = store.get(id);
  if (record) undoable(`${WORDS[record.data.type][field]}: ${record.data.title}.`, [store.change(record, { patch: { [field]: true }, was: { [field]: record.data[field] ?? null } })]);
}

/** "Bring back to Christchurch by": a car's two ends are not the same desk. */
const saysOf = (d, what) => {
  const at = d.type === 'car' && nameAt(d, what);
  if (!at) return WORDS[d.type][what];
  return what === 'end' ? `Bring back to ${at} by` : `Pick up at ${at}`;
};
/** Who it is for, where it is not everyone. */
export const forWhom = (d) => (d.travellers?.length ? `for ${d.travellers.map((id) => travellerName(id)).filter(Boolean).join(', ') || 'somebody else'}` : '');

const hourOf = (local) => (timed(local) ? Number(local.slice(11, 13)) + Number(local.slice(14, 16)) / 60 : 11);
/** One thing to come. Its place is said where its clock is not the one the poster shows. */
const line = (m, now, zone) => {
  const d = m.booking.data;
  const late = m.what === 'end' && !m.any && m.at <= now;
  const at = d.type === 'car' ? nameAt(d, m.what) : null;
  const words = `${m.what === 'end' || d.type === 'stay' || d.type === 'car' ? `${late ? 'Was due back' : WORDS[d.type][m.what]}${at ? `, ${at}` : ''} · ` : ''}${d.travellers?.length ? `${forWhom(d)} · ` : ''}`;
  const today = dateOf(localAt(now, m.zone)) === dateOf(m.local);
  return h(
    'li',
    {},
    h('a', { href: `#b/${m.booking.id}`, class: `t-${d.type}` }, h('span', { class: 'swatch' }, icon(d.type)), h('span', { class: 'grow' }, h('b', {}, moves(d.type) ? placeOf(d) : d.title), h('small', {}, `${words}${today ? '' : say.day(m.local)}${m.any ? (today ? 'some time today' : '') : `${today ? '' : ', '}${say.time(m.local)}${m.zone === zone ? '' : `, ${zoneName(m.zone)} time`}`}`))),
  );
};

/** A mark that is set, with the way to take it back. */
function marked(id, field) {
  const d = store.get(id)?.data;
  const label = d && WORDS[d.type][field];
  if (!label || !d[field]) return null;
  return h('div', { class: 'row' }, h('span', { class: 'hint' }, `${label}.`), button('Not yet', () => unmark(id, field), { class: 'btn quiet' }));
}
function unmark(id, field) {
  const record = store.get(id);
  if (record?.data[field]) undoable(`Mark taken back: ${record.data.title}.`, [store.change(record, { patch: { [field]: null }, was: { [field]: true } })]);
}
/** "Checked in", with a box to tick: a mark of theirs, at any time, and never something the page says by itself. */
const checkedIn = ({ id, data: { done } }) =>
  button([h('span', { class: 'box' }, done && icon('tick')), WORDS.stay.done], () => (done ? unmark : mark)(id, 'done'), { class: `btn quiet${done ? ' in' : ''}`, role: 'checkbox', 'aria-checked': String(!!done), 'data-key': `in-${id}` });

/** A place booked for tonight, or for the night of a `date` that has not begun there. Whether they are in it is theirs to know. */
function night({ booking: { id, data: d }, date }) {
  const fact = (name, value) => value && h('div', {}, h('dt', {}, name), h('dd', {}, value));
  const time = (local) => (timed(local) ? say.time(local) : null);
  return h(
    'section',
    { class: 'tonight', 'data-id': id },
    h('a', { href: `#b/${id}`, class: 't-stay' }, h('span', { class: 'swatch' }, icon('stay')), h('h2', {}, `${date ? `Night of ${say.day(date)}` : 'Tonight'}${d.travellers?.length ? `, ${forWhom(d)}` : ''} · ${d.title}`)),
    d.address && h('p', {}, d.address),
    h('dl', { class: 'facts' }, fact('Check in from', time(d.start)), fact('Confirmation', d.confirmation)),
    h('div', { class: 'row' }, h('a', { class: 'btn quiet', href: mapOf([d.title, d.address].filter(Boolean).join(', ')), target: '_blank', rel: 'noreferrer' }, 'Open in maps'), checkedIn({ id, data: d })),
  );
}

const ROWS = { start: 'Starts', end: 'Ends', checkin: 'Check in by', seat: 'Seat', travellers: 'For', cancelled: 'Cancelled', cost: 'Price', confirmation: 'Number', title: 'Name', address: 'Address', terminal: 'Terminal', from: 'From', to: 'To' };
/** Two bookings of one thing that do not say the same: one tap says whether they are one. */
function askCards(id) {
  return asks()
    .filter(({ keep, drop }) => !id || keep.id === id || drop.id === id)
    .slice(0, 3)
    .map((ask) => {
      const { keep: first, drop, differ } = ask;
      const title = first.data.title;
      const mails = first.data.as_of && drop.data.as_of;
      const turned = newer(ask) === 'keep';
      const again = () => asks().find((a) => a.keep.id === first.id && a.drop.id === drop.id);
      const pair = (field) => {
        const [a, b] = turned ? [drop.data, first.data] : [first.data, drop.data];
        const time = ['start', 'end', 'checkin'].includes(field) && a[field] && b[field] && timed(a[field]) && timed(b[field]);
        // Of two times on one day only the hour differs.
        if (time && dateOf(a[field]) === dateOf(b[field]) && a[field] !== b[field]) return [say.time(a[field]), say.time(b[field])];
        const zone = `${field}_zone`;
        if (time && a[field] === b[field]) return [`${zoneName(a[zone] ?? a.start_zone)} time`, `${zoneName(b[zone] ?? b.start_zone)} time`];
        return [valueOf(field, a), valueOf(field, b)];
      };
      return h(
        'section',
        { class: 'check' },
        h('h2', {}, 'One booking or two?'),
        h('p', {}, `${title} is here twice. This is what differs:`),
        h(
          'table',
          {},
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, mails ? 'Older mail' : 'Entered first'), h('th', { scope: 'col' }, mails ? 'Newer mail' : 'Entered last'))),
          h('tbody', {}, differ.map(([f]) => h('tr', {}, h('th', { scope: 'row' }, ROWS[f] ?? (FIELDS[f] ?? f).replace(/^the /, '')), pair(f).map((value) => h('td', {}, value.replaceAll('\u00a0', ' ')))))),
        ),
        h(
          'div',
          { class: 'row' },
          button(mails ? 'One, as in the newer mail' : 'One, as entered last', () => {
            const now = again();
            if (!now) return;
            // Held back while it can be undone: only then is the other one deleted.
            undoable(`${title} is one booking.${store.status().net === 'ok' ? '' : ' That waits on this phone until Handroll answers, as somebody may have answered too.'}`, [store.change(now.keep, asOne(now), { hold: HOLD, one: { id: now.drop.id, key: now.drop.data.key } })]);
          }, { class: 'btn' }),
          button('Two bookings', () => {
            const now = again();
            if (!now) return;
            const [plain, own] = asTwo(now, bookings());
            undoable(`${title} stays two bookings.`, [
              ...(now.keep.data.key === plain ? [] : [store.change(now.keep, { patch: { key: plain }, was: { key: now.keep.data.key ?? null } })]),
              store.change(now.drop, { patch: { key: own }, was: { key: now.drop.data.key ?? null } }, { two: { id: now.keep.id, data: { ...now.keep.data, key: plain } } }),
            ]);
          }, { class: 'btn quiet' }),
        ),
      );
    });
}

/** The poster for what is next at `now`. */
export function poster(now) {
  const trip = about();
  const list = bookings();
  const { phase, top, later, unknown, zone } = nextOf(list, trip, now);
  const { beds, none } = nightOf(list, trip, now);
  const here = localAt(now, zone);
  // What is behind them needs no looking at any more.
  const open = phase === 'over' ? [] : list.filter(({ data: d }) => dateOf(d.end ?? d.start) >= dateOf(here) || spanOf(d).from === null);
  const checks = checksOf(list, trip);
  const waiting = open.filter((b) => toCheck(b.data)).length;
  const look = open.filter((b) => toCheck(b.data) || checks.has(b.id)).length + (phase !== 'over' && bareNights(list, trip, dateOf(here)).length ? 1 : 0);
  // Under way, what counts is where and when it ends.
  const riding = phase === 'on' && moves(top.booking.data.type);
  const shows = riding ? (top.booking.data.end_zone ?? top.zone) : (top?.zone ?? zone);
  const noDate = unknown.filter((b) => Number.isNaN(dayNumber(dateOf(b.data.start))));
  const rest = [
    beds.length > 0 ? beds.map(night) : none && h('p', { class: 'tonight' }, 'Tonight · No stay booked'),
    ...[
      [noDate, 'No calendar has that date.'],
      [unknown.filter((b) => !noDate.includes(b)), 'This phone does not know that time zone.'],
    ].map(([left, why]) => left.length > 0 && h('p', { class: 'warn' }, h('a', { href: `#b/${left[0].id}` }, `Left out of what is next: ${left.map((b) => b.data.title).join(', ')}. ${why}`))),
    later.length > 0 && h('section', {}, h('h2', {}, phase === 'on' ? 'Next' : 'After that'), h('ol', { class: 'then' }, later.map((m) => line(m, now, shows)))),
    look > 0 && h('a', { class: 'btn quiet wide', href: '#plan' }, `${look} ${look === 1 ? 'thing' : 'things'} to check in the plan${waiting && waiting === look ? ', left by your agent' : ''}`),
  ];

  if (!top) {
    const last = trip && say.dayLong(trip.end);
    const soon = trip && dateOf(here) < trip.start && daysTo(trip.start, now, zone).replace(/^[ti]/, (c) => c.toUpperCase());
    const [kicker, word, text] = {
      empty: [trip ? `${say.day(trip.start)} to ${say.day(trip.end)}` : '', soon || (list.length ? 'Free' : 'Ready'), list.length ? 'Every booking is cancelled.' : 'Nothing booked yet.'],
      free: [`${say.dayLong(here)}, ${zoneName(zone)} time`, soon || 'Free', 'No more appointments in the plan.'],
      over: [`It ended ${last}`, 'Home', 'This trip is over. All of it stays here to look up.'],
    }[phase];
    return h(
      'article',
      { class: 'poster t-trip' },
      h('div', { class: 'field' }, h('p', { class: 'kicker' }, kicker), h('h1', {}, trip?.name ?? 'Jaunt'), giant(word), h('p', { class: 'count' }, text), scene('pack', hourOf(here), phase === 'over' ? 0.9 : 0.3)),
      h('div', { class: 'under' }, askCards(), phase === 'empty' && agentCard(), phase === 'over' && nextTrip(), rest),
    );
  }

  const d = top.booking.data;
  const shown = riding ? { local: d.end, zone: d.end_zone ?? d.start_zone, at: spanOf(d).to } : { local: top.local, zone: top.zone, at: top.at };
  const lands = riding && shown.at !== null && shown.at > now && timed(d.end);
  const what = riding ? 'end' : top.what;
  const says = riding ? (lands ? WORDS[d.type].end : 'Left') : saysOf(d, what);
  const time = riding && !lands ? { local: d.start, zone: d.start_zone, at: top.at } : shown;
  const any = !timed(time.local);
  const today = top.any && top.at <= now;
  const counting = riding ? (lands ? until(time.at, now, time.zone) : `${span(now - time.at)} ago, no landing time known`) : top.any ? (today ? 'at some time' : daysTo(dateOf(top.local), now, top.zone)) : top.at > now ? until(top.at, now, top.zone) : what === 'end' ? `was due ${span(now - top.at)} ago` : `since ${span(now - top.at)}`;
  const from = spanOf(d).from;
  const along = lands ? (now - from) / (time.at - from) : 0.24;
  // The hotel they leave is also tonight's until then: its address and number are said once, there.
  const twice = beds.some((b) => b.booking === top.booking);
  return h(
    'article',
    { class: `poster t-${d.type}` },
    h(
      'div',
      { class: 'field' },
      h('p', { class: 'kicker' }, `${phase === 'on' ? 'Now' : 'Next'} · ${kickers(d, what)}`),
      h('h1', {}, h('a', { href: `#b/${top.booking.id}` }, moves(d.type) ? route(d) : placeOf(d))),
      (!any || what === 'end' || d.type === 'stay' || d.type === 'car') && h('p', { class: 'says' }, says),
      any ? giant(today ? 'Today' : say.weekday(time.local)) : giant(say.parts(time.local).time, say.parts(time.local).half),
      h('p', { class: 'count' }, counting),
      h('p', { class: 'place' }, `${say.day(time.local)}, ${zoneName(time.zone)} time`),
      !any && h('p', { class: 'home' }, otherClocks(time.at, time.zone, trip?.home_zone)),
      scene(d.type, hourOf(time.local), along),
    ),
    h('div', { class: 'under' }, toCheck(d) && checkCard(top.booking), !twice && number(d), !twice && facts(d, riding ? true : what === 'end' ? null : false), doneButton(top.booking.id, now, riding ? 'start' : what), askCards(), paperLinks(top.booking), !twice && !riding && where(d, what), rest),
  );
}

const route = (d) => (d.from || d.from_code || d.to || d.to_code ? [h('span', {}, d.from ?? d.from_code ?? '?'), ' ', h('span', { class: 'to' }, icon('next'), h('span', {}, d.to ?? d.to_code ?? '?'))] : d.title);
const paperLinks = (booking) => {
  const list = papers().filter((p) => leadsTo(p.data.booking) === booking.id);
  return list.length > 0 && h('div', { class: 'row' }, list.map((p) => h('a', { class: 'btn solid', href: `#paper/${p.id}` }, icon('paper'), h('span', {}, p.data.name))));
};

export const agentCard = () =>
  h(
    'section',
    { class: 'agent' },
    h('h2', {}, 'Bookings without typing'),
    h('p', {}, 'Give your agent the confirmations, as mails, PDFs or pictures, and say:'),
    h('blockquote', {}, ASK),
    h('div', { class: 'row' }, button('Copy the sentence', () => copy(ASK, 'Copied. Paste it to your agent with the confirmations.'), { class: 'btn' }), h('a', { class: 'btn quiet', href: '#new' }, 'Add one by hand')),
  );
export const nextTrip = () => h('section', { class: 'agent' }, h('h2', {}, 'The next one'), h('p', {}, 'Jaunt is one trip. For the next, ask your agent to duplicate this app: the copy starts empty, and this trip stays as it is.'));

/** What was to be checked is answered: it moves to where an agent reads that it is. */
export function answered({ check, checked }) {
  const all = [checked, check].filter(Boolean).join('\n').slice(-1000);
  return { patch: { check: null, checked: all }, was: { check, checked: checked ?? null } };
}
function checkCard(booking) {
  return h(
    'section',
    { class: 'check' },
    h('h2', {}, 'To check'),
    h('p', {}, toCheck(booking.data)),
    h('div', { class: 'row' }, button('It is right', () => {
      const record = store.get(booking.id);
      if (record?.data.check) undoable(`${record.data.title} is checked.`, [store.change(record, answered(record.data))]);
    }, { class: 'btn' }), h('a', { class: 'btn quiet', href: `#edit/${booking.id}` }, 'Change it')),
  );
}

/** Rings the number it shows. Where it is not surely one number, what is written is shown, to read and to copy. */
function ringing(phone) {
  if (!phone) return null;
  const one = numberOf(phone);
  if (one) return h('div', { class: 'row' }, h('a', { class: 'btn quiet', href: `tel:${one.dial}` }, `Ring ${one.shown}`));
  return h('section', { class: 'phone' }, h('h2', {}, 'Phone'), h('p', { class: 'note' }, phone), h('div', { class: 'row' }, button('Copy phone', () => copy(phone, 'Phone copied.'), { class: 'btn quiet' })));
}

/** A booking's own page. */
export function bookingScreen(root, id, { leave, now }) {
  const box = h('div');
  root.append(box);
  const start = store.get(id)?.data.start;
  if (start) keep.set(DAY, { day: dateOf(start), at: now() });
  let last = null;
  return {
    update() {
      const booking = store.get(id);
      const back = h('a', { href: '#plan', class: 'round', 'aria-label': 'Back to the plan' }, icon('back'));
      if (!booking) {
        const text = !store.status().known ? 'Not read yet.' : last ? `${last} was deleted.` : 'This booking is not in the trip. It may have been deleted.';
        return redraw(box, h('div', { class: 'bar' }, back, h('h1', {}, 'Not in the plan')), h('p', { class: 'hint pad' }, text));
      }
      const d = booking.data;
      last = d.title;
      const trip = about();
      const { from, to } = spanOf(d);
      const long = lengthOf(d);
      const words = WORDS[d.type];
      const side = (what) => {
        const local = d[what];
        const zone = (what === 'end' ? d.end_zone : null) ?? d.start_zone;
        const at = what === 'end' ? to : from;
        const place = moves(d.type) || d.type === 'car' ? (what === 'start' ? (d.from ?? d.from_code) : (d.to ?? d.to_code ?? (d.type === 'car' ? d.from : null))) : null;
        return h('div', { class: 'side' }, h('p', { class: 'says' }, words[what]), clock(local, what === 'end' && moves(d.type) ? shiftOf(d) : 0), h('p', {}, `${say.day(local)}, ${zoneName(zone)} time`), place && h('p', {}, place), at !== null && timed(local) && trip && h('p', { class: 'home' }, otherClocks(at, zone, trip.home_zone)), !knows(zone) && h('p', { class: 'home' }, 'A time zone this phone does not know'));
      };
      const wrong = checksOf(bookings(), trip).get(id) ?? [];
      const papersHere = papers().filter((p) => leadsTo(p.data.booking) === leadsTo(id));
      redraw(
        box,
        h(
          'article',
          { class: `poster page t-${d.type}${d.cancelled ? ' cancelled' : ''}` },
          h('div', { class: 'field' }, h('div', { class: 'bar' }, back, h('p', { class: 'kicker' }, d.cancelled ? `${words.name}, cancelled` : words.name)), h('h1', {}, d.title), h('div', { class: 'sides' }, side('start'), d.end && side('end')), long !== null && moves(d.type) && h('p', { class: 'count' }, `Takes ${span(long)}`)),
          h(
            'div',
            { class: 'under' },
            toCheck(d) && checkCard(booking),
            askCards(id),
            wrong.map((text) => h('p', { class: 'warn' }, text)),
            store.unsent(id) && h('p', { class: 'hint' }, 'On this phone, and not sent yet.'),
            number(d),
            facts(d),
            d.type === 'stay' ? h('div', { class: 'row' }, checkedIn(booking)) : (doneButton(id, now()) ?? marked(id, 'done')),
            doneButton(id, now(), 'end') ?? marked(id, 'back'),
            ...(d.end && (moves(d.type) || (d.type === 'car' && (d.to || d.to_address))) ? [where(d, 'start', words.start.replace(/ from$/, '')), where(d, 'end', words.end.replace(/ by$/, ''))] : [where(d, 'start')]),
            ringing(d.phone),
            h('div', { class: 'row' }, d.link && h('a', { class: 'btn quiet', href: d.link, target: '_blank', rel: 'noreferrer' }, 'Open its page')),
            d.note && h('section', {}, h('h2', {}, 'Note'), h('p', { class: 'note' }, d.note)),
            d.cost !== undefined && d.currency && h('p', { class: 'cost' }, say.money(d.cost, d.currency)),
            h('section', {}, h('h2', {}, 'Papers'), paperList(papersHere, id)),
            h('div', { class: 'row ends' }, h('a', { class: 'btn', href: `#edit/${id}` }, 'Change'), button('Delete', () => {
              const record = store.get(id);
              if (!record) return;
              const n = papers().filter((p) => leadsTo(p.data.booking) === leadsTo(id)).length;
              removing(`${record.data.title} is deleted.${n ? ' Its papers stay, under Trip.' : ''}`, record);
              leave('#plan');
            }, { class: 'btn quiet' })),
          ),
        ),
      );
    },
  };
}

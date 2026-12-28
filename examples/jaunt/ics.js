// The plan as a calendar file. Each time is written as its instant (UTC), which every calendar shows right wherever its
// owner is; the time of the place is in the words, since a calendar shows its own.
import { addDays, dateOf, timed, zoneName } from './time.js';
import { moves, placeAtEnd, spanOf, WORDS } from './rules.js';

const text = (value) => value.replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
const day = (date) => date.replaceAll('-', '');

/** At most 75 bytes a line, as the format asks, and never through the middle of a letter. */
function folded(line) {
  const out = [];
  let part = '';
  let size = 0;
  for (const letter of line) {
    const bytes = new TextEncoder().encode(letter).length;
    if (size + bytes > 74) {
      out.push(part);
      part = '';
      size = 1;
    }
    part += letter;
    size += bytes;
  }
  return [...out, part].join('\r\n ');
}

/** `say` writes a time and a day for people. A booking whose time cannot be told is left out, and `left` names it. */
export function calendarOf(bookings, trip, { say, now }) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Jaunt//Trip//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${text(trip?.name ?? 'Jaunt')}`];
  const left = [];
  for (const { id, version, data: d } of bookings) {
    if (d.cancelled) continue;
    const { from, to } = spanOf(d);
    if (from === null || (d.end && to === null)) {
      left.push(d.title);
      continue;
    }
    const sane = to !== null && to >= from;
    const words = WORDS[d.type];
    const when = (local, zone) => `${say.day(local)}${timed(local) ? `, ${say.time(local)}` : ''}, ${zoneName(zone)} time`;
    const event = (uid, summary, times, end) => {
      const route = moves(d.type) && [d.from ?? d.from_code, d.to ?? d.to_code].filter(Boolean).join(' to ');
      const about = [
        route,
        `${words.start}: ${when(d.start, d.start_zone)}`,
        d.end && `${words.end}: ${when(d.end, d.end_zone ?? d.start_zone)}`,
        d.confirmation && `Confirmation: ${d.confirmation}`,
        d.terminal && `Terminal: ${d.terminal}`,
        d.seat && `Seat: ${d.seat}`,
        d.note,
      ].filter(Boolean);
      const { name: at, address } = placeAtEnd(d, end ? 'end' : 'start');
      const place = [at, address].filter(Boolean).join(', ');
      lines.push('BEGIN:VEVENT', `UID:${uid}@jaunt`, `DTSTAMP:${stamp(now)}`, `SEQUENCE:${version ?? 0}`, ...times, `SUMMARY:${text(summary)}`, `DESCRIPTION:${text(about.join('\n'))}`, ...(place ? [`LOCATION:${text(place)}`] : []), 'END:VEVENT');
    };
    const name = moves(d.type) ? [d.type === 'flight' ? `${words.name} ${d.title}` : d.title, [d.from_code ?? d.from, d.to_code ?? d.to].filter(Boolean).join(' to ')].filter(Boolean).join(', ') : d.title;
    if (d.type === 'stay' || d.type === 'car') {
      // Days across the top, and its two times by themselves: a hotel is not one meeting of three days.
      if (sane && dateOf(d.end) > dateOf(d.start)) event(id, d.title, [`DTSTART;VALUE=DATE:${day(dateOf(d.start))}`, `DTEND;VALUE=DATE:${day(d.type === 'stay' ? dateOf(d.end) : addDays(dateOf(d.end), 1))}`, 'TRANSP:TRANSPARENT']);
      if (timed(d.start)) event(`${id}-start`, `${words.start.replace(/ from$/, '')}: ${d.title}`, [`DTSTART:${stamp(from)}`]);
      else if (!sane || dateOf(d.end) === dateOf(d.start)) event(`${id}-start`, d.title, [`DTSTART;VALUE=DATE:${day(d.start)}`]);
      if (sane && timed(d.end)) event(`${id}-end`, `${words.end.replace(/ by$/, '')}: ${d.title}`, [`DTSTART:${stamp(to)}`], true);
    } else if (timed(d.start)) event(id, name, [`DTSTART:${stamp(from)}`, ...(sane && timed(d.end) && to > from ? [`DTEND:${stamp(to)}`] : [])]);
    else event(id, name, [`DTSTART;VALUE=DATE:${day(d.start)}`, ...(sane && dateOf(d.end) > d.start ? [`DTEND;VALUE=DATE:${day(addDays(dateOf(d.end), 1))}`] : [])]);
  }
  lines.push('END:VCALENDAR');
  return { text: `${lines.map(folded).join('\r\n')}\r\n`, left };
}

// What the records mean: one line in the passport for each place, however many records and visits there are of it, and
// the numbers made of them. No screen, no clock of its own and no network in this file.
import { REGIONS, codeByName, codeOf, listed, ownPlace, placeOf, plain } from './names.js';

export const MARKS = ['been', 'want', 'lived'];
const STRONGER = { want: 0, been: 1, lived: 2 };
const SAID = { been: 'been', visited: 'been', yes: 'been', want: 'want', 'want to go': 'want', wish: 'want', lived: 'lived', home: 'lived', live: 'lived' };
const FIRST_YEAR = 1900;

// ---- days ----

/** Today where the person is, as a visit is written. */
export const today = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

/** "2019", "2019-05" or "2019-05-14" of a date written so, with or without a time; null for anything else. */
export function dayOf(value) {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  const [, y, m, d] = /^(\d{4})(?:-(\d\d)(?:-(\d\d)(?:[T ].*)?)?)?$/.exec(text) ?? [];
  if (!y || y < FIRST_YEAR || y > 2200) return null;
  if (!m) return y;
  if (m < 1 || m > 12) return null;
  if (!d) return `${y}-${m}`;
  return d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate() ? `${y}-${m}-${d}` : null;
}
/** Whether a day is still to come: a year or a month is only when all of it is. */
export const ahead = (day, now = today()) => day > now.slice(0, day.length);

const listOf = (visits) => (Array.isArray(visits) ? visits : visits === undefined || visits === null ? [] : [visits]);

// ---- changing a record ----

/**
 * A record's data after a change: { mark, add, drop, note: { was, now }, at, code }. Made twice it is the same as made
 * once, since the answer to the first time can get lost. A note that another device changed meanwhile is kept beside
 * the new one.
 */
export function applied(data, { mark, add = [], drop = [], note, at, code }) {
  const out = { ...data };
  if (mark) out.mark = mark;
  if (add.length || drop.length) {
    const visits = listOf(out.visits).filter((v) => !drop.includes(dayOf(v) ?? String(v)));
    for (const day of add) if (!visits.some((v) => dayOf(v) === day)) visits.push(day);
    if (visits.length) out.visits = visits;
    else delete out.visits;
  }
  if (note) {
    const has = typeof out.note === 'string' ? out.note : '';
    const text = has === note.was || has === note.now || !has ? note.now : !note.now || has.includes(note.now) ? has : note.now.includes(has) ? note.now : `${has}\n\n${note.now}`;
    if (text) out.note = text;
    else delete out.note;
  }
  if (at) [out.lon, out.lat] = at;
  if (code) out.code = code;
  return out;
}

// ---- reading the records ----

const text = (value) => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '');
const pointOf = ({ lon, lat }) => (Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90 ? [lon, lat] : null);

/** One record, read kindly: agents and people write in many ways. `{ odd }` says why one cannot be shown as a place. */
function readOne(record) {
  const data = record.data && typeof record.data === 'object' ? record.data : {};
  const [name, code] = [text(data.name), text(data.code)];
  const said = text(data.mark).toLowerCase();
  const mark = said ? SAID[said] : 'been';
  if (!mark) return { odd: `“${said.slice(0, 40)}” is not a mark it can have.` };
  // XK is what many use for Kosovo. ISO leaves it to its users, so it is a stamp of one's own here.
  const known = codeOf(code) ?? (code ? null : codeByName(name));
  const own = known ? null : code.toUpperCase() === 'XK' ? 'Kosovo' : name;
  if (!known && !own) return { odd: code ? `“${code.slice(0, 40)}” is no code of a place in ISO 3166.` : 'It names no place.' };
  const visits = [];
  const unread = [];
  for (const v of listOf(data.visits)) {
    const day = dayOf(v);
    if (day) visits.push(day);
    else unread.push(typeof v === 'string' ? v : JSON.stringify(v));
  }
  const place = known && placeOf.get(known);
  return {
    key: known ?? `own ${plain(own) || own}`,
    code: known,
    name: place?.name ?? own,
    // A name beside a code that is another name for it says nothing new; "Scotland" beside GB does.
    also: place && name && codeByName(name) !== known ? name : '',
    at: place ? place.at : (pointOf(data) ?? ownPlace(own)?.at ?? null),
    mark,
    visits,
    unread,
    note: typeof data.note === 'string' ? data.note : '',
  };
}

/** The records of the app as places, by key, and the ones that name none: `{ places, odd }`. */
export function collect(records, now = today()) {
  const places = new Map();
  const odd = [];
  // The same order on every device, so that each writes to the same one of two records.
  const list = [...records].sort((a, b) => (a.created ?? 0) - (b.created ?? 0) || (a.id < b.id ? -1 : 1));
  for (const record of list) {
    const one = readOne(record);
    if (one.odd) {
      odd.push({ record, why: one.odd });
      continue;
    }
    const { key, code, name, at, mark, visits, unread, note, also } = one;
    const has = places.get(key);
    if (!has) {
      const place = code && placeOf.get(code);
      places.set(key, { key, code, name, at, mark, visits, unread, notes: note ? [note] : [], also: also ? [also] : [], un: !!place?.un, region: place?.region ?? null, sub: place?.sub ?? null, records: [record], created: record.created ?? 0 });
      continue;
    }
    has.records.push(record);
    if (STRONGER[mark] > STRONGER[has.mark]) has.mark = mark;
    has.visits.push(...visits);
    has.unread.push(...unread);
    if (note && !has.notes.includes(note)) has.notes.push(note);
    if (also && !has.also.includes(also)) has.also.push(also);
    has.at ??= at;
  }
  for (const place of places.values()) {
    const days = [...new Set(place.visits)].sort();
    // A day still to come is shown and is no visit yet: nothing is counted or stamped with it.
    place.visits = days.filter((day) => !ahead(day, now));
    place.coming = days.filter((day) => ahead(day, now));
    place.unread = [...new Set(place.unread)];
    place.note = place.notes.join('\n\n');
    place.year = place.visits[0]?.slice(0, 4) ?? '';
  }
  return { places, odd };
}

/** What to change in which record for a change to a place: a place marked on two phones has two records. */
export function spread(place, { mark, add, drop, note, at }) {
  return place.records
    .map((record, i) => {
      const { data, id } = record;
      const change = {};
      if (mark && data.mark !== mark) change.mark = mark;
      if (drop?.length && listOf(data.visits).some((v) => drop.includes(dayOf(v) ?? String(v)))) change.drop = drop;
      if (add?.length && i === 0) change.add = add;
      const was = typeof data.note === 'string' ? data.note : '';
      // The words of all of them were shown as one text, and that text is now the first one's.
      if (note !== undefined && (i === 0 ? was !== note : was)) change.note = { was, now: i === 0 ? note : '' };
      if (at && i === 0) change.at = at;
      return { id, change };
    })
    .filter(({ change }) => Object.keys(change).length);
}

// ---- the numbers ----

const seen = (p) => p.mark !== 'want';
export const TOTAL = listed.filter((p) => p.un).length;
export const OTHERS = listed.length - TOTAL;

/** Every place once: a place with two records or five visits counts as one. */
export function numbers(places) {
  const list = [...places.values()];
  const been = list.filter(seen);
  const years = been.flatMap((p) => p.visits.map((v) => Number(v.slice(0, 4))));
  return {
    un: been.filter((p) => p.un).length,
    other: been.filter((p) => p.code && !p.un).length,
    own: been.filter((p) => !p.code).length,
    want: list.length - been.length,
    lived: list.filter((p) => p.mark === 'lived').length,
    first: years.length ? Math.min(...years) : null,
    latest: years.length ? Math.max(...years) : null,
    regions: Object.keys(REGIONS).map((region) => {
      const all = listed.filter((p) => p.region === region);
      const mine = been.filter((p) => p.region === region);
      return { region, un: mine.filter((p) => p.un).length, of: all.filter((p) => p.un).length, other: mine.filter((p) => !p.un).length, others: all.filter((p) => !p.un).length };
    }),
  };
}

const yearsOf = (p) => [...new Set(p.visits.map((v) => v.slice(0, 4)))];

/** The years with a visit, the latest first: `{ year, places, fresh }`, `fresh` those never seen before it. */
export function years(places) {
  const out = new Map();
  for (const p of places.values()) {
    if (!seen(p)) continue;
    yearsOf(p).forEach((year, i) => {
      const has = out.get(year) ?? { year, places: 0, fresh: 0 };
      out.set(year, { year, places: has.places + 1, fresh: has.fresh + (i ? 0 : 1) });
    });
  }
  return [...out.values()].sort((a, b) => (a.year < b.year ? 1 : -1));
}

/**
 * The passport's pages, at most `size` stamps to each: `{ title, part, of, count, groups: [{ name, stamps: [{ place, year }] }] }`.
 * By region a place is there once. By year it is there in every year with a visit, and a page holds as many years as fill it.
 */
export function pages(places, by = 'region', size = 9) {
  const list = [...places.values()].sort((a, b) => (a.visits[0] ?? '9').localeCompare(b.visits[0] ?? '9') || a.created - b.created || a.name.localeCompare(b.name));
  const been = list.filter(seen);
  const once = (some) => some.map((place) => ({ place, year: place.mark === 'want' ? '' : place.year }));
  const cut = (title, stamps) => {
    const of = Math.ceil(stamps.length / size);
    return Array.from({ length: of }, (_, i) => ({ title, part: i + 1, of, count: stamps.length, groups: [{ name: '', stamps: stamps.slice(i * size, (i + 1) * size) }] }));
  };
  const out = [];
  if (by === 'region') for (const region of [...Object.keys(REGIONS), null]) out.push(...cut(region ?? 'Places of my own', once(been.filter((p) => p.region === region))));
  else {
    const dated = been.flatMap((place) => yearsOf(place).map((year) => ({ place, year }))).sort((a, b) => b.year.localeCompare(a.year));
    for (let i = 0; i < dated.length; i += size) {
      const groups = [];
      for (const one of dated.slice(i, i + size)) {
        if (groups.at(-1)?.name !== one.year) groups.push({ name: one.year, stamps: [] });
        groups.at(-1).stamps.push(one);
      }
      const [to, from] = [groups[0].name, groups.at(-1).name];
      out.push({ title: from === to ? to : `${to} – ${from}`, part: 1, of: 1, count: groups.reduce((n, g) => n + g.stamps.length, 0), groups });
    }
    out.push(...cut('No year yet', once(been.filter((p) => !p.visits.length))));
  }
  return [...out, ...cut('Want to go', once(list.filter((p) => !seen(p))))];
}

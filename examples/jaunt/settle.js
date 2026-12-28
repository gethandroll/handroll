// What two phones, or two readings of one mail, made twice. Every phone works out the same answer from the same records, so
// any of them can settle it, or all at once: the oldest stands, takes what only the other has, and answers to the other's id
// too (`also`), so that what points there still finds it. Only once Handroll holds all that is the other one deleted. Two that
// say different things are never joined unasked.
import { flat } from './merge.js';
import { bare, nextKey, keyFor, sameThing, within } from './same.js';

const older = (a, b) => a.created - b.created || (a.id < b.id ? -1 : 1);
/** Two travellers of one name are one. */
export const nameKey = (name) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

/** The records of a kind that say the same thing by `key`, each later one with the first. */
function pairsBy(records, key) {
  const first = new Map();
  const out = [];
  for (const r of records.toSorted(older)) {
    const k = key(r);
    if (!k) continue;
    if (first.has(k)) out.push({ keep: first.get(k), drop: r });
    else first.set(k, r);
  }
  return out;
}

/** Each booking with the first one made that is the same thing. */
function twins(bookings) {
  const out = [];
  const firsts = [];
  for (const r of bookings.toSorted(older)) {
    const keep = firsts.find((one) => sameThing(one.data, r.data));
    if (keep) out.push({ keep, drop: r });
    else firsts.push(r);
  }
  return out;
}

const UNITS = [['title'], ['type'], ['start', 'start_zone'], ['end', 'end_zone'], ['from_code'], ['to_code'], ['from'], ['to'], ['address'], ['to_address'], ['confirmation'], ['terminal'], ['to_terminal'], ['seat'], ['checkin'], ['phone'], ['link'], ['cost', 'currency'], ['travellers'], ['cancelled']];
/** What leaving it out says is not "unknown" but "everyone" and "no". */
const TELLING = ['travellers', 'cancelled'];
const LONGEST = { note: 4000, check: 500, checked: 1000 };
const alone = ({ data }) => ({ also: data.also ?? [] });

/** What `keep` lacks of `drop`, as a change, and the fields in which the two do not agree. */
function compare(keep, drop, who = (id) => id) {
  const [a, b] = [keep.data, drop.data];
  const patch = {};
  const differ = [];
  const same = (f) => (f === 'travellers' ? flat((a[f] ?? []).map(who).sort()) === flat((b[f] ?? []).map(who).sort()) : typeof a[f] === 'string' && typeof b[f] === 'string' && !/^(start|end|checkin|link)/.test(f) ? bare(a[f]) === bare(b[f]) : flat(a[f]) === flat(b[f]));
  for (const unit of UNITS) {
    const [f] = unit;
    if (unit.every(same)) continue;
    // An airport by its code is the same one, whatever it is called.
    if ((f === 'from' || f === 'to') && a[`${f}_code`] && a[`${f}_code`] === b[`${f}_code`]) continue;
    // One of them says more of the same place.
    if (['from', 'to', 'address', 'to_address'].includes(f) && a[f] && b[f] && within(a[f], b[f])) {
      if (b[f].length > a[f].length) patch[f] = b[f];
      continue;
    }
    if (TELLING.includes(f)) differ.push(unit);
    else if (b[f] === undefined) continue;
    else if (a[f] === undefined) for (const one of unit) patch[one] = b[one] ?? null;
    else differ.push(unit);
  }
  for (const f of ['note', 'check', 'checked']) {
    if (!b[f] || a[f]?.includes(b[f])) continue;
    const both = a[f] ? `${a[f]}\n${b[f]}` : b[f];
    if (both.length > LONGEST[f]) differ.push([f]);
    else patch[f] = both;
  }
  for (const f of ['done', 'back']) if (b[f] && !a[f]) patch[f] = true;
  if (b.as_of && !(a.as_of >= b.as_of)) patch.as_of = b.as_of;
  if (b.key && !a.key) patch.key = b.key;
  return { patch, differ };
}
/** The change that lets `keep` answer to `drop`'s id, and to those `drop` answers to. */
const heirOf = (keep, drop) => [...new Set([...alone(keep).also, drop.id, ...alone(drop).also])];
const holds = (keep, drop) => heirOf(keep, drop).length === alone(keep).also.length;

/** Things typed on two phones for one bag, in the same words and never touched since. */
const loose = (items, person) => pairsBy(items.filter((r) => r.version <= 1 && !r.data.ticked), (r) => `${person(r.data.traveller) ?? ''}|${nameKey(r.data.text)}`);

/** Each id by the id of the record that stands for it. */
function aliases(records, pairs) {
  const out = new Map();
  const here = new Set(records.map((r) => r.id));
  for (const r of records) for (const id of alone(r).also) if (!here.has(id)) out.set(id, r.id);
  for (const { keep, drop } of pairs) for (const id of [drop.id, ...alone(drop).also]) out.set(id, keep.id);
  return (id) => out.get(id) ?? id;
}

/**
 * What to show of all records: `hidden` are ids of those another stands for, `of(id)` the id a pointer leads to, and `asks` the
 * pairs that are one thing and do not agree: `{keep, drop, differ, patch}`.
 */
export function joined(records) {
  const kind = (name) => records.filter((r) => r.kind === name);
  const trips = pairsBy(kind('trip'), () => 'trip');
  const people = pairsBy(kind('traveller'), (r) => nameKey(r.data.name));
  const person = aliases(kind('traveller'), people);
  const twice = twins(kind('booking')).map((pair) => ({ ...pair, ...compare(pair.keep, pair.drop, person) }));
  const sure = twice.filter((p) => !p.differ.length);
  const booking = aliases(kind('booking'), sure);
  const things = loose(kind('item'), person);
  return { trips, people, sure, things, asks: twice.filter((p) => p.differ.length), hidden: new Set([...trips, ...people, ...sure, ...things].map((p) => p.drop.id)), of: (id) => booking(person(id)) };
}

/** The next steps to one of each: `{change, patch, was}` a record, or `{remove, keep}`. Done again on each reading, it ends with none. */
export function steps(records) {
  const { trips, people, sure, things } = joined(records);
  const out = [...trips, ...things].map(({ keep, drop }) => ({ remove: drop, keep }));
  const changed = new Set();
  for (const { keep, drop, patch = {} } of [...people, ...sure]) {
    if (holds(keep, drop) && !Object.keys(patch).length) out.push({ remove: drop, keep });
    else if (!changed.has(keep.id)) {
      changed.add(keep.id); // a third one waits for the next reading
      const whole = { ...patch, also: heirOf(keep, drop) };
      out.push({ change: keep, patch: whole, was: Object.fromEntries(Object.keys(whole).map((f) => [f, keep.data[f] ?? null])) });
    }
  }
  return out;
}

/** The record that stands for one that is gone, which was `data` of a `kind`. */
export function heirIn(records, { kind, id, data }) {
  const who = (traveller) => records.find((r) => r.id === traveller || r.data.also?.includes(traveller))?.id ?? traveller;
  const alike = (r) => kind === 'item' && data?.text && nameKey(r.data.text) === nameKey(data.text) && who(r.data.traveller) === who(data.traveller);
  return records.find((r) => r.kind === kind && r.id !== id && (kind === 'trip' || r.data.also?.includes(id) || alike(r)));
}

/** Which of two that do not agree is to be believed: the one from the newer mail, else the one entered last. */
export const newer = ({ keep, drop }) => (keep.data.as_of && drop.data.as_of && keep.data.as_of > drop.data.as_of ? 'keep' : 'drop');
/** The change that makes one of two that do not agree: as the newer one has it. */
export function asOne(ask) {
  const { keep, drop, differ, patch } = ask;
  const theirs = newer(ask) === 'drop' ? Object.fromEntries(differ.flat().map((f) => [f, drop.data[f] ?? null])) : {};
  const whole = { ...patch, ...theirs, also: heirOf(keep, drop) };
  return { patch: whole, was: Object.fromEntries(Object.keys(whole).map((f) => [f, keep.data[f] ?? null])) };
}
/** The keys that say two are two: the plain one stays with the first. `[first, second]`. */
export function asTwo({ keep, drop }, bookings) {
  const key = (keep.data.key ?? drop.data.key ?? keyFor(keep.data) ?? keyFor(drop.data) ?? `${keep.data.type}/${(keep.id.match(/[a-z0-9]+/i)?.[0] ?? 'X').toUpperCase()}/1`);
  return [key, nextKey(key, bookings)];
}

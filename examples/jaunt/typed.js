// What is typed in the form of a booking, as a record's fields, and a record's fields as something to type over.
import { findPorts, portOf } from './ports.js';
import { zoneOfPlace } from './places.js';
import { amountOf, moves, zoneOn } from './rules.js';
import { addDays, dateOf, knows, timed } from './time.js';

export const HINTS = {
  title: { flight: ['Flight number', 'BA 117'], train: ['Train, coach or ferry', 'Eurostar 9014'], stay: ['Name of the place', 'Hotel Aurora'], car: ['Rental company', 'Sixt'], ticket: ['What it is', 'Dinner at Ramiro'], other: ['What it is', 'Walk to the lighthouse'] },
  from: { flight: 'From', train: 'From', car: 'Where you pick it up' },
  to: { flight: 'To', train: 'To', car: 'Where you bring it back' },
  address: { flight: 'Address where it leaves', train: 'Address where it leaves', car: 'Address where you pick it up' },
  start: { flight: 'Leaves', train: 'Leaves', stay: 'Check in', car: 'Pick up', ticket: 'Starts', other: 'Starts' },
  end: { flight: 'Lands', train: 'Arrives', stay: 'Check out', car: 'Bring back', ticket: 'Ends', other: 'Ends' },
};
export const HAS = {
  flight: ['from', 'to', 'to_address', 'terminal', 'to_terminal', 'seat', 'checkin'],
  train: ['from', 'to', 'to_address', 'terminal', 'seat', 'checkin'],
  stay: [],
  car: ['from', 'to', 'to_address'],
  ticket: ['seat'],
  other: [],
};
export const BLANK = { type: 'flight', title: '', from: '', to: '', startDate: '', startTime: '', startZone: '', endDate: '', endTime: '', endZone: '', address: '', to_address: '', confirmation: '', terminal: '', to_terminal: '', seat: '', checkin: '', phone: '', link: '', cost: '', currency: '', travellers: [], note: '' };
const place = (name, code) => (code && name ? `${code} ${name}` : (code ?? name ?? ''));
export function valuesOf(d) {
  const text = Object.fromEntries(['type', 'title', 'address', 'to_address', 'confirmation', 'terminal', 'to_terminal', 'seat', 'phone', 'link', 'currency', 'note'].map((f) => [f, d[f] ?? '']));
  const at = (local) => [local ? dateOf(local) : '', local && timed(local) ? local.slice(11) : ''];
  const [[startDate, startTime], [endDate, endTime]] = [at(d.start), at(d.end)];
  return { ...BLANK, ...text, from: place(d.from, d.from_code), to: place(d.to, d.to_code), startDate, startTime, startZone: d.start_zone, endDate, endTime, endZone: d.end_zone ?? '', checkin: at(d.checkin)[1], cost: d.cost === undefined ? '' : String(d.cost), travellers: d.travellers ?? [] };
}
/** Whether somebody has put anything into a new booking: a day and a zone filled in for them are nothing. */
export const begun = (v) => ['title', 'from', 'to', 'startTime', 'endTime', 'address', 'to_address', 'confirmation', 'terminal', 'to_terminal', 'seat', 'checkin', 'phone', 'link', 'cost', 'note'].some((f) => v?.[f]);

/** "LHR London Heathrow", "lhr" or "London Heathrow" as a name and a code. */
function placeOf(text, type) {
  const typed = text.trim();
  if (type !== 'flight') return { name: typed || null, code: null };
  const [, code, rest] = /^([A-Za-z]{3})(?:\s+(.*))?$/s.exec(typed) ?? [];
  const port = code && (code === code.toUpperCase() || !rest) ? portOf(code) : null;
  if (port) return { name: rest?.trim() || port.name, code: port.code };
  if (code && code === code.toUpperCase()) return { name: rest?.trim() || null, code };
  const named = findPorts(typed, 2);
  return named.length === 1 && named[0].name.toLowerCase() === typed.toLowerCase() ? { name: named[0].name, code: named[0].code } : { name: typed || null, code: null };
}

/** The zone of a side of a journey: an airport's, or that of the city its station is in. */
const sideZone = (text, type) => (type === 'flight' ? portOf(placeOf(text, type).code)?.zone : null) ?? zoneOfPlace(text, 'station');
/** The zone where a booking of this kind starts, by the places typed in it, or null. */
function startPlace(v) {
  if (moves(v.type)) return sideZone(v.from, v.type);
  return (v.type === 'car' ? sideZone(v.from, v.type) : null) ?? zoneOfPlace(v.address) ?? zoneOfPlace(v.title, 'title');
}
/** And where it ends, where that can be another place. */
const endPlace = (v) => (HAS[v.type].includes('to') ? (sideZone(v.to, v.type) ?? zoneOfPlace(v.to_address)) : null);

/**
 * The two zones of what is typed, worked out anew from all of it each time, so that no order of typing changes the answer. One
 * chosen by hand stands (`startZoneBy`, `endZoneBy`). Then the place decides, then where they are at that day and time in the
 * plan. A booking that is changed keeps its own until somebody touches what decides them.
 */
export function zonesFor({ values: v, touched, was }, { bookings, home }) {
  const did = (...fields) => fields.some((f) => touched.includes(f));
  let startZone = v.startZone;
  if (v.startZoneBy !== 'hand') {
    if (!was) startZone = startPlace(v) ?? (v.startDate ? zoneOn(v.startDate, bookings, home, v.startTime) : v.startZone);
    else startZone = (did('from', 'address', 'title', 'type') && startPlace(v)) || was.start_zone;
  }
  let endZone = v.endZone;
  if (v.endZoneBy !== 'hand') {
    if (!was) endZone = endPlace(v) ?? startZone;
    else {
      const own = was.end_zone ?? startZone;
      // What ends where it began goes along with its start.
      const along = !moves(v.type) && (!was.end_zone || was.end_zone === was.start_zone) ? startZone : own;
      endZone = (did('to', 'to_address', 'type') && endPlace(v)) || along;
    }
  }
  return { startZone, endZone };
}

/** The fields of the record that the touched values make, and what is wrong with them. */
export function readBooking({ values: v, touched, was }, isNew) {
  const out = {};
  const wrong = {};
  const on = (...fields) => isNew || fields.some((f) => touched.includes(f));
  const has = HAS[v.type];
  if (on('type')) out.type = v.type;
  if (on('title')) {
    out.title = v.title.trim();
    if (!out.title && moves(v.type)) {
      const [from, to] = ['from', 'to'].map((side) => placeOf(v[side], v.type));
      out.title = [from, to].map(({ code, name }) => code ?? name).filter(Boolean).join(' to ');
      if (!out.title) wrong.title = `Enter ${v.type === 'flight' ? 'its number, like BA 117' : 'what it is, like Eurostar 9014'}, or where it goes.`;
    }
    if (!out.title) wrong.title ??= `Enter ${v.type === 'stay' ? 'the name of the place' : v.type === 'car' ? 'the company' : 'what it is'}, like ${HINTS.title[v.type][1]}.`;
  }
  for (const side of ['from', 'to']) {
    if (!has.includes(side)) {
      if (on('type')) Object.assign(out, { [side]: null, [`${side}_code`]: null });
    } else if (on(side, 'type')) {
      const { name, code } = placeOf(v[side], v.type);
      Object.assign(out, { [side]: name, [`${side}_code`]: code });
    }
  }
  if (on('startDate', 'startTime', 'startZone')) {
    if (!v.startDate) wrong.startDate = 'Enter the day.';
    // A thing can be some time that day, but not a departure.
    else if (isNew && moves(v.type) && !v.startTime) wrong.startTime = 'Enter when it leaves.';
    else out.start = v.startTime ? `${v.startDate}T${v.startTime}` : v.startDate;
    out.start_zone = v.startZone;
    if (!knows(v.startZone)) wrong.startZone = 'Choose a city whose time it is there.';
  }
  if (on('endDate', 'endTime', 'endZone')) {
    const zone = v.endZone || v.startZone;
    if (v.endTime && !v.endDate) wrong.endDate = 'Enter the day too.';
    // The day it was filled in with says nothing until there is a time, or somebody chose it.
    else if (v.endDate && !(isNew && moves(v.type) && !v.endTime && !v.endDateBy)) {
      Object.assign(out, { end: v.endTime ? `${v.endDate}T${v.endTime}` : v.endDate, end_zone: zone });
      if (!knows(zone)) wrong.endZone = 'Choose a city whose time it is there.';
    } else Object.assign(out, { end: null, end_zone: null });
  }
  for (const f of ['address', 'confirmation', 'phone', 'note']) if (on(f)) out[f] = v[f].trim() || null;
  for (const f of ['to_address', 'terminal', 'to_terminal', 'seat']) {
    if (has.includes(f) ? on(f) : on('type')) out[f] = has.includes(f) ? v[f].trim() || null : null;
  }
  // A check-in with no time of day is not one this form shows, so it stays as it is.
  const unseen = was?.checkin && !timed(was.checkin) && !touched.includes('checkin');
  if (!has.includes('checkin')) {
    if (on('type')) out.checkin = null;
  } else if (on('checkin', 'startDate', 'startTime') && v.startDate && !unseen)
    out.checkin = v.checkin ? `${v.startTime && v.checkin > v.startTime ? addDays(v.startDate, -1) : v.startDate}T${v.checkin}` : null;
  if (on('link')) {
    const link = v.link.trim();
    out.link = !link ? null : /^[a-z]+:/i.test(link) ? link : `https://${link}`;
    if (out.link && !/^https:\/\/\S+$/.test(out.link)) wrong.link = 'Enter an address that starts with https://.';
  }
  if (on('cost', 'currency')) {
    const typed = v.cost.trim();
    const amount = typed ? amountOf(typed) : null;
    const currency = v.currency.trim().toUpperCase();
    if (typed && amount === null) wrong.cost = 'Enter the price as a number, like 1250 or 12.50.';
    if (typed && !/^[A-Z]{3}$/.test(currency)) wrong.currency = 'Enter its three letters, like EUR.';
    Object.assign(out, typed ? { cost: amount, currency } : { cost: null, currency: null });
  }
  if (on('travellers')) out.travellers = v.travellers.length ? v.travellers : null;
  return { data: out, wrong };
}

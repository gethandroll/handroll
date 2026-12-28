// What every screen reads: the records in words, who did what, the changes that did not go as made, and the forms half done.
import { handroll } from '/_handroll/client.js';
import { blobs } from '/blobs.js';
import { toast, unsay } from '/page.js';
import { WORDS } from '/rules.js';
import { joined, steps } from '/settle.js';
import { changeOf, clean, lay } from '/merge.js';
import { createStore, keeper } from '/store.js';
import { dateOf, timed, writer } from '/time.js';

export const say = writer();
export const keep = keeper(globalThis.localStorage);
const NOTES = 'jaunt.notes';
const DRAFTS = 'jaunt.drafts';

/** One request to the app's own host. A read asks Handroll itself, never the copy kept for offline use, and a file
 * goes straight there but for one meant for the `queue`. `kept` allows the kept copy. A write names who made it (`by`), and
 * Handroll refuses it when somebody else has signed in here since. The answer says who is (`person`). */
async function ask(method, path, { json, blob, key, by, kept, queue, signal } = {}) {
  const read = method === 'GET';
  const headers = { ...(json && { 'content-type': 'application/json' }), ...(blob && { 'content-type': blob.type || 'application/octet-stream' }), ...(!read && { 'idempotency-key': key ?? crypto.randomUUID(), ...(by && { 'handroll-by': by }) }) };
  try {
    const res = await fetch(path, { method, headers, body: blob ?? (json && JSON.stringify(json)), signal: AbortSignal.any([AbortSignal.timeout(blob ? 300_000 : 15_000), ...(signal ? [signal] : [])]), ...(((read && !kept) || (blob && !queue)) && { cache: 'no-store' }) });
    return { status: res.status, person: res.headers.get('handroll-person') ?? undefined, json: await res.json().catch(() => null) };
  } catch {
    return { status: 0, json: null };
  }
}

const listeners = new Set();
let drawing = false;
/** Called when there is something new to show, once for many changes in a row. */
export const onChange = (fn) => void listeners.add(fn);
export function changed() {
  seen = null;
  if (drawing) return;
  drawing = true;
  queueMicrotask(() => {
    drawing = false;
    for (const fn of listeners) fn();
  });
}

/** Called when it is learnt who is here, or that it is somebody else now. */
let greet = () => {};
export const onPerson = (fn) => void (greet = fn);

export const store = createStore({
  steps,
  someone: () => (merge(), changed(), greet()),
  // As the client itself does when the app is opened or the signal is back.
  poke: () => navigator.serviceWorker?.controller?.postMessage({ type: 'FLUSH', why: 'retry' }),
  ask, queued: () => handroll.queue.count(), keep, blobs, changed, tell, locks: navigator.locks ?? null });

// ---- the records ----

const KINDS = ['trip', 'traveller', 'booking', 'paper', 'item'];
/** All of it with what was made twice shown once, worked out anew when something changed. */
let seen = null;
const view = () => (seen ??= (() => {
  const records = KINDS.flatMap(store.all);
  return { records, ...joined(records) };
})());
const shown = (kind) => view().records.filter((r) => r.kind === kind && !view().hidden.has(r.id));
/** The id of the record that a pointer to a booking or a traveller leads to. */
export const leadsTo = (id) => (id ? view().of(id) : id);
/** Bookings read twice that do not say the same: somebody has to tell whether they are one. */
export const asks = () => view().asks;
/** The app is one trip: the first one made. */
export const theTrip = () => shown('trip')[0];
/** What the trip says of itself: its name, days and home. */
export const about = () => theTrip()?.data;
export const bookings = () => shown('booking');
export const travellers = () => shown('traveller');
export const papers = () => shown('paper');
export const items = () => shown('item');
export const travellerName = (id) => travellers().find((t) => t.id === leadsTo(id))?.data.name;

/** Several people use the app, so it matters who did a thing. */
export const shared = () => (store.me()?.people ?? []).filter((p) => !p.left).length > 1;
export function personName(id) {
  const person = store.me()?.people.find((p) => p.id === (id ?? null));
  return person ? `${person.name}${person.left ? ' (left)' : ''}` : 'Someone who left';
}
/** Whose change a record's last one was. */
const whose = (record) => {
  const by = record?.updated_by ?? null;
  return !record || by === (store.me()?.id ?? null) ? 'Another phone or your agent' : personName(by);
};

// ---- changes, in words ----

export const FIELDS = {
  name: 'the name', start: 'the start', end: 'the end', home_zone: 'the home time', type: 'the kind', title: 'the title', from: 'where from', from_code: 'where from', to: 'where to', to_code: 'where to',
  address: 'the address', to_address: 'the address where it ends', back: 'whether it is brought back', covered: 'the nights that are covered', confirmation: 'the confirmation', terminal: 'the terminal', to_terminal: 'the arrival terminal', seat: 'the seat', checkin: 'the check-in time', phone: 'the phone number', link: 'the link', cost: 'the price',
  travellers: 'who it is for', note: 'the note', check: 'what to check', cancelled: 'whether it is cancelled', done: 'whether it is done', text: 'the text', traveller: 'whose bag it is in', ticked: 'whether it is packed', booking: 'which booking it is with',
};
export function valueOf(field, data) {
  const v = data[field];
  if (v === undefined || v === null || v === '') return 'nothing';
  if (field === 'ticked') return 'packed';
  if (field === 'cost') return say.money(v, data.currency);
  if (field === 'travellers') return v.map((id) => travellerName(id) ?? 'someone').join(', ');
  if (field === 'traveller') return travellerName(v) ?? 'someone';
  if (field === 'booking') return store.get(v)?.data.title ?? 'another';
  if (field === 'type') return WORDS[v]?.name ?? v;
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (['start', 'end', 'checkin'].includes(field)) return timed(v) ? `${say.day(v)}, ${say.time(v)}` : say.day(dateOf(v));
  return String(v).length > 60 ? `${String(v).slice(0, 60)}…` : String(v);
}
export const titleOf = (record) => record?.data?.title ?? record?.data?.name ?? record?.data?.text ?? 'This';

/** Of what was typed or told, each person's own: `{[person]: …}`. */
const ofPerson = (key, who = store.person()) => (who === null ? null : (keep.get(key)?.[who] ?? null));
const setPerson = (key, value, who = store.person()) => keep.set(key, { ...keep.get(key), [who ?? '']: value });

const notesOf = (who) => ofPerson(NOTES, who) ?? [];
const recordNow = (id) => store.get(id);
/** Whether what a note offers is so already, or cannot be any more: then it has nothing left to say. */
function settled({ act: does }) {
  if (!does) return false;
  if (does.change && !does.create && !does.remove) {
    const record = recordNow(does.record.id);
    return !record || !changeOf(record.data, lay(record.data, { patch: does.change.patch, was: record.data }).data);
  }
  return !!does.remove && !recordNow(does.remove.id);
}
export const notes = () => (store.status().known ? notesOf().filter((n) => !settled(n)) : notesOf());
const saveNotes = (list, who) => (setPerson(NOTES, list.slice(-20), who), changed());
export const dismiss = (id) => saveNotes(notesOf().filter((n) => n.id !== id));
/** Somebody sets a field anew: what a note said about it is behind them. */
function forget(id, patch) {
  const list = notesOf();
  const left = list.filter((n) => !(n.act?.change && n.act.record.id === id && Object.keys(n.act.change.patch).some((f) => f in patch)) && !(n.about === id && n.fields?.some((f) => f in patch)));
  if (left.length < list.length) saveNotes(left);
}
const change = store.change;
store.change = (record, what, more) => {
  forget(record.id, what.patch);
  return change(record, what, more);
};

/** A change that did not go as it was made: said, and kept on the screen until somebody has seen to it. */
function tell({ what, op, record, fields, error, by: stands }) {
  const who = op?.by;
  // It is said in a note now, so nothing is offered that takes it back.
  if (op) unsay(op.key);
  if (what === 'joined') {
    // Two phones each set up the trip. What the second one called it is told, should it say another thing.
    if (record.kind !== 'trip' || ['name', 'start', 'end', 'home_zone'].every((f) => record.data[f] === stands.data[f])) return;
    const { name, start, end } = record.data;
    const pick = (data) => Object.fromEntries(['name', 'start', 'end', 'home_zone'].map((f) => [f, data[f]]));
    const note = { id: record.id, what, text: `The trip was set up twice: this one stands, and everything in both is here. The other was ${name}, ${say.day(start)} to ${say.day(end)}.`, act: { label: 'Use its name and days', record: { id: stands.id, kind: 'trip', data: stands.data }, change: { patch: pick(record.data), was: pick(stands.data) } } };
    return void saveNotes([...notesOf(who).filter((n) => n.id !== note.id), note], who);
  }
  const title = titleOf(record ?? { data: op.full ?? op.data ?? op.was });
  const by = whose(record);
  const note = { id: op.key, what, about: op.id, fields: fields?.flat() };
  if (what === 'one') {
    // They kept the values read last; the first has its own again, and the second comes back beside it.
    note.text = `${by} said that ${titleOf({ data: op.two.data })} is one booking, not two, so there is one now. You said two.`;
    const back = { ...op.two.data, key: record.data.key ?? op.two.data.key, also: record.data.also };
    note.act = { label: 'Make it two again', record: { id: record.id, kind: 'booking', data: record.data }, change: changeOf(record.data, clean(back)), create: { kind: 'booking', data: op.full } };
    return void saveNotes([...notesOf(who).filter((n) => n.id !== note.id), note], who);
  }
  if (what === 'two') {
    note.text = `${by} said that ${titleOf(record)} is two bookings, so they stay two. You said one.`;
    note.act = { label: 'Make it one', record: { id: op.id, kind: 'booking', data: op.full }, change: { patch: op.patch, was: op.was }, remove: { id: record.id, kind: 'booking', data: record.data } };
    return void saveNotes([...notesOf(who).filter((n) => n.id !== note.id), note], who);
  }
  if (what === 'clash') {
    const list = fields.map(([field]) => field);
    const theirs = list.map((f) => `${FIELDS[f] ?? f} is now ${valueOf(f, record.data)}`).join(', ');
    if (op.undo) note.text = `${by} has changed ${title} since: ${theirs}. That stays.`;
    else {
      note.text = `${by} changed ${title} too: ${theirs}. Not saved: ${list.map((f) => valueOf(f, op.patch)).join(', ')}.`;
      const all = fields.flat();
      const pick = (data) => Object.fromEntries(all.map((f) => [f, data[f] ?? null]));
      note.act = { label: 'Use mine', record: { id: op.id, kind: op.kind, data: record.data }, change: { patch: pick(op.patch), was: pick(record.data) } };
    }
  } else if (what === 'kept') {
    note.text = `${by} changed ${title} meanwhile, so it was not deleted.`;
    note.act = { label: 'Delete it', remove: { id: op.id, kind: op.kind, data: record.data } };
  } else if (what === 'gone') {
    if (!op.full) return;
    note.text = `${record ? by : 'Someone'} deleted ${title} while you changed it here.`;
    // A file stays with the record it was made for.
    if (op.kind !== 'paper') note.act = { label: 'Put it back with my change', create: { kind: op.kind, data: op.full, was: op.id } };
  } else {
    const refusal = String(error.message ?? '').replace(/\.$/, '');
    note.text = `${title} was not ${op.do === 'remove' ? 'deleted' : 'saved'}. Handroll says: ${refusal}.`;
    if (op.do === 'create') note.act = { label: 'Try again', again: { kind: op.kind, data: op.data, file: op.file } };
    if (op.do === 'patch') note.act = { label: 'Try again', record: { id: op.id, kind: op.kind, data: { ...op.full, ...op.was } }, change: { patch: op.patch, was: op.was } };
    if (error.code === 'lost') delete note.act;
  }
  saveNotes([...notesOf(who).filter((n) => n.id !== note.id), note], who);
}
export function act({ id, act }) {
  if (act.change) store.change(act.record, act.change);
  if (act.remove) store.remove(act.remove);
  if (act.again) store.create(act.again.kind, act.again.data, act.again.file ? { file: true } : {});
  if (act.create && !act.create.was) store.create(act.create.kind, act.create.data);
  else if (act.create) {
    const made = store.create(act.create.kind, act.create.data);
    // What pointed at the deleted one points at its return.
    const field = { booking: 'booking', traveller: 'traveller' }[act.create.kind];
    if (field) for (const r of [...papers(), ...items()]) if (r.data[field] && leadsTo(r.data[field]) === act.create.was) store.change(r, { patch: { [field]: made.id }, was: { [field]: r.data[field] } });
    if (act.create.kind === 'traveller')
      for (const b of bookings()) if (b.data.travellers?.includes(act.create.was)) store.change(b, { patch: { travellers: b.data.travellers.map((t) => (t === act.create.was ? made.id : t)) }, was: { travellers: b.data.travellers } });
  }
  dismiss(id);
}
/** The files a note may still send again. */
export const notedFiles = () => Object.values(keep.get(NOTES) ?? {}).flat().flatMap((n) => (n.act?.again?.file ? [n.act.again.data.file] : []));

/** Does it, and offers to take it back. */
export function undoable(text, ops) {
  toast(
    text,
    () => ops.forEach((op) => store.undo(op)),
    'Undo',
    8000,
    ops.map((op) => op.key),
  );
}
/** Deletes after the time an undo takes, so that taking it back changes nothing for anybody. */
export const HOLD = 8500;
export function removing(text, ...records) {
  const ops = records.map((r) => store.remove(r, { hold: HOLD }));
  toast(
    text,
    () => {
      if (ops.some((op) => !store.undo(op))) toast('Too late to take it back here. The owner can restore it from the trash in Handroll.');
    },
    'Undo',
    8000,
    ops.map((op) => op.key),
  );
}

// ---- forms half done ----

let early = {}; // typed before it is known who is here
export const drafts = () => Object.fromEntries(Object.entries({ ...ofPerson(DRAFTS), ...early }).filter(([, value]) => value));
export const draft = (name) => drafts()[name];
/** Keeps what is typed in a form for whoever typed it, or forgets it with null. */
export function saveDraft(name, value) {
  if (store.person() === null) {
    early = { ...early, [name]: value };
    return true;
  }
  const { [name]: _, ...rest } = ofPerson(DRAFTS) ?? {};
  return setPerson(DRAFTS, value ? { ...rest, [name]: value } : rest);
}
function merge() {
  // A form that only filled itself in says nothing over one that somebody typed in.
  const typed = Object.entries(early).filter(([, value]) => value && (!value.values || value.typed));
  early = {};
  for (const [name, value] of typed) saveDraft(name, value);
}

// The records of a demo, for one visitor: kept in their browser and sent nowhere. The platform puts this text ahead of
// client.js in a demo's frame, with `APP` before it, so the client's own calls to `fetch` reach this function in place of
// the server and an app's code works unchanged. Uses and errors, which the client also reports, are dropped.

const STORE = '_handroll:records';
const UNDO_KEPT = 50;

/** A sample with each day it counts from today put in, as this visitor's calendar has it: `{today}`, `{today-3}` (src/core/sample-days.ts). */
function dated(data) {
  if (Array.isArray(data)) return data.map(dated);
  if (data && typeof data === 'object') return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, dated(value)]));
  const found = typeof data === 'string' && /^\{today([+-]\d{1,4})?\}$/.exec(data);
  if (!found) return data;
  const now = new Date();
  // Noon, which every day has, also one on which the clocks change.
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + Number(found[1] ?? 0), 12);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

/** `{records, events, next}` as this visitor left it, or the app's samples. In memory in a browser that stores nothing. */
let memory = null;
function load() {
  try {
    const text = localStorage.getItem(STORE);
    if (text) return JSON.parse(text);
  } catch {}
  if (memory) return structuredClone(memory);
  const now = Date.now();
  // The first sample is the newest, so a list shows them in the order they were written.
  const records = APP.samples.map(({ kind, data }, i) => ({
    id: crypto.randomUUID(),
    kind,
    data: dated(data),
    version: 1,
    created: now - i,
    updated: now - i,
    deleted: null,
  }));
  const state = { records, events: [], next: 1 };
  // Kept, so that an id in a page's address still names its record on the next page.
  memory = structuredClone(state);
  try {
    save(state);
  } catch {}
  return state;
}

/** Stores the state. With no room for it the write is refused, and what was there before it stands. */
function save(state) {
  try {
    localStorage.setItem(STORE, JSON.stringify(state));
  } catch {
    if (readable()) throw new Refusal(507, 'quota', 'This browser has no room left for this app, so nothing was saved.');
    memory = state;
  }
}
/** False in a browser that keeps nothing for this page: the records then last as long as the page does. */
function readable() {
  try {
    localStorage.getItem(STORE);
    return true;
  } catch {
    return false;
  }
}

class Refusal {
  constructor(status, code, message, detail) {
    this.status = status;
    this.body = { error: { code, message, ...detail } };
  }
}

/** Tells the page around the demo that something happened, never what. */
const tell = (what) => parent.postMessage({ handroll: what }, APP.page);
addEventListener('pointerdown', () => tell('tap'), { capture: true, passive: true });

const accessTo = (kind) => APP.me.kinds.find((k) => k.name === kind)?.access;
function need(kind, access) {
  const has = accessTo(kind);
  if (!has || (access === 'write' && has !== 'write')) throw new Refusal(403, 'forbidden', `This app may not ${access} ${kind} records`);
}

/** The text a search reads in a record: its kind's search fields, as the server keeps them. */
const wordsOf = (r) =>
  APP.me.kinds
    .find((k) => k.name === r.kind)
    .search_fields.flatMap((field) => r.data[field] ?? [])
    .join(' ')
    .toLowerCase();

function find(state, id) {
  const r = state.records.find((r) => r.id === id && accessTo(r.kind));
  if (!r) throw new Refusal(404, 'not_found', `no record ${id}`);
  return r;
}

/** Puts `next` in the place of the record it changes, or adds it, and remembers what was there for undo. */
function write(state, next) {
  const at = state.records.findIndex((r) => r.id === next.id);
  const event_id = state.next++;
  state.events = [...state.events, { event_id, id: next.id, before: state.records[at] ?? null, after: next.version }].slice(-UNDO_KEPT);
  if (at < 0) state.records.push(next);
  else state.records[at] = next;
  save(state);
  tell('changed');
  return { record: next, event_id };
}

const current = (r, version) => {
  if (r.version !== version) throw new Refusal(409, 'stale', `record ${r.id} is at version ${r.version}, not ${version}`, { current: r });
  if (r.deleted) throw new Refusal(409, 'conflict', `record ${r.id} is in the trash`, { current: r });
};

const routes = {
  'GET me': () => APP.me,

  'GET records': (state, { query }) => {
    const kind = query.get('kind');
    if (kind) need(kind, 'read');
    const words = query.get('q')?.toLowerCase().split(/\s+/).filter(Boolean);
    const found = state.records
      .filter((r) => !r.deleted && (kind ? r.kind === kind : accessTo(r.kind)))
      .filter((r) => !words || (words.length > 0 && words.every((w) => wordsOf(r).includes(w))))
      .sort((a, b) => b.updated - a.updated || (a.id < b.id ? 1 : -1));
    const from = Number(query.get('cursor') ?? 0);
    const to = from + Math.min(Math.max(Math.trunc(Number(query.get('limit'))) || 50, 1), 200);
    return { records: found.slice(from, to), cursor: found.length > to ? String(to) : null };
  },

  'GET records/:id': (state, { id }) => find(state, id),

  'POST records': (state, { body: { id, kind, data } }) => {
    need(kind, 'write');
    if (state.records.some((r) => r.id === id)) throw new Refusal(409, 'conflict', `record ${id} exists`);
    const now = Date.now();
    return write(state, { id, kind, data, version: 1, created: now, updated: now, deleted: null });
  },

  'PUT records/:id': (state, { id, body: { data, version } }) => {
    const r = find(state, id);
    need(r.kind, 'write');
    current(r, version);
    return write(state, { ...r, data, version: r.version + 1, updated: Date.now() });
  },

  'DELETE records/:id': (state, { id, query }) => {
    const r = find(state, id);
    need(r.kind, 'write');
    current(r, Number(query.get('version')));
    const now = Date.now();
    return write(state, { ...r, version: r.version + 1, updated: now, deleted: now });
  },

  'POST undo': (state, { body: { event_id } }) => {
    const event = state.events.find((e) => e.event_id === event_id);
    const r = event && state.records.find((r) => r.id === event.id);
    if (!r) throw new Refusal(404, 'not_found', `no event ${event_id}`);
    if (r.version !== event.after) throw new Refusal(409, 'conflict', 'The record changed since', { current: r });
    const now = Date.now();
    // Undoing the write that made a record puts it in the trash, as the server does.
    return write(
      state,
      event.before ? { ...event.before, version: r.version + 1, updated: now } : { ...r, version: r.version + 1, updated: now, deleted: now },
    );
  },

  'POST errors': () => null,
};

/** Stands in for `fetch` in client.js, which only ever calls the app's own /api. */
// oxlint-disable-next-line no-unused-vars -- the platform returns it to client.js
async function fetch(path, { method = 'GET', body } = {}) {
  const url = new URL(path, location.origin);
  const [name, id] = url.pathname.replace(/^\/api\//, '').split('/');
  const answer = (status, json) => new Response(JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } });
  try {
    const route = routes[`${method} ${name}${id === undefined ? '' : '/:id'}`];
    if (!route) throw new Refusal(404, 'not_found', 'This is not available in a demo');
    return answer(200, route(load(), { id: id && decodeURIComponent(id), query: url.searchParams, body: typeof body === 'string' ? JSON.parse(body) : {} }));
  } catch (error) {
    if (error instanceof Refusal) return answer(error.status, error.body);
    throw error;
  }
}

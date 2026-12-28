// The saved mixes, and the changes still to be saved. A change is written down on this device before it is sent, so a
// phone with no signal, or an app closed the moment after, loses nothing. A mix gets its id here and keeps it however
// often it is sent, so an answer that was lost does not make two of it.
import { SOUNDS } from './sounds.js';

const BOOK = 'hush.mixes'; // as last read
const TODO = 'hush.unsent'; // changes not yet handed over, shared by every window of the app

const clamp = (loud) => Math.min(100, Math.max(1, Math.round(loud)));
const list = new Intl.ListFormat(undefined, { type: 'conjunction' });

/** What to call a mix that has no name. */
export function nameOf(sounds) {
  const names = Object.keys(sounds).map((id) => SOUNDS[id].name);
  return names.length > 3 ? `${names[0]}, ${names[1]} + ${names.length - 2}` : list.format(names);
}

/** A record as the app uses it, whoever wrote it: sounds it does not know are left out, and a wrong loudness is put right. */
export function read({ id, version, created = 0, data }) {
  const sounds = {};
  let unknown = 0;
  for (const one of Array.isArray(data?.sounds) ? data.sounds : []) {
    const key = String(one?.sound ?? one).trim().toLowerCase();
    const sound = Object.hasOwn(SOUNDS, key) ? key : Object.keys(SOUNDS).find((k) => SOUNDS[k].name.toLowerCase() === key);
    const loud = Number.parseFloat(one?.loud ?? 60);
    if (!sound) unknown++;
    else if (!(loud <= 0)) sounds[sound] = clamp(Number.isFinite(loud) ? loud : 60);
  }
  const name = typeof data?.name === 'string' ? data.name.replace(/\s+/g, ' ').trim() : '';
  return { id, version, created, name: name || nameOf(sounds) || 'Empty mix', sounds, unknown };
}
export const written = (name, sounds) => ({ name: name.trim().slice(0, 60), sounds: Object.entries(sounds).map(([sound, loud]) => ({ sound, loud: clamp(loud) })) });

const same = (a, b) => JSON.stringify([a?.name, a?.sounds]) === JSON.stringify([b?.name, b?.sounds]);

/** The same id for the same copy of the same mix, so that two windows told of one refusal make one copy. */
async function idFor(text) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  hash[6] = (hash[6] & 0x0f) | 0x40;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  return Array.from(hash.slice(0, 16), (b, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + b.toString(16).padStart(2, '0')).join('');
}

export function createMixes({ handroll, storage, changed, tell }) {
  const memory = {}; // what the device had no room for: newer than what is stored, and gone when the app closes
  const get = (key) => {
    if (memory[key]) return memory[key];
    try {
      return JSON.parse(storage.getItem(key)) ?? [];
    } catch {
      return [];
    }
  };
  const put = (key, value) => {
    try {
      storage.setItem(key, JSON.stringify(value));
      delete memory[key];
    } catch {
      memory[key] = value;
    }
  };

  let failed = false;
  let loaded = false;
  let busy = false;

  /** The mixes by age, with this device's own changes laid over them. */
  function all() {
    const found = new Map(get(BOOK).map((r) => [r.id, r]));
    for (const { does, id, data, at } of get(TODO)) {
      if (does === 'remove') found.delete(id);
      else found.set(id, { version: 1, created: at, ...found.get(id), id, data });
    }
    return [...found.values()].map(read).sort((a, b) => b.created - a.created || (a.id < b.id ? -1 : 1));
  }

  async function create(id, data) {
    // `records.create` picks an id at each call. This is the same request with one of our own, which is its key too: the
    // server answers a second sending with what the first one made.
    const res = await fetch('/api/records', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': id }, body: JSON.stringify({ kind: 'mix', id, data }) });
    const answer = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error(answer?.error?.message ?? `HTTP ${res.status}`), answer?.error, { status: res.status });
    return res.status === 202 ? { record: { id, kind: 'mix', data, version: 1, created: answer.at } } : answer;
  }
  const send = ({ does, id, data, version }) =>
    does === 'create' ? create(id, data) : does === 'update' ? handroll.records.update(id, data, version) : handroll.records.remove(id, version);

  const wrote = (record) => put(BOOK, [...get(BOOK).filter((r) => r.id !== record.id), { ...get(BOOK).find((r) => r.id === record.id), ...record }]);
  const forget = (id) => put(BOOK, get(BOOK).filter((r) => r.id !== id));

  /** A change the server would not take. Nothing another phone saved is written over, and nothing made here is dropped. */
  async function refused({ does, id, data, version }, error) {
    const now = error.current;
    /** It stays on this phone, where it can be played, and is sent again when it is changed or the app is opened. */
    const here = () => {
      put(TODO, [...get(TODO).filter((o) => o.id !== id || !o.refused), { does, id, data, version, at: later(), refused: true }]);
      tell(`Handroll did not take “${data.name}”, so it is only on this phone: ${error.message}`);
    };
    if (error.code === 'expired') return void put(TODO, [...get(TODO), { does, id, data, version: get(BOOK).find((r) => r.id === id)?.version ?? 1, at: later() }]);
    if (does === 'create') {
      // It had arrived after all.
      if (error.code === 'conflict') return;
      return here();
    }
    if (does === 'remove') {
      if (!now || now.deleted) return forget(id);
      wrote(now);
      return tell(`“${read(now).name}” was changed on another phone, so it was not deleted.`);
    }
    if (now && !now.deleted) {
      wrote(now);
      if (same(now.data, data)) return;
    } else if (error.status !== 404 && !now) {
      return here();
    } else if (get(TODO).some((o) => o.id === id && o.refused)) {
      // The mix itself was refused: this is a change to what is only here.
      return add({ does, id, data });
    } else {
      forget(id);
      add({ does: 'create', id: await idFor(id + JSON.stringify(data)), data });
      return tell(`“${data.name}” was deleted on another phone. It is saved again with your change.`);
    }
    const mine = { ...data, name: `${data.name.slice(0, 50)} (mine)` };
    add({ does: 'create', id: await idFor(id + JSON.stringify(mine)), data: mine });
    tell(`“${read(now).name}” was changed on another phone too. Yours is kept beside it as “${mine.name}”.`);
  }

  async function drain() {
    if (busy) return;
    busy = true;
    try {
      for (let op; (op = get(TODO).find((o) => !o.refused)); ) {
        try {
          const { record } = await send(op);
          if (op.does === 'remove') forget(op.id);
          else wrote(record);
          // Changes that waited behind this one are to what it made.
          put(TODO, get(TODO).map((o) => (o.id === op.id ? { ...o, version: record.version } : o)));
        } catch (error) {
          // No connection, or signed out, or too busy: it stays, and is tried again.
          if (!(error.status >= 400 && error.status < 500) || [401, 408, 429].includes(error.status)) break;
          await refused(op, error);
        }
        put(TODO, get(TODO).filter((o) => o.at !== op.at || o.id !== op.id));
        changed();
      }
    } finally {
      busy = false;
    }
    changed();
    chase();
  }

  /** A time after that of every change that waits: with the id it tells them apart. */
  const later = () => Math.max(Date.now(), ...get(TODO).map((o) => o.at + 1));
  function add(op) {
    const at = later();
    const ops = get(TODO).filter((o) => o.id !== op.id || !o.refused);
    const was = get(TODO).find((o) => o.id === op.id && o.refused);
    // What was refused is tried again as it is now. Handroll has no such mix to change or delete, if it was a new one.
    if (was?.does === 'create' && op.does === 'remove') return put(TODO, ops);
    if (was?.does === 'create') op = { ...op, does: 'create' };
    // Not sent yet: one change says it all. The first may be on its way, so it is left alone.
    const going = ops.find((o) => !o.refused);
    const before = ops.findIndex((o) => o.id === op.id && o !== going);
    if (before >= 0 && op.does === 'update') ops[before] = { ...ops[before], data: op.data };
    else ops.push({ ...op, at });
    put(TODO, ops);
  }
  let queued = 0; // changes in Handroll's own queue, which it sends in time, or when the browser is online again
  const unsent = () => get(TODO).filter((o) => !o.refused).length + queued;
  let wait = 0;
  let chasing;
  /** While something is unsent, asks now and then whether Handroll can be reached: 2 seconds, 4, 8, then every 15. */
  function chase() {
    clearTimeout(chasing);
    if (!unsent()) return void (wait = 0);
    wait = Math.min(15_000, wait * 2 || 2000);
    chasing = setTimeout(async () => {
      const there = await fetch('/api/me', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
      // The browser does not say so when it was only the server that was away.
      if (there && queued) dispatchEvent(new Event('online'));
      if (there) await drain();
      chase();
    }, wait);
  }
  const count = (n) => {
    queued = n;
    changed();
    chase();
  };
  handroll.on('queue', (e) => count(e.count));
  handroll.queue.count().then(count, () => {});

  const change = (op) => {
    wait = 0;
    add(op);
    changed();
    drain();
  };

  async function load() {
    try {
      const found = [];
      let cursor;
      do {
        const page = await handroll.records.list({ kind: 'mix', limit: 200, cursor });
        found.push(...page.records);
        ({ cursor } = page);
      } while (cursor);
      if (busy) return;
      // An answer kept from before, with no connection, may be older than what was saved since.
      const newer = get(BOOK).filter((r) => found.some((f) => f.id === r.id && f.version < r.version));
      put(BOOK, found.map((f) => newer.find((r) => r.id === f.id) ?? { id: f.id, version: f.version, created: f.created, data: f.data }));
      loaded = true;
      failed = false;
    } catch (error) {
      failed = error.status !== 401;
    }
    changed();
  }

  // A change that waited in Handroll's own queue and was refused when it was sent.
  const told = new Set();
  handroll.on('write-failed', async (error) => {
    const { method, path, body } = error.request ?? {};
    const does = { POST: 'create', PUT: 'update', DELETE: 'remove' }[method];
    const key = JSON.stringify(error.request);
    if (!does || !path?.startsWith('/api/records') || told.has(key)) return;
    told.add(key);
    const id = does === 'create' ? body?.id : path.split('?')[0].split('/')[3];
    await refused({ does, id, data: body?.data, version: get(BOOK).find((r) => r.id === id)?.version }, error);
    await load();
    drain();
  });
  handroll.on('change', () => load().then(drain));
  addEventListener('online', drain);
  addEventListener('storage', (e) => [BOOK, TODO].includes(e.key) && changed());

  return {
    all,
    /** On opening the app: reads, and tries again what was refused, for the reason may be gone. */
    load() {
      put(TODO, get(TODO).map((o) => ({ ...o, refused: undefined })));
      return load().then(drain);
    },
    /** How many changes Handroll did not take. */
    only: () => get(TODO).filter((o) => o.refused).length,
    /** Whether what waits is written on the device, and not only held while the app is open. */
    safe: () => !memory[TODO],
    failed: () => failed && !loaded,
    loaded: () => loaded || get(BOOK).length > 0,
    unsent,
    create(name, sounds) {
      const id = crypto.randomUUID();
      change({ does: 'create', id, data: written(name, sounds) });
      return id;
    },
    update: ({ id, version }, name, sounds) => change({ does: 'update', id, version, data: written(name, sounds) }),
    remove: ({ id, version }) => change({ does: 'remove', id, version }),
  };
}

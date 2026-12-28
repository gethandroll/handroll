// What the app shows and what it still has to save. A tap is written down on this phone before anything is sent, under a
// name of its own, and is crossed off only when the server itself has answered. So a tap made with no signal, in a save
// that hangs or a second before the app is closed is neither lost nor counted twice: what is new has its id from the tap
// on, and is the same record however often it is sent.
//
// It is not handed to Handroll's own queue, which would send it without this app: under the name of whoever is signed in
// by then, and with nobody to see to a refusal. A change is sent only while the person who made it is signed in, and the
// server is told whose it is, so it refuses one that is not theirs.
//
// `base` is the records as last read, kept as the `book` for when there is no signal. `ops` are the changes laid over
// them. Every window of the app sees the same ops: one closed in the middle of a save leaves its changes to the others.
//
// The store Notch and Tallyho have, with what a shelf needs more: words typed on and on are held together and go as one change,
// a deletion waits long enough to be taken back, and a file of a thousand books is written down in one go.

/** How long a window has for its own changes before another sends them too. */
const OWN = 10_000;
const PATIENCE = 15_000;

/** Answers that say nothing of the change itself: no signal, a server that is not well, a sign-in or a pause it asks for. */
const later = (status) => !(status >= 400 && status < 500) || [401, 408, 429].includes(status);

/** The same whatever order an object's keys are in. */
const flat = (v) =>
  JSON.stringify(v ?? null, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const same = (a, b) => flat(a) === flat(b);

/** Data with some fields changed; null takes a field away. */
export const patched = (data, fields) => Object.fromEntries(Object.entries({ ...data, ...fields }).filter(([, v]) => v !== null && v !== undefined));

/**
 * `changed()` is called when there is something new to show. `storage` is the browser's localStorage, or null where there
 * is none: then changes are kept only while the app is open, and `unkept()` says so.
 */
export function createStore({ app, kinds, changed, storage = null, fetch = (...asked) => globalThis.fetch(...asked), now = Date.now }) {
  const [OP, BOOK, WHO] = [`${app}.op.`, `${app}.book`, `${app}.who`];
  const here = crypto.randomUUID();

  const get = (key) => {
    try {
      return JSON.parse(storage.getItem(key));
    } catch {
      return null;
    }
  };
  const set = (key, value) => {
    try {
      storage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  };
  const unset = (key) => {
    try {
      storage.removeItem(key);
    } catch {}
  };

  let who = get(WHO); // {person, id, name, people}: `person` as the server names them, `id` as records do, null for the owner
  let sure = false; // the server, or the answer the phone keeps for the one signed in, has said who it is
  let signedOut = false;
  let reached = null; // whether the last reading was answered
  let problem = ''; // why it was not, when that is not the signal
  let base = new Map();
  let readAt = 0;
  const landed = new Map(); // what was saved since the base was read: id → {at, record}, record null once deleted
  const ops = new Map();
  const unkept = new Set();
  let last = 0;
  let sending = false;
  let reading = false;
  let readAgain = false;
  let tries = 0;
  let paused = 0; // until when the server asked for quiet: a file of books is more than it takes in a minute
  let timer = 0;
  let bookTimer = 0;

  // ---- what this phone holds ----

  function write(op) {
    ops.set(op.op, op);
    // Full: the book can be read again, a tap cannot be made again.
    if (set(OP + op.op, op) || (unset(BOOK), set(OP + op.op, op))) unkept.delete(op.op);
    else unkept.add(op.op);
    return op;
  }
  function erase(op) {
    ops.delete(op.op);
    unkept.delete(op.op);
    unset(OP + op.op);
  }
  const sorted = () => [...ops.values()].sort((a, b) => a.n - b.n);

  function land(id, record, at = now()) {
    if (record && base.get(id)?.version > record.version) return;
    const live = record && !record.deleted ? record : null;
    landed.set(id, { at, record: live });
    if (live) base.set(id, live);
    else base.delete(id);
  }
  /** Takes a reading as the base, with what was saved after it began laid over it. An older one is not taken. */
  function adopt(records, at) {
    if (at <= readAt) return;
    base = new Map(records.map((r) => [r.id, r]));
    readAt = at;
    for (const [id, saved] of landed) {
      if (saved.at < at) landed.delete(id);
      else if (!saved.record) base.delete(id);
      else if (!(base.get(id)?.version > saved.record.version)) base.set(id, saved.record);
    }
  }
  /**
   * Takes a book another window wrote. One from a time to come was written while this phone's clock was ahead, and says
   * nothing of which is newer: a reading made now is.
   */
  function heed(book) {
    if (book.at <= now()) adopt(book.records, book.at);
  }
  function saveBook() {
    clearTimeout(bookTimer);
    bookTimer = 0;
    const book = get(BOOK);
    if (book) heed(book); // another window has read since
    if (!set(BOOK, { at: readAt, records: [...base.values()] })) unset(BOOK);
    for (const op of ops.values()) if (op.done) erase(op);
  }
  // A long book takes a while to write: it is done less often then, and the ops hold the answers until it is.
  const saveSoon = () => (bookTimer ||= setTimeout(saveBook, 400 + 2 * base.size));
  /** The server has answered. The op stays, with the answer, until the book holds it: the app can be closed in between. */
  function settle(op, record) {
    land(op.id, record);
    write({ ...op, done: { record: record && !record.deleted ? record : null, at: now() } });
    saveSoon();
  }

  function take(op) {
    if (ops.get(op.op)?.done) return;
    ops.set(op.op, op);
    last = Math.max(last, op.n); // what is done next comes after it, whatever the clock says
    if (op.done) land(op.id, op.done.record, Math.min(op.done.at, now()));
  }
  {
    const book = get(BOOK);
    if (book) adopt(book.records, book.at > now() ? 1 : book.at);
    const keys = [];
    try {
      for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
    } catch {}
    for (const op of keys.filter((k) => k.startsWith(OP)).map(get)) if (op) take(op);
    if ([...ops.values()].some((op) => op.done)) saveSoon();
  }
  /** Another window wrote something down. */
  function heard(key) {
    if (key === BOOK) {
      const book = get(BOOK);
      if (book) heed(book);
    } else if (key?.startsWith(OP)) {
      const op = get(key);
      if (op) take(op);
      else ops.delete(key.slice(OP.length));
      if (op && !op.done) plan(OWN + 100);
    } else return;
    changed();
  }

  // ---- the server ----

  /** Asked past the phone's own copies: the answer is the server's or there is none. */
  async function call(path, { method = 'GET', op, key, body } = {}) {
    let res;
    let answer;
    try {
      res = await fetch(path, {
        method,
        cache: 'no-store',
        signal: AbortSignal.timeout(PATIENCE),
        ...(op && {
          keepalive: true, // it goes on when the app is closed
          headers: { 'handroll-by': op.person, 'idempotency-key': key, ...(body && { 'content-type': 'application/json' }) },
          ...(body && { body: JSON.stringify(body) }),
        }),
      });
      answer = await res.json();
    } catch {
      if (!res || res.ok) throw Object.assign(new Error('There is no connection.'), { status: 0 });
    }
    const person = res.headers.get('handroll-person');
    // Somebody else has signed in, in another window: from here on nothing of the one before is shown.
    if (person && sure && person !== who.person && !op) {
      sure = false;
      changed();
      identify().then(load);
    }
    if (res.ok) return answer;
    const wait = Number(res.headers.get('retry-after')) * 1000 || 0;
    throw Object.assign(new Error(`Handroll answered ${res.status}.`), answer?.error, { status: res.status, wait, other: Boolean(op && person && person !== op.person) });
  }

  /** Who is signed in here. Asked through the phone's worker, which keeps the answer for when there is no signal and forgets it at each sign-in. */
  async function identify() {
    let res;
    try {
      res = await fetch('/api/me', { signal: AbortSignal.timeout(PATIENCE) });
      const body = await res.json();
      const person = res.headers.get('handroll-person');
      if (res.ok && person) {
        who = { person, id: body.me.id ?? null, name: body.me.name, people: body.people };
        sure = true;
        set(WHO, who);
        // Tapped before this was known, on a page that showed the same person's.
        for (const op of ops.values()) if (op.person === undefined && (op.guess ?? person) === person) write({ ...op, person, by: who.id });
      }
    } catch {}
    if (res?.status === 401) signedOut = true;
    else if (!sure) plan(PATIENCE);
    changed();
    drain();
  }

  async function readKind(kind) {
    const records = [];
    let cursor;
    do {
      const page = await call(`/api/records?${new URLSearchParams({ kind, limit: 200, ...(cursor && { cursor }) })}`);
      records.push(...page.records);
      cursor = page.cursor;
    } while (cursor);
    return records;
  }
  async function load() {
    if (reading) return void (readAgain = true);
    reading = true;
    readAgain = false;
    const began = now();
    try {
      const lists = await Promise.all(kinds.map(readKind));
      readAt = Math.min(readAt, began - 1); // a clock put back must not make every reading an old one
      adopt(lists.flat(), began);
      reached = true;
      signedOut = false;
      problem = '';
      saveSoon();
    } catch (error) {
      reached = false;
      if (error.status === 401) signedOut = true;
      else problem = error.status ? error.message : '';
      plan(PATIENCE);
    }
    reading = false;
    changed();
    drain();
    if (readAgain) load();
  }

  // ---- sending ----

  /** Held back for more taps, for a moment: a longer one was written under another clock. */
  const held = (op) => op.hold > now() && op.hold < now() + OWN;
  const ready = (op) => !op.failed && (op.w === here || Math.abs(now() - op.at) > OWN) && !held(op);
  /** The next change to send. What was done to a record waits for what was done to it before, and holds up no other. */
  function next() {
    const before = new Set();
    for (const op of sorted()) {
      if (op.done) continue;
      if (!before.has(op.id) && op.person === who.person && ready(op)) return op;
      before.add(op.id);
    }
  }

  /** Makes one change. Answers the record as it is then, null when it is gone. */
  async function send(op) {
    if (op.do === 'create') {
      try {
        return (await call('/api/records', { method: 'POST', op, key: op.id, body: { kind: op.kind, id: op.id, data: op.data } })).record;
      } catch (error) {
        if (error.current) return error.current; // an earlier sending arrived after all
        throw error;
      }
    }
    const path = `/api/records/${encodeURIComponent(op.id)}`;
    let record = base.get(op.id);
    if (!record) {
      // What is known here can be old. Only the server says that a record is gone.
      const now = await call(path).catch((error) => {
        if (error.status !== 404) throw error;
      });
      if (now && !now.deleted) record = now;
    }
    for (let i = 0; ; i++) {
      if (!record) {
        if (op.do === 'remove') return null;
        throw Object.assign(new Error('It was deleted on another device.'), { status: 404, code: 'gone' });
      }
      const at = { op, key: `${op.op}.${record.version}` };
      try {
        if (op.do === 'remove') {
          if (!same(record.data, op.seen)) throw Object.assign(new Error('It was changed on another device.'), { status: 409, code: 'changed' });
          await call(`${path}?version=${record.version}`, { method: 'DELETE', ...at });
          return null;
        }
        const fields = Object.entries(op.fields).filter(([name, value]) => !same(record.data[name], value));
        if (!fields.length) return record;
        // Only what this person changed is written, and never over what another window or device has put there since.
        if (fields.some(([name]) => !same(record.data[name], op.was[name]))) throw Object.assign(new Error('It was changed on another device.'), { status: 409, code: 'changed' });
        return (await call(path, { method: 'PUT', body: { data: patched(record.data, op.fields), version: record.version }, ...at })).record;
      } catch (error) {
        if (error.other || error.code === 'changed') throw error;
        if (error.status === 404) record = null;
        else if (error.current && i < 5) {
          record = error.current.deleted ? null : error.current;
          land(op.id, record);
        } else throw error;
      }
    }
  }

  /** Looks again after so long, or sooner if it was going to. */
  let due = Infinity;
  function plan(ms) {
    const at = now() + ms;
    if (at >= due && due > now()) return;
    due = at;
    clearTimeout(timer);
    timer = setTimeout(() => {
      due = Infinity;
      if (!sure) identify();
      else if (reached === false) load();
      else drain();
      changed();
    }, ms);
  }

  async function drain() {
    if (sending || !sure || signedOut) return;
    if (paused > now()) return plan(paused - now());
    sending = true;
    for (let op; (op = next());) {
      op = write({ ...op, tried: true });
      try {
        const record = await send(op);
        tries = 0;
        settle(op, record);
      } catch (error) {
        if (error.other) {
          sure = false;
          sending = false;
          identify().then(load);
          return;
        }
        if (later(error.status)) {
          if (error.status === 401) signedOut = true;
          if (!error.status) reached = false;
          if (error.wait) paused = now() + error.wait;
          if (!signedOut) plan(Math.max(error.wait ?? 0, Math.min(60_000, 3000 * 2 ** tries++)));
          break;
        }
        // Taken back or tried again meanwhile, in this window or another.
        if (ops.has(op.op)) write({ ...op, failed: { message: error.message, code: error.code } });
      }
      changed();
    }
    sending = false;
    const waits = sorted().filter((op) => !op.done && !op.failed && op.person === who?.person);
    if (waits.length) plan(paused > now() ? paused - now() : Math.max(50, Math.min(PATIENCE, ...waits.map((op) => (held(op) ? op.hold - now() : op.w === here ? PATIENCE : op.at + OWN + 50 - now() > 0 ? op.at + OWN + 50 - now() : PATIENCE)))));
    changed();
  }

  // ---- what the app asks ----

  function all(kind) {
    const out = new Map();
    for (const r of base.values()) if (r.kind === kind) out.set(r.id, r);
    for (const op of sorted()) {
      if (op.kind !== kind || op.done) continue;
      const r = out.get(op.id);
      if (op.do === 'create') out.set(op.id, r ?? { id: op.id, kind, data: op.data, version: 0, created: op.at, created_by: op.by, pending: !op.failed });
      else if (op.do === 'remove') out.delete(op.id);
      else if (r) out.set(op.id, { ...r, data: patched(r.data, op.fields), pending: true });
    }
    return [...out.values()];
  }
  const one = (kind, id) => all(kind).find((r) => r.id === id);

  /** What was held back for more taps goes before anything done after it. */
  function release() {
    for (const op of ops.values()) if (op.hold && !op.tried && op.w === here) write({ ...op, hold: 0 });
  }
  function note(op, hold = 0) {
    last = Math.max(last + 0.001, now());
    const mine = { op: crypto.randomUUID(), n: last, at: now(), w: here, by: who?.id ?? null, guess: who?.person ?? null, ...(hold && { hold: now() + hold }), ...op };
    if (who && (sure || signedOut)) mine.person = who.person; // signed out, it is by who held the phone last
    return write(mine);
  }
  function push(op, hold) {
    release();
    note(op, hold);
    changed();
    if (!sure) plan(2000);
    drain();
  }
  /** A change to this record that nobody has begun to send, so it can still be another. */
  const untold = (id, does) => sorted().find((op) => op.id === id && op.do === does && !op.tried && !op.done && op.w === here);

  return {
    all,
    get: one,
    /** How many changes are still to be sent, however new. */
    unsent: () => sorted().filter((op) => !op.done && !op.failed && op.person === who?.person).length,
    load,
    identify,
    drain,
    heard,
    who: () => who,
    /** Whether a record is by the person here. */
    mine: (record) => (record.created_by ?? null) === (who?.id ?? null),
    ready: () => reached !== null || readAt > 0 || ops.size > 0,
    /** How it stands with the server, for the page to say. */
    state: () => ({ sure, signedOut, reached, problem, unkept: unkept.size > 0 }),

    create(kind, data) {
      const id = crypto.randomUUID();
      push({ do: 'create', kind, id, data: patched(data, {}) });
      return id;
    },
    /** Many at once, as from a file. Answers their ids. */
    createAll(kind, list) {
      release();
      const ids = list.map((data) => note({ do: 'create', kind, id: crypto.randomUUID(), data: patched(data, {}) }).id);
      changed();
      if (!sure) plan(2000);
      drain();
      return ids;
    },
    /** Changes some fields; null takes one away. With `hold`, more changes to the same record within that time go with it. */
    patch(kind, id, fields, { hold } = {}) {
      const made = untold(id, 'create');
      if (made) return void (write({ ...made, data: patched(made.data, fields) }), changed());
      const record = one(kind, id);
      if (!record) return;
      const was = Object.fromEntries(Object.keys(fields).map((name) => [name, record.data[name] ?? null]));
      const begun = hold && untold(id, 'patch');
      if (begun) {
        write({ ...begun, fields: { ...begun.fields, ...fields }, was: { ...was, ...begun.was }, hold: now() + hold });
        changed();
        plan(hold);
      } else push({ do: 'patch', kind, id, fields, was }, hold);
    },
    /** Takes a record away. It is sent `hold` later, or before whatever is done next, so that until then `restore` is all it takes to have it back. */
    remove(kind, id, { hold } = {}) {
      const made = untold(id, 'create');
      if (made) {
        for (const op of sorted()) if (op.id === id) erase(op);
        return changed();
      }
      const record = one(kind, id);
      if (record) push({ do: 'remove', kind, id, seen: record.data }, hold);
    },
    /** Brings back what was taken away: the same record if its deletion has not left, else a new one with what it held. */
    restore(kind, id, data) {
      const op = untold(id, 'remove');
      if (op) return void (erase(op), changed());
      this.create(kind, data);
    },

    /** Changes that have waited longer than a save takes. */
    waiting: () => sorted().filter((op) => !op.done && !op.failed && op.person === who?.person && (reached === false || now() - op.at > 4000)).length,
    /** Those the server would not take. Each stays until it is tried again and taken, or given up. */
    failed: () => sorted().filter((op) => op.failed && op.person === who?.person),
    retry(op) {
      const data = base.get(op.id)?.data;
      // The person has seen that somebody changed it, and wants theirs all the same.
      write({ ...op, failed: undefined, w: here, ...(op.was && data && { was: Object.fromEntries(Object.keys(op.fields).map((name) => [name, data[name]])) }), ...(op.do === 'remove' && { seen: data }) });
      changed();
      drain();
    },
    giveUp(op) {
      for (const o of sorted()) if (o === op || o.op === op.op || (op.do === 'create' && o.id === op.id)) erase(o);
      changed();
      drain();
    },
    /** Tapped before the app knew who was here, on a page that showed another person's. */
    unclaimed: () => sorted().filter((op) => sure && op.person === undefined && !op.done),
    claim(yes) {
      for (const op of this.unclaimed()) write(yes ? { ...op, person: who.person, by: who.id } : { ...op, person: op.guess });
      changed();
      drain();
    },
    /** The app is being closed or put away: what was held back goes now, and what is known is kept. */
    flush() {
      release();
      drain();
      if (bookTimer) saveBook();
    },
  };
}

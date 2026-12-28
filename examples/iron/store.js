// The log on this phone. A change is written down here before anything is sent, so a tick made with no signal, or a second
// before the app is closed, is still there.
//
// For each record this phone holds three things: `base`, what Handroll is known to have; `data`, how the person left it; and
// `out`, the one write on its way, whole, with a key of its own. A write is written down before it leaves and is repeated
// exactly as it was, under the same key, until it is answered: Handroll carries out a key once, and answers it again as the
// first time. So a lost answer leaves nothing to guess. Once it is answered `base` is what was sent, and what has changed
// since goes as the next write. Only when another device saved in between are the two put together (`merge`).
//
// A record has a line of its own in the browser's storage from its first change until it is both with Handroll and in
// `copy`, the whole log as last read, which is what the app opens with when there is no signal. That storage is small and
// writes at once, so it is for what a tick changes. A long record, such as months of a file brought in, is laid `aside`
// in a larger one, and so is any that finds no room.

const LINES = 'iron.doc.';
/** Characters above which a record is laid aside: some hundred sets. */
const LONG = 30_000;
/** Fields that say something only together, so they are taken from one side together. */
const TOGETHER = [
  ['weight', 'unit', 'bar'],
  ['rest_from', 'rest_to'],
];
/** What a tick vouches for: that this, all of it, was lifted. */
const LIFTED = ['weight', 'unit', 'reps', 'seconds', 'metres', 'done'];

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const keyed = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => plain(x) && x.key !== undefined);

/** The same, whatever order an object's fields are in. */
export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!plain(a) || !plain(b)) return false;
  const fields = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...fields].every((f) => same(a[f], b[f]));
}

/**
 * What two devices made of the same thing. `base` is what both began from. A field only one of them changed is as they
 * left it, and one both changed is as it is here. A weight goes with its unit, and a set newly ticked with all its numbers. In a list whose items have a `key` that holds for each item: one that
 * was taken out on one side and changed on the other stays, so a set ticked with no signal is never lost.
 */
export function merge(base, mine, theirs) {
  if (same(mine, theirs) || same(theirs, base)) return mine;
  if (same(mine, base)) return theirs;
  if (plain(mine) && plain(theirs)) {
    const out = {};
    const from = plain(base) ? base : {};
    const whole = new Map();
    const take = (fields, side) => fields.forEach((f) => whole.set(f, side));
    for (const group of TOGETHER) if (group.some((f) => f in mine || f in theirs)) take(group, group.every((f) => same(mine[f], from[f])) ? theirs : mine);
    if (!from.done && (mine.done || theirs.done)) take(LIFTED, mine.done ? mine : theirs);
    for (const f of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const value = whole.has(f) ? whole.get(f)[f] : merge(from[f], mine[f], theirs[f]);
      if (value !== undefined) out[f] = value;
    }
    return out;
  }
  if ((keyed(mine) || mine?.length === 0) && (keyed(theirs) || theirs?.length === 0)) {
    const by = (list) => new Map((Array.isArray(list) ? list : []).map((x) => [x.key, x]));
    const [b, m, t] = [by(base), by(mine), by(theirs)];
    const order = (list) => (Array.isArray(list) ? list : []).map((x) => x.key).filter((k) => m.has(k) && t.has(k) && b.has(k));
    const [first, second] = same(order(mine), order(base)) ? [theirs, mine] : [mine, theirs];
    const keys = first.map((x) => x.key);
    // What only the other list has goes in after the item it follows there.
    second.forEach((x, i) => {
      if (!keys.includes(x.key)) keys.splice(i ? keys.indexOf(second[i - 1].key) + 1 : 0, 0, x.key);
    });
    return keys.flatMap((k) => {
      if (m.has(k) && t.has(k)) return [merge(b.get(k), m.get(k), t.get(k))];
      const only = m.get(k) ?? t.get(k);
      return b.has(k) && same(only, b.get(k)) ? [] : [only];
    });
  }
  return mine;
}

/**
 * A record with a key of its own for each item of a list. The app gives them so; an agent may repeat one, and then a tick
 * would land on the wrong exercise. The same record comes out the same on every device.
 */
export function distinct(value) {
  if (Array.isArray(value)) {
    const seen = new Set();
    return value.map((x) => {
      x = distinct(x);
      if (!plain(x) || x.key === undefined) return x;
      let { key } = x;
      for (let n = 2; seen.has(key); n++) key = `${String(x.key).slice(0, 50)}-${n}`;
      seen.add(key);
      return key === x.key ? x : { ...x, key };
    });
  }
  return plain(value) ? Object.fromEntries(Object.entries(value).map(([f, v]) => [f, distinct(v)])) : value;
}

/** Whether a refusal stands until something is changed. Signing in again, waiting or a better signal can turn it into a yes. */
const final = (error) => error.status >= 400 && error.status < 500 && ![401, 408, 409, 429].includes(error.status);

/**
 * `api` has `list({kind, limit, cursor})` and `write({kind, id, key, data, version})`: a new record without `version`, a
 * deletion with `data` null. `live()` says who the server itself says is signed in, or null when it does not answer.
 * `person` is who was the last time, or null: each has lines and a copy of their own, so that what one left unsent is sent
 * as theirs, once they are back, and never as another's. `storage` is the browser's, and `copy` has
 * `read(person)` and `write(person, records)`, and `aside`, for one record at a time, `all(person)`, `put(person, record)`
 * and `drop(person, id)`; these answer later. `changed()` is called when there is something new to show, and `told(what, record, error)`
 * when the person should know: 'copied' (deleted elsewhere while it was changed here), 'gone' (the same, of what cannot be
 * copied), 'undeleted' (a deletion was refused), 'full', 'here' (who this is, first known) or 'person' (another is signed in: the app starts again as theirs).
 *
 * A record Handroll refuses stays on this phone as the person left it, marked `refused` with the reason. It is sent again
 * once it is changed, once `retry` is called, and each time the app is opened.
 */
export function createStore({ person = null, api, kinds, storage, copy, aside, live, changed, told, now = Date.now, wait = (fn, ms) => setTimeout(fn, ms) }) {
  // By id: `{id, kind, base: {version, data} | null, data, out, due, at, refused}`. `data` is null for a deleted one.
  const docs = new Map();
  let DOC = LINES + (person ?? '') + '.';
  let sure = false; // the server has said who is here since this page was opened
  let away = false; // another person is
  let loaded = false;
  let sending = null;
  let reading = null;
  let opening = null;
  let more = false;
  let timer = 0;
  let pausing = false;
  let stuck = false;

  const clean = (d) => !d.out && d.base !== null && same(d.data, d.base.data);
  const item = (id) => {
    try {
      return JSON.parse(storage.getItem(DOC + id));
    } catch {
      return null;
    }
  };
  const drop = (id) => {
    try {
      storage.removeItem(DOC + id);
    } catch {}
  };
  const held = () => {
    try {
      return Array.from({ length: storage.length }, (_, i) => storage.key(i)).flatMap((k) => (k.startsWith(DOC) ? [k.slice(DOC.length)] : []));
    } catch {
      return [];
    }
  };
  const outside = new Set(); // the ids laid aside, or on their way there: what this window has of them is the newest
  let laying = Promise.resolve();
  let last = 0;
  /** Does something with what is laid aside, one after another. */
  const lay = (fn) => {
    const done = laying.then(fn);
    laying = done.catch(() => {});
    return done;
  };
  const name = () => person ?? '';
  function write(d) {
    // Of a line and a record laid aside under one id, the later counts.
    d.rev = last = Math.max(last + 1, now());
    const text = JSON.stringify(d);
    if (text.length <= LONG) {
      try {
        storage.setItem(DOC + d.id, text);
        if (outside.delete(d.id)) lay(() => outside.has(d.id) || aside.drop(name(), d.id)).catch(() => {});
        return;
      } catch {} // no room
    }
    outside.add(d.id);
    lay(async () => {
      const newest = outside.has(d.id) && (docs.get(d.id) ?? (d.gone && d));
      if (!newest) return;
      try {
        await aside.put(name(), newest);
        if (outside.has(d.id)) drop(d.id);
      } catch {
        told('full', newest);
      }
    });
  }

  /** Holds a record, in its line too. Read from Handroll and not changed here it needs none: `copy` will have it. */
  function keep(d) {
    for (const f of ['refused', 'out', 'due']) if (!d[f]) delete d[f];
    docs.set(d.id, d);
    if (!clean(d) || outside.has(d.id) || item(d.id)) write(d);
  }
  /** Lets go of a record. Its line says so until `copy` no longer has it. */
  function forget(id) {
    docs.delete(id);
    write({ id, gone: true });
  }
  /** A record as any window of this phone last left it. */
  const take = (id) => {
    if (outside.has(id)) return docs.get(id);
    const line = item(id);
    return line ? (line.gone ? undefined : line) : docs.get(id);
  };

  const left = new Set(held()); // what was here when the page was opened
  for (const id of left) {
    const d = item(id);
    if (d && !d.gone) docs.set(id, { ...d, refused: undefined });
  }

  /**
   * Whether the server answers and it is this person's log it holds. What was written down before the first answer is by
   * whoever is here now, so it goes to their lines; what the page found there stays with the one it was.
   */
  async function here() {
    const who = away ? null : await live();
    if (who === null || who === person) {
      sure ||= who !== null;
      return who !== null;
    }
    const theirs = (id) => person === null || (!sure && !left.has(id));
    const moved = held().filter(theirs);
    try {
      for (const id of [...outside].filter(theirs)) {
        await lay(() => {});
        if (docs.has(id)) await aside.put(who, docs.get(id));
        await aside.drop(name(), id);
      }
      for (const id of moved) {
        storage.setItem(`${LINES}${who}.${id}`, storage.getItem(DOC + id));
        drop(id);
      }
    } catch {
      // No room, or no storage. With no name known there is none to get wrong, and what this window holds is sent. Else nothing is
      // sent under a name that may be wrong, and it is tried again.
      if (person !== null) return false;
      for (const id of docs.keys()) if (!clean(docs.get(id))) outside.add(id);
    }
    if (person === null) {
      person = who;
      DOC = `${LINES}${who}.`;
      sure = true;
      told('here', who);
      return true;
    }
    away = true;
    told('person', who);
    return false;
  }

  /** Takes in the copy, once, under what the lines say. */
  const open = () =>
    (opening ??= (async () => {
      for (const d of (await aside.all(name()).catch(() => null)) ?? []) {
        const known = item(d.id) ?? docs.get(d.id);
        if (known?.rev >= d.rev) {
          lay(() => outside.has(d.id) || aside.drop(name(), d.id)).catch(() => {});
          continue;
        }
        if (d.gone) docs.delete(d.id);
        else docs.set(d.id, { ...d, refused: undefined });
        outside.add(d.id);
        left.add(d.id);
        drop(d.id);
      }
      for (const { id, kind, version, data } of (await copy.read(person).catch(() => null)) ?? []) {
        const line = item(id);
        if (!line && !docs.has(id) && !outside.has(id)) docs.set(id, { id, kind, base: { version, data }, data });
      }
      changed();
    })());

  /** Writes the copy, and then crosses off the lines it has made needless. */
  async function remember() {
    if (person === null || away) return; // nobody knows yet whose it is
    const lines = held().map((id) => [id, storage.getItem(DOC + id)]);
    const whole = [...outside].map((id) => [id, docs.get(id)]).filter(([, d]) => !d || clean(d));
    try {
      await copy.write(person, [...docs.values()].filter((d) => d.base && d.base.data).map(({ id, kind, base }) => ({ id, kind, version: base.version, data: base.data })));
    } catch {
      return; // the lines stay
    }
    for (const [id, line] of lines) {
      const d = JSON.parse(line);
      if ((d.gone || clean(d)) && storage.getItem(DOC + id) === line) drop(id);
    }
    for (const [id, d] of whole) {
      if (docs.get(id) !== d || !outside.delete(id)) continue;
      await lay(() => outside.has(id) || aside.drop(name(), id)).catch(() => {});
    }
  }

  /** Takes in what Handroll holds of a record. What was changed here stays on top. */
  function absorb({ id, kind, version, data }) {
    const d = take(id);
    const base = { version, data: distinct(data) };
    if (!d) return void (item(id)?.gone || keep({ id, kind, base, data: base.data, at: now() }));
    // While a write is on its way nobody knows if this is it. Its answer will tell.
    if (d.out || (d.base && d.base.version >= version)) return;
    // Deleted here and changed elsewhere since: it stays, as nothing says the other change was not meant.
    keep({ ...d, base, data: d.data === null ? base.data : merge(d.base?.data, d.data, base.data), at: now(), refused: null, due: null });
  }

  /** Handroll no longer has a record that was changed here: it is kept as a new one, but for what others name by its id. */
  function orphaned(d) {
    forget(d.id);
    if (!d.data) return;
    if (!['workout', 'routine', 'weighin'].includes(d.kind)) return told('gone', d);
    const fresh = { id: crypto.randomUUID(), kind: d.kind, base: null, data: d.data };
    keep(fresh);
    told('copied', fresh);
  }

  async function deliver(id) {
    let d = take(id);
    if (!d || clean(d)) return;
    if (!d.out) {
      if (d.data === null && !d.base) return forget(id);
      d = { ...d, out: { key: crypto.randomUUID(), data: d.data, ...(d.base && { version: d.base.version }) } };
      keep(d);
      if (outside.has(id)) await laying; // written down before it leaves
    }
    const sent = d.out;
    /** The record as it is now, unless another window has heard the answer first. */
    const still = () => {
      const after = take(id);
      if (after?.out?.key === sent.key) return { ...after, out: null, at: now() };
      if (after) docs.set(id, after);
      else docs.delete(id);
      return null;
    };
    try {
      const { record, queued } = await api.write({ kind: d.kind, id, ...sent });
      if (queued) throw Object.assign(new Error('No connection'), { status: 0 }); // not an answer yet
      const after = still();
      if (!after) return;
      if (sent.data === null) return after.data === null ? forget(id) : orphaned(after); // brought back meanwhile
      keep({ ...after, base: { version: record.version, data: sent.data } });
    } catch (error) {
      const { current } = error;
      const lost = error.code === 'not_found' || current?.deleted;
      if (!current && !lost && !final(error)) throw error;
      const after = still();
      if (!after) return;
      if (lost) return sent.data === null && after.data === null ? forget(id) : orphaned(after);
      if (current) {
        // Its key can be forgotten, after another sign-in: then the record itself shows that the write was carried out.
        const ours = current.version === (sent.version ?? 0) + 1 && same(current.data, sent.data);
        keep(ours ? { ...after, base: { version: current.version, data: sent.data } } : after);
        return ours ? undefined : absorb({ kind: d.kind, ...current });
      }
      // Nothing the person did is thrown away: it stays here, as it is, and is not sent until something is different. A
      // deletion that is refused has not happened, so the record is shown again.
      if (sent.data === null) {
        keep({ ...after, data: after.data ?? after.base.data, due: null });
        told('undeleted', after, error);
      } else keep({ ...after, ...(same(after.data, sent.data) && { refused: { status: error.status, message: error.message } }) });
    }
  }

  /** Sends in a moment: a weight typed digit by digit goes once. */
  function soon() {
    if (pausing) return;
    pausing = true;
    wait(() => ((pausing = false), send()), 400);
  }

  const due = (d) => !clean(d) && !d.refused && !(d.due > now());
  /** Sends what is not with Handroll yet, one record at a time. What fails stays and is tried again. */
  function send() {
    clearTimeout(timer);
    sending ??= (async () => {
      await open();
      await laying;
      let ok = true;
      const any = [...docs.values()].some(due);
      if (any) ok = await here();
      // Each has a few goes: another device can have saved it in between, but one that is never done waits, and is not asked for on and on.
      const goes = new Map();
      for (let d; ok && !away && (d = [...docs.values()].find(due)); ) {
        try {
          goes.set(d.id, (goes.get(d.id) ?? 0) + 1);
          if (goes.get(d.id) > 8) throw new Error('No end to it');
          await deliver(d.id);
        } catch {
          ok = false;
        }
        changed();
      }
      if (stuck === ok) {
        stuck = !ok;
        changed();
      }
      const left = [...docs.values()].filter((d) => !clean(d) && !d.refused);
      if (left.length) timer = wait(send, ok ? Math.max(0, Math.min(...left.map((d) => d.due ?? 0)) - now()) + 50 : 15_000);
      if (any && ok) await remember();
    })().finally(() => (sending = null));
    return sending;
  }

  async function readAll() {
    const began = now();
    const found = [];
    let slow = false;
    for (const kind of kinds) {
      let cursor;
      do {
        const asked = now();
        const page = await api.list({ kind, limit: 200, cursor });
        slow ||= now() - asked > 4500; // then the answer may be this phone's own older copy
        found.push(...page.records.map((r) => ({ kind, ...r })));
        cursor = page.cursor;
      } while (cursor);
    }
    const fresh = !slow && (await here());
    if (away) return;
    // One marked `pending` waits in Handroll's own queue: what this phone wrote down of it is as new.
    for (const r of found) if (!r.deleted && !r.pending) absorb(r);
    const ids = new Set(found.map((r) => r.id));
    // With no connection the list can be older than what is here, so only the server's own word takes something away.
    if (fresh) for (const d of docs.values()) if (!ids.has(d.id) && clean(d) && !(d.at >= began)) forget(d.id);
    loaded = true;
  }

  return {
    open,
    /** Reads everything again. Asked while it is being read, it reads once more. */
    load() {
      more = true;
      reading ??= (async () => {
        await open();
        while (more) {
          more = false;
          await readAll();
        }
        changed();
        await remember();
        await send();
      })().finally(() => (reading = null));
      return reading;
    },
    send,
    /** Another window of this phone changed a record. */
    heard(key) {
      const id = key?.startsWith(DOC) && key.slice(DOC.length);
      const d = id && item(id);
      if (!d) return; // no line: what this window knows of it still holds
      if (d.gone) docs.delete(id);
      else docs.set(id, d);
      changed();
    },
    /** Answers once everything changed so far is written down, long records too. */
    written: () => laying,
    loaded: () => loaded,
    known: () => docs.size > 0,
    unsent: () => [...docs.values()].filter((d) => !clean(d) && !d.refused).length,
    /** What Handroll would not take, with why: `{id, kind, data, refused: {status, message}}`. */
    refused: () => [...docs.values()].filter((d) => d.refused),
    retry() {
      for (const d of this.refused()) keep({ ...d, refused: null });
      changed();
      return send();
    },
    /** The last sending did not get through. */
    stuck: () => stuck,
    all: (kind) => [...docs.values()].filter((d) => d.kind === kind && d.data).map((d) => ({ id: d.id, data: d.data })),
    get: (id) => docs.get(id)?.data ?? null,
    create(kind, data, id = crypto.randomUUID()) {
      keep({ id, kind, base: null, data });
      changed();
      soon();
      return id;
    },
    /** Changes a record and gives what takes the change back, leaving what was changed since. */
    edit(id, fn) {
      const d = take(id);
      if (!d?.data) return () => {};
      const before = d.data;
      const after = fn(structuredClone(before)) ?? before;
      if (same(before, after)) return () => {};
      keep({ ...d, data: after, refused: null });
      changed();
      soon();
      return () => this.edit(id, (data) => merge(after, before, data));
    },
    /** Takes a record away. It is sent a little later, so that it can be brought back until then. */
    remove(id, hold = 9000) {
      const d = take(id);
      if (!d?.data) return () => {};
      keep({ ...d, data: null, due: now() + hold, refused: null });
      changed();
      soon();
      return () => {
        const after = take(id);
        // Gone already, it is made again.
        keep(after ? { ...after, data: d.data, due: null } : { id: crypto.randomUUID(), kind: d.kind, base: null, data: d.data });
        changed();
        soon();
      };
    },
  };
}

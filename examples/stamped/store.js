// What the app shows and what it still has to save. A tap counts at once: it is written down on this device before
// anything is sent, so a phone with a poor signal, or an app closed the moment after, loses nothing. What is new gets its
// id here, with the tap, and keeps it however often it is sent, so it is saved once.
//
// `base` is the records as last read. `ops` are changes not yet handed to Handroll, laid over them, sent one at a time
// and in order. A change says what the person did ("add 2019", "this note instead of that one"), not what the record is
// to be, so one made on top of another device's keeps both. Each open window keeps its own journal, and one that is
// closed leaves it to the next window or to one still open. `waiting` are changes Handroll's own queue holds while there
// is no connection: if one is refused later, because another device changed the same stamp, it is made again on top of
// what that device saved.
import { applied } from './rules.js';

export const KIND = 'stamp';
const BOOK = 'stamped.book';
const JOURNAL = 'stamped.journal.';
const REFUSALS = 'stamped.refusals';
const MINUTE = 60_000;

/** The same whatever order an object's keys are in. */
const flat = (v) =>
  JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

export function createStore(handroll, { create, changed, trouble, live = async () => true, storage = null, locks = null, heard = null, now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let base = new Map();
  let ops = [];
  let waiting = [];
  let loaded = false;
  let busy = false;
  const mine = JOURNAL + crypto.randomUUID(); // held by a lock of the same name for as long as this window is open
  let again = false;
  let moves = 0;
  let turn = 0;

  const keep = (key, value) => {
    try {
      storage?.setItem(key, JSON.stringify(value));
    } catch {} // full or refused: the changes are still sent, only not safe from a crash
  };
  const kept = (key) => {
    try {
      return JSON.parse(storage?.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  };
  const saveOps = () => keep(mine, { ops, waiting });
  /** Written only when it says something new, in one order, so that two windows do not go on telling each other. */
  const saveBook = () => {
    const book = [...base.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
    if (flat(book) !== flat(kept(BOOK))) keep(BOOK, book);
  };

  for (const record of kept(BOOK) ?? []) base.set(record.id, record);
  let known = base.size > 0;

  /** The records as this device has them, its own changes included. */
  function all() {
    const out = new Map(base);
    for (const op of ops) {
      const { id } = op;
      if (op.do === 'create') {
        if (!out.has(id)) out.set(id, { id, kind: KIND, data: op.data, created: op.at, updated: op.at, pending: true });
      } else if (op.do === 'remove') out.delete(id);
      else {
        // Changed here and deleted elsewhere since: what was changed is made anew, so it is shown.
        const was = out.get(id) ?? { id, kind: KIND, data: op.on, created: op.at, updated: op.at };
        out.set(id, { ...was, data: applied(was.data, op.change), pending: true });
      }
    }
    return [...out.values()];
  }

  function push(op) {
    ops.push({ ...op, at: now() });
    saveOps();
    changed();
    drain();
  }

  /** Sends one change. Null when there is nothing to do any more. */
  async function send(op) {
    const { id } = op;
    if (op.do === 'create') {
      try {
        return await create(KIND, id, op.data);
      } catch (error) {
        // An earlier sending arrived after all.
        if (error.code === 'conflict' && error.current) return { record: error.current };
        throw error;
      }
    }
    for (let tries = 0; ; tries++) {
      const record = base.get(id);
      if (!record) {
        if (op.do === 'remove') return null;
        // Deleted on another device while this one was adding to it: what was added must not go with it.
        try {
          return await create(KIND, op.anew, applied(op.on, op.change));
        } catch (error) {
          if (error.code === 'conflict' && error.current) return { record: error.current };
          throw error;
        }
      }
      const data = op.do === 'change' && applied(record.data, op.change);
      if (data && flat(data) === flat(record.data)) return null;
      try {
        return op.do === 'remove' ? await handroll.records.remove(id, record.version) : await handroll.records.update(id, data, record.version);
      } catch (error) {
        if (op.do === 'remove' && error.current?.deleted) return {};
        if (error.code !== 'stale' || tries >= 3) throw error;
        if (!error.current || error.current.deleted) base.delete(id);
        else base.set(id, error.current);
        // Taken out here, and written in on another device since: it stays, and the person is told.
        if (op.do === 'remove' && base.has(id) && flat(error.current.data) !== flat(op.on)) throw Object.assign(new Error('It was changed on another device since, so it stays.'), { code: 'kept', status: 409 });
      }
    }
  }

  function done(op, answer) {
    moves++;
    if (!answer) return;
    const { record } = answer;
    const id = record?.id ?? op.id;
    if (op.do === 'remove' || record.deleted) base.delete(id);
    // The answer to a second sending can be older than what was read since.
    else if (!(base.get(id)?.version > record.version)) base.set(id, { ...base.get(id), ...record });
    if (answer.queued) waiting.push(op);
  }

  /** Not a refusal: the change stays and is tried again. */
  const pause = (error) => !(error.status >= 400 && error.status < 500) || [401, 408, 429].includes(error.status);

  async function drain() {
    if (busy || !loaded || !ops.length) return;
    busy = true;
    let stuck = false;
    while (ops.length && loaded) {
      const op = ops[0];
      try {
        done(op, await send(op));
      } catch (error) {
        if (pause(error)) {
          stuck = true;
          break;
        }
        moves++;
        trouble(error, op);
      }
      ops.shift();
      saveOps();
      saveBook();
    }
    busy = false;
    changed();
    if (stuck) wait(20_000).then(drain);
    if (again) load();
  }

  /**
   * Reads everything again. With no connection Handroll answers from its last reading and does not say so, and that can
   * be older than what was saved since: a stamp put down online would be gone from it. So `live` asks whether the server
   * answers, and without it the records kept here stay as they are.
   *
   * What is read while a change is on its way may lack it, so then it is read once more after.
   */
  async function load() {
    if (busy) return void (again = true);
    again = false;
    const [mark, my] = [moves, ++turn];
    const found = [];
    let slow = false;
    try {
      let cursor;
      do {
        const asked = now();
        const page = await handroll.records.list({ kind: KIND, limit: 200, cursor });
        slow ||= now() - asked > 4500; // Handroll gives up on the server after five seconds
        found.push(...page.records);
        cursor = page.cursor;
      } while (cursor);
    } catch (error) {
      if (my === turn) changed(error);
      if (!known) return;
    }
    const fresh = !slow && (await live());
    if (my !== turn) return;
    if (moves !== mark) return load();
    if (fresh || (!known && !loaded)) base = new Map(found.map((r) => [r.id, r]));
    loaded = known = true;
    saveBook();
    changed();
    drain();
  }

  /**
   * Handroll refused a change that had waited in its queue. It tells every open window, and the first to hear sees to it,
   * whichever window the change was made in.
   */
  function refused(error) {
    const { method, path, body } = error.request ?? {};
    const id = method === 'POST' ? body?.id : path?.split('?')[0].split('/')[3];
    const does = { POST: 'create', PUT: 'change', DELETE: 'remove' }[method];
    const same = (op) => op.id === id && op.do === does;
    const see = () => {
      const notice = flat([error.status, error.code, error.request]);
      const seen = (kept(REFUSALS) ?? []).filter((r) => now() - r.at < 60 * MINUTE);
      const i = waiting.findIndex(same);
      const op = i >= 0 ? waiting.splice(i, 1)[0] : others().flatMap((key) => kept(key)?.waiting ?? []).find(same);
      saveOps();
      if (seen.some((r) => r.notice === notice)) return load();
      keep(REFUSALS, [...seen, { notice, at: now() }]);
      // What was to be made is there, or what was to go is gone.
      if (error.code === 'conflict' && (does === 'create' || (does === 'remove' && error.current?.deleted))) return load();
      const again = ['stale', 'expired'].includes(error.code) || (error.code === 'conflict' && error.current && !error.current.deleted);
      if (!op || !again || (op.tries ?? 0) >= 3) {
        trouble(error, op);
        return load();
      }
      // One that never arrived is sent again as it was, and what was changed on it follows.
      if (does === 'create') base.delete(id);
      const { over, ...rest } = op;
      ops.push({ ...rest, tries: (op.tries ?? 0) + 1 });
      saveOps();
      changed();
      if (does === 'create') drain();
      else load();
    };
    if (locks) locks.request(REFUSALS, see).catch(see);
    else see();
  }

  /** Handroll's queue is empty. A refusal may still be on its way to the page, so what waited is forgotten a little later. */
  function emptied() {
    for (const op of waiting) op.over ??= now();
    waiting = waiting.filter((op) => now() - op.over < MINUTE);
    saveOps();
  }

  /** The journals of other windows. */
  function others() {
    const keys = [];
    try {
      for (let i = 0; i < (storage?.length ?? 0); i++) keys.push(storage.key(i));
    } catch {}
    return keys.filter((key) => key.startsWith(JOURNAL) && key !== mine);
  }

  /** Takes over what a closed window left. */
  function adopt(key) {
    const left = kept(key);
    if (!left) return;
    ops.push(...left.ops);
    waiting.push(...left.waiting);
    saveOps();
    try {
      storage.removeItem(key);
    } catch {}
    changed();
    // A change can be to a record this window has not read yet.
    loaded = false;
    load();
  }
  const watched = new Set();
  /** Waits for each other window to close: its lock is free then, and the first to get it finds the journal. */
  function watch() {
    for (const key of others()) {
      if (watched.has(key)) continue;
      watched.add(key);
      if (locks) locks.request(key, () => adopt(key)).catch(() => {});
      else adopt(key);
    }
  }
  if (locks) locks.request(mine, () => new Promise(() => {})).catch(() => {});
  watch();
  heard?.((key) => {
    if (key?.startsWith(JOURNAL)) watch();
    // Another window saved something: it is shown here too.
    if (key !== BOOK) return;
    for (const record of kept(BOOK) ?? []) if (!(base.get(record.id)?.version >= record.version)) base.set(record.id, record);
    moves++;
    changed();
    load();
  });

  return {
    all,
    load,
    drain,
    refused,
    emptied,
    /** Something to show: read now, or kept from the last time. */
    ready: () => loaded || known || ops.length > 0,
    unsent: () => ops.length,
    create(data) {
      const id = crypto.randomUUID();
      push({ do: 'create', id, data });
      return id;
    },
    change(id, change) {
      const record = all().find((r) => r.id === id);
      if (record) push({ do: 'change', id, change, on: record.data, anew: crypto.randomUUID() });
    },
    remove(id) {
      const record = all().find((r) => r.id === id);
      if (record) push({ do: 'remove', id, on: record.data });
    },
  };
}

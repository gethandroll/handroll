// What the app shows and what it still has to save. A tap counts at once: it is written down on this device before
// anything is sent, so a phone with a poor signal, or an app closed the moment after, loses nothing. What is new gets its
// id here, with the tap, and keeps it however often it is sent, so it is saved once.
//
// `base` is the records as last read. `ops` are changes not yet handed to Handroll, laid over them, sent one at a time
// and in order. Each open window keeps its own journal of them, and one that is closed leaves it to the next window or to
// one still open. `waiting` are changes Handroll's own queue holds while there is no connection: if one is refused later,
// because another device changed the same entry, it is made again on top of what that device saved. The same store as Clocked’s.

const BOOK = 'tuppence.book';
const JOURNAL = 'tuppence.journal.';
const REFUSALS = 'tuppence.refusals';
const MINUTE = 60_000;

/** The same whatever order an object's keys are in. */
const flat = (v) =>
  JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

/** Data with some fields changed; null takes a field away. */
export const patched = (data, patch) => Object.fromEntries(Object.entries({ ...data, ...patch }).filter(([, v]) => v !== null && v !== undefined));

export function createStore(handroll, { create, kinds, changed, trouble, live = async () => true, storage = null, locks = null, heard = null, now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let base = new Map();
  let ops = [];
  let waiting = [];
  let loaded = false;
  let busy = false;
  const mine = JOURNAL + crypto.randomUUID(); // held by a lock of the same name for as long as this window is open
  let again = false;
  let moves = 0;
  let turn = 0;
  let told = ''; // the records as last written down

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
    const text = flat(book);
    if (text === told) return;
    told = text;
    // Years of entries can be more than a browser keeps here. The changes still to send come first; Handroll's own
    // copy opens the app then.
    if (text.length > 2_500_000) keep(BOOK, []);
    else keep(BOOK, book);
  };

  for (const record of kept(BOOK) ?? []) base.set(record.id, record);
  let known = base.size > 0;

  /** The records of a kind as this device has them, its own changes included. */
  function all(kind) {
    const out = new Map([...base].filter(([, r]) => r.kind === kind));
    for (const op of ops) {
      if (op.kind !== kind) continue;
      const { id } = op;
      if (op.do === 'create') {
        if (!out.has(id)) out.set(id, { id, kind, data: op.data, created: op.at, updated: op.at, pending: true });
      } else if (op.do === 'remove') out.delete(id);
      else if (out.has(id)) out.set(id, { ...out.get(id), data: patched(out.get(id).data, op.patch), pending: true });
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
        return await create(op.kind, id, op.data);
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
        throw Object.assign(new Error('That entry was deleted on another device.'), { code: 'gone' });
      }
      const data = op.do === 'patch' && patched(record.data, op.patch);
      if (data && flat(data) === flat(record.data)) return null;
      try {
        return op.do === 'remove' ? await handroll.records.remove(id, record.version) : await handroll.records.update(id, data, record.version);
      } catch (error) {
        if (op.do === 'remove' && error.current?.deleted) return {};
        if (error.code !== 'stale' || tries >= 3) throw error;
        if (!error.current || error.current.deleted) base.delete(id);
        else base.set(id, error.current);
      }
    }
  }

  function done(op, answer) {
    moves++;
    const { id } = op;
    if (!answer) return;
    const { record } = answer;
    if (op.do === 'remove' || record.deleted) base.delete(id);
    // The answer to a second sending can be older than what was read since.
    else if (!(base.get(id)?.version > record.version)) base.set(id, { ...base.get(id), ...record });
    if (answer.queued) waiting.push(op);
  }

  /**
   * A new record that was refused, with the changes made to it since: they have nothing to go to without it, so they go with
   * it. Null when it was taken back meanwhile.
   */
  function whole(op, later) {
    const own = (o) => o !== op && o.id === op.id;
    const data = later.filter(own).reduce((d, o) => (o.do === 'remove' ? null : d && patched(d, o.patch)), op.data);
    ops = ops.filter((o) => !own(o));
    waiting = waiting.filter((o) => !own(o));
    return data && { ...op, data };
  }

  /** Not a refusal: the change stays and is tried again. */
  const pause = (error) => !(error.status >= 400 && error.status < 500) && error.code !== 'gone' ? true : [401, 408, 429].includes(error.status);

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
        const told = op.do === 'create' ? whole(op, ops) : op;
        if (told) trouble(error, told);
      }
      ops = ops.filter((o) => o !== op);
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
   * be older than what was saved since: an entry saved online would be gone from it. So `live` asks whether the server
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
      for (const kind of kinds) {
        let cursor;
        do {
          const asked = now();
          const page = await handroll.records.list({ kind, limit: 200, cursor });
          slow ||= now() - asked > 4500; // Handroll gives up on the server after five seconds
          found.push(...page.records);
          cursor = page.cursor;
        } while (cursor);
      }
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
    const does = { POST: 'create', PUT: 'patch', DELETE: 'remove' }[method];
    const same = (op) => op.id === id && op.do === does;
    const see = () => {
      const notice = flat([error.status, error.code, error.request]);
      const seen = (kept(REFUSALS) ?? []).filter((r) => now() - r.at < 60 * MINUTE);
      const i = waiting.findIndex(same);
      const theirs = others().flatMap((key) => kept(key)?.waiting ?? []);
      const op = i >= 0 ? waiting.splice(i, 1)[0] : theirs.find(same);
      saveOps();
      // What was changed on something new that was refused is told with it.
      if (seen.some((r) => r.notice === notice || (r.lost === id && does !== 'create'))) return load();
      const heard = (more) => keep(REFUSALS, [...seen, { notice, at: now(), ...more }]);
      heard();
      // What was to be made is there, or what was to go is gone.
      if (error.code === 'conflict' && (does === 'create' || (does === 'remove' && error.current?.deleted))) return load();
      const again = ['stale', 'expired'].includes(error.code) || (error.code === 'conflict' && error.current && !error.current.deleted);
      if (!op || !again || (op.tries ?? 0) >= 3) {
        const told = op && does === 'create' ? whole(op, [...waiting, ...theirs, ...ops]) : op;
        if (op && does === 'create') heard({ lost: id });
        if (told || !op) trouble(error, told);
        saveOps();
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
    /** Something true to show: read now, or kept from the last time. A change made here before either says nothing of the rest. */
    ready: () => loaded || known,
    unsent: () => ops.length,
    loaded: () => loaded,
    /** Everything was read, and every change made here is on its way. */
    settled: () => loaded && !ops.length,
    get: (kind, id) => all(kind).find((r) => r.id === id),
    create(kind, data) {
      const id = crypto.randomUUID();
      push({ do: 'create', kind, id, data: patched(data, {}) });
      return id;
    },
    patch: (kind, id, patch) => push({ do: 'patch', kind, id, patch }),
    remove: (kind, id) => push({ do: 'remove', kind, id }),
  };
}

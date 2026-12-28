// The trip on this phone, and the changes it has still to send. A change is written down here before anything is sent,
// with the id of a new record in it, so a lost answer, a reload or a closed app neither loses it nor makes it twice.
//
// `base` is each record as Handroll last had it, or will once its queue is through (`guess`). `ops` are the changes made
// here, oldest first. One is sent, and gone when Handroll answers. With no connection Handroll's own queue takes it over,
// to send it even while the app is closed; it is then `handed`, and kept until the queue has emptied, since it can still be
// refused. What is refused because somebody else changed the record is laid on the record as it is now (merge.js).
//
// Reads go past the offline copy (`no-store`), so that what this phone last read is never taken for what Handroll has now.
import { clean, flat, lay } from './merge.js';
import { heirIn } from './settle.js';

const OP = 'jaunt.op.';
const BASE = 'jaunt.base';
const ME = 'jaunt.me';
const LOCK = 'jaunt.send';
const FILES = 'jaunt.files';
/** Answers that are about the moment, not the change: it is sent again. */
const LATER = (status) => status === 0 || status === 401 || status === 408 || status === 429 || status >= 500;
const FORGET = 600_000;
const RETRY = 10_000;

/** What this browser keeps by name. `set` says whether it did: a full or blocked storage does not. */
export function keeper(storage) {
  return {
    get(key) {
      try {
        return JSON.parse(storage.getItem(key) ?? 'null');
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        if (value === null) storage.removeItem(key);
        else storage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
    keys(prefix) {
      try {
        return Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((key) => key?.startsWith(prefix));
      } catch {
        return [];
      }
    },
  };
}

/**
 * `someone()` is called when it is learnt who is here, or that it is another. `poke()` asks Handroll's queue to send what it holds. `ask(method, path, options)` answers `{status, json}`, `status` 0 with no connection and 202 for what the queue took.
 * `queued()` is how many writes the queue holds. `blobs` keeps files not sent yet. `changed()` is called when there is something new to
 * show. `steps(records)` says what to join of records made twice (settle.js). `tell(what)` is called when a change did not go as it was made: `clash` (`fields` stay as `record` has them), `kept` (not
 * deleted, as somebody changed it), `gone` (its record was deleted) or `failed` (refused, with `error`).
 */
export function createStore({ steps = () => [], poke = () => {}, someone = () => {}, ask, queued, keep, blobs, changed, tell, locks = null, now = Date.now, later = (fn, ms) => setTimeout(fn, ms) }) {
  const kept = keep.get(BASE);
  let base = new Map((kept?.records ?? []).map((r) => [r.id, r]));
  let readAt = kept?.at ?? 0;
  let me = keep.get(ME);
  let sure = false; // Handroll has said who is signed in since the last doubt
  let met = false; // and who is here has been learnt at all since this page began
  const PAGE = crypto.randomUUID();
  let ops = new Map();
  const loose = new Map(); // changes the storage would not take: safe only while the app is open
  let net = 'unknown';
  let waiting = 0;
  let count = 0;
  let reads = 0;
  let reading = 0;
  let sending = false;
  let again = false;
  const touched = new Map();

  const locked = async (fn) => (locks ? locks.request(LOCK, fn) : fn());

  // ---- the changes ----

  /** Read whole each time: another window of the app writes there too. */
  function readOps() {
    const next = new Map(loose);
    for (const key of keep.keys(OP)) {
      const op = keep.get(key);
      if (op) next.set(key, op);
    }
    ops = new Map([...next].sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  function write(op) {
    ops.set(op.key, op);
    if (keep.set(op.key, op)) loose.delete(op.key);
    else loose.set(op.key, op);
  }
  function drop(op) {
    ops.delete(op.key);
    loose.delete(op.key);
    keep.set(op.key, null);
  }
  // Everything made here has its maker's name on it. Nobody's goes out as anybody else's, however long it waits.
  const mine = (op) => op.by === undefined || !me?.person || op.by === me.person;
  const own = () => [...ops.values()].filter(mine);
  function push(op) {
    const at = now();
    const key = `${OP}${String(at).padStart(15, '0')}.${String(count++).padStart(6, '0')}.${crypto.randomUUID().slice(0, 8)}`;
    const whole = { ...op, key, at, ...(me?.person && { by: me.person, name: me.name, ...(!met && { early: PAGE }) }) };
    write(whole);
    return whole;
  }

  function saveBase() {
    keep.set(BASE, { at: readAt, records: [...base.values()] });
  }
  function adopt(record) {
    touched.set(record.id, now());
    if (record.deleted) base.delete(record.id);
    else if (!(base.get(record.id)?.version > record.version)) base.set(record.id, record);
  }

  // ---- who is here ----

  /** Takes the answer to who is signed in. What was made in this page before it is theirs. */
  function meet({ json, person }) {
    const before = met ? me?.person : undefined;
    me = { id: json.me?.id ?? null, name: json.me?.name, people: json.people ?? [], person: person ?? me?.person };
    keep.set(ME, me);
    for (const op of ops.values())
      if (op.early === PAGE) {
        const { early: _, ...rest } = op;
        write({ ...rest, by: me.person, name: me.name });
      }
    const other = !met || before !== me.person;
    met = true;
    if (other) someone();
  }
  /** Signed out, or with nobody to ask: it is still the phone of whoever was here last. A sign-in leaves its answer to `kept`. */
  function assume() {
    if (met) return;
    met = true;
    someone();
  }
  /** Whether it is known who would send now. With no connection it is whoever was last known here, whose name the queue keeps. */
  async function known() {
    if (sure) return true;
    const answer = await ask('GET', '/api/me');
    if (answer.status === 200) {
      meet(answer);
      sure = true;
      return true;
    }
    net = netOf(answer.status);
    if (answer.status === 401) {
      assume();
      return false;
    }
    const last = await ask('GET', '/api/me', { kept: true });
    if (last.status === 200) meet(last);
    else assume();
    return true;
  }
  const netOf = (status) => (status === 0 ? 'offline' : status === 401 ? 'out' : 'busy');
  /** A write was answered for somebody else: they signed in here a moment ago. */
  const stranger = (op, { person }) => !!op.by && !!person && person !== op.by;

  // ---- what is shown ----

  /** The records of a kind with this phone's changes in them, the oldest first. */
  function all(kind) {
    const out = new Map([...base].filter(([, r]) => r.kind === kind));
    for (const op of own()) {
      if (op.kind !== kind || op.handed) continue;
      const record = out.get(op.id);
      if (op.do === 'create' && !record) out.set(op.id, { id: op.id, kind, data: op.data, version: 0, created: op.at, updated: op.at, fresh: true });
      else if (op.do === 'remove') out.delete(op.id);
      else if (op.do === 'patch' && record) out.set(op.id, { ...record, data: clean({ ...record.data, ...op.patch }) });
    }
    return [...out.values()].sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
  }

  // ---- sending ----

  /** The record as Handroll has it now: null when it is gone, undefined when nobody answers. */
  async function look(id) {
    const { status, json } = await ask('GET', `/api/records/${id}`);
    if (status === 404 || (status === 200 && json.deleted)) return null;
    return status === 200 ? json : undefined;
  }
  /** An answer to a write: `wait`, or null when it was taken. Anything else is thrown. */
  function taken(op, answer, guess) {
    const { status, json } = answer;
    if (stranger(op, answer)) {
      sure = false;
      return 'who';
    }
    if (status === 202) {
      if (guess) {
        base.set(op.id, { ...guess, guess: true });
        touched.set(op.id, now());
      } else base.delete(op.id);
      write({ ...op, handed: now(), expect: guess?.version ?? op.version });
      waiting++;
      return null;
    }
    if (LATER(status)) {
      net = netOf(status);
      sure = false;
      return 'wait';
    }
    if (status >= 400) throw Object.assign(new Error(json?.error?.message ?? `HTTP ${status}`), json?.error, { status });
    if (json?.record && op.do !== 'remove') adopt(json.record);
    else base.delete(op.id);
    drop(op);
    return null;
  }

  /**
   * Sends the files, one at a time and beside everything else, so that a large one on a slow line holds nothing back but its
   * own record. While the app is open they do not go into Handroll's queue, where all that follows would wait for them. When
   * the app is left (`leaving`) they do, to be sent without it.
   */
  let uploading = null;
  let leaving = false;
  function upload() {
    if (uploading) return;
    const stop = new AbortController();
    uploading = stop;
    let next = false;
    const run = async () => {
      readOps();
      if (![...ops.values()].some((o) => o.file && !o.up && !o.handed)) return;
      if (!(await known())) return void later(upload, RETRY);
      for (;;) {
        const op = own().find((o) => o.file && !o.up && !o.handed);
        if (!op || stop.signal.aborted) return;
        const blob = await blobs.get(op.data.file);
        const answer = blob ? await ask('PUT', `/api/files/${op.data.file}?kind=${op.kind}`, { blob, by: op.by, queue: leaving, signal: stop.signal }) : { status: 410, json: { error: { code: 'lost', message: 'The file is no longer on this phone. Add it again.' } } };
        const { status, json } = answer;
        if (stop.signal.aborted) return;
        if (stranger(op, answer)) {
          sure = false;
          return void drain();
        }
        readOps();
        const still = ops.get(op.key);
        if (!still) continue; // taken back meanwhile
        if (status !== 202 && LATER(status)) {
          net = netOf(status);
          sure = false;
          later(upload, RETRY);
          return;
        }
        if (status >= 400) {
          tell({ what: 'failed', op: still, error: Object.assign(new Error(json?.error?.message ?? `HTTP ${status}`), json?.error, { status }) });
          drop(still);
        } else {
          write({ ...still, up: true });
          next = true;
          drain();
        }
        changed();
      }
    };
    (locks ? locks.request(FILES, run) : run()).finally(() => {
      if (uploading === stop) uploading = null;
      // One added while the last was finishing.
      if (next && own().some((o) => o.file && !o.up && !o.handed)) upload();
    });
  }

  async function sendCreate(op) {
    const { kind, id, data } = op;
    const answer = await ask('POST', '/api/records', { json: { kind, data, id }, key: id, by: op.by });
    // An earlier sending arrived after all.
    if (answer.status === 409 && !stranger(op, answer) && answer.json?.error?.current) return taken(op, { status: 200, json: { record: answer.json.error.current } });
    return taken(op, answer, { id, kind, data, version: 1, created: op.at, updated: op.at, deleted: null, ...(me?.id && { created_by: me.id, updated_by: me.id }) });
  }

  /** The record that stands for a deleted one, since both were the same thing made twice (settle.js). */
  const heir = ({ kind, id, full }) => heirIn([...base.values()], { kind, id, data: full });
  /** A change to a record that is gone: made on the one that took its place, else told. */
  async function lost(op, record) {
    if (op.do === 'patch' && !op.quiet) {
      if (!heir(op)) {
        const { status, json } = await ask('GET', '/api/records?limit=200');
        if (status !== 200) return 'wait';
        for (const r of json.records) adopt(r);
      }
      const other = heir(op);
      if (other && op.two) {
        // Said to be two here, while somebody else made them one.
        tell({ what: 'one', op, record: other });
        return void drop(op);
      }
      if (other) return sendChange({ ...op, id: other.id });
      if (!op.undo) tell({ what: 'gone', op, record });
    }
    drop(op);
  }

  async function sendChange(op) {
    if (op.one) {
      // Made one here: not if somebody has said meanwhile that they are two.
      const second = await look(op.one.id);
      if (second === undefined) return 'hold';
      if (second && (second.data.key ?? null) !== (op.one.key ?? null)) {
        adopt(second);
        tell({ what: 'two', op, record: second });
        return void drop(op);
      }
    }
    for (let tries = 0; tries < 9; tries++) {
      let record = base.get(op.id);
      if (!record) {
        record = await look(op.id);
        if (record === undefined) return 'wait';
        if (record) adopt(record);
      }
      if (!record) return lost(op);
      let answer;
      let after;
      if (op.do === 'patch') {
        const { data, clashes } = lay(record.data, op);
        // Written down before it is sent, so that it is said even if the app closes on the answer.
        if (clashes.length && !op.quiet) tell({ what: 'clash', op, record, fields: clashes });
        if (flat(data) === flat(record.data)) return void drop(op);
        after = { ...record, data, version: record.version + 1, updated: now(), updated_by: me?.id ?? undefined };
        answer = await ask('PUT', `/api/records/${op.id}`, { json: { data, version: record.version }, by: op.by });
      } else {
        // Somebody changed it since it was deleted here: their change is not thrown away unseen.
        if (op.was && flat(record.data) !== flat(op.was)) {
          if (!op.quiet) tell({ what: 'kept', op, record });
          return void drop(op);
        }
        answer = await ask('DELETE', `/api/records/${op.id}?version=${record.version}`, { by: op.by });
      }
      const { status, json } = answer;
      if (stranger(op, answer)) return taken(op, answer);
      if (status === 404) base.delete(op.id);
      else if (status === 409) {
        const now = json?.error?.current ?? (await look(op.id));
        if (now === undefined) return 'wait';
        if (!now || now.deleted) {
          base.delete(op.id);
          return lost(op, now ?? undefined);
        }
        base.set(op.id, now);
      } else {
        if (status === 202 && op.do === 'remove') op = { ...op, version: record.version };
        return taken(op, answer, after);
      }
    }
    return 'wait';
  }

  /** Sends what has not been sent, in order. A change that waits holds back only those to the same record. */
  async function sendAll() {
    if (![...ops.values()].some((o) => !o.handed)) return;
    if (!(await known())) return void later(drain, RETRY);
    const held = new Set();
    for (;;) {
      const op = own().find((o) => !o.handed && !held.has(o.id) && !(o.file && !o.up));
      if (!op) return;
      if (op.hold > now()) {
        held.add(op.id);
        later(drain, op.hold - now() + 20);
        continue;
      }
      if (op.tried || op.quiet || op.one) again = true; // it may have arrived, and more may have happened to it since
      const tried = { ...op, tried: true };
      write(tried);
      try {
        const wait = await (op.do === 'create' ? sendCreate(tried) : sendChange(tried));
        saveBase();
        if (wait === 'who') {
          if (!(await known())) return;
        } else if (wait === 'hold') {
          held.add(op.id);
          later(drain, RETRY);
        } else if (wait) {
          later(drain, RETRY);
          return;
        }
      } catch (error) {
        if (!tried.quiet) tell({ what: 'failed', op: tried, error });
        drop(tried);
      }
      changed();
    }
  }
  async function drain() {
    upload();
    if (sending) return void (sending = 'more');
    sending = true;
    again = false;
    const before = waiting;
    try {
      await locked(async () => {
        do {
          sending = true;
          readOps();
          await sendAll();
        } while (sending === 'more');
      });
    } finally {
      // One made while the lock was let go was too late for the last round.
      const more = sending === 'more';
      sending = false;
      if (more) drain();
    }
    changed();
    // The queue took something: a read says whether that is for want of a signal, or of a sign-in.
    if (again || waiting !== before) await load();
  }

  // ---- reading ----

  /** Reads everything. What this phone has stays as it is when Handroll does not answer, and `net` says why it did not. */
  async function load() {
    const mark = ++reads;
    reading++;
    try {
      const began = now();
      const holds = await queued();
      const seen = [];
      let pages = 0;
      let cursor = null;
      const who = ask('GET', '/api/me');
      do {
        const { status, json } = await ask('GET', `/api/records?limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        if (status !== 200) {
          if (mark === reads) net = netOf(status);
          sure = false;
          await who;
          if (!met) await known();
          return false;
        }
        seen.push(...json.records);
        cursor = json.cursor;
        pages++;
      } while (cursor);
      const person = await who;
      if (mark !== reads) return false;
      net = 'ok';
      if (person.status === 200) {
        meet(person);
        sure = true;
      }
      await take(seen, { began, holds, whole: pages === 1 });
      return true;
    } finally {
      reading--;
      changed();
    }
  }
  async function take(seen, { began, holds, whole }) {
    readOps();
    const handed = [...ops.values()].filter((o) => o.handed);
    const ids = new Set();
    for (const r of seen) {
      ids.add(r.id);
      const here = base.get(r.id);
      const fresh = touched.get(r.id) >= began;
      if (!here) {
        // Deleted here while the answer was on its way, or in the queue still.
        if (fresh || (holds && handed.some((o) => o.do === 'remove' && o.id === r.id && r.version <= o.version))) continue;
        base.set(r.id, r);
      } else if (r.version >= here.version || (here.guess && !holds && !fresh)) base.set(r.id, r);
    }
    for (const [id, r] of base) {
      if (ids.has(id) || touched.get(id) >= began || (r.guess && holds)) continue;
      // A record changed while the pages were read moves to a page read already.
      const now = whole ? null : await look(id);
      if (now === null) base.delete(id);
      else if (now) base.set(id, now);
    }
    arrived(handed, new Map(seen.map((r) => [r.id, r])), holds);
    readAt = now();
    saveBase();
    if (!holds) settle();
    drain();
  }

  /**
   * Which of the changes the queue took have reached Handroll, by what Handroll now has: how many the queue says it holds can be
   * wrong, and says nothing while its worker sleeps. One that has not arrived though Handroll answers is asked after, and sent
   * from here once that did not help: sent twice, it is the same change.
   */
  function arrived(handed, seen, holds) {
    let late = false;
    for (const op of handed) {
      const r = seen.get(op.id);
      const there = op.do === 'create' ? !!r || !!heir(op) || !!op.over : op.do === 'remove' ? !r : !r || r.version >= op.expect;
      if (there && !holds) {
        if (!op.over) write({ ...op, over: now() });
        else if (now() - op.over > FORGET) drop(op);
      } else if (!there) {
        late = true;
        if (!op.poked) write({ ...op, poked: now() });
        else if (now() - op.poked > 2 * RETRY && !holds) {
          const { handed: _, over, poked, expect, up, ...rest } = op;
          if (op.do !== 'create') base.set(op.id, r ?? base.get(op.id));
          write(rest);
        }
      }
    }
    if (late || holds) poke();
  }

  /** Takes the next steps to one record of each thing, from what Handroll holds and with nothing of this phone's under way. */
  function settle() {
    const busy = new Set([...ops.values()].filter((o) => !o.over).map((o) => o.id));
    for (const { change, patch, was, remove, keep: by } of steps([...base.values()])) {
      if (busy.has((change ?? remove).id) || (by && busy.has(by.id))) continue;
      if (change) push({ do: 'patch', kind: change.kind, id: change.id, patch, was, quiet: true });
      else {
        tell({ what: 'joined', record: remove, by });
        push({ do: 'remove', kind: remove.kind, id: remove.id, was: remove.data, quiet: true });
      }
    }
  }

  /** The queue was refused a write. It is made again on what is there now, or its maker is told. */
  const refused = (error) =>
    locked(() => {
      readOps();
      const { method, path = '', body } = error.request ?? {};
      const [, , what, name] = path.split('?')[0].split('/');
      const id = method === 'POST' ? body?.id : name;
      const list = [...ops.values()].filter((o) => o.handed && (what === 'files' ? o.data?.file === id : o.id === id));
      if (!list.length) return;
      const redo = ['stale', 'expired', 'conflict', 'not_found'].includes(error.code);
      const record = list[0].id;
      const now = error.current;
      if (now && !now.deleted) base.set(record, now);
      else base.delete(record);
      saveBase();
      list.forEach((op, i) => {
        const { handed, over, up, ...rest } = op;
        // Refused as somebody else had signed in: it waits for its maker.
        if (op.quiet) return drop(op); // the next reading takes the step again
        if (redo ? (op.tries ?? 0) < 4 : i > 0) return write({ ...rest, tries: (op.tries ?? 0) + 1 });
        tell({ what: 'failed', op, error });
        drop(op);
      });
    }).then(() => {
      changed();
      drain();
      return load();
    });

  readOps();
  return {
    all,
    get(id) {
      const records = ['trip', 'traveller', 'booking', 'paper', 'item'].flatMap(all);
      return records.find((r) => r.id === id) ?? records.find((r) => r.data.also?.includes(id));
    },
    load,
    drain,
    refused,
    me: () => me,
    /** Who is here, once that is learnt: what is kept for one person is not another's to see. */
    person: () => (met ? (me?.person ?? '') : null),
    /** Where things stand: `net` is ok, offline, out (signed out), busy (Handroll does not answer) or unknown. */
    status: () => ({
      net,
      readAt,
      reading: reading > 0,
      /** Something to show: read from Handroll at least once on this phone. */
      known: readAt > 0,
      unsafe: loose.size > 0,
      /** Whose changes, other than theirs who is here, wait for them to come back. */
      others: met ? [...new Set([...ops.values()].filter((o) => !mine(o) && !o.over && !o.quiet).map((o) => o.name ?? 'Somebody else'))] : [],
      unsent: own().some((o) => !o.over && !o.quiet && !(o.hold > now())),
    }),
    /** Whether a record is still to reach Handroll. */
    unsent: (id) => own().some((o) => o.id === id && !o.over),
    files: () => new Set([...ops.values()].flatMap((o) => (o.file ? [o.data.file] : []))),

    create(kind, data, more = {}) {
      const op = push({ do: 'create', kind, id: crypto.randomUUID(), data: clean(data), ...more });
      changed();
      drain();
      return op;
    },
    /** Changes the fields of `patch`, which were as `was` when the person saw them. */
    change(record, { patch, was }, { hold = 0, ...more } = {}) {
      const op = push({ ...(hold && { hold: now() + hold }), do: 'patch', kind: record.kind, id: record.id, patch, was, full: clean({ ...record.data, ...patch }), ...more });
      changed();
      drain();
      return op;
    },
    /** Deletes it once `hold` has passed, or the app is left: until then the undo is only to forget it. */
    remove(record, { hold = 0, ...more } = {}) {
      const op = push({ do: 'remove', kind: record.kind, id: record.id, was: record.data, ...(hold && { hold: now() + hold }), ...more });
      changed();
      drain();
      return op;
    },
    /** The app is left: what waited for an undo goes, and files go to the queue, which sends them without the app. */
    release() {
      for (const op of own()) if (op.hold) write({ ...op, hold: 0 });
      leaving = true;
      uploading?.abort();
      uploading = null;
      drain();
    },
    back() {
      leaving = false;
      sure = false;
    },
    /** They went on: what could still be undone stands. */
    stand() {
      const waits = own().filter((op) => op.hold);
      for (const op of waits) write({ ...op, hold: 0 });
      if (waits.length) drain();
    },
    /** Takes a change back, as far as nobody has changed the same since. False when it is too late for a deletion. */
    undo(op) {
      readOps();
      const still = ops.get(op.key);
      if (still && !still.tried && !still.handed) drop(still);
      else if (op.do === 'patch') push({ do: 'patch', kind: op.kind, id: op.id, patch: op.was, was: op.patch, undo: true });
      else if (op.do === 'create') push({ do: 'remove', kind: op.kind, id: op.id, was: op.data, undo: true });
      else return false;
      changed();
      drain();
      return true;
    },
    /** Another window of the app wrote something. */
    heard(key) {
      if (key?.startsWith(OP)) readOps();
      else if (key === BASE) {
        const other = keep.get(BASE);
        if (!other || other.at < readAt) return;
        base = new Map(other.records.map((r) => (base.get(r.id)?.version > r.version ? [r.id, base.get(r.id)] : [r.id, r])));
        readAt = other.at;
      } else return;
      changed();
    },
  };
}

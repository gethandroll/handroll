// What this phone knows: the records as Handroll last gave them, and this phone's own changes that Handroll is not yet
// known to hold.
//
// One rule keeps a change: it is written down here with the tap, shown at once, and struck out only when Handroll has said
// that it has it. An app closed a second later, an answer that never came and a write refused after a week lose nothing.
//
// Each time a change is sent, what is sent is written down first, under a key of its own. When the answer is lost, or the
// phone's queue has sent it with the app closed, the very same thing is sent again: by its key Handroll knows it and answers
// as it did the first time, and nothing happens twice. Only what Handroll refused is made again on what is there now.
import { apply, change, same } from './merge.js';

export { change, same };

/**
 * A change made while the phone was taken for `was`'s, as it is `now`'s: both are `{account, person, name}`, `person` being who
 * that account is in the home, if anybody. "I did it" was the wrong one's meanwhile, so it is put right, or asked about when
 * the new one has not said who they are. `all` are the changes handed over together: whoever they made that account's person
 * is the one who holds the phone, and was not taken for anybody else.
 */
export function handOver(op, was, now, all = [op]) {
  const own = (data) => (data?.account && data.account === was.account ? { ...data, account: now.account } : data);
  const next = { ...op, ...(op.data && { data: own(op.data) }), ...(op.set && { set: own(op.set) }) };
  const said = all.some((o) => o.id === was.person && (o.do === 'create' || o.set?.account === was.account));
  if (!op.mine || !was.person || op.data?.by !== was.person || said) return next;
  if (now.person) return { ...next, data: { ...next.data, by: now.person } };
  return { ...next, stuck: `This phone was still taken for ${was.name}’s when you tapped, so it says that ${was.name} did it. Say who you are, and mark it again.` };
}

const OPS = 'rota.op.';
/** Whose changes they are before this phone has ever heard who is signed in. */
const NOBODY = 'nobody yet';
const uuid = () => crypto.randomUUID();
const later = (status) => !status || status >= 500 || status === 401 || status === 408 || status === 429;
/** Handroll's own words for "that is not how it is now": the change is made again on what there is. */
const moved = (code) => code === 'stale' || code === 'conflict' || code === 'not_found';

/** The changes on this phone, one entry each in localStorage, so two windows never write over each other's. */
function changeLog(storage) {
  const memory = new Map(); // where the browser keeps none
  const keyOf = (op) => `${OPS}${op.by}.${op.op}`;
  const read = (key) => {
    try {
      return JSON.parse(storage?.getItem(key) ?? 'null') ?? memory.get(key) ?? null;
    } catch {
      return memory.get(key) ?? null;
    }
  };
  return {
    all(by) {
      const keys = new Set(memory.keys());
      try {
        for (let i = 0; i < (storage?.length ?? 0); i++) keys.add(storage.key(i));
      } catch {}
      return [...keys].filter((k) => k.startsWith(`${OPS}${by}.`)).map(read).filter((op) => op?.op && op.id).sort((a, b) => a.n - b.n);
    },
    get: (op) => read(keyOf(op)),
    put(op) {
      const key = keyOf(op);
      memory.set(key, op);
      try {
        storage.setItem(key, JSON.stringify(op));
        memory.delete(key);
      } catch {}
    },
    drop(op) {
      memory.delete(keyOf(op));
      try {
        storage?.removeItem(keyOf(op));
      } catch {}
    },
  };
}

/**
 * `write(method, id, body, key)` sends one write; `shelf` (`get()`, `set(value)`) is a slow place for all the records, so they
 * are there before the first answer; `lock(fn)` lets one window at a time send. `changed()` says that there is something new
 * to show. `told(what, facts)` is what the person should know: 'crossed' (somebody else changed the same thing, and theirs
 * stays), 'gone' (they had deleted it), 'kept' (they changed what was deleted here, so it stays), 'refused' (Handroll will
 * not take it). `person` is whose changes these are: set it with `iam`, and nothing is sent before. `stranger()` is called
 * when Handroll says that somebody else is signed in here by now.
 */
export function createStore(handroll, { write, storage = null, shelf = null, lock = (fn) => fn(), channel = null, changed = () => {}, told = () => {}, stranger = () => {}, wait = 5000 }) {
  const records = new Map();
  const log = changeLog(storage);
  const page = uuid();
  let me = NOBODY;
  let sure = false; // Handroll has said who is signed in
  let name = null; // and what it calls them: each change is sent as theirs
  let asked = false; // it has said so at least once since this page was opened
  let turn = 0;
  let known = false;
  let failure = null;
  let seen = null; // what `view` gave, until something changes
  let sending = null;
  let again = false;
  let tries = 0;
  let timer = 0;
  let shelving = 0;

  const touch = () => {
    seen = null;
    changed();
  };
  const keep = () => {
    clearTimeout(shelving);
    shelving = setTimeout(() => shelf?.set([...records.values()]).catch(() => {}), 300);
  };
  /** A record as Handroll gave it. One older than what is known is an answer that took its time. */
  function hold(record, pass = true) {
    const old = records.get(record.id);
    if (old && old.version > record.version) return;
    records.set(record.id, { ...old, ...record, pending: undefined });
    keep();
    if (pass) channel?.postMessage({ record });
  }
  if (channel)
    channel.onmessage = ({ data }) => {
      if (data.record) hold(data.record, false);
      touch();
    };

  const ops = () => log.all(me);

  // ---- what there is, with this phone's changes in it ----

  /** A record's data with one change in it: null when it is deleted. */
  function laid(kind, data, op) {
    if (op.do === 'create') return data ?? op.data;
    if (!data) return null;
    if (op.do === 'remove') return same(data, op.was) ? null : data;
    return apply(kind, data, op).data;
  }
  function view() {
    if (seen) return seen;
    const out = new Map();
    for (const r of records.values()) if (!r.deleted) out.set(r.id, r);
    for (const op of ops()) {
      if (op.stuck) continue;
      const was = records.get(op.id);
      if (op.do === 'create' && was) continue; // it has landed, and what became of it since stands
      const r = out.get(op.id);
      const data = laid(op.kind, r?.data, op);
      if (data) out.set(op.id, { version: 0, updated: op.at, created: op.at, ...r, id: op.id, kind: op.kind, data, pending: true });
      else out.delete(op.id);
    }
    return (seen = [...out.values()]);
  }
  const find = (id) => view().find((r) => r.id === id);

  // ---- making a change ----

  function add(op) {
    const n = Math.max(0, ...ops().map((o) => o.n)) + 1;
    const made = { op: uuid(), n, by: me, page, at: Date.now(), ...op };
    log.put(made);
    touch();
    send();
    return made;
  }
  const unsent = (id) => ops().find((o) => o.id === id && o.do === 'create' && !o.sent);
  /** A new record, its id made here: `{id}`. `more.mine` says that it is by whoever holds the phone, and nobody was chosen. */
  function create(kind, data, more = {}) {
    const id = uuid();
    add({ do: 'create', kind, id, data, ...more });
    return id;
  }
  /** Changes a record to say `want`. Only what differs from what it said is changed. */
  function edit(id, want, was = find(id)?.data) {
    const r = find(id);
    if (!r) return null;
    const { set, was: from } = change(r.kind, was, want);
    if (!Object.keys(set).length) return null;
    const born = unsent(id);
    if (born) {
      log.put({ ...born, data: apply(r.kind, born.data, { set, was: from }).data });
      touch();
      return { id, set, was: from };
    }
    add({ do: 'edit', kind: r.kind, id, set, was: from });
    return { id, set, was: from };
  }
  /** Deletes a record that says `was`, what is seen now or what was made of it here. Changed by somebody else since, it stays: false. */
  function remove(id, was = find(id)?.data) {
    const r = find(id);
    if (!r) return told('gone', { op: { kind: null, id } }), false;
    if (!same(r.data, was)) return told('kept', { op: { kind: r.kind, id }, record: r }), false;
    const born = unsent(id);
    if (born) {
      for (const op of ops()) if (op.id === id) log.drop(op);
      touch();
    } else add({ do: 'remove', kind: r.kind, id, was });
    return true;
  }
  /** Takes an edit back, but for what somebody has changed since: false where there was any. */
  const revert = ({ id, set, was }) => {
    const r = find(id);
    if (!r) return told('gone', { op: { kind: null, id } }), false;
    const { data, crossed } = apply(r.kind, r.data, { set: was, was: set });
    edit(id, data);
    if (crossed.length) told('crossed', { op: { kind: r.kind, id }, record: r, crossed });
    return !crossed.length;
  };

  // ---- sending ----

  /** The record a change is made on: as Handroll gave it, or as an earlier change that waits in the phone's queue leaves it. */
  function base(op) {
    let b = records.get(op.id);
    for (const o of ops()) {
      if (o.n >= op.n) break;
      if (o.id !== op.id || !o.queued) continue;
      const version = o.sent.version + 1;
      if (!b || version > b.version) b = { id: o.id, kind: o.kind, version, data: o.sent.data, deleted: o.sent.method === 'DELETE' ? o.at : null };
    }
    return b;
  }
  /** What to send for a change, or null when nothing is left to do; and what the person should know once that is so. */
  function made(op, b) {
    const live = b && !b.deleted;
    if (op.do === 'create') return b ? {} : { send: { method: 'POST', version: 0, data: op.data } };
    if (op.do === 'remove') {
      if (!live) return {};
      if (!same(b.data, op.was)) return { tell: ['kept', { op, record: b }] };
      return { send: { method: 'DELETE', version: b.version } };
    }
    if (!live) return { tell: ['gone', { op }] };
    const { data, crossed } = apply(op.kind, b.data, op);
    return { tell: crossed.length ? ['crossed', { op, record: b, crossed }] : undefined, send: same(data, b.data) ? undefined : { method: 'PUT', version: b.version, data } };
  }
  const finish = (op, tell) => {
    log.drop(op);
    channel?.postMessage({});
    if (tell) told(...tell);
  };
  /** What was refused was never made: nor is anything that was sent on top of it. */
  function unsay(op, error) {
    if (error.current) hold({ kind: op.kind, ...error.current });
    else if (error.code === 'not_found') hold({ ...records.get(op.id), id: op.id, kind: op.kind, version: records.get(op.id)?.version ?? 1, deleted: Date.now() });
    for (const o of ops()) if (o.id === op.id && o.n >= op.n && o.sent) log.put({ ...o, sent: undefined, queued: undefined });
  }

  async function deliver(id) {
    for (let i = 0; i < 9; i++) {
      let op = log.get(id);
      if (!op || op.queued || op.stuck) return;
      const before = !!op.sent; // sent earlier, with nothing heard of it
      if (!op.sent) {
        // Known only by its id: Handroll is asked, so that "it is gone" is never a guess.
        if (op.do !== 'create' && !base(op)) {
          try {
            hold(await handroll.records.get(op.id));
          } catch (error) {
            if (error.code !== 'not_found') throw error;
            unsay(op, error);
          }
          if (!(op = log.get(id))) return;
        }
        const next = made(op, base(op));
        if (!next.send) return finish(op, next.tell);
        op = { ...op, sent: { ...next.send, key: uuid(), tell: next.tell } };
        log.put(op);
      }
      const { sent } = op;
      try {
        const res = await write(sent.method, op.id, { kind: op.kind, version: sent.version, data: sent.data }, sent.key, name);
        if (res.queued) return log.put({ ...(log.get(id) ?? op), queued: true });
        // The answer to an earlier sending says how it was then. What became of the record since has to be asked.
        hold(before ? await handroll.records.get(op.id).catch(() => res.record) : { kind: op.kind, ...(sent.data && { data: sent.data }), ...res.record });
        return finish(op, sent.tell);
      } catch (error) {
        if (error.code === 'stranger') sure = false;
        if (!sure || later(error.status)) throw error; // it may have landed: the same is sent again
        if (!moved(error.code)) return refuse(op, error);
        unsay(op, error);
      }
    }
    throw Object.assign(new Error('Changed again and again meanwhile'), { status: 0 });
  }
  const refuse = (op, error) => {
    log.put({ ...op, queued: undefined, sent: undefined, stuck: error.message });
    told('refused', { op, error });
  };

  /** Sends every change, in order. One that cannot be sent now is tried again soon; one refused never holds up the rest. */
  function send() {
    clearTimeout(timer);
    if (!sure) return Promise.resolve();
    again = !!sending;
    sending ??= (async () => {
      await lock(async () => {
        try {
          const waits = ops().filter((o) => o.queued);
          // The phone's queue is empty: it has sent them, or was refused. The same thing sent again tells which.
          if (waits.length && (await handroll.queue.count()) === 0) for (const o of waits) if (log.get(o)?.queued) log.put({ ...log.get(o), queued: undefined });
          for (const op of ops()) {
            if (ops().some((o) => o.id === op.id && o.n < op.n && o.stuck)) continue;
            await deliver(op);
            touch();
          }
          tries = 0;
        } catch (error) {
          // Not refused: it is somebody else's phone by now, and the change waits for the one who made it.
          if (error.code === 'stranger') stranger();
          else timer = setTimeout(send, Math.min(60_000, wait * 2 ** tries++));
        }
      });
    })().finally(() => {
      sending = null;
      touch();
      if (again) return send();
    });
    return sending;
  }

  /** The phone's queue was refused a write, or gave it up after a week. */
  handroll.on?.('write-failed', (error) => {
    const { method, path = '', body } = error.request ?? {};
    const id = method === 'POST' ? body?.id : decodeURIComponent(path.split('?')[0].split('/')[3] ?? '');
    const op = ops().find((o) => o.id === id && o.sent && o.sent.method === method && (method !== 'PUT' || o.sent.version === body?.version));
    if (!op) return;
    if (moved(error.code)) unsay(op, error);
    else if (later(error.status)) log.put({ ...op, queued: undefined });
    else refuse(op, error);
    touch();
    send();
  });

  // ---- reading ----

  /**
   * Reads everything, newest change first. What is missing from the answer is asked for by itself: it may have moved to a page
   * read already, or be newer than the answer.
   */
  async function read() {
    const mine = ++turn;
    const fresh = new Map();
    let whole = true;
    try {
      let cursor;
      do {
        const page = await handroll.records.list({ limit: 200, cursor });
        for (const r of page.records) fresh.set(r.id, r);
        cursor = page.cursor;
      } while (cursor);
      failure = null;
    } catch (error) {
      if (!fresh.size) {
        if (mine === turn) failure = error;
        return touch();
      }
      whole = false; // offline, with only the first of its pages kept
    }
    if (mine !== turn) return;
    for (const [id, r] of fresh) {
      const old = records.get(id);
      // `pending` is what the phone's queue wishes, laid over the answer by the platform. This app lays its own changes.
      if (!r.pending && (!old || old.version <= r.version)) records.set(id, r);
    }
    known = true;
    keep();
    touch();
    send();
    if (!whole) return;
    const missing = [...records.values()].filter((r) => !fresh.has(r.id));
    await Promise.all(
      missing.map(async (r) => {
        if (r.deleted) return records.delete(r.id);
        try {
          const now = await handroll.records.get(r.id);
          if (!now.pending) hold(now);
        } catch (error) {
          if (error.code === 'not_found') records.delete(r.id);
        }
      }),
    );
    if (missing.length) {
      keep();
      touch();
    }
  }

  /** Whether a look at the newest records shows something this phone does not know: written, changed or deleted elsewhere. */
  async function behind() {
    const { records: newest, cursor } = await handroll.records.list({ limit: 50 });
    if (newest.some((r) => !r.pending && !(records.get(r.id)?.version >= r.version))) return true;
    const since = cursor ? newest.at(-1).updated : -Infinity;
    const ids = new Set(newest.map((r) => r.id));
    return [...records.values()].some((r) => !r.deleted && r.updated > since && !ids.has(r.id));
  }

  return {
    /** Reads again if there is something new. */
    async peek() {
      if (known && (await behind().catch(() => false))) await read();
    },
    /** Shows what this phone kept from the last time. */
    async open(person) {
      me = person ?? NOBODY;
      for (const r of (await shelf?.get().catch(() => null)) ?? []) {
        known = true;
        if (!records.has(r.id)) records.set(r.id, r);
      }
      touch();
    },
    /**
     * Handroll has said who is signed in, and what it calls them. What this page wrote down before it knew is theirs; what
     * was made as somebody else stays that person's. `handed` makes such a change theirs in what it says as well.
     */
    iam(person, called = person, handed = (op) => op) {
      name = called;
      if (person !== me && !asked) {
        const early = ops().filter((op) => op.page === page || me === NOBODY);
        for (const op of early) {
          log.drop(op);
          log.put({ ...handed(op, early), by: person });
        }
      }
      me = person;
      asked = sure = true;
      touch();
      return send();
    },
    read,
    send,
    /** Another window of the app wrote a change down, or struck one out. */
    refresh() {
      touch();
      return send();
    },
    view,
    find,
    create,
    edit,
    remove,
    revert,
    /** Tries again what Handroll refused, or lets it go. */
    retry(op) {
      log.put({ ...op, stuck: undefined });
      touch();
      return send();
    },
    forget(op) {
      for (const o of ops()) if (o.id === op.id && o.n >= op.n) log.drop(o);
      touch();
    },
    stuck: () => ops().filter((o) => o.stuck),
    /** How many changes Handroll is not known to have. */
    waiting: () => ops().filter((o) => !o.stuck).length,
    /** Whether Handroll has said who is signed in. */
    get sure() {
      return sure;
    },
    get ready() {
      return known;
    },
    get failure() {
      return known ? null : failure;
    },
  };
}

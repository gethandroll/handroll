// The tabs on this phone. One rule keeps every change: it is written down here first, and stays until Handroll is seen to
// hold it. Until then it is laid over what Handroll holds, so it shows at once, and it outlives a hanging connection, a
// closed app and a refused write.
//
// `base` is what Handroll holds, as last heard. `ops` are this phone's changes, one storage entry each, so that two open
// windows never write over one another's. A change is seen to have arrived when a new record is there, or when the record's log
// has its line (merge.js): sending it once more is harmless, and one that somebody has since changed again is not repeated.
// Everything kept is under the id of the account that made it, and goes out only as that account.
import { apply, difference, landed, madeHere, pick, tidy } from './merge.js';
import { handOver } from './rules.js';

const KINDS = ['tab', 'person', 'expense', 'payment'];
const QUIET = ['archived', 'not_same']; // groups where the other's change is no loss
const RETRY = [5, 10, 30, 60];

/**
 * `wire` is Handroll (wire.js), `storage` what the phone keeps. `changed()` is called when there is something new to
 * show, `moved(before)` when somebody else holds the phone than was thought: `before` is true when that was only a guess, from
 * the last time the app was open here.
 */
export function createStore({ wire, storage, changed, moved = () => {}, now = Date.now, timer = setTimeout }) {
  const base = new Map((storage.get('tab.book') ?? []).map((r) => [r.id, r]));
  const ops = new Map(); // by storage key, so in the order they were made
  let who = storage.get('tab.who'); // the last to use the app here, until Handroll says who it is now
  let people = storage.get('tab.people') ?? [];
  let sure = false;
  const early = new Set(); // keys of changes made before it did
  let known = base.size > 0;
  let asked = false; // Handroll was asked at least once since the app was opened
  let state = { live: false, out: false, failure: null };
  let view = null;
  let tries = 0;
  let retry;
  let reread;

  const opKey = (op) => `tab.op.${op.who}.${String(op.seq).padStart(9, '0')}.${op.id}`;
  const mine = () => [...ops.values()].filter((op) => op.who === who).sort((a, b) => a.seq - b.seq || (a.id < b.id ? -1 : 1));
  const touch = () => {
    view = null;
    changed();
  };
  function readOps() {
    ops.clear();
    for (const key of storage.keys('tab.op.')) {
      const op = storage.get(key);
      if (op?.id && KINDS.includes(op.kind)) ops.set(key, op);
    }
  }
  function keep(op) {
    ops.set(opKey(op), op);
    if (storage.set(opKey(op), op)) return;
    // A full phone: what can be read again makes room for what cannot.
    storage.drop('tab.book');
    storage.set(opKey(op), op);
  }
  const drop = (op) => {
    ops.delete(opKey(op));
    storage.drop(opKey(op));
  };
  readOps();

  // ---- what there is ----

  /** A record as Handroll holds it, unless what is known here is newer: a slow answer never undoes a later one. */
  const hold = (record) => {
    const old = base.get(record.id);
    if (!old || old.version <= record.version || old.pending) base.set(record.id, record);
  };
  const author = (id) => (id === 'owner' ? undefined : id);
  /** Every record with this phone's changes laid over it, by id. */
  function all() {
    if (view) return view;
    view = new Map(base);
    for (const op of mine()) {
      const record = view.get(op.record);
      if (op.do === 'create') {
        if (!record) view.set(op.record, { id: op.record, kind: op.kind, data: op.data, version: 0, created: op.at, updated: op.at, created_by: author(op.who), unsent: true, refused: op.refused });
      } else if (record) {
        const { data } = apply(op.kind, record.data, op);
        if (data !== record.data) view.set(op.record, { ...record, data, updated: op.at, updated_by: author(op.who), unsent: true, refused: record.refused ?? op.refused });
      }
    }
    return view;
  }

  // ---- what a person should know ----
  // Kept until they have answered, by record and group, so that closing the app loses no question.

  const noteKey = (id, group) => `tab.note.${who}.${id}.${group}`;
  function tell(op, group, record) {
    const theirs = [...(record.data.log ?? [])].reverse().find((line) => line.by !== op.who && line.fields.some((f) => f in pick(op.kind, group, {})));
    storage.set(noteKey(op.record, group), {
      record: op.record,
      kind: op.kind,
      group,
      mine: op.set[group],
      undo: !!op.undo,
      by: theirs?.by ?? record.updated_by ?? 'owner',
      name: record.data.what ?? record.data.name,
    });
  }
  function notes() {
    const out = [];
    for (const key of storage.keys(`tab.note.${who}.`)) {
      const note = storage.get(key);
      if (!note) continue;
      const record = all().get(note.record);
      // What they wanted is there by now, whoever did it.
      if (note.group !== 'gone' && (!record || JSON.stringify(pick(note.kind, note.group, record.data)) === JSON.stringify(note.mine))) storage.drop(key);
      else out.push({ ...note, key, theirs: record && pick(note.kind, note.group, record.data), tab: record?.data.tab ?? note.data?.tab });
    }
    return out;
  }

  // ---- changes ----

  function push(op) {
    const seq = Math.max(0, ...[...ops.values()].map((o) => o.seq)) + 1;
    const whole = { id: crypto.randomUUID(), at: now(), who, seq, ...op };
    if (whole.do === 'create') whole.data = { ...whole.data, log: [madeHere(whole)] };
    keep(whole);
    if (!sure) early.add(opKey(whole));
    touch();
    drain();
    return whole;
  }
  /** A new record. `more.mine` says that its payer is whoever holds the phone, and was not chosen. */
  function create(kind, data, id = crypto.randomUUID(), more = {}) {
    if (all().has(id)) return null; // a second tap
    return push({ do: 'create', kind, record: id, data: tidy(data), ...more });
  }
  /** Sets fields of a record, seen as `before` when the person began: null when that changes nothing. */
  function edit(record, after, before = record.data, more = {}) {
    const change = difference(record.kind, before, { ...before, ...after });
    if (!change) return null;
    // One that Handroll would not take was never there: it is put right as it was made.
    const refused = mine().find((op) => op.record === record.id && op.do === 'create' && op.refused);
    if (refused) {
      const whole = { ...refused, data: tidy({ ...refused.data, ...after }), refused: undefined };
      keep(whole);
      touch();
      drain();
      return whole;
    }
    const seen = after.removed && record.kind !== 'tab' && record.kind !== 'person' ? { seen: pick(record.kind, 'money', before) } : {};
    return push({ do: 'edit', kind: record.kind, record: record.id, ...change, ...seen, ...more });
  }
  /**
   * Takes back one change of this phone's own, as a change of its own: what somebody else has made of it since stays.
   * `but` are the groups that it never changed, since somebody else's stood.
   */
  function undo(op, but = []) {
    const record = all().get(op.record);
    if (!record) return null;
    if (op.do === 'create') return edit(record, { removed: true }, op.data, { undo: true });
    return push({ do: 'edit', kind: op.kind, record: op.record, set: without(op.was, but), was: without(op.set, but), undo: true, ...(op.was.removed?.removed && { seen: pick(op.kind, 'money', record.data) }) });
  }

  const without = (groups, but) => Object.fromEntries(Object.entries(groups).filter(([group]) => !but.includes(group)));

  // ---- what became of a change ----

  const waiting = new Map(); // by change, who wants to know
  const heard = (op, how, asked = []) => {
    waiting.get(op.id)?.({ how, asked });
    waiting.delete(op.id);
  };
  /**
   * Whether a change was made, so that nothing is said to be done that is not: `{how, asked}`, `how` being 'done', 'asked'
   * (somebody else's stands instead), 'part' (both, for different fields), 'refused', or 'kept' when nothing is known yet:
   * no connection, or a slow one. `asked` are the groups the person is asked about.
   */
  const outcome = (op) =>
    new Promise((resolve) => {
      waiting.set(op.id, resolve);
      timer(() => heard(op, 'kept'), 2000);
    });

  // ---- sending ----

  /** Handroll holds it. The book goes first, so that another window never sees the change gone and the record not there. */
  const settle = (op) => {
    storage.set('tab.book', [...base.values()]);
    drop(op);
  };
  function gone(op, record) {
    const data = apply(op.kind, record?.data ?? base.get(op.record)?.data ?? {}, op).data;
    base.delete(op.record);
    // Deleted for good outside the app. Taking out what is gone, or a change to what nobody can name, is no news.
    if (!op.set.removed?.removed && (data.what || data.name || data.amount)) storage.set(noteKey(op.record, 'gone'), { record: op.record, kind: op.kind, group: 'gone', data: { ...data, log: undefined }, name: data.what ?? data.name });
    settle(op);
    heard(op, 'asked');
  }

  function queued(op) {
    keep({ ...op, queued: now() });
    heard(op, 'kept');
  }
  async function deliver(op) {
    if (op.do === 'create') {
      try {
        const res = await wire.create(op.kind, op.record, op.data, op.who);
        if (res.queued) return queued(op);
        hold(res.record);
      } catch (error) {
        if (error.code !== 'conflict' || !error.current) throw error;
        // It had arrived. What became of it since stands, a delete too.
        if (error.current.deleted) base.delete(op.record);
        else hold(error.current);
      }
      settle(op);
      return heard(op, 'done');
    }
    for (let turn = 0; ; turn++) {
      let record = base.get(op.record);
      try {
        if (!record || record.pending) {
          record = await wire.get(op.record);
          if (record.pending) return queued(op);
          if (record.deleted) return gone(op, record);
          hold(record);
        }
        const { data, clashes } = apply(op.kind, record.data, op);
        const asked = clashes.filter((group) => !QUIET.includes(group));
        for (const group of asked) tell(op, group, record);
        const changed = data !== record.data;
        const how = !asked.length ? 'done' : changed ? 'part' : 'asked';
        if (!changed) {
          settle(op);
          return heard(op, how, asked);
        }
        // Changed here while somebody took it out: the change is kept with it, and they are asked whether it comes back.
        if (data.removed && !op.set.removed) tell({ ...op, set: { removed: { removed: null } } }, 'removed', record);
        const res = await wire.update(op.record, data, record.version, op.who);
        if (res.queued) return queued(op);
        hold(res.record);
        settle(op);
        return heard(op, how, asked);
      } catch (error) {
        if (error.status === 404 || error.current?.deleted) return gone(op, error.current);
        if (error.code !== 'stale' || !error.current || turn > 8) throw error;
        base.set(op.record, error.current);
      }
    }
  }

  /** Not about the change itself, so it is sent again: no connection, signed out, too many at once, or a fault over there. */
  const passes = (error) => !(error.status >= 400 && error.status < 500) || [401, 408, 429].includes(error.status) || (error.status === 409 && error.code !== 'quota');

  /** The next change that can go: the first of each record, unless that one waits in Handroll's queue or was refused. */
  function next() {
    const held = new Set();
    for (const op of mine()) {
      if (!op.queued && !op.refused && !held.has(op.record)) return op;
      held.add(op.record);
    }
    return null;
  }
  let sending = null;
  function drain() {
    clearTimeout(retry);
    if (!sure) return Promise.resolve();
    sending ??= (async () => {
      for (let op; (op = next()); ) {
        try {
          await deliver(op);
          tries = 0;
        } catch (error) {
          if (error.status === 401) state = { ...state, out: true };
          if (passes(error)) {
            retry = timer(load, RETRY[Math.min(tries++, RETRY.length - 1)] * 1000);
            break;
          }
          // Not lost: it stays here with the reason, for the person to change or to let go.
          keep({ ...op, refused: error.message });
          heard(op, 'refused');
        }
        touch();
      }
    })().finally(() => {
      sending = null;
      touch();
    });
    return sending;
  }

  // ---- reading ----

  /** A change made while the phone was taken for that of `was`, as `now` made it. */
  function passOn(op, was, now) {
    const own = (data) => (data?.account && data.account === was ? { ...data, account: now } : data);
    const next = { ...op, who: now };
    if (op.do === 'edit') {
      if (op.set.account) next.set = { ...op.set, account: own(op.set.account) };
      return next;
    }
    next.data = { ...own(op.data), log: [madeHere(next)] };
    if (!was || (op.kind !== 'expense' && op.kind !== 'payment')) return next;
    const found = [...base.values(), ...[...ops.values()].filter((o) => o.do === 'create')].filter((x) => x.kind === 'person' && x.data.tab === op.data.tab && !x.data.removed);
    const person = (account) => found.find((x) => x.data.account === account);
    const [before, holder] = [person(was), person(now)];
    if (!before) return next;
    const { data, ask } = handOver(op.kind, next.data, before.record ?? before.id, holder ? (holder.record ?? holder.id) : null, op.mine);
    return { ...next, data, ...(ask && { refused: `This phone was still taken for ${before.data.name}’s when you wrote it, so “you” was ${before.data.name}. Check who paid and who owes.` }) };
  }

  async function identify() {
    let me;
    try {
      me = await wire.me();
    } catch (error) {
      state = { live: false, out: error.status === 401, failure: error };
      return;
    }
    state = { live: me.live, out: false, failure: null };
    people = me.people;
    storage.set('tab.people', people);
    if (sure && me.who !== who) {
      sure = false;
      return moved(false);
    }
    const guess = who;
    if (!sure && me.who !== who) {
      for (const key of early) {
        const op = ops.get(key);
        if (!op) continue;
        drop(op);
        keep(passOn(op, guess, me.who));
      }
    }
    early.clear();
    sure = true;
    who = me.who;
    storage.set('tab.who', who);
    if (guess !== who) moved(true);
  }

  async function readAll() {
    const found = [];
    for (const kind of KINDS) {
      let cursor;
      do {
        const page = await wire.list(kind, cursor);
        found.push(...page.records);
        cursor = page.cursor;
      } while (cursor);
    }
    return found;
  }

  let loading = null;
  let again = false;
  /** Reads everything again, then sends what waits. Asked for while it runs, it runs once more. */
  function load() {
    if (loading) {
      again = true;
      return loading;
    }
    clearTimeout(reread);
    loading = (async () => {
      const began = now();
      // While Handroll's own queue holds something, its answers have it laid over them, and may have a write that was in
      // fact refused. What they say of a record this phone is changing is left aside until the queue is empty.
      const clean = (await wire.waiting()) === 0;
      const [found] = await Promise.all([readAll().catch((error) => error), identify()]);
      if (!Array.isArray(found)) {
        state = { ...state, failure: found, out: state.out || found.status === 401 };
        return;
      }
      known = true;
      const changing = new Set([...ops.values()].map((op) => op.record));
      const ids = new Set();
      for (const record of found) {
        ids.add(record.id);
        if (!record.pending && clean) hold(record);
        else if (!changing.has(record.id)) hold(record);
      }
      if (!clean) return;
      // A record not in the answer was deleted, or moved from one page to another while they were read: Handroll is asked.
      for (const id of base.keys()) {
        if (ids.has(id)) continue;
        try {
          const record = await wire.get(id);
          if (record.deleted) base.delete(id);
          else hold(record);
        } catch (error) {
          if (error.status !== 404) break;
          base.delete(id);
        }
      }
      for (const op of mine()) {
        const record = base.get(op.record);
        if (record && !record.pending && (op.do === 'create' || landed(record.data, op))) settle(op);
        else if (op.queued && op.queued <= began) keep({ ...op, queued: undefined }); // it has left the queue and is not there: refused
      }
      storage.set('tab.book', [...base.values()]);
    })()
      .catch((error) => (state = { ...state, failure: error }))
      .finally(() => {
        loading = null;
        asked = true;
        touch();
        drain();
        // Nothing tells the app when a server that did not answer is there again.
        if (!state.live && !state.out) reread = timer(load, 30_000);
        if (again) {
          again = false;
          load();
        }
      });
    return loading;
  }

  return {
    load,
    drain,
    create,
    edit,
    undo,
    outcome,
    get: (id) => all().get(id),
    records: () => [...all().values()],
    notes,
    dismiss: (note) => {
      storage.drop(note.key);
      touch();
    },
    /** The person's own version after all, set over what is there now. */
    insist(note) {
      const record = all().get(note.record);
      storage.drop(note.key);
      if (note.group === 'gone') create(note.kind, note.data);
      else if (record) push({ do: 'edit', kind: note.kind, record: note.record, set: { [note.group]: note.mine }, was: { [note.group]: pick(note.kind, note.group, record.data) }, ...(note.mine.removed && { seen: pick(note.kind, 'money', record.data) }) });
    },
    /** Changes Handroll would not take, each with its reason. */
    refused: () => mine().filter((op) => op.refused),
    again(op) {
      keep({ ...op, refused: undefined });
      touch();
      drain();
    },
    forget(op) {
      for (const other of mine()) if (other.id === op.id || (op.do === 'create' && other.record === op.record)) drop(other);
      touch();
    },
    /** Another window of this phone wrote something down. */
    heard(key) {
      if (key?.startsWith('tab.op.')) {
        readOps();
        touch();
      }
      if (key === 'tab.book') {
        for (const record of storage.get('tab.book') ?? []) hold(record);
        touch();
      }
      if (key?.startsWith('tab.note.')) touch();
    },
    /** Whether a write that Handroll's queue gave up on is still kept here, or had arrived. */
    holds({ method, path = '', body } = {}) {
      const id = method === 'POST' ? body?.id : decodeURIComponent(path.split('?')[0].split('/')[3] ?? '');
      if ([...ops.values()].some((op) => op.record === id)) return true;
      const record = base.get(id);
      return method === 'POST' ? !!record : !!record && landed(record.data, { id: body?.data?.log?.at(-1)?.id });
    },
    signedOut() {
      state = { ...state, out: true };
      touch();
    },
    /** `wait` counts this person's changes that Handroll is not known to hold; `others` those another account left on this phone. */
    status: () => ({ ...state, known, asked, wait: mine().filter((op) => !op.refused).length, others: [...new Set([...ops.values()].map((op) => op.who))].filter((id) => id !== who) }),
    /** Whether Handroll has said who holds the phone since the app was opened. */
    get sure() {
      return sure;
    },
    get who() {
      return who;
    },
    get people() {
      return people;
    },
  };
}

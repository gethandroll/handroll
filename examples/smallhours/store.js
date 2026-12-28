// The log on this phone: what Handroll holds, and the taps it has not yet taken. A tap is written down here first and shown
// at once, then sent, and it is crossed off only when the server itself has answered. So it survives a connection that
// hangs, an app closed a second later and a server that refuses it. It has one keeper: it is not handed to the phone's own
// queue, which would send it without this app, and so without what is known here of who made it and on what. Two phones'
// taps on one entry meet in `apply` (rules.js).
import { HOUR, apply, crossed, met, view } from './rules.js';

const TAP = 'small-hours.tap.';
const KNOWN = 'small-hours.known';
/**
 * Answers that are not about the tap: the server is not there, is not well, or asks to sign in or to wait. Nor is one that
 * is not the log's `own`: that of a café's network, or of an app that is locked.
 */
const later = ({ status, own }) => own === false || !(status >= 400 && status < 500) || [401, 408, 429].includes(status);
/** How long a window has for its own taps before another sends them too. Sent twice they are made once. */
const OWN = 10_000;

/** What this phone keeps by itself. With no storage it keeps nothing, and the log works on. */
export const local = {
  get(name, or) {
    try {
      return JSON.parse(localStorage.getItem(name)) ?? or;
    } catch {
      return or;
    }
  },
  set(name, value) {
    try {
      localStorage.setItem(name, JSON.stringify(value));
      return true;
    } catch {
      return false; // no room, or no storage at all
    }
  },
  remove(name) {
    try {
      localStorage.removeItem(name);
    } catch {}
  },
  /** Everything kept under names that begin so. */
  all(prefix) {
    try {
      return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
        .filter((name) => name.startsWith(prefix))
        .map((name) => local.get(name))
        .filter(Boolean);
    } catch {
      return [];
    }
  },
};

/**
 * `changed()` is called when there is something new to show, and `told(what, op, now)` when the person should know:
 * 'stopped' (the other parent had stopped this timer), 'late' (they had changed the entry so that the tap does nothing),
 * 'crossed' (both changed the same thing, and this phone's stands), 'gone' (the entry was deleted meanwhile) and 'kept' (it
 * was changed after this phone deleted it, so it stays). `server` is how records are asked for (server.js). `holder()` is
 * who is signed in on this phone, `{person, id}`: as the server's answers name them and as its records do. It is null until
 * that is known, and until then nothing is sent. `local` is what this phone keeps.
 *
 * What the server says of an entry decides what becomes of it, and nothing else does: not a list that lacks it, which can be
 * an old one the phone kept. A tap is its maker's: it is sent under their name, and waits while somebody else is signed in.
 */
export function makeStore(server, { changed, told, holder, local }) {
  // Each tap is kept under a name of its own, so two windows of the app never write over each other's. `n` is its place in
  // the order, `person` and `by` who made it, and `refused` what the server said when it would not take it.
  let ops = [];
  const own = new Set(); // those made in this window
  const kept = new Set(); // those written down
  const events = new Map(); // the event of each delete, by its tap, to undo it by
  // What the server has said, by id. It starts from the last days as this phone last knew them, so the log is there the
  // moment the app opens: a reading waits for the network first, for seconds where the signal is weak.
  const records = new Map(local.get(KNOWN, []).map((r) => [r.id, r]));
  const lost = new Set(); // what the server has no longer
  let sending = null;
  let retry = 0;
  let latest = 0;

  function put(op) {
    op = { ...op, n: op.n ?? (latest = Math.max(latest + 0.001, Date.now())) };
    ops = [...ops.filter((o) => o.op !== op.op), op].sort((a, b) => a.n - b.n);
    if (local.set(TAP + op.op, op)) kept.add(op.op);
    return op;
  }
  const done = (op) => {
    ops = ops.filter((o) => o.op !== op.op);
    local.remove(TAP + op.op);
  };
  /** Brings in what the other windows have written down: each writes down what it does before it crosses a tap off. */
  function share() {
    for (const r of local.get(KNOWN, [])) take(r);
    const written = new Map(local.all(TAP).map((op) => [op.op, op]));
    for (const id of written.keys()) kept.add(id);
    ops = [...ops.filter((o) => !kept.has(o.op)), ...written.values()].sort((a, b) => a.n - b.n);
    // What the server has need not be sent.
    for (const op of ops) if (op.do === 'create' && records.has(op.id)) done(op);
  }
  /** The last days, and what was deleted: a list the phone kept could still have that. */
  function keepKnown(whole) {
    // Another window may have logged since: what it knows is kept until the server has been read.
    const others = whole ? [] : local.get(KNOWN, []).filter((r) => !records.has(r.id) && !lost.has(r.id));
    const old = Date.now() - 3 * 24 * HOUR;
    local.set(
      KNOWN,
      [...records.values(), ...others].filter((r) => r.deleted || r.kind === 'baby' || r.updated > old),
    );
  }
  /** Takes a record from an answer, unless what is known of it is newer. */
  function take(record) {
    if (!(records.get(record.id)?.version > record.version) && !lost.has(record.id)) records.set(record.id, record);
  }
  /** Asks the server for one record: null when it has none. Throws when it does not answer, and then nothing is known. */
  async function ask(id) {
    const record = await server.get(id);
    if (record) take(record);
    else {
      records.delete(id);
      lost.add(id);
    }
    keepKnown();
    return records.get(id) ?? null;
  }

  /**
   * Everything changed since `since`, read page by page: a list is newest change first, and nothing changes before it happens.
   * `live` is whether every answer was the server's own, so that the log is now as it is there. `whole` is whether no page is missing.
   */
  async function read(since) {
    const lists = await Promise.all(
      ['baby', 'entry'].map(async (kind) => {
        const list = { kind, records: [], live: true, whole: true, from: -Infinity };
        for (let cursor; ; ) {
          let page;
          try {
            page = await server.list(kind, cursor);
          } catch (error) {
            if (!cursor) throw error;
            return { ...list, live: false, whole: false }; // offline, with only the newest pages on the phone
          }
          list.records.push(...page.records);
          list.live &&= page.live;
          const last = page.records.at(-1)?.updated;
          list.from = page.cursor ? last : -Infinity; // it has everything changed after this
          if (!page.cursor || last < since) return list;
          cursor = page.cursor;
        }
      }),
    );
    let live = lists.every((list) => list.live);
    const ids = new Set();
    for (const list of lists)
      for (const r of list.records) {
        ids.add(r.id);
        take(r);
      }
    changed();
    if (live) {
      const from = Object.fromEntries(lists.map((list) => [list.kind, list.from]));
      const missing = [...records.values()].filter((r) => !ids.has(r.id));
      // The list the phone keeps from now on lacks what is deleted, so that need not be remembered any longer.
      for (const r of missing) if (r.deleted) records.delete(r.id);
      const unsure = missing.filter((r) => !r.deleted && r.updated > from[r.kind]).map((r) => () => ask(r.id));
      // One written down here can have arrived without the phone hearing of it, whoever is signed in by now.
      const arrived = ops.filter((o) => o.do === 'create' && !ids.has(o.id)).map((o) => async () => {
        const record = await server.get(o.id);
        if (record) take(record);
      });
      // A few at a time: after a long while away it can be hundreds.
      const asks = [...unsure, ...arrived];
      while (live && asks.length) {
        const asked = await Promise.allSettled(asks.splice(0, 6).map((one) => one()));
        live = asked.every((a) => a.status === 'fulfilled');
      }
    }
    keepKnown(live);
    share();
    changed();
    send();
    return { live, whole: lists.every((list) => list.whole) };
  }

  /** Makes one tap on the newest of its entry the server has. What it answers with `stale` is newer: the tap is made on that. */
  async function deliver(op) {
    if (op.do === 'create') {
      if (!records.has(op.id)) {
        try {
          take({ kind: op.kind, ...(await server.create(op)).record });
        } catch (error) {
          if (!error.current) throw error;
          take({ kind: op.kind, ...error.current }); // an earlier sending arrived after all
        }
        keepKnown();
      }
      return done(op);
    }
    if (op.do === 'restore') return bringBack(op);
    let record = records.get(op.id);
    for (let tries = 0; ; tries++) {
      record ??= await ask(op.id);
      if (!record || record.deleted) {
        done(op);
        if (op.do !== 'remove') told('gone', op);
        return;
      }
      // A delete is of the entry as it was seen. If the other parent has changed it since, it stays, and both know.
      if (op.do === 'remove' && op.version !== undefined && record.version > op.version && (record.updated_by ?? null) !== op.by) {
        done(op);
        told('kept', op, record);
        return;
      }
      const next = op.do === 'remove' ? null : apply(record.data, op);
      if (next === record.data) {
        done(op);
        if (!met(record.data, op)) told(op.do === 'stop' && record.data.end !== undefined ? 'stopped' : 'late', op, record);
        return;
      }
      try {
        if (!next) put({ ...op, tried: true });
        const res = next ? await server.update(op, next, record.version) : await server.remove(op, record.version);
        if (!next) events.set(op.op, res.event_id);
        if (next && crossed(record.data, op)) told('crossed', op, record);
        take({ kind: op.kind, ...res.record });
        keepKnown();
        return done(op);
      } catch (error) {
        if (tries >= 8) throw error;
        if (error.code === 'not_found') record = null;
        else if (error.code === 'stale' && error.current) {
          record = { kind: op.kind, ...error.current };
          take(record);
          keepKnown();
        } else throw error;
      }
    }
  }

  /** Undoes a delete the server has taken, so the entry is as it was, with whom it was logged by. */
  async function bringBack(op) {
    try {
      // Asked for with the key it was sent with, the delete answers again what it answered then.
      const event = events.get(op.of) ?? (await server.remove({ ...op, op: op.of }, op.record.version)).event_id;
      take({ kind: op.kind, ...(await server.undo(op, event)).record });
      keepKnown();
    } catch (error) {
      if (later(error) || error.other) throw error;
      const now = await ask(op.id); // it was brought back already, or changed since
      if (!now || now.deleted) told('gone', op);
    }
    done(op);
  }

  /** From when a tap may be sent. One dated further ahead than any is held was made while the phone's clock was wrong: it may go now. */
  const due = (op) => Math.max(0, ...[op.from, own.has(op.op) ? 0 : op.n + OWN].filter((t) => t <= Date.now() + 2 * OWN));
  /** The first tap to send now. What was tapped on an entry waits for what was tapped on it before, and holds up no other entry. */
  function first(waits) {
    const before = new Set(waits);
    for (const op of ops) {
      const now = due(op) <= Date.now() && !op.refused && op.person === holder().person;
      if (now && !before.has(op.id)) return op;
      before.add(op.id);
    }
  }
  /** Sends the taps one after another. One that fails stays and is tried again: at the next reading, or in a while. */
  function send() {
    clearTimeout(retry);
    sending ??= (async () => {
      const waits = new Set();
      let again = false;
      for (;;) {
        share();
        const op = holder() && first(waits);
        if (!op) break;
        try {
          await deliver(op);
        } catch (error) {
          // Somebody else has signed in: it is not theirs, and waits.
          if (error.other) waits.add(op.id);
          else {
            again = later(error);
            if (again) break;
            put({ ...ops.find((o) => o.op === op.op), refused: error.message });
          }
        }
        changed();
      }
      const next = Math.min(...ops.filter((o) => !o.refused).map(due).filter((t) => t > Date.now()), again ? Date.now() + 5000 : Infinity);
      if (next < Infinity) retry = setTimeout(send, next - Date.now() + 50);
    })().finally(() => (sending = null));
    return sending;
  }

  share();
  return {
    read,
    send,
    /** Whether there is anything to show before the first reading. */
    known: records.size > 0,
    entries: () => view([...records.values()], ops),
    baby: () => view([...records.values()], ops, 'baby').at(-1),
    /** How many taps have not been taken in the time that takes. */
    waiting: () => ops.filter((o) => !o.refused && Math.max(o.from ?? 0, o.n) < Date.now() - 5000).length,
    /** The taps the server would not take. Each stays until it is tried again and taken, or given up. */
    refused: () => ops.filter((o) => o.refused),
    again(op) {
      put({ ...op, refused: undefined });
      own.add(op.op);
      changed();
      send();
    },
    giveUp(op) {
      for (const o of ops) if (o.op === op.op || (op.do === 'create' && o.id === op.id)) done(o);
      changed();
      send();
    },
    /** Whose taps wait on this phone for them to sign in here again: ids as records name people. */
    absent: () => (holder() ? [...new Set(ops.filter((o) => o.person !== undefined && o.person !== holder().person).map((o) => o.by))] : []),
    /** Whether the phone could not write a tap down, so that it is gone if the app is closed before it is sent. */
    unkept: () => ops.some((o) => !kept.has(o.op)),
    /** Something was written down in another window, or time has passed. */
    refresh() {
      share();
      changed();
      send();
    },
    /** `holder` is known now: what was tapped before is theirs. */
    identified() {
      const { person, id } = holder();
      for (const op of ops) if (op.person === undefined) put({ ...op, person, by: id });
      send();
    },
    /** Writes down what was tapped, shows it and sends it. A held one (`from`) is sent only then: until it is, `drop` forgets it, and says whether it still could. */
    tap(op) {
      const me = holder();
      // A new record's id is given here, so it is known before it is saved, and one sent twice is saved once.
      const whole = { op: crypto.randomUUID(), kind: 'entry', id: op.key, ...op, person: me?.person, by: me?.id };
      own.add(whole.op);
      put(whole);
      changed();
      send();
      return whole;
    },
    drop(op) {
      share();
      const held = ops.some((o) => o.op === op.op && !o.tried);
      if (held) done(op);
      changed();
      return held;
    },
    versionOf: (key) => records.get(key)?.version,
  };
}

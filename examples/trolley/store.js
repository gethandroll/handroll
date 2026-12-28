// The list on this phone. It keeps two things apart: what Handroll holds, as last read, and what this phone knows of the things
// somebody changed here, until Handroll is seen to hold that too. The list is the two put together (`join` in rules.js), so a
// change shows at once, and there is no moment at which an app closed, a page loaded again or a write refused can lose it. To
// send is to write what both sides know, joined: made twice, or on top of what the other phone changed, it does no harm.
import { aislesOf, applyShop, change, join, joinShop, keyOf, lastChange, lastOf, meets, named, oldestFirst, sound, takeBack, UNNAMED, view, whole, wholeShop } from './rules.js';

const KNOWN = 'trolley.known';
const MINE = 'trolley.mine.'; // and the id of a thing, or 'shop': each by itself, so two windows do not overwrite each other's
const SHOP = 'shop';

/** What this phone keeps by itself. With no storage it keeps nothing, and the list works on. */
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
      if (value === undefined) localStorage.removeItem(name);
      else localStorage.setItem(name, JSON.stringify(value));
    } catch {}
  },
  names(start) {
    try {
      return Array.from({ length: localStorage.length }, (_, n) => localStorage.key(n)).filter((name) => name.startsWith(start));
    } catch {
      return [];
    }
  },
};

/**
 * `changed()` is called when there is something new to show, `refused(label)` when Handroll will not take a change, and
 * `lost(label)` when what it was made to has been deleted. `own` is what the phone keeps by itself.
 */
export function makeStore(handroll, { changed, refused, lost }, own = local) {
  const held = new Map(own.get(KNOWN, []).map((r) => [r.id, r])); // records as Handroll last had them, their data whole
  // What this phone knows and Handroll may not, by id: `{data, label, by, rec, queued, next}`. `by` is who changed it
  // last, `rec` the record it is in, once there is one, `queued` that record's version once the phone's queue has written it, and
  // `next` whether all of this is in the queue.
  const mine = new Map();
  const gone = new Map(); // records known to be deleted, and at which version: another window may still have them
  let author; // who is signed in, once that is known. Nothing is sent before, and never what somebody else changed on this phone
  let looked = false; // whether the list was read since the app was opened
  let queued = 0; // how many writes the phone's queue holds; when it is empty, what became of them is to be seen
  let last = 0; // when the newest change here was made
  let sending = null;
  let again = false;
  let retry = 0;

  const joinOf = (id) => (id === SHOP ? joinShop : join);
  /** Takes in what another window of the app has kept. */
  function gather() {
    for (const name of own.names(MINE)) {
      const id = name.slice(MINE.length);
      const kept = keptOf(id);
      const here = mine.get(id);
      if (kept && (!here || joinOf(id)(here.data, kept.data) !== here.data))
        mine.set(id, here ? { ...here, by: [kept.by, here.by].find((by) => by === UNNAMED || by === author) ?? here.by, data: joinOf(id)(here.data, kept.data), next: undefined } : kept);
    }
  }
  const keep = (id, m) => {
    mine.set(id, m);
    own.set(MINE + id, m);
  };
  /** What is kept of a thing, by this window or another, with its name once there is one to give. */
  function keptOf(id) {
    const kept = own.get(MINE + id);
    if (kept?.by !== UNNAMED || !author) return kept;
    const signed = { ...kept, by: author, data: named(kept.data, author) };
    own.set(MINE + id, signed);
    return signed;
  }
  /** Forgets what is known of a thing here, `data` being what Handroll holds now: unless another window has changed it since. */
  const drop = (id, data) => {
    const kept = keptOf(id);
    if (data && kept && joinOf(id)(data, kept.data) !== data) return mine.set(id, { ...kept, next: undefined, queued: undefined });
    // First what Handroll holds, so that a page loaded again just now knows of the change by one or the other.
    remember();
    mine.delete(id);
    own.set(MINE + id, undefined);
  };
  gather();

  const all = (kind) => [...held.values()].filter((r) => r.kind === kind).sort(oldestFirst);
  const deleted = (r) => gone.get(r.id) >= r.version;
  /** Keeps what Handroll holds, with what another window has read since this one did. */
  function remember() {
    for (const r of own.get(KNOWN, [])) if (!deleted(r) && !(held.get(r.id)?.version >= r.version)) held.set(r.id, r);
    own.set(KNOWN, [...held.values()]);
  }
  const know = (r) => {
    const was = held.get(r.id);
    if (r.deleted) {
      held.delete(r.id);
      gone.set(r.id, r.version ?? Infinity);
    } else if (!was || was.version < r.version)
      held.set(r.id, { ...r, data: r.kind === 'shop' ? wholeShop(r, was?.data) : whole(r, was?.data), bare: r.kind === 'item' && !sound(r.data.log) && !!was });
  };
  const shop = () => [...all('shop').map((r) => r.data), ...(mine.has(SHOP) ? [mine.get(SHOP).data] : [])].reduce((a, b) => joinShop(a, b), {});
  const items = () => view([...all('item').map((r) => r.data), ...[...mine].filter(([id]) => id !== SHOP).map(([, m]) => m.data)], shop());

  /** Reads everything: a few hundred things at most. */
  async function read() {
    await counted;
    // Over what Handroll answers the client lays the writes that wait, and, for a moment, one just refused as if it had been
    // taken. So of the things changed here nothing is believed that was read before the queue was empty.
    const unsure = new Set(queued ? [...mine].map(([id, m]) => m.rec ?? recordOf(id, m)?.id) : []);
    const seen = [];
    let every = true;
    const before = new Set(held.keys());
    await Promise.all(
      ['shop', 'item'].map(async (kind) => {
        let cursor;
        do {
          let page;
          try {
            page = await handroll.records.list({ kind, limit: 200, cursor });
          } catch (error) {
            if (!cursor) throw error;
            every = false; // offline, with only the newest page kept
            return;
          }
          seen.push(...page.records);
          cursor = page.cursor;
        } while (cursor);
      }),
    );
    for (const r of seen) if (!r.pending && !unsure.has(r.id)) know(r);
    const ids = new Set(seen.map((r) => r.id));
    for (const id of before) {
      if (!every || ids.has(id) || unsure.has(id) || !held.has(id)) continue;
      // Deleted, or changed while the pages were read, which moves it to one read already: Handroll is asked which.
      const now = await handroll.records.get(id).catch((error) => (error.status === 404 ? { id, deleted: true } : null));
      if (now) know(now);
    }
    gather();
    remember();
    looked = true;
    changed();
    send();
  }

  /** The record a thing is in, if Handroll has one: the same thing under any name, or another of that name. */
  function recordOf(id, m) {
    if (id === SHOP) return all('shop')[0];
    const records = all('item');
    return records.find((r) => meets(r.data, m.data)) ?? records.find((r) => keyOf(r.data.name) === keyOf(m.data.name));
  }

  /** Writes what is known of one thing here to its record. Gives false when there is nothing more to do for it now. */
  async function deliver(id) {
    const m = mine.get(id);
    const kind = id === SHOP ? 'shop' : 'item';
    if (m.next && queued) return false; // the phone's queue has it
    const record = recordOf(id, m);
    const data = record ? joinOf(id)(record.data, m.data) : m.data;
    if (record && data === record.data) {
      drop(id, data);
      return true;
    }
    if (m.by !== author) return false; // shown here, and sent once whoever changed it is back
    if (!record && m.rec !== undefined && !m.queued) {
      // Not among what was read, which may have been read before the queue had sent it. So Handroll itself is asked.
      const there = await handroll.records.get(m.rec).catch((error) => {
        if (error.status === 404) return null;
        throw error;
      });
      if (there?.pending) return false; // the queue has it still, though this page has not heard so
      if (there && !there.deleted) know({ kind, ...there });
      else if (there && id !== SHOP) {
        await read(); // it may have been joined to another on the other phone
        const now = mine.get(id);
        if (now && !recordOf(id, now)) {
          drop(id);
          lost(m.label);
        }
      } else if (mine.has(id)) keep(id, { ...mine.get(id), rec: undefined }); // it never came to be
      return true;
    }
    // Behind a write of the same thing in the queue, it is made on what that one makes.
    const at = m.queued ? { id: m.rec, version: m.queued } : record;
    const res = at ? await handroll.records.update(at.id, data, at.version) : await handroll.records.create(kind, data);
    const { id: rec, version = (at?.version ?? 0) + 1 } = { ...at, ...res.record };
    const now = mine.get(id);
    if (res.queued) {
      queued ||= 1; // the queue says how many itself, a moment later
      // Changed while this was on its way, it goes again.
      keep(id, { ...now, rec, queued: version, next: now.data === m.data });
      return true;
    }
    know({ ...record, ...res.record, id: rec, kind, data, version, pending: undefined });
    if (now.data === m.data) drop(id, held.get(rec).data);
    else keep(id, { ...now, rec, queued: undefined });
    return true;
  }

  /** Writes a record, and says whether Handroll has it now. */
  async function put(r, data) {
    const res = await handroll.records.update(r.id, data, r.version);
    if (!res.queued) know({ ...r, ...res.record, data, version: res.record.version ?? r.version + 1 });
    return !res.queued;
  }

  /**
   * Two phones that each added milk with no signal made two records of it, shown as one. Handroll is given what both say in the
   * older, and only once it has that is the other deleted, unless that has changed since. An agent that wrote a record anew
   * and dropped its changes has them put back.
   */
  async function meet() {
    for (const kind of ['shop', 'item']) {
      const done = [];
      for (const r of all(kind)) {
        if (r.bare) await put(r, r.data);
        const older = done.find((o) => kind === 'shop' || meets(o.data, r.data) || keyOf(o.data.name) === keyOf(r.data.name));
        if (!older) {
          done.push(r);
          continue;
        }
        const now = held.get(older.id);
        const data = kind === 'shop' ? joinShop(now.data, r.data) : join(now.data, r.data);
        if (data !== now.data && !(await put(now, data))) return;
        const res = await handroll.records.remove(r.id, held.get(r.id).version);
        if (!res.queued) know({ id: r.id, deleted: true, version: r.version + 1 });
      }
    }
  }

  /** Delivers one thing, and sees to what Handroll answers when it will not have it so. */
  async function attempt(id) {
    const m = mine.get(id);
    try {
      return await deliver(id);
    } catch (error) {
      if (error.status === 404 || error.current?.deleted) {
        // Its record is gone: joined to another on the other phone, which has its ids, or deleted. The reading tells which.
        keep(id, { ...mine.get(id), next: undefined, queued: undefined });
        await read();
      } else if (error.code === 'stale' && error.current) {
        know({ kind: id === SHOP ? 'shop' : 'item', ...error.current });
        keep(id, { ...mine.get(id), next: undefined, queued: undefined });
      } else if (error.status === 403 || error.status === 422) {
        drop(id);
        refused(m.label);
      } else throw error;
      return true;
    }
  }

  /** Sends what Handroll does not hold yet, one thing after another. What fails stays, and is tried again soon. */
  function send() {
    clearTimeout(retry);
    again = true;
    sending ??= (async () => {
      await Promise.resolve(); // so that `sending` is set before anything here can end it
      try {
        while (again) {
          again = false;
          for (const id of mine.keys()) {
            for (let tries = 0; mine.has(id) && tries < 12; tries++) {
              if (!(await attempt(id))) break;
              changed();
            }
          }
          if (!again && !queued) await meet();
          remember();
          changed();
          // What was changed while the last of this was on its way is sent too.
        }
      } catch (error) {
        if (error?.current) know(error.current);
        retry = setTimeout(send, 5000);
      } finally {
        sending = null; // at once: a change made from here on starts anew
      }
    })();
    return sending;
  }
  // A write in the phone's queue that Handroll will not take. What was changed since it was written is still kept here, and goes
  // again with what is there now; only what breaks a rule would be refused again.
  handroll.on('write-failed', (error) => {
    const { method, path = '', body } = error.request ?? {};
    const rec = method === 'POST' ? body?.id : decodeURIComponent(path.split('?')[0].split('/')[3] ?? '');
    const [id, m] = [...mine].find(([, one]) => one.rec === rec) ?? [];
    if (!m) return;
    if (error.status === 403 || error.status === 422) {
      drop(id);
      refused(m.label);
    } else {
      if (error.current) know({ kind: id === SHOP ? 'shop' : 'item', ...error.current });
      keep(id, { ...m, next: undefined, queued: undefined, ...(method === 'POST' && { rec: undefined }) });
    }
    changed();
    send();
  });

  /** When a change made now is made: after all it is made on, whatever this phone's clock says, and at a time of its own. */
  const now = (after) => (last = Math.max(Date.now(), last + 0.01, after + 0.01));
  const stamp = (id, m) => {
    const had = mine.get(id);
    keep(id, { ...had, ...m, next: undefined });
  };
  const recordId = (ids) => all('item').find((r) => r.data.log.ids.some((id) => ids.includes(id)))?.id;

  /** The queue is empty, so none of this person's is in it. Of somebody else's it says nothing: that waits until they are back. */
  const sent = () => {
    for (const [id, m] of mine) if (m.by === author && (m.next || m.queued)) keep(id, { ...m, next: undefined, queued: undefined });
  };
  const holds = (count) => {
    const emptied = queued > 0 && !count;
    queued = count;
    if (!count) sent();
    changed();
    if (emptied) read().catch(() => {});
  };
  handroll.on('queue', ({ count }) => holds(count));
  // Asked once: a page loaded again finds the queue as the one before left it.
  const counted = handroll.queue.count().then(holds, () => {});

  return {
    read,
    /** Says who is signed in. What was changed here before that was known is theirs, and from now on changes are sent. */
    signed(by) {
      if (author === by) return;
      author = by;
      for (const [id, m] of mine) if (m.by === UNNAMED) keep(id, { ...m, by, data: named(m.data, by) });
      gather();
      changed();
      counted.then(() => {
        if (!queued) sent();
        // Not before the list was read: it may hold what is to be sent.
        if (looked) send();
      });
    },
    /** Whether there is anything to show before the first reading. */
    known: held.size + mine.size > 0,
    items,
    shop,
    aisles: () => aislesOf(shop()),
    /** How many things are changed on this phone only. */
    waiting: () => mine.size,
    /**
     * Changes things, each `{id, fields}`, a new one under an id nothing has; shows it, and sends it. Gives `{id, at}` for each:
     * what `back` takes.
     */
    change(by, all_) {
      gather();
      const there = new Map(items().flatMap((i) => i.ids.map((id) => [id, i])));
      const { cleared } = lastOf(shop());
      const made = all_.map(({ id: was, fields }) => {
        const i = there.get(was);
        const at = now(Math.max(cleared, lastChange(i?.data, Object.keys(fields))));
        const id = i?.id ?? was;
        const data = change(i?.data, fields, { at, by, id });
        stamp(id, { by, data, label: i?.data.name ?? fields.name, rec: i ? (mine.get(id)?.rec ?? recordId(i.ids)) : undefined });
        return { id, at };
      });
      changed();
      send();
      return made;
    },
    /** Takes changes back. */
    back(by, all_) {
      gather();
      for (const { id, at } of all_) {
        const i = items().find((x) => x.ids.includes(id));
        if (i) stamp(i.id, { by, data: takeBack(i.data, { at, by }), label: i.data.name, rec: mine.get(i.id)?.rec ?? recordId(i.ids) });
      }
      changed();
      send();
    },
    /** Changes the shop: the aisles, or that it is finished. Gives when. */
    tapShop(by, op, after = 0) {
      gather();
      const at = now(Math.max(after, lastOf(shop()).cleared));
      stamp(SHOP, { by, data: applyShop(shop(), { ...op, at, by }) });
      changed();
      send();
      return at;
    },
  };
}

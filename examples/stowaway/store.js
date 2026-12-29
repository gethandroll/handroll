// What the app shows and what it still has to send. Everything done is written down on this phone first, then shown, then
// sent, so neither a dead signal nor an app closed the moment after loses it.
//
// `base` is the records as Handroll last gave them. `ops` are the changes it has not answered yet, one after another, laid
// over them. A change says which fields it changed and what they said before, so that it can be made on whatever the
// record has become (`join` in rules.js): another person's change to the same record stays, and where both changed the
// same field, theirs stands and a note says what did not. What is new has its id from here and keeps it, so it is saved
// once however often it is sent. All windows share the tables, and a lock lets one of them send at a time.
import { join, patched, same } from './rules.js';

/** How many deleted records this phone can bring back. */
const KEPT = 500;
const LATER = [0, 401, 408, 429];
/** The change was not refused: it stays, and is tried again. */
const pauses = (error) => LATER.includes(error.status) || error.status >= 500;

export function createStore({ keep, net, changed = () => {}, did = () => {}, person = () => undefined, lock = (work) => work(), tell = () => {}, later = setTimeout, now = Date.now, newId = () => crypto.randomUUID() }) {
  let base = new Map();
  let ops = [];
  let notes = [];
  let bin = []; // what was deleted here, by the key of its removal, with the event that can bring it back once it was sent
  let facts = {}; // `read`: everything was read once; `seenTo`: the last change read
  let shown = null;
  const gone = new Map(); // deleted records, with the version they went at: an answer from before does not bring one back
  const touched = new Map(); // when this window last heard of a record by writing it
  const status = { ready: false, silent: false, signedOut: false, failed: null, sending: false };

  const show = () => {
    shown = null;
    changed();
  };
  const say = (what) => {
    if (Object.entries(what).some(([key, value]) => status[key] !== value)) {
      Object.assign(status, what);
      changed();
    }
  };
  /** What an answer, or the want of one, says about the way to Handroll. */
  const met = (error) => say({ silent: Boolean(error) && (error.status === 0 || error.status >= 500), signedOut: error ? (error.status === 401 && error.code !== 'another') || (status.signedOut && error.status === 0) : false });

  async function open() {
    const [records, kept, told, thrown, known] = await Promise.all([keep.all('records'), keep.all('ops'), keep.all('notes'), keep.all('bin'), keep.get('facts', 'facts')]);
    base = new Map(records.map((r) => [r.id, r]));
    ops = kept;
    notes = told;
    bin = thrown;
    facts = known ?? {};
    status.ready = true;
    show();
  }

  /** Another window wrote something: `ids` are the records it changed. */
  async function heard(ids = []) {
    const [kept, told, thrown, known, ...records] = await Promise.all([keep.all('ops'), keep.all('notes'), keep.all('bin'), keep.get('facts', 'facts'), ...ids.map((id) => keep.get('records', id))]);
    ops = kept;
    notes = told;
    bin = thrown;
    facts = known ?? facts;
    ids.forEach((id, i) => (records[i] ? base.set(id, records[i]) : base.delete(id)));
    show();
    if (ops.length) again(3000);
  }

  /** Made by somebody else than who is known to be here. */
  const notMine = ({ by }) => by !== undefined && person() !== undefined && by !== person();

  // ---- what is shown ----

  /** Every record as this phone has it, its own changes included. One not sent yet has `waits`. */
  function records() {
    if (shown) return shown;
    const out = new Map(base);
    for (const op of ops) {
      if (notMine(op)) continue; // somebody else's, to be seen once it is sent as theirs
      const { id } = op;
      const there = out.get(id);
      if (op.do === 'create' && !there) out.set(id, { id, kind: op.kind, data: op.data, created: op.at, updated: op.at, waits: true });
      if (op.do === 'patch' && there) out.set(id, { ...there, data: join(there.data, op).data, waits: true });
      if (op.do === 'remove') out.delete(id);
      if (op.do === 'restore') out.set(id, { ...op.record, waits: true });
    }
    return (shown = out);
  }
  const ofKind = (kind) => [...records().values()].filter((r) => r.kind === kind);

  // ---- what is done here ----

  let last = 0;
  /** The keys rise with each change, whatever the clock does. */
  const nextKey = () => {
    last = Math.max(last + 1, now() * 1000, ops.length ? Number(ops.at(-1).key.slice(0, 17)) + 1 : 0);
    return `${String(last).padStart(17, '0')} ${newId()}`;
  };

  /**
   * Does several things at once: `{do: 'create', kind, data}`, `{do: 'patch', id, patch}`, `{do: 'remove', id}` or
   * `{do: 'restore', of}` with a removal made before. `was` beside a patch is what the person saw, where that is older. `photos` are new pictures, `{id, blob, thumb}`, kept along with it.
   * Resolves, once this phone holds it, to what was done, which `undo` takes back; `back` says that this is one.
   */
  async function act(list, photos = [], back = false) {
    const at = now();
    const made = [];
    for (const { do: does, id, kind, data, patch, of, was: seen, undoes } of list) {
      const there = records().get(id);
      const op = { key: nextKey(), do: does, id: id ?? newId(), at, by: person(), ...(back && { back }), ...(undoes && { undoes }) };
      if (does === 'create') made.push({ ...op, kind, data: patched(data, {}) });
      if (does === 'restore') made.push({ ...op, id: of.id, kind: of.kind, record: of.record, after: of.key, event: of.event });
      if (does === 'remove' && there) made.push({ ...op, kind: there.kind, record: there });
      if (does === 'patch' && there) {
        const out = undoes ? refusedIn(undoes) : new Set();
        const fields = Object.entries(patch).filter(([field, value]) => !out.has(field) && !same(value, there.data[field]));
        if (!fields.length) continue;
        // What was typed or is taken back was made on what the page showed then, which may have changed under it since.
        const was = Object.fromEntries(fields.map(([field]) => [field, (seen && field in seen ? seen : there.data)[field] ?? null]));
        made.push({ ...op, kind: there.kind, patch: Object.fromEntries(fields.map(([field, value]) => [field, value ?? null])), was, record: there });
      }
    }
    for (const op of made) {
      const own = photos.filter((p) => (op.data ?? op.patch)?.photos?.includes(p.id));
      if (own.length) op.photos = own.map((p) => p.id);
    }
    if (!made.length) return made;
    const thrown = back ? [] : made.filter((op) => op.do === 'remove').map((op) => ({ key: op.key, id: op.id, kind: op.kind, record: op.record, at, by: op.by, group: made[0].key }));
    const old = bin.slice(0, Math.max(0, bin.length + thrown.length - KEPT));
    await keep.write([
      ...made.map((op) => ['ops', op.key, op]),
      ...thrown.map((b) => ['bin', b.key, b]),
      ...old.map((b) => ['bin', b.key, undefined]),
      ...photos.flatMap((p) => [
        ['photos', p.id, p.blob],
        ['thumbs', p.id, p.thumb],
      ]),
    ]);
    ops = [...ops, ...made.filter((op) => !ops.some((o) => o.key === op.key))].sort((a, b) => (a.key < b.key ? -1 : 1));
    bin = [...bin.filter((b) => !old.includes(b)), ...thrown];
    // Set again, a field is what they want now, and what a note kept of it is done with.
    shown = null;
    if (!back) await tidy(new Map(made.filter((op) => op.do === 'patch').map((op) => [op.id, op.patch])));
    did(made);
    show();
    tell();
    drain();
    return made;
  }

  const refused = new Map(); // by the key of a change, the fields of it that did not stand
  const refusedIn = (key) => new Set([...(refused.get(key) ?? []), ...notes.filter((n) => n.op === key).flatMap((n) => n.fields?.map((f) => f.field) ?? [])]);

  /**
   * Takes back only what was done here: a field somebody else has changed since is left, and a note says so. A field that
   * never stood has nothing to take back.
   */
  const undo = (made) =>
    act(
      made.toReversed().map((op) => {
        if (op.do === 'create') return { do: 'remove', id: op.id };
        if (op.do === 'remove') return { do: 'restore', of: op };
        if (op.do === 'restore') return { do: 'remove', id: op.id };
        return { do: 'patch', id: op.id, patch: op.was, was: op.patch, undoes: op.key };
      }),
      [],
      true,
    );

  /** What was deleted here together and was not brought back since, by the key the group has. */
  const inGroup = (group) => bin.filter((b) => b.group === group && !notMine(b) && !ops.some((op) => op.after === b.key));
  const putBack = (group) => act(inGroup(group).map((of) => ({ do: 'restore', of })), [], true);

  /**
   * How it went, once Handroll answered or it is plain that it will not soon: the notes on what did not stand. Null while
   * it is only on this phone.
   */
  async function outcome(made) {
    const keys = new Set(made.map((op) => op.key));
    const sent = () => !ops.some((op) => keys.has(op.key));
    for (let i = 0; i < 60 && !sent() && !status.silent && !status.signedOut && !ops.some((op) => op.stuck && keys.has(op.key)); i++) await new Promise((resolve) => setTimeout(resolve, 80));
    const lost = [...notes.filter((n) => keys.has(n.op)), ...ops.filter((op) => op.stuck && keys.has(op.key))];
    return sent() || lost.length ? lost : null;
  }

  /** Makes a record again that is gone, with photos of its own, since a photo belongs to one record. */
  async function revive(kind, data) {
    const photos = [];
    for (const id of data.photos ?? []) {
      const blob = (await keep.get('photos', id)) ?? (await net.photo(id).catch(() => null));
      if (blob) photos.push({ id: newId(), blob, thumb: await keep.get('thumbs', id) });
    }
    const sizes = Object.fromEntries(photos.map((p) => [p.id, p.blob.size]));
    return act([{ do: 'create', kind, data: { ...data, ...(data.photos && { photos: photos.map((p) => p.id), sizes }) } }], photos);
  }

  // ---- notes: what did not stand, told until the person has read it ----

  /** Whose change a note is about, and what the record was called when it was made. */
  const about = (op) => ({ op: op.key, back: op.back, whose: op.by, title: op.record.data.name });
  async function note(what) {
    const old = notes.find((n) => n.why === what.why && n.record === what.record && n.back === what.back && n.whose === what.whose && same(n.fields?.map((f) => f.field), what.fields?.map((f) => f.field)));
    const id = old?.id ?? nextKey();
    const made = { ...what, id };
    notes = [...notes.filter((n) => n.id !== id), made];
    await keep.write([['notes', id, made]]);
  }
  /**
   * Drops what a note no longer has to say: a field that is as they wanted it after all, one they have set `again` since,
   * by record, a deletion that came about, a record that is back.
   */
  async function tidy(again = new Map()) {
    const rows = [];
    for (const n of notes) {
      const there = records().get(n.record);
      const set = notMine({ by: n.whose }) ? undefined : again.get(n.record);
      let left = n;
      if (n.why === 'differs') {
        const fields = n.fields.filter((f) => !(set && f.field in set) && !(there && same(there.data[f.field], f.mine)));
        left = fields.length === n.fields.length ? n : fields.length ? { ...n, fields } : undefined;
      } else if ((n.why === 'kept' && !there) || (n.why === 'unrestored' && there)) left = undefined;
      if (left !== n) rows.push(['notes', n.id, left]);
    }
    if (!rows.length) return;
    const now = new Map(rows.map(([, id, left]) => [id, left]));
    notes = notes.map((n) => (now.has(n.id) ? now.get(n.id) : n)).filter(Boolean);
    await keep.write(rows);
  }
  async function dismiss(id) {
    notes = notes.filter((n) => n.id !== id);
    await keep.write([['notes', id, undefined]]);
    show();
    tell();
  }

  // ---- sending ----

  function hold(record) {
    touched.set(record.id, now());
    if (record.deleted) {
      base.delete(record.id);
      gone.set(record.id, record.version);
    } else if (!(base.get(record.id)?.version > record.version)) base.set(record.id, record);
  }
  const rowOf = (id) => ['records', id, base.get(id)];

  /** Crosses a change off, with the record as it now is. */
  async function finish(op, record, event) {
    if (record) hold(record);
    const of = bin.find((b) => b.key === (op.do === 'restore' ? op.after : op.key));
    // Kept while it is gone; not when the removal was refused, or taken back.
    const left = of && op.do === 'remove' && !base.has(op.id) ? { ...of, event: event ?? of.event } : undefined;
    if (of) bin = left ? bin.map((b) => (b === of ? left : b)) : bin.filter((b) => b !== of);
    ops = ops.filter((o) => o.key !== op.key);
    shown = null;
    await tidy();
    await keep.write([['ops', op.key, undefined], rowOf(op.id), ...(of ? [['bin', of.key, left]] : []), ...(op.photos ?? []).map((id) => ['photos', id, undefined])]);
    show();
    tell([op.id]);
  }
  const mark = (op, what) => {
    Object.assign(op, what);
    return keep.write([['ops', op.key, op]]);
  };

  /** What was made and deleted again before any of it was sent never needs to be. */
  async function forget() {
    const drop = new Set();
    const found = new Set(); // removals that never will be
    for (const op of ops) {
      if (op.tried) continue;
      const end = op.do === 'create' ? ops.findLast((o) => o.id === op.id && o.do === 'remove' && o.back) : op.do === 'remove' ? ops.find((o) => o.after === op.key) : null;
      if (end && op.do === 'remove') found.add(op.key);
      if (end) for (const o of ops) if (o.id === op.id && o.key >= op.key && o.key <= end.key) drop.add(o);
    }
    if (!drop.size) return;
    ops = ops.filter((op) => !drop.has(op));
    bin = bin.filter((b) => !found.has(b.key));
    await keep.write([...drop].flatMap((op) => [['ops', op.key, undefined], ['bin', op.key, undefined], ...(op.photos ?? []).map((id) => ['photos', id, undefined])]));
    show();
  }

  async function sendPhotos(op, worker) {
    for (const id of op.photos ?? []) {
      const blob = await keep.get('photos', id);
      if (blob) await net.upload(id, op.kind, blob, op.by, worker);
    }
  }

  /** Makes the record. False while the service worker holds it: it is asked again once that has sent what it held. */
  async function make(op) {
    if (base.has(op.id)) return finish(op);
    if (op.handed) {
      if ((await net.queued()) > 0) return false;
      const there = await net.get(op.id);
      if (there) return finish(op, there);
      await mark(op, { handed: false });
    }
    await sendPhotos(op, true);
    let answer;
    try {
      answer = await net.create(op);
    } catch (error) {
      if (error.current) return finish(op, error.current); // an earlier sending arrived after all
      throw error;
    }
    if (!answer.queued) return finish(op, answer.record);
    await mark(op, { handed: true });
    return false;
  }

  const without = (data, fields) => Object.fromEntries(Object.entries(data).filter(([field]) => !fields.includes(field)));
  async function change(op) {
    for (let tries = 0; ; tries++) {
      const there = base.get(op.id) ?? (await net.get(op.id));
      if (!there || there.deleted) {
        if (there) hold(there);
        if (op.do === 'patch') await note({ why: 'gone', ...about(op), kind: op.kind, record: op.id, data: join(op.record.data, op).data, by: there?.updated_by });
        return finish(op, null);
      }
      let send;
      if (op.do === 'remove') {
        // Somebody changed it after it was last seen here: deleting it would throw their work away unseen.
        if (!same(there.data, op.record.data)) {
          await note({ why: 'kept', ...about(op), kind: op.kind, record: op.id, data: there.data, by: there.updated_by });
          return finish(op, there);
        }
        send = () => net.remove(op.id, there.version, `${op.key} ${there.version}`, op.by);
      } else {
        const { data, lost } = join(there.data, op);
        const told = async () => {
          if (!lost.length) return;
          const fields = lost.map((f) => f.field);
          refused.set(op.key, fields);
          // An undo already asked for is of what stood.
          for (const o of ops) if (o.undoes === op.key) await mark(o, { patch: without(o.patch, fields), was: without(o.was, fields) });
          await note({ why: 'differs', ...about(op), kind: op.kind, record: op.id, data: there.data, fields: lost, by: there.updated_by });
        };
        if (same(data, there.data)) {
          await told();
          return finish(op, there);
        }
        await sendPhotos(op, false);
        send = async () => {
          const answer = await net.update(op.id, data, there.version, `${op.key} ${there.version}`, op.by);
          await told();
          return answer;
        };
      }
      try {
        const { record, event_id } = await send();
        return await finish(op, record, event_id);
      } catch (error) {
        if (tries > 5 || !(error.current || error.status === 404)) throw error;
        if (error.current) hold(error.current);
        else base.delete(op.id);
      }
    }
  }

  async function restore(op) {
    const event = op.event ?? bin.find((b) => b.key === op.after)?.event;
    try {
      if (event) return await finish(op, (await net.undo(event, op.by)).record);
    } catch (error) {
      if (pauses(error)) throw error;
    }
    const there = await net.get(op.id);
    if (there && !there.deleted) return finish(op, there);
    await note({ why: 'unrestored', ...about(op), kind: op.kind, record: op.id, data: op.record.data });
    return finish(op, null);
  }

  let sending = null;
  let more = false;
  let timer = 0;
  let waits = 0;
  function again(ms) {
    clearTimeout(timer);
    timer = later(drain, ms);
  }

  /** Sends what waits, in order. One that cannot go now holds back only what was done to the same record after it. */
  function drain() {
    more = true;
    sending ??= lock(async () => {
      while (more) {
        more = false;
        ops = await keep.all('ops');
        await forget();
        const held = new Set();
        let stopped = null;
        for (const op of ops) {
          // What somebody else did on this phone waits until they are back: sent now, it would go out as this person's.
          if (notMine(op)) {
            // The service worker may have sent what is new, as theirs.
            if (op.do === 'create' && base.has(op.id)) await finish(op);
            continue;
          }
          if (op.stuck) held.add(op.id);
          // With no way to Handroll, what is new still goes to the service worker, which keeps it to send by itself.
          if (held.has(op.id) || (stopped && op.do !== 'create')) continue;
          say({ sending: true });
          try {
            if (!op.tried) await mark(op, { tried: true });
            const does = { create: make, patch: change, remove: change, restore }[op.do];
            if ((await does(op)) === false) held.add(op.id);
            else {
              waits = 0;
              met(null);
            }
          } catch (error) {
            held.add(op.id);
            if (pauses(error)) {
              stopped = error;
              if (op.do === 'create' || ![0, 401].includes(error.status)) break;
            } else {
              await mark(op, { stuck: { code: error.code, message: error.message } });
              show();
            }
          }
        }
        const handed = ops.find((op) => op.handed && !notMine(op));
        // The service worker took them and says nothing of why they wait, so Handroll is asked.
        let there = null;
        if (handed && !stopped) {
          try {
            there = await net.get(handed.id);
            met(null);
          } catch (error) {
            stopped = error;
          }
        }
        if (stopped) {
          more = false;
          met(stopped);
          again(stopped.retry ? stopped.retry * 1000 : Math.min(60_000, 3000 * 2 ** waits++));
          return;
        }
        if (handed) {
          net.nudge();
          again(there ? 100 : 3000);
        }
      }
    }).finally(() => {
      sending = null;
      say({ sending: false });
      changed();
      if (more) drain(); // asked for while the lock was being given back
    });
    return sending;
  }

  /** Something Handroll refused: sent again, or thrown away with all that was done to the same new record after it. */
  async function settle(key, retry) {
    const op = ops.find((o) => o.key === key);
    if (!op) return;
    if (retry) await mark(op, { stuck: undefined });
    else {
      const drop = op.do === 'create' ? ops.filter((o) => o.id === op.id) : [op];
      ops = ops.filter((o) => !drop.includes(o));
      await keep.write(drop.flatMap((o) => [['ops', o.key, undefined], ...(o.photos ?? []).map((id) => ['photos', id, undefined])]));
    }
    show();
    tell();
    drain();
  }

  // ---- reading ----

  let reading = null;
  let next = null; // how to read once more after the reading under way, or null

  /**
   * Reads what changed since the last time, or with `whole` everything, which also shows what was deleted. The list is the
   * last changed first and moves while it is read page by page, so what moved to its front meanwhile is read after.
   */
  async function pages(whole) {
    const began = now();
    const found = new Map();
    const until = async (stop) => {
      let cursor;
      let first = null;
      let read = 0;
      do {
        const page = await net.list(cursor);
        read++;
        first ??= page.records[0]?.updated ?? 0;
        for (const r of page.records) if (!(found.get(r.id)?.version > r.version)) found.set(r.id, r);
        cursor = page.records.at(-1)?.updated < stop ? null : page.cursor;
      } while (cursor);
      return { first, long: read > 1 };
    };
    const { first, long } = await until(whole ? 0 : (facts.seenTo ?? 0));
    if (whole && long) await until(first);
    const rows = [];
    for (const r of found.values()) {
      if (gone.get(r.id) >= r.version || base.get(r.id)?.version >= r.version) continue;
      base.set(r.id, r);
      rows.push(rowOf(r.id));
    }
    if (whole)
      for (const id of base.keys())
        if (!found.has(id) && !(touched.get(id) >= began)) {
          base.delete(id);
          rows.push(rowOf(id));
        }
    shown = null;
    await tidy();
    facts = { ...facts, read: true, seenTo: Math.max(facts.seenTo ?? 0, first) };
    await keep.write([...rows, ['facts', 'facts', facts]]);
    if (rows.length) {
      show();
      tell(rows.map(([, id]) => id));
    }
  }
  function read(whole = true) {
    if (reading) next = Boolean(next || whole);
    reading ??= (async () => {
      let how = whole;
      while (how !== null) {
        next = null;
        try {
          await pages(how || !facts.read);
          say({ failed: null });
          met(null);
          drain();
        } catch (error) {
          say({ failed: error });
          met(error);
        }
        how = next;
      }
    })().finally(() => {
      reading = null;
      changed();
    });
    return reading;
  }

  /** Whether the record somebody has open is still there: a short reading does not show what was deleted. */
  async function check(id) {
    if (!base.has(id)) return;
    const there = await net.get(id).catch(() => undefined);
    if (there === undefined || (there && !there.deleted)) return;
    if (there) hold(there);
    else base.delete(id);
    await keep.write([rowOf(id)]);
    show();
    tell([id]);
  }

  /** Who is here is known now, or is another one: what was done before that is theirs, and what is shown is for them. */
  async function known() {
    const rows = [];
    for (const op of ops) {
      if (op.by !== undefined) continue;
      op.by = person();
      rows.push(['ops', op.key, op]);
    }
    await keep.write(rows);
    show();
    drain();
  }

  return {
    status,
    known,
    open,
    heard,
    read,
    check,
    drain,
    act,
    undo,
    revive,
    settle,
    dismiss,
    ofKind,
    get: (id) => records().get(id),
    /** All of them, as one map that is a new one whenever any changed. */
    all: records,
    notes: () => notes.filter((n) => !notMine({ by: n.whose })),
    /** Changes Handroll refused, each waiting for a word from the person. */
    stuck: () => ops.filter((op) => op.stuck && !notMine(op)),
    /** How many records have changes that are only on this phone and can go out now. */
    waiting: () => new Set(ops.filter((op) => !op.stuck && !notMine(op)).map((op) => op.id)).size,
    /** Whose changes wait here for them to sign in again: `{by, count}` for each. */
    others: () => [...new Set(ops.filter(notMine).map((op) => op.by))].map((by) => ({ by, count: new Set(ops.filter((op) => op.by === by).map((op) => op.id)).size })),
    outcome,
    putBack,
    /** What was deleted here and can be brought back, the last first: `{group, at, records}`. */
    deleted: () =>
      [...new Set(bin.map((b) => b.group))]
        .toReversed()
        .map((group) => ({ group, all: inGroup(group) }))
        .filter(({ all }) => all.length)
        .map(({ group, all }) => ({ group, at: all[0].at, records: all.map((b) => b.record) })),
    /** A record that is not among those shown, as it was when it was deleted, or null: `{record, group}`. */
    async trashed(id) {
      const own = bin.find((b) => b.id === id && !notMine(b));
      if (own) return { record: own.record, group: own.group };
      const there = await net.get(id).catch(() => null);
      return there?.deleted ? { record: there } : null;
    },
    /** Everything was read at least once, so that nothing shown means nothing there. */
    wasRead: () => Boolean(facts.read),
    signedOut: () => say({ signedOut: true }),
  };
}

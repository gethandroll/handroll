// What the app holds, kept on the device so that it opens at once and with no signal, and sent when there is one.
//
// Cards, decks and notes are records, written through Handroll, which queues them with no connection. Answers are kept
// apart, because none may be lost or counted twice: a tap is written down here before anything is sent, in a sheet of
// up to 100 answers that is one `review` record. Only the window that began a sheet writes it, so nobody else's change
// can clash with it, and sending it again changes nothing. A sheet is done with once the server has shown it back whole.

import { dayFrom, isoOf } from './schedule.js';
import { filesIn } from './text.js';

const SHEET = 100;
const KINDS = ['deck', 'card', 'pack', 'extra', 'note', 'review', 'progress', 'pace'];
/** How long a full reading counts as fresh. Between full ones only what changed is read, which cannot show a deletion. */
const FULL_EVERY = 6 * 3_600_000;

const flat = (v) =>
  JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

/**
 * What two devices made of the same data, joined: each field as whoever changed it left it. Where both changed one, the
 * other device's stands and `clashes` is told of it, for the person to choose: `{field, mine}`, with `card` in a pack, or
 * `{card, lost}` for a card changed here and deleted there. The cards of a pack are joined one by one, by their keys.
 */
export function join(base, mine, theirs, clashes = []) {
  const out = {};
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const [was, here, there] = [base[key], mine[key], theirs[key]].map(flat);
    if (key === 'cards') out.cards = joinCards(base.cards ?? [], mine.cards ?? [], theirs.cards ?? [], clashes);
    else if (here === was || here === there) out[key] = theirs[key];
    else if (there === was) out[key] = mine[key];
    else {
      out[key] = theirs[key];
      if (key !== 'files') clashes.push({ field: key, mine: mine[key] });
    }
    if (out[key] === undefined) delete out[key];
  }
  return named(out);
}
function joinCards(base, mine, theirs, clashes) {
  const [was, now, there] = [base, mine, theirs].map((cards) => new Map(cards.map((c) => [c.key, c])));
  const out = [];
  for (const card of theirs) {
    const [before, here] = [was.get(card.key), now.get(card.key)];
    if (here) {
      const own = [];
      out.push(join(before ?? {}, here, card, own));
      clashes.push(...own.map((c) => ({ ...c, card: card.key })));
    } else if (!before) out.push(card);
    else if (flat(before) !== flat(card)) {
      // Deleted here and changed there: it stays, and the person is asked.
      out.push(card);
      clashes.push({ card: card.key, field: 'deleted', mine: true });
    }
  }
  for (const card of mine) {
    if (there.has(card.key)) continue;
    if (!was.has(card.key)) out.push(card);
    else if (flat(was.get(card.key)) !== flat(card)) clashes.push({ card: card.key, lost: card });
  }
  return out;
}
/** A card's record names the files its text does. */
const named = (data) => (data.files && data.front !== undefined ? { ...data, files: [...new Set(filesIn(data.front, data.back).map((f) => f.id))] } : data);
const tidy = (data) => {
  for (const key of Object.keys(data)) if (data[key] === undefined || data[key] === null || data[key] === '') delete data[key];
  return data;
};

/** The device's own database: `all()` its records, and small things by name, `some` of which begin alike. Without one, nothing is kept and all else works. */
export async function openShelf(name = 'swot') {
  const asked = (request) =>
    new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  let db;
  try {
    const opening = indexedDB.open(name, 1);
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore('records', { keyPath: 'id' });
      opening.result.createObjectStore('things');
    };
    db = await asked(opening);
  } catch {
    return { all: async () => [], thing: async () => undefined, some: async () => null, keep: async () => {}, put: async () => {}, drop: async () => {} };
  }
  const on = (store, mode, use) => asked(use(db.transaction(store, mode).objectStore(store)));
  const quietly = (work) => work.catch(() => {}); // a full disk: it is all on the server, or in the queue
  return {
    all: () => on('records', 'readonly', (s) => s.getAll()),
    thing: (key) => on('things', 'readonly', (s) => s.get(key)),
    some: (start) => on('things', 'readonly', (s) => s.getAll(IDBKeyRange.bound(start, `${start}\uffff`))),
    keep: (key, value) => quietly(on('things', 'readwrite', (s) => (value === undefined ? s.delete(key) : s.put(value, key)))),
    put: (records) =>
      new Promise((resolve) => {
        const work = db.transaction('records', 'readwrite');
        for (const record of records) work.objectStore('records').put(record);
        work.oncomplete = work.onerror = work.onabort = resolve;
      }),
    drop: (ids) =>
      new Promise((resolve) => {
        const work = db.transaction('records', 'readwrite');
        for (const id of ids) work.objectStore('records').delete(id);
        work.oncomplete = work.onerror = work.onabort = resolve;
      }),
  };
}

/**
 * Saves a record under an id chosen here. `records.create` picks one of its own at each call, so a sheet sent twice, over
 * a connection that broke before the answer came, would be there twice.
 */
export async function createAs(id, kind, data) {
  let res;
  try {
    res = await fetch('/api/records', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': id }, body: JSON.stringify({ kind, data, id }) });
  } catch {
    throw Object.assign(new Error('There is no connection.'), { status: 0, code: 'offline' });
  }
  const answer = await res.json().catch(() => null);
  if (res.status === 202) return { record: { id, kind, data, version: 1, created: answer.at, updated: answer.at, deleted: null, pending: true }, queued: true };
  if (!res.ok) throw Object.assign(new Error(), { message: `HTTP ${res.status}` }, answer?.error, { status: res.status });
  return answer;
}

/** Whether the server itself answers: with no connection Handroll answers a reading from its last one and does not say so. */
export const reachable = () =>
  fetch('/api/me', { cache: 'no-store', signal: AbortSignal.timeout(8000) }).then(
    (res) => res.ok,
    () => false,
  );

export async function openStore(handroll, { changed, trouble, sent = () => {}, shelf, storage = null, locks = null, create = createAs, live = reachable, now = Date.now, later = setTimeout }) {
  const { me: whoIsHere } = handroll;
  const records = new Map();
  const gone = new Map(); // what was deleted here, by the version it had: a reading asked for before cannot bring it back
  let left = []; // changes the person has to decide about, as `unsaved()` gives them
  let edition = 0; // counts what changed in the records
  let me = null;
  let fullAt = 0;
  let known = false; // read at least once, now or on an earlier day

  for (const record of await shelf.all().catch(() => [])) records.set(record.id, record);
  const kept = await shelf.thing('state').catch(() => null);
  if (kept) [me, fullAt, known] = [kept.me, kept.fullAt, true];
  /**
   * Asks who is here, which another sign-in can have changed. False when nobody can say: signed out, which Handroll then
   * tells the page, or offline before it was ever asked. Answers given meanwhile are taken to be the last person's.
   */
  async function identify() {
    let id;
    try {
      id = (await whoIsHere()).me?.id ?? null;
    } catch {
      return false;
    }
    const other = id !== me;
    me = id;
    for (const sheet of guessed) sheet.by = me;
    if (guessed.size) saveBook();
    guessed.clear();
    sure = true;
    if (other) {
      edition++;
      changed();
    }
    return true;
  }
  let sure = false; // it is known who opened this page
  const guessed = new Set(); // sheets begun on this page before that
  const saveState = () => shelf.keep('state', { me, fullAt });

  // ---- the sheets of answers ----

  // Each window writes in a book of its own. A closed one's book is taken up by the next window, with what it had not sent.
  let book = 0;
  if (locks)
    for (; book < 20; book++) {
      const mine = await new Promise((resolve) => {
        locks.request(`swot.book.${book}`, { ifAvailable: true }, (lock) => (resolve(!!lock), lock && new Promise(() => {}))).catch(() => resolve(true));
      });
      if (mine) break;
    }
  const BOOK = `swot.book.${book}`;
  let sheets = [];
  try {
    sheets = JSON.parse(storage?.getItem(BOOK) ?? '[]');
  } catch {}
  const saveBook = () => {
    try {
      storage?.setItem(BOOK, JSON.stringify(sheets));
    } catch {} // full or refused: it is still sent, only not safe from a crash
  };
  /** Takes over what windows that closed or crashed had not sent. A window still open holds the lock of its book. */
  async function adopt() {
    if (!locks || !storage) return;
    for (let i = 0; i < 20; i++) {
      const key = `swot.book.${i}`;
      if (i === book || !storage.getItem(key)) continue;
      await locks
        .request(key, { ifAvailable: true }, (lock) => {
          if (!lock) return;
          sheets = [...JSON.parse(storage.getItem(key) ?? '[]'), ...sheets];
          saveBook();
          storage.removeItem(key);
        })
        .catch(() => {});
    }
    if (mine().some((s) => s.dirty)) sendSoon(0);
  }
  /** The sheets of the person here. Another's wait until they are back: they are never sent, shown or counted as this one's. */
  const mine = () => sheets.filter((s) => s.by === me);
  const write = (sheet) => ({ day: isoOf(sheet.day), answers: sheet.answers });

  let waits = false; // the last sending went to Handroll's queue: there is no connection
  let timer = 0;
  let sending = null;
  /** Sends what is new, a little after the last tap, so that a quick run of cards is one write. */
  function sendSoon(wait) {
    clearTimeout(timer);
    timer = later(() => send(), wait);
  }
  /**
   * With no connection each sending is one more change in Handroll's queue, which takes 120 a minute: a long round would
   * overfill it. So then they go together, at a pause, when the app is left, or when the connection is back.
   */
  const pause = () => (waits ? 30_000 : 1500);
  function send() {
    clearTimeout(timer);
    sending ??= (async () => {
      if (!mine().some((s) => s.dirty) && sure) return;
      if (!(await identify())) return;
      for (const sheet of mine()) {
        for (let tries = 0; sheet.dirty && tries < 5; tries++) {
          const data = write(sheet);
          const asSent = flat(data);
          try {
            // A sheet whose answers were all taken back before it was ever sent is nothing to send.
            if (!sheet.version && !data.answers.length) sheet.dirty = false;
            else {
              const { record, queued } = sheet.version ? await handroll.records.update(sheet.id, data, sheet.version) : await create(sheet.id, 'review', data);
              sheet.version = record.version;
              waits = !!queued;
              // An earlier sending arrived after all, with fewer answers than there are now.
              sheet.dirty = flat(write(sheet)) !== asSent || (record.data !== undefined && flat(record.data) !== asSent);
            }
          } catch (error) {
            if (error.current && !error.current.deleted) sheet.version = error.current.version;
            else if (error.status === 404 || error.current?.deleted) {
              // The person undid the sheet in Handroll: those answers are to be gone.
              sheets = sheets.filter((s) => s !== sheet);
              sheet.dirty = false;
              changed();
            } else if (error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status)) {
              trouble(error);
              break;
            } else {
              sendSoon(20_000);
              return;
            }
          }
          saveBook();
        }
      }
    })().finally(() => {
      sending = null;
      if (mine().some((s) => s.dirty)) sendSoon(20_000);
      sent();
    });
    return sending;
  }

  /** Compares the sheets with what the server showed, and lets go of old ones it has whole. `all`: it showed every one. */
  function checkSheets(list, all) {
    const there = new Map(list.map((r) => [r.id, r]));
    const today = mine().at(-1)?.day;
    sheets = sheets.filter((sheet) => {
      if (sheet.by !== me) return true;
      const record = there.get(sheet.id);
      if (!record && all && sheet.version) {
        // Handed over once and not there: whatever held it lost it.
        sheet.version = 0;
        sheet.dirty = true;
      }
      if (!record || record.pending || sheet.dirty) return true;
      sheet.version = record.version;
      sheet.dirty = flat(record.data) !== flat(write(sheet));
      return sheet.dirty || sheet.day === today;
    });
    saveBook();
    if (mine().some((s) => s.dirty)) sendSoon(0);
  }

  // ---- reading ----

  let reading = null;
  let again = null; // asked for during a reading: whether of everything
  /** Reads what changed, or everything when that was not done for some time. */
  function load(everything = false) {
    if (reading) {
      again ||= everything;
      return reading;
    }
    reading = (async () => {
      await adopt();
      if (!(await live())) {
        await identify(); // offline it answers from the last time, and signed out it tells the page so
        if (!known) changed(Object.assign(new Error('offline'), { code: 'offline' }));
        return;
      }
      const all = everything || now() - fullAt > FULL_EVERY || !known;
      try {
        if (!(await identify())) throw Object.assign(new Error('offline'), { code: 'offline' });
        const found = [];
        for (const kind of KINDS) {
          let cursor;
          do {
            const page = await handroll.records.list({ kind, limit: 200, cursor });
            found.push(...page.records);
            cursor = page.cursor;
            // Newest first: once a page holds something this device has as it is, the rest of the kind is as it was.
            const last = page.records.at(-1);
            if (!all && last && records.get(last.id)?.version === last.version && !last.pending) break;
          } while (cursor);
        }
        // A connection lost on the way: some of it may be an old answer.
        const whole = all && (await live());
        take(found, whole);
        if (whole) fullAt = now();
        known = true;
        saveState();
        checkSheets(
          found.filter((r) => r.kind === 'review'),
          whole && !(await handroll.queue.count()),
        );
        await settle();
        changed();
      } catch (error) {
        changed(error);
      }
    })().finally(() => {
      reading = null;
      if (again !== null) {
        const all = again;
        again = null;
        load(all);
      }
    });
    return reading;
  }

  /** One still in the queue does not say whose it is: the person's here, since the queue shows nobody another's. */
  function stamp(record) {
    if (record.created_by === undefined && record.pending && me !== null) record.created_by = me;
  }

  function take(found, whole) {
    const fresh = [];
    for (const record of found) {
      const held = records.get(record.id);
      if (gone.get(record.id) >= record.version || (held?.version > record.version && !held.pending)) continue;
      if (held?.version !== record.version || !!held.pending !== !!record.pending) edition++;
      stamp(record);
      records.set(record.id, record);
      fresh.push(record);
    }
    shelf.put(fresh);
    if (!whole) return;
    const there = new Set(found.map((r) => r.id));
    const lost = [...records.values()].filter((r) => !there.has(r.id) && !r.pending && !(r.savedAt > now() - 60_000)).map((r) => r.id);
    edition += lost.length;
    for (const id of lost) records.delete(id);
    shelf.drop(lost);
  }

  /** What a write of this device's own answered, shown at once. */
  function own(record) {
    const merged = { ...records.get(record.id), ...record, pending: record.pending, savedAt: now() };
    stamp(merged);
    edition++;
    records.set(merged.id, merged);
    gone.delete(merged.id);
    shelf.put([merged]);
    changed();
    return merged;
  }

  // ---- changes that waited for a connection ----

  // Each is noted on the device under who made it and its record, where every window finds it: what it was made from
  // (`base`), what it made of that (`mine`), and `refused` once Handroll said that it was not saved. Then the note, and
  // not the queue, says what the person wanted, and it is made again on what the server has by now.

  const noteOf = (id) => `wait/${me ?? ''}/${id}`;
  const waiting = async (id) => {
    const note = await shelf.thing(noteOf(id)).catch(() => null);
    return note?.done ? null : note;
  };
  /** Notes a change that went to the queue, over an earlier one of the record that still waits. */
  const note = (id, held, change) => shelf.keep(noteOf(id), { ...change, ...(held && { what: change.what === 'delete' ? 'delete' : held.what, base: held.base, refused: held.refused }), id, at: now() });

  const same = (a, b) => flat(a) === flat(b);
  /** Takes a record off this device. */
  function forget(id) {
    edition++;
    records.delete(id);
    shelf.drop([id]);
  }
  /** Keeps something the person has to decide about, until they do. */
  async function leave(item) {
    const kept = { ...item, by: me, key: crypto.randomUUID(), at: now() };
    left.push(kept);
    await shelf.keep(`left/${kept.key}`, kept);
  }
  const final = (error) => error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status);
  const fetched = async (id) => {
    try {
      const record = await handroll.records.get(id);
      return record && !record.deleted ? record : null;
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  };

  /** Saves `mine`, made from `base`, on what the server has of a record: joined with it, and what clashes is left to the person. */
  async function saveOver(there, base, mine) {
    for (let tries = 0; ; tries++) {
      const clashes = [];
      const data = tidy(join(base, mine, there.data, clashes));
      try {
        const answer = same(data, there.data) ? { record: there } : await handroll.records.update(there.id, data, there.version);
        if (answer.queued) await note(there.id, null, { what: 'edit', kind: there.kind, base: there.data, mine: data });
        // What the app itself works out is worked out again: nobody is asked about that.
        if (there.kind !== 'progress') for (const clash of clashes) await leave({ ...clash, what: clash.lost ? 'gone' : 'clash', kind: there.kind, id: there.id, deck: there.data.deck });
        return own({ ...there, ...answer.record, data });
      } catch (error) {
        if (error.code !== 'stale' || !error.current || error.current.deleted || tries > 2) throw error;
        there = error.current;
      }
    }
  }

  /** Makes a refused change again, or leaves it to the person where that cannot be. Doing it twice changes nothing. */
  async function mend({ id, what, kind, base, mine: wanted }) {
    let there = await fetched(id);
    const lost = (more) => leave({ id, kind, mine: wanted, base, ...more });
    try {
      if (what === 'delete') {
        if (there && (same(there.data, base) || same(there.data, wanted))) {
          await handroll.records.remove(id, there.version);
          there = null;
        } else if (there) {
          own(there);
          await lost({ what: 'delete' });
        }
        if (!there) forget(id);
      } else if (there) {
        // Waiting once more, it has a note of its own again.
        if ((await saveOver(there, base, wanted)).pending) return;
      } else if (what === 'create') {
        const { record, queued } = await create(id, kind, wanted);
        if (queued) await note(id, null, { what, kind, base, mine: wanted });
        own({ ...record, kind, data: wanted });
        if (queued) return;
      } else {
        forget(id);
        if (kind !== 'progress') await lost({ what: 'gone' });
      }
    } catch (error) {
      if (!final(error) || error.code === 'stale') throw error; // changed again just now: at the next reading
      if (!there) forget(id);
      else own(there);
      await lost({ what: there ? 'edit' : 'create', why: error.message });
    }
    await shelf.keep(noteOf(id), { id, done: now() });
  }

  /** Sees to every refused change of the person here, once the queue is empty. One window at a time does it. */
  async function settle() {
    const run = async () => {
      if (await handroll.queue.count()) return;
      for (const kept of (await shelf.some(`wait/${me ?? ''}/`)) ?? []) {
        const { id, done, refused, at } = kept;
        const record = records.get(id);
        if (done) {
          // Another window saw to it: this one still shows what it had.
          if (record?.pending) {
            const there = await fetched(id);
            if (there) own(there);
            else forget(id);
          }
          if (done < now() - 30 * 24 * 3_600_000) await shelf.keep(noteOf(id), undefined);
          // A card shown as waiting, with nothing in the queue for longer than the queue keeps it, was never sent.
        } else if (refused || (record?.pending && at < now() - 8 * 24 * 3_600_000)) await mend(kept);
        else if (record && !record.pending && same(record.data, kept.mine)) await shelf.keep(noteOf(id), undefined);
      }
    };
    try {
      await (locks ? locks.request('swot.mend', {}, run) : run());
    } catch {} // no connection after all: at the next reading
    left = (await shelf.some('left/').catch(() => null)) ?? left; // another window may have added or decided some
  }

  const placeOf = ({ id, card }) => {
    const data = records.get(id)?.data;
    return card ? data?.cards?.find((c) => c.key === card) : data;
  };

  await adopt();
  left = (await shelf.some('left/').catch(() => null)) ?? [];
  const store = {
    list: (kind) => [...records.values()].filter((r) => r.kind === kind),
    get: (id) => records.get(id),
    /** Something to show: read now or on an earlier day. */
    ready: () => known,
    /** A number that is another once any record is. */
    changes: () => edition,
    /** Who uses this device: null is the owner. */
    me: () => me,
    load,
    send,
    unsent: () => mine().filter((s) => s.dirty).reduce((n, s) => n + s.answers.length, 0),

    /** Every answer the person using this device gave, once each, by card. People who share the app each have their own dates. */
    answers() {
      const byCard = new Map();
      const own = new Set(sheets.map((s) => s.id));
      const add = (day, answers) => {
        if (!Number.isFinite(day)) return; // one sheet that makes no sense does not stop the rest
        for (const a of answers) {
          const list = byCard.get(a.card);
          const answer = { ...a, day };
          if (!list) byCard.set(a.card, [answer]);
          else if (!list.some((b) => b.at === a.at && b.n === a.n)) list.push(answer);
        }
      };
      for (const r of records.values()) if (r.kind === 'review' && !own.has(r.id) && (r.created_by ?? null) === me) add(dayFrom(r.data.day), r.data.answers);
      for (const sheet of mine()) add(sheet.day, sheet.answers);
      return byCard;
    },
    answer(day, answer) {
      let sheet = mine().at(-1);
      if (!sheet || sheet.day !== day || sheet.answers.length >= SHEET || (!sure && !guessed.has(sheet))) {
        sheet = { id: crypto.randomUUID(), by: me, day, answers: [], version: 0 };
        sheets.push(sheet);
        if (!sure) guessed.add(sheet);
      }
      sheet.answers.push(answer);
      sheet.dirty = true;
      saveBook();
      sendSoon(pause());
    },
    /** Takes back the last answer given in this window today, and says which it was. */
    takeBack(day) {
      const sheet = mine().findLast((s) => s.day === day && s.answers.length);
      if (!sheet) return null;
      const answer = sheet.answers.pop();
      sheet.dirty = true;
      saveBook();
      sendSoon(pause());
      return answer;
    },
    canTakeBack: (day) => mine().some((s) => s.day === day && s.answers.length),

    async create(kind, data) {
      const { record, queued } = await handroll.records.create(kind, data);
      if (queued) await note(record.id, null, { what: 'create', kind, base: data, mine: data, version: record.version });
      return own(record);
    },
    /** Changes a record: `change` gets its data and gives it back changed. It is joined with what another device saved meanwhile. */
    async edit(id, change) {
      const held = await waiting(id);
      const here = records.get(id);
      // Another window of this device changed it with no connection: this one goes on from there.
      if (held && !here.pending && held.version > here.version) own({ ...here, data: held.mine, version: held.version, pending: true });
      const { data, version, pending, kind } = records.get(id);
      const next = tidy(change(structuredClone(data)));
      try {
        const { record, queued } = await handroll.records.update(id, next, version);
        if (queued) await note(id, pending ? held : null, { what: 'edit', kind, base: data, mine: next, version: record.version });
        return own({ ...record, data: next });
      } catch (error) {
        if (error.code !== 'stale' || !error.current || error.current.deleted) throw error;
        return saveOver(error.current, data, next);
      }
    },
    /** Deletes a record. Gives a function that brings it back, or null while the deletion waits for a connection. */
    async remove(id) {
      const held = await waiting(id);
      const { version, data, pending, kind } = records.get(id);
      let answer;
      try {
        answer = await handroll.records.remove(id, version);
      } catch (error) {
        if (error.code === 'stale' && error.current && !error.current.deleted) own(error.current); // the person sees what it is now
        throw error;
      }
      const { event_id: event, queued } = answer;
      if (queued) await note(id, pending ? held : null, { what: 'delete', kind, base: data, mine: data });
      gone.set(id, version + 1);
      forget(id);
      changed();
      if (queued) return null;
      return async () => {
        const { record } = await handroll.undo(event);
        gone.delete(id);
        own(record ?? (await handroll.records.get(id)));
      };
    },

    /**
     * What the person has to decide about. `what` is `clash`, a field changed here (`mine`) and on another device;
     * `delete`, something deleted here and changed there; `gone`, something changed here and deleted there; and `create`
     * or `edit`, which Handroll refused, saying `why`.
     */
    unsaved: () =>
      left.filter((l) => {
        if (l.by !== me) return false;
        if (l.what !== 'clash' && l.what !== 'delete') return true;
        const at = placeOf(l); // decided elsewhere, or no longer there
        return at && (l.field === 'deleted' || l.what === 'delete' || !same(at[l.field], l.mine));
      }),
    /** What stands now where a clash is: the record's data, or its card's. */
    standing: (item) => placeOf(item),
    /** Decides: `mine` makes this device's change after all, and otherwise things stay as they are. */
    async decide(item, mine) {
      if (mine) {
        const { id, card, field, kind, what } = item;
        if (what === 'clash')
          await store.edit(id, (data) => {
            if (!card) return named({ ...data, [field]: item.mine });
            if (field === 'deleted') return { ...data, cards: data.cards.filter((c) => c.key !== card) };
            return { ...data, cards: data.cards.map((c) => (c.key === card ? { ...c, [field]: item.mine } : c)) };
          });
        else if (what === 'delete') await store.remove(id);
        else if (what === 'edit') await store.edit(id, (data) => join(item.base, item.mine, data));
        else if (item.lost) {
          const { key, start, ...rest } = item.lost;
          await store.create('card', { state: 'live', deck: item.deck, ...rest });
        } else await store.create(kind, item.mine);
      }
      left = left.filter((l) => l.key !== item.key);
      await shelf.keep(`left/${item.key}`, undefined);
      changed();
    },

    /** Handroll refused a write that had waited in its queue. True when it was a sheet of answers, which is seen to here. */
    async refused(error) {
      const { method, path, body } = error.request ?? {};
      const id = method === 'POST' ? body?.id : path?.split('?')[0].split('/')[3];
      const sheet = sheets.find((s) => s.id === id);
      if (!sheet) {
        // Whose it was is not said when that is not sure: then there is no note of it either.
        const kept = id && (await shelf.thing(noteOf(id)).catch(() => null));
        if (kept && !kept.done) await shelf.keep(noteOf(id), { ...kept, refused: true });
        gone.delete(id);
        await load(true);
        return !!kept;
      }
      try {
        const record = await handroll.records.get(id);
        sheet.version = record.version;
        if (record.deleted) sheets = sheets.filter((s) => s !== sheet);
      } catch (failure) {
        if (failure.status !== 404) return true;
        sheet.version = 0;
      }
      sheet.dirty = true;
      saveBook();
      await send();
      return true;
    },
  };
  return store;
}

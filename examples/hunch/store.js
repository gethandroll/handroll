// The games on this device and in Handroll. A guess is written down here before anything is sent, so an app closed the
// moment after loses nothing. What is sent is always the whole game of a day, never a change to it, so sending it again
// does no harm.
//
// There is one record for a day however many phones play it: its id is worked out from the day, so a second phone that
// makes the same day's record is told that it exists, and the two games are joined (`joined` in rules.js).
import { joined, over, read, written } from './rules.js';

const same = (a, b) => JSON.stringify(a && written(a)) === JSON.stringify(b && written(b));

/** An id for the record of a day: the same on every phone of one person. `turn` gives others, for when one cannot be used. */
export async function idOf(host, person, day, turn = 0) {
  const text = new TextEncoder().encode(['hunch', host, person ?? '', day, turn].join('|'));
  const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', text))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Of several records for one day, as an agent may have made: a finished game, then the first made. The rest are left alone. */
export function oneADay(records, person = null) {
  const byDay = new Map();
  const rank = (r) => [over(r.game) ? 0 : 1, r.created ?? 0, r.id];
  for (const record of records) {
    if (!record.pending && (record.created_by ?? null) !== (person ?? null)) continue; // somebody else's in a shared app
    const game = read(record.data);
    if (!game) continue;
    const one = { ...record, game };
    const other = byDay.get(game.day);
    if (!other || String(rank(one)) === String(rank(other)) || [rank(one), rank(other)].sort((a, b) => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : 1))[0][2] === one.id) byDay.set(game.day, one);
  }
  return byDay;
}

/**
 * `create(id, data)` saves a new record under a given id. `live()` says whether the server itself answers now, `personNow()`
 * who is here in an app that is shared: an id, or null for the owner. `changed()`
 * is called when there is something else to show, `trouble(error)` when a save was refused, and `trouble(null)` before what was refused is tried again.
 */
export function createStore(handroll, { create, live, personNow, changed, trouble, host = '', storage = null, locks = null, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const PERSON = 'hunch.person';
  const get = (key) => {
    try {
      return JSON.parse(storage?.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  };
  let keeps = !!storage;
  const set = (key, value) => {
    try {
      storage?.setItem(key, JSON.stringify(value));
    } catch {
      keeps = false; // full or refused: the games are still sent, only not safe from a crash
    }
  };
  let person = get(PERSON);
  const KEY = () => `hunch.games.${person ?? 'owner'}`;

  /** By day: `{ game, dirty, id, version, sent }`. `dirty` until Handroll has it, `sent` what its queue holds, `whole` when it is
   *  saved as it is here, not joined with what Handroll has. */
  let book = new Map();
  let signedOut = false;
  let again = false;
  let busy = null;
  let retry = false;
  let refused = false;

  /** Another window may have written since: what is there is taken in before anything is changed. */
  function reload() {
    if (!keeps) return;
    const kept = get(KEY());
    if (!kept || typeof kept !== 'object') return;
    const next = new Map();
    for (const [day, entry] of Object.entries(kept)) {
      const game = read(entry?.game);
      if (game?.day === day) next.set(day, { ...entry, game });
    }
    book = next;
  }
  const save = () => set(KEY(), Object.fromEntries(book));
  reload();

  function change(day, entry) {
    reload();
    if (entry) book.set(day, entry);
    else book.delete(day);
    save();
  }

  /** Not a refusal: the game stays here and is sent again. */
  const later = (error) => !(error.status >= 400 && error.status < 500) || [401, 408, 429].includes(error.status);

  /** Sends the game of one day. `record` is the day's record as the server is known to have it, if it is. */
  async function send(day, record) {
    for (let tries = 0, turn = 0; tries < 6; tries++) {
      const entry = book.get(day);
      if (!entry?.dirty) return;
      const game = entry.whole ? entry.game : joined(record?.game ?? null, entry.game);
      if (record && !record.pending && same(record.game, game)) return change(day, { game, id: record.id, version: record.version });
      const id = record?.id ?? (await idOf(host, person, day, turn));
      try {
        const answer = record ? await handroll.records.update(id, written(game), record.version) : await create(id, written(game));
        const now = book.get(day);
        // A guess made while this was on its way stays to be sent.
        const more = now && now.game.guesses.length > entry.game.guesses.length;
        const kept = more ? joined(game, now.game) : game;
        const dirty = more || !!answer.queued;
        change(day, { game: kept, id, version: answer.record.version, ...(dirty && { dirty }), ...(answer.queued && { sent: JSON.stringify(written(game)) }) });
        if (!more) return;
        record = { id, version: answer.record.version, game, pending: answer.queued };
      } catch (error) {
        const current = error.current;
        if (error.code === 'stale' || error.code === 'conflict' || (record && error.status === 404)) {
          const theirs = current && !current.deleted ? read(current.data) : null;
          if (theirs?.day === day) record = { ...current, game: theirs };
          else {
            // In the trash, or not this day's: the day gets a record of its own.
            record = null;
            turn++;
          }
          continue;
        }
        throw error;
      }
    }
  }

  async function all(kind) {
    const found = [];
    let cursor;
    do {
      const page = await handroll.records.list({ kind, limit: 200, cursor });
      found.push(...page.records);
      cursor = page.cursor;
    } while (cursor);
    return found;
  }

  async function run() {
    let records = null;
    let fresh = false;
    try {
      const who = await personNow();
      if (who !== person) {
        person = who;
        set(PERSON, who);
        book = new Map();
        reload();
      }
    } catch {}
    try {
      // Asked first: a list read after the server answered is the server's, unless it stopped answering in between.
      fresh = await live();
      records = oneADay(await all('game'), person);
      fresh &&= await live();
      if (fresh) signedOut = false;
    } catch (error) {
      if (error.status === 401) signedOut = true;
    }
    reload();
    for (const [day, record] of records ?? []) {
      const entry = book.get(day);
      if (entry && (entry.dirty || (entry.id === record.id && entry.version > record.version))) continue;
      if (record.pending) continue;
      book.set(day, { game: record.game, id: record.id, version: record.version });
    }
    // Gone from Handroll, as by an undo there: gone here too. Only the server itself can say so.
    if (records && fresh) for (const [day, entry] of book) if (!entry.dirty && !records.has(day)) book.delete(day);
    save();
    changed();
    const queue = await handroll.queue.count();
    if (refused) trouble(null);
    refused = false;
    for (const day of [...book.keys()].sort()) {
      const entry = book.get(day);
      if (!entry?.dirty) continue;
      const record = records?.get(day);
      if (queue && entry.sent === JSON.stringify(written(entry.game))) continue; // Handroll's own queue has it already
      const known = record && !(entry.id === record.id && entry.version > record.version) ? record : entry.id && entry.version && !fresh ? { id: entry.id, version: entry.version, pending: true, game: entry.game } : record;
      try {
        await send(day, known);
      } catch (error) {
        if (error.status === 401) signedOut = true;
        else if (!later(error)) {
          refused = true;
          trouble(error);
          continue;
        }
        retry = true;
        break;
      }
    }
    changed();
  }

  /** Reads what Handroll has and sends what it lacks. One at a time in all windows; asked again meanwhile, it runs once more. */
  function sync() {
    if (busy) {
      again = true;
      return busy;
    }
    busy = (async () => {
      do {
        again = false;
        if (locks) await locks.request('hunch.sync', run);
        else await run();
      } while (again);
    })().finally(() => {
      busy = null;
      if (!retry) return;
      retry = false;
      wait(20_000).then(sync);
    });
    return busy;
  }

  return {
    sync,
    all,
    games: () => [...book.values()].map(({ game }) => game),
    game: (day) => book.get(day)?.game ?? null,
    /** Another window wrote. */
    reload() {
      reload();
      changed();
    },
    /** Writes a game down here at once, joined with what another window may have, and sends it. */
    keep(game) {
      reload();
      const entry = book.get(game.day);
      const next = joined(entry?.game ?? null, game);
      const { sent, whole, ...rest } = entry ?? {};
      change(game.day, { ...rest, game: next, dirty: true });
      sync();
      return next;
    },
    /** Changes a game here as it stands, with no other's guesses put to it. */
    set(game) {
      const { sent, ...rest } = book.get(game.day) ?? {};
      change(game.day, { ...rest, game, dirty: true, whole: true });
      sync();
    },
    /** Days Handroll does not have as they are here. */
    unsaved: () => [...book.values()].filter(({ dirty }) => dirty).length,
    signedOut: () => signedOut,
    endSignIn() {
      signedOut = true;
      changed();
    },
    /** Whether this browser keeps anything. */
    keeps: () => keeps,
  };
}

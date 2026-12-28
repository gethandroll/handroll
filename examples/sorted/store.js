// Saving. A game is written down on this phone at each guess, before anything is sent, and stays there. What Handroll has
// is another copy of it, and the two are laid over each other by `merge` whenever either is new: so an answer that got
// lost, a second window, a second phone and a week with no signal all end the same way, with one record a puzzle.
//
// The owner may share the app, and a phone may have more than one of its people. The puzzles an agent wrote are everybody's;
// a game is one person's. So whatever is kept here has the person in its name, a record's id is made from the person as
// well, and of Handroll's records only those the person made count.
import { merge } from './rules.js';

const GAME = 'game.';
/** Who was here when Handroll last said so: `{ id }`, null for the owner. */
const PERSON = 'sorted.person';
/** What Handroll had when it was last read. Its own offline copy lacks whatever was read before its worker ran, and is not given to a phone that is signed out. */
const BOOK = 'book';

/** The same whatever order an object's keys are in. */
const flat = (value) =>
  JSON.stringify(value, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

/**
 * The id of a person's record of a puzzle, the same on all their phones, so that two that begin the same puzzle make one. `n`
 * counts on when an id is used up, as by a record that is in the trash.
 */
export async function idOf(place, person, key, n = 0) {
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${place} ${person ?? 'owner'} ${key} ${n}`)))].slice(0, 16);
  hash[6] = (hash[6] & 15) | 128; // version 8, a hash of one's own
  hash[8] = (hash[8] & 63) | 128;
  const hex = hash.map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/**
 * `post(kind, id, data)` creates a record under an id given here. `who()` answers `{ live, id }`: whether the server itself
 * answers now, and who is here, null for the owner and undefined when nobody can say. `tab` names this page and its reloads,
 * and no other. `changed()` is called when there is something new to show, `moved()` when somebody else is here than before.
 */
export function createStore(handroll, { post, who, tab, place, storage, changed, moved = () => {}, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }) {
  /** What Handroll has, as last read or answered: game records by puzzle, and the puzzles the agent wrote. */
  let games = new Map();
  let puzzles = [];
  let known = false; // whether what Handroll has was ever read here
  let fresh = true; // whether the last reading was the server's own answer
  let read = false;
  let failed = null;
  const refused = new Map(); // what Handroll would not take, by puzzle, in its words
  const memory = new Map(); // what this phone would not keep, so that the game goes on
  const busy = new Set();
  let turn = 0;

  const kept = (name) => {
    try {
      return JSON.parse(storage.getItem(name));
    } catch {
      return null;
    }
  };
  let person; // undefined until somebody has said who is here
  let told = false; // whether that was said to this page, and is not only who was here last
  /** While who was here last is only supposed to be here: what stood in each name before this page wrote to it. */
  let supposed = null;
  /** Until then what is kept belongs to this page alone: it may be anybody's, and must not come up at another's opening. */
  const space = () => `sorted.${person === undefined ? `page-${tab}` : (person ?? 'owner')}.`;

  const get = (short) => {
    const name = space() + short;
    if (memory.has(name)) return memory.get(name);
    return kept(name);
  };
  const set = (short, value) => {
    if (supposed && !supposed.has(short)) supposed.set(short, get(short));
    const name = space() + short;
    try {
      storage.setItem(name, JSON.stringify(value));
      memory.delete(name);
      return true;
    } catch {
      memory.set(name, value); // full, or not allowed
      return false;
    }
  };
  const drop = (short) => {
    if (supposed && !supposed.has(short)) supposed.set(short, get(short));
    const name = space() + short;
    memory.delete(name);
    try {
      storage.removeItem(name);
    } catch {}
  };
  /** The names in a space, without the space. */
  const names = () => {
    const all = new Set(memory.keys());
    try {
      for (let i = 0; i < storage.length; i++) all.add(storage.key(i));
    } catch {}
    return [...all].filter((name) => name.startsWith(space())).map((name) => name.slice(space().length));
  };

  /** Turns to what is kept of a person. What this very page kept before it was known who was there is theirs. */
  function enter(id) {
    const before = person === undefined ? names().map((name) => [name, get(name)]) : [];
    if (person === undefined) names().forEach(drop);
    // It was somebody else all along: their taps go off the table of the one who was supposed.
    const undo = supposed ?? new Map();
    supposed = null;
    for (const [name, value] of undo) {
      if (value === null) drop(name);
      else set(name, value);
    }
    person = id;
    for (const [name, value] of before) {
      if (name.startsWith(GAME)) set(name, { ...value, data: merge(get(name)?.data ?? null, value.data) });
      else set(name, value);
    }
    refused.clear();
    games = new Map();
    const book = get(BOOK);
    if (book) games = new Map(book.games.map((record) => [record.data.puzzle, record]));
    puzzles = book?.puzzles ?? [];
    known = !!book;
    read = false;
  }
  /** Asks who is here. Says whether the server itself answered, or null when it is somebody else than before. */
  async function ask() {
    const { live, id } = await who();
    if (id !== undefined) told = true;
    if (id === undefined || id === person) supposed = null;
    if (id === undefined || id === person) return live;
    const other = person !== undefined;
    try {
      storage.setItem(PERSON, JSON.stringify({ id }));
    } catch {}
    enter(id);
    if (!other) return live;
    moved();
    return null;
  }
  /** Whether a record is this person's own. One that waits to be sent is not marked yet, and was made here. */
  const isMine = (record) => record.pending || (person !== undefined && (record.created_by ?? null) === person);

  const keepBook = () => set(BOOK, { puzzles, games: [...games.values()].filter((record) => !record.pending) });

  /** The puzzles this phone has a game of. */
  const here = () =>
    names()
      .filter((name) => name.startsWith(GAME))
      .map((name) => name.slice(GAME.length));

  const mine = (key) => get(GAME + key)?.data ?? null;
  const game = (key) => merge(games.get(key)?.data ?? null, mine(key));
  /** Whether what this phone shows is what Handroll itself has answered. */
  const saved = (key) => {
    const record = games.get(key);
    return !mine(key) || (!!record && !record.pending && flat(game(key)) === flat(record.data));
  };

  const know = (record) => {
    const key = record.data?.puzzle;
    if (typeof key !== 'string' || record.deleted || !isMine(record)) return;
    const old = games.get(key);
    // A version that only waits to be sent is this phone's guess: another phone may have made the next one meanwhile.
    if (old && old.id === record.id && !old.pending && old.version > record.version) return;
    // Two records of one puzzle can only have been made by hand: the finished one is shown.
    if (old && old.id !== record.id && (old.data.result || !record.data.result)) return;
    games.set(key, record);
  };

  /** Makes Handroll's copy of a game the same as this phone's. */
  async function send(key) {
    if (busy.has(key) || !read || person === undefined) return;
    busy.add(key);
    // Somebody may have signed in since, in another window: a game must not be saved as theirs.
    if ((await ask()) === null) {
      busy.delete(key);
      return load();
    }
    // Whose cookie would sign it is not known: it waits here.
    if (!told) {
      busy.delete(key);
      changed();
      return void wait(20_000).then(() => send(key));
    }
    const whose = person;
    let later = false;
    let used = 0;
    for (let tries = 0; tries < 8 && !later && person === whose; tries++) {
      const record = games.get(key);
      const data = game(key);
      if (!mine(key) || (record && flat(data) === flat(record.data))) break;
      try {
        const id = record?.id ?? (await idOf(place, person, key, used));
        const answer = record ? await handroll.records.update(id, data, record.version) : await post('game', id, data);
        if (person !== whose) break;
        games.set(key, { ...record, kind: 'game', data, ...answer.record, id });
        if (!answer.queued) delete games.get(key).pending;
        refused.delete(key);
        if (!answer.queued) {
          set(GAME + key, { data: mine(key), saved: id });
          if (known) keepBook();
        }
      } catch (error) {
        if (person !== whose) break;
        const now = error.current;
        if (now && !now.deleted && isMine(now) && now.data?.puzzle === key) games.set(key, now);
        else if (error.status === 409) [used, games] = [used + 1, new Map([...games].filter(([k]) => k !== key))];
        else if (error.status === 404 && record) games.delete(key);
        else if (error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status)) {
          refused.set(key, error.message);
          break;
        } else later = true;
      }
    }
    busy.delete(key);
    changed();
    if (later) wait(20_000).then(() => send(key));
  }

  async function all(kind) {
    const found = [];
    let slow = false;
    let cursor;
    do {
      const asked = Date.now();
      const page = await handroll.records.list({ kind, limit: 200, cursor });
      slow ||= Date.now() - asked > 4500; // Handroll gives up on the server after five seconds and answers from its last reading
      found.push(...page.records);
      cursor = page.cursor;
    } while (cursor);
    return { found, slow };
  }

  /**
   * Reads everything again. With no connection Handroll answers from its last reading without saying so, and that can be older
   * than what was saved since. So a game that is missing from it is only taken as deleted when the server itself answers.
   */
  async function load() {
    const my = ++turn;
    const answers = await ask();
    if (my !== turn) return;
    const whose = person;
    try {
      const [own, played] = [await all('puzzle'), await all('game')];
      const now = answers !== false && (await ask()) && !own.slow && !played.slow;
      if (my !== turn) return;
      if (person !== whose) return load();
      fresh = now;
      failed = null;
      read = true;
      if (fresh || !puzzles.length) puzzles = own.found;
      if (fresh) {
        const there = new Set(played.found.filter(isMine).map((record) => record.id));
        for (const key of here()) {
          const id = get(GAME + key)?.saved;
          if (id && !there.has(id) && !busy.has(key)) drop(GAME + key);
        }
        for (const [key, record] of games) if (!there.has(record.id) && !busy.has(key)) games.delete(key);
      }
      played.found.forEach(know);
      known = person !== undefined;
      if (fresh) keepBook();
    } catch (error) {
      if (my !== turn) return;
      failed = error;
      fresh = false;
      read = true; // what this phone has can still be sent, once somebody answers
    }
    changed();
    for (const key of here()) if (!saved(key)) send(key);
  }

  return {
    /**
     * Finds out who is here and turns to what is kept of them. A server that is slow to say is not waited for longer than a
     * moment where the phone knows who was here last: they are shown theirs, and nothing is sent before the answer. Only a
     * phone that never knew anybody waits to the end.
     */
    async start() {
      const last = kept(PERSON);
      const answer = ask();
      if (last) await Promise.race([answer, wait(1000)]);
      else await answer;
      if (person !== undefined || !last) return;
      enter(last.id);
      if (!told) supposed = new Map();
      answer.then((live) => {
        supposed = null;
        if (live === null) load();
      });
    },
    /** Whether a name in the phone's storage is a game of the person here. */
    isGame: (name) => !!name?.startsWith(space() + GAME),
    load,
    game,
    saved,
    get,
    set,
    drop,
    /** Every puzzle there is a game of. */
    keys: () => [...new Set([...games.keys(), ...here()])],
    puzzles: () => puzzles,
    failed: () => failed,
    /** Whether Handroll's records were read here, now or before; without, nothing can be said of what other phones did. */
    known: () => known,
    fresh: () => fresh,
    read: () => read,
    refused: () => [...refused.values()],
    unsaved: () => here().filter((key) => !saved(key)).length,
    /** Writes a game down, together with what another window of this phone wrote; false when the phone keeps nothing. */
    put(key, data) {
      const old = get(GAME + key);
      const kept = set(GAME + key, { ...old, data: merge(old?.data ?? null, data) });
      send(key);
      return kept;
    },
    retry: () => here().forEach((key) => !saved(key) && send(key)),
  };
}

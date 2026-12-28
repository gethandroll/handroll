// Rounds played, saved so that none is lost and none is saved twice, and the sets of places read from the records.
//
// A finished round is written down on this phone first, each under a key of its own, so two windows never write over each other's.
// It stays there until Handroll has answered for it, or it is seen among the records. It has its id from the start and is sent
// with it as the key, so a round whose answer was lost is sent again and saved once.
//
// Several people may use the app, also on one phone. All it keeps here is kept by person, and is sent, shown and counted for nobody
// else: what is known is worked out from one's own rounds alone, since what another person found says nothing of what I know. The
// owner's own sets of places are everybody's. Rounds the owner's agent writes are the owner's.

const APP = 'whereabouts.';
const PERSON = `${APP}person`;
/** A visit that does not know who is there yet keeps under a name of its own. */
const VISIT = `${APP}new-`;
/** How long Handroll's queue is given, in milliseconds. */
const LATE = 5000;

/**
 * @param deps `create(id, data, past, by)` sends a round as the person `by`, `past` Handroll's queue when it is to go to the server itself;
 *  `list(kind)` reads every record of a kind; `queued()` counts what Handroll's own queue holds; `changed()` is told of every change.
 *  `who()` says who is here: { person, by, alone, fresh }, `person` an id or null for the owner, `by` the name the server knows them by,
 *  `alone` when nobody else was ever in the app, and `fresh` when the server itself answered; or null when nobody can say.
 *  `leaving()` is called before another person's things take the place of these, and `met(how)` once it was asked who is here: 'other'
 *  when it is somebody else than before, 'named' when it was not known, 'same' otherwise.
 */
export function createStore({ create, list, who, queued, changed, leaving = () => {}, met = () => {}, storage, now = Date.now, wait = (ms, fn) => setTimeout(fn, ms) }) {
  const memory = new Map(); // stands in where the browser keeps nothing
  const get = (key) => {
    try {
      return JSON.parse(memory.get(key) ?? storage?.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  };
  let holds = Boolean(storage);
  const put = (key, value) => {
    const text = JSON.stringify(value);
    try {
      storage.setItem(key, text);
      memory.delete(key);
      holds = true;
    } catch {
      memory.set(key, text);
      holds = false;
    }
  };
  const drop = (key) => {
    memory.delete(key);
    try {
      storage?.removeItem(key);
    } catch {}
  };
  const keys = (start) => {
    const found = new Set([...memory.keys()].filter((k) => k.startsWith(start)));
    try {
      for (let i = 0; i < (storage?.length ?? 0); i++) if (storage.key(i).startsWith(start)) found.add(storage.key(i));
    } catch {}
    return [...found];
  };

  /** Who is here, { id, by }, or null while it is not known. */
  let me = get(PERSON);
  const visit = `${VISIT}${crypto.randomUUID()}.`;
  /** What every key of this person starts with. */
  const mine = () => (me ? `${APP}${me.id ?? 'owner'}.` : visit);
  const out = (id = '') => `${mine()}out.${id}`;
  /** The rounds not known to be saved: { id, data, at, state, why }, `state` being 'new', 'queued' (Handroll's queue has it) or 'refused'. */
  const waiting = () => keys(out()).map(get).filter((o) => o?.id && o.data);
  const kept = () => get(`${mine()}book`) ?? { rounds: [], sets: [] };

  let book = kept();
  let read = false; // the records were read, on this visit or an earlier one
  let signedOut = false;
  let sending = false;
  let reading = false;
  let again = false;

  /** Gives what a visit kept to the person it proved to be. What they have already under the same name stays. */
  function take(from) {
    for (const key of keys(from)) {
      const own = mine() + key.slice(from.length);
      if (get(own) === null) put(own, get(key));
      drop(key);
    }
  }
  /** Takes in who is here. */
  function meet(answer) {
    if (!answer) return met('same');
    const { person, by, alone } = answer;
    const how = !me ? 'named' : me.id === person ? 'same' : 'other';
    if (how === 'other') leaving();
    me = { id: person, by: by ?? (how === 'same' ? me.by : undefined) };
    put(PERSON, me);
    // This visit is one person's from its start. An earlier one that never learned whose it was could be anybody's who was ever in the
    // app: only where there was nobody else does it have an owner, and otherwise it stays where it is.
    if (how === 'named') take(visit);
    if (alone) for (const start of new Set(keys(VISIT).map((key) => key.slice(0, visit.length)))) take(start);
    if (how !== 'same') {
      signedOut = read = false;
      book = kept();
    }
    met(how);
  }

  let arrived = []; // the rounds saved since the records were last asked for: the answer can be older than they are
  const landed = (id, record) => {
    drop(out(id));
    arrived.push(record);
    if (!book.rounds.some((r) => r.id === id)) book.rounds.push(record);
    put(`${mine()}book`, book);
  };
  const mark = (item, state, why) => put(out(item.id), { ...item, state, why });

  async function drain() {
    // Sent by nobody known, a round would be whoever's is signed in.
    if (sending || !me?.by) return;
    sending = true;
    let stuck = false;
    const { id: person, by } = me;
    const here = () => me?.id === person;
    for (const item of waiting().sort((a, b) => a.at - b.at)) {
      // What Handroll's queue still holds after a while is sent past it: that queue does not try again for minutes when its one try at the
      // return of the network fails. The key is the same, so it is saved once however often it arrives.
      const late = item.state === 'queued' && now() - item.at > LATE;
      if (item.state !== 'new' && !late) continue;
      try {
        const answer = await create(item.id, item.data, late, by);
        if (!here()) break;
        signedOut = false;
        if (answer.queued) mark(item, 'queued');
        else landed(item.id, answer.record);
      } catch (error) {
        if (!here()) break;
        // It is there: an earlier sending arrived after all.
        if (error.status === 409 && error.current) landed(item.id, error.current);
        // Somebody else has signed in on this phone: it waits here for its own, and `load` meets who it is.
        else if (error.status === 409) {
          const here = await who();
          if (!here?.fresh || here.person !== person) {
            sending = false;
            return void load();
          }
          mark(item, 'refused', error.message);
        } else if (error.status === 401) signedOut = stuck = true;
        else if (error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) mark(item, 'refused', error.message);
        else stuck = true;
        if (stuck) break;
      }
      changed();
    }
    sending = false;
    changed();
    if (!here()) return void drain();
    if (stuck && !signedOut) wait(20_000, drain);
  }

  /** Reads the records. With no connection Handroll answers from its last reading, which can be older than the book, so the book stays. */
  async function load() {
    if (reading) return void (again = true);
    reading = true;
    do {
      again = false;
      try {
        // Asked before and after: what is read in between is the server's, and this person's.
        const before = await who();
        meet(before);
        arrived = [];
        const [rounds, sets] = [await list('round'), await list('set')];
        const after = before?.fresh ? await who() : null;
        if (after?.fresh && after.person !== before.person) again = true;
        else if (after?.fresh) {
          signedOut = false;
          const slim = (r) => ({ id: r.id, created: r.created, data: r.data });
          book = { rounds: rounds.filter((r) => !r.pending && (r.created_by ?? null) === me.id).map(slim), sets: sets.map(slim) };
          book.rounds.push(...arrived.filter(({ id }) => !book.rounds.some((r) => r.id === id)));
          put(`${mine()}book`, book);
          const there = new Set(book.rounds.map((r) => r.id));
          const held = await queued();
          for (const item of waiting()) {
            if (there.has(item.id)) drop(out(item.id));
            // Handroll's queue has let go of it and it is not there: it is sent again.
            else if (item.state === 'queued' && !held) mark(item, 'new');
          }
          read = true;
        }
      } catch (error) {
        if (error.status === 401) signedOut = true;
      }
      changed();
    } while (again);
    reading = false;
    void drain();
  }

  return {
    load,
    drain,
    /** Keeps a round for good. The same id twice is one round. */
    add(id, data) {
      if (book.rounds.some((r) => r.id === id)) return;
      put(out(id), { id, data, at: now(), state: 'new' });
      changed();
      void drain();
    },
    /** Every round of this person, saved or on its way. */
    rounds() {
      const all = new Map(waiting().map((o) => [o.id, { id: o.id, created: o.at, data: o.data }]));
      for (const r of book.rounds) all.set(r.id, r);
      return [...all.values()];
    },
    sets: () => book.sets,
    /** 'saved', 'new', 'queued' or 'refused', and why. */
    stateOf: (id) => {
      if (book.rounds.some((r) => r.id === id)) return { state: 'saved' };
      return get(out(id)) ?? { state: 'saved' };
    },
    unsaved: () => waiting().length,
    refusals: () => waiting().filter((o) => o.state === 'refused'),
    /** Handroll's queue gave a round back: it was refused, or it waited too long and is sent again. */
    refused(error) {
      const item = get(out(error.request?.body?.id));
      if (!item) return;
      if (error.current) landed(item.id, error.current);
      else if (['expired', 'conflict'].includes(error.code)) mark(item, 'new');
      else mark(item, 'refused', error.message);
      changed();
      void drain();
    },
    signOut() {
      signedOut = true;
      changed();
    },
    /** Another window wrote: its book is newer, or it met somebody else. */
    heard(key) {
      if (key === PERSON && get(PERSON)?.id !== me?.id) return void load();
      if (key === `${mine()}book`) book = kept();
      if (key?.startsWith(mine())) changed();
    },
    /** What else the app keeps for this person, by name. */
    own: {
      get: (name) => get(mine() + name),
      put: (name, value) => put(mine() + name, value),
      drop: (name) => drop(mine() + name),
      /** The names that start so. */
      names: (start) => keys(mine() + start).map((key) => key.slice(mine().length)),
      /** The name of a key of this person, or null for any other. */
      nameOf: (key) => (key?.startsWith(mine()) ? key.slice(mine().length) : null),
    },
    get signedOut() {
      return signedOut;
    },
    get read() {
      return read;
    },
    get holds() {
      return holds;
    },
  };
}

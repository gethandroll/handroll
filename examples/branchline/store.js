// Where countries are kept: one record each in Handroll, and on this phone every country that Handroll is not known to hold
// yet. A game is written down here first, under the key of its run, and stays until a reading shows that it landed. So a
// railway finished with no signal outlives a refused save, and one saved from two phones becomes two countries, never one
// that has lost the other.
import { sound } from './check.js';

const HERE = 'branchline.game.';
const RETRY = 8000; // how long a first save that was cut off may still be on its way, in milliseconds

/** What this phone keeps by itself. With no storage it is held only while the app is open, and the game plays on. */
const memory = new Map();
export const local = {
  get(name, or) {
    try {
      return JSON.parse(localStorage.getItem(name) ?? memory.get(name) ?? 'null') ?? or;
    } catch {
      return JSON.parse(memory.get(name) ?? 'null') ?? or;
    }
  },
  set(name, value) {
    memory.delete(name);
    try {
      if (value === null) localStorage.removeItem(name);
      else localStorage.setItem(name, JSON.stringify(value));
    } catch {
      if (value !== null) memory.set(name, JSON.stringify(value));
    }
  },
  names(start) {
    try {
      return [...new Set([...Object.keys(localStorage), ...memory.keys()])].filter((k) => k.startsWith(start));
    } catch {
      return [...memory.keys()].filter((k) => k.startsWith(start));
    }
  },
};

/** A game as text, every number whole, so that the game taken up from it goes on exactly as the one that was closed. */
export const pack = (state) => JSON.stringify(state);

/** `changed()` is called when what is kept, or what waits to be saved, has changed. */
export function makeStore(handroll, changed = () => {}, wait = RETRY) {
  const device = local.get('branchline.device', null) ?? crypto.randomUUID();
  local.set('branchline.device', device);
  let who = local.get('branchline.who', 'owner'); // whose countries these are: two people may use one phone
  let known = []; // the records, as last read or written
  let mine = null; // the run being played: { run, id, version, was }
  let seen; // that run as this window last knew it on the phone: another window may write there too
  let work = null;
  let again = false;
  let timer;

  const key = (run) => `${HERE}${who}.${run}`;
  const entries = () => local.names(`${HERE}${who}.`).map((name) => local.get(name, null)).filter((e) => e?.run && e.data);
  const put = (entry) => local.set(key(entry.run), entry);
  // The run played last on this phone. Records come in the order they were sent, which a refusal or a cut-off save changes.
  const latest = () => `branchline.latest.${who}`;
  const by = (r) => (r.made_here ? who : (r.created_by ?? 'owner'));
  const own = (r) => by(r) === who;
  const learn = (record, data) => {
    const old = known.find((r) => r.id === record.id);
    known = [{ kind: 'country', created: Date.now(), ...old, ...(old ? {} : { made_here: true }), ...record, data }, ...known.filter((r) => r !== old)];
  };

  async function list() {
    const all = [];
    let cursor;
    do {
      const page = await handroll.records.list({ kind: 'country', limit: 100, ...(cursor && { cursor }) });
      all.push(...page.records);
      cursor = page.cursor;
    } while (cursor && all.length < 500);
    known = all;
  }

  /** Two records of one run come only from a first save that was made twice: the one that is further along stays. */
  async function mend() {
    const runs = new Map();
    for (const r of known) if (own(r) && r.data.run && !r.pending) runs.set(r.data.run, [...(runs.get(r.data.run) ?? []), r]);
    for (const twins of runs.values()) {
      twins.sort((a, b) => b.data.steps - a.data.steps || a.created - b.created);
      for (const r of twins.slice(1)) {
        await handroll.records.remove(r.id, r.version);
        known = known.filter((k) => k !== r);
      }
    }
  }

  /** Gives an entry a run of its own, beside the country that another phone made of the same one. */
  function part(entry) {
    local.set(key(entry.run), null);
    const next = { ...entry, run: crypto.randomUUID(), was: [...(entry.was ?? []), entry.run], id: null, version: 0, tried: 0 };
    next.data = { ...entry.data, run: next.run };
    put(next);
    if (local.get(latest(), null) === entry.run) local.set(latest(), next.run);
    if (mine?.run === entry.run) Object.assign(mine, { run: next.run, was: next.was, id: null, version: 0 });
    return next;
  }

  /** Saves one entry. True when something is left to do for it. */
  async function deliver(entry, waiting) {
    for (let tries = 0; tries < 4; tries++) {
      // Read again after each wait: a window may have played on since, and what it wrote must not be written over.
      entry = local.get(key(entry.run), null);
      if (!entry) return false;
      const record = known.find((r) => r.id === entry.id) ?? known.find((r) => own(r) && r.data.run === entry.run);
      const ours = record && record.data.device === device && record.data.steps <= entry.data.steps && (!record.data.over || record.data.state === entry.data.state);
      if (ours && record.data.state === entry.data.state && record.data.run === entry.run) {
        if (record.pending) return false; // Handroll's own queue has it, and says when it lands or is refused
        done(entry, record);
        return false;
      }
      if (waiting && entry.queued === entry.data.state.length + entry.data.steps) return false;
      if (record && !ours && record.version !== entry.version) {
        entry = part(entry);
        continue;
      }
      const { version: base } = entry;
      try {
        let res;
        if (record ?? entry.id) {
          entry = { ...entry, id: record?.id ?? entry.id, version: record?.version ?? entry.version };
          res = await handroll.records.update(entry.id, entry.data, entry.version);
        } else {
          // A first save that was cut off may have landed: it is looked for again before a second is made.
          if (entry.tried && Date.now() - entry.tried < wait) return true;
          entry = { ...entry, tried: Date.now() };
          put(entry);
          res = await handroll.records.create('country', entry.data);
        }
        learn({ ...res.record, pending: Boolean(res.queued) }, entry.data);
        // The version of a write that only waits is a guess, which another phone's save may come to have. It is not kept.
        const now = { ...local.get(key(entry.run), entry), id: res.record.id, version: res.queued ? base : res.record.version, queued: res.queued ? entry.data.state.length + entry.data.steps : 0 };
        // What another window played of it is not what this one goes on from.
        if (mine?.run === entry.run && now.data.state === seen) Object.assign(mine, { id: now.id, version: now.version });
        put(now);
        if (!res.queued) done(now, { ...res.record, data: entry.data });
        return now.data.state !== entry.data.state;
      } catch (error) {
        if (error.code === 'stale' && error.current && !error.current.deleted) {
          known = known.map((r) => (r.id === error.current.id ? { ...r, ...error.current } : r));
          if (!known.some((r) => r.id === error.current.id)) known.push(error.current);
          continue;
        }
        if (error.status === 404 || error.current?.deleted) {
          // Taken away on another phone while it was played here: it is kept as a country of its own.
          known = known.filter((r) => r.id !== entry.id);
          entry = part(local.get(key(entry.run), entry));
          continue;
        }
        // Any other refusal stands until the person asks again, but one for want of room is tried at each look: room may be made.
        if (error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status)) {
          put({ ...local.get(key(entry.run), entry), tried: 0, refused: error.message, full: error.code === 'quota' });
          return false;
        }
        throw error;
      }
    }
    return true;
  }
  /** Handroll has this much of an entry. What was played since still waits. */
  function done(entry, record) {
    const now = local.get(key(entry.run), entry);
    const all = now.data.state === record.data.state;
    // The last country stays on the phone, so that the title has it at once. A finished one has done its part.
    if (all && now.data.over) local.set(key(entry.run), null);
    else put({ ...now, id: record.id, version: record.version, queued: 0, due: !all });
  }

  async function drain() {
    if (work) {
      again = true;
      return work;
    }
    work = (async () => {
      do {
        again = false;
        let left = false;
        let failed = null;
        const waiting = await handroll.queue.count();
        await list();
        await mend().catch(() => {}); // another day will do
        // Oldest first, so that this person's other phones too go on with the one played last. One that Handroll does not
        // take holds back no other.
        const due = entries().filter((e) => e.due && (!e.refused || e.full));
        for (const entry of due.sort((a, b) => a.at - b.at)) {
          try {
            left = (await deliver(entry, waiting)) || left;
          } catch (error) {
            failed = error;
          }
        }
        tidy();
        if (left) {
          clearTimeout(timer);
          timer = setTimeout(() => drain().catch(() => {}), wait);
        }
        if (failed && !again) throw failed;
      } while (again);
    })().finally(() => {
      work = null;
      changed();
    });
    return work;
  }
  /** Of the countries that Handroll has, only the last one played stays on the phone. */
  function tidy() {
    const clean = entries()
      .filter((e) => !e.due && e.run !== mine?.run)
      .sort((a, b) => b.at - a.at);
    for (const e of clean.slice(mine ? 0 : 1)) local.set(key(e.run), null);
  }

  // A write that waited in Handroll's queue was refused. It is still here; it goes again as what it now is, once a reading
  // has shown what stands in its place. The notice can come twice, and the second finds nothing left to do.
  handroll.on('write-failed', (error) => {
    const { body } = error.request ?? {};
    const run = body?.data?.run;
    if (!run) return;
    const entry = entries().find((e) => e.run === run || e.was?.includes(run));
    if (entry) put({ ...entry, queued: 0, tried: 0 });
    else if (!known.some((r) => r.data.run === run && !r.pending && r.data.steps >= body.data.steps)) put({ run, id: null, version: 0, at: Date.now(), due: true, data: body.data });
    drain().catch(() => {});
  });

  return {
    /** Says who is there, by their id, null for the owner. */
    person(id) {
      who = id ?? 'owner';
      local.set('branchline.who', who);
    },
    /** Starts keeping a country: a new one, or one that `last` or a record of the list gave. */
    begin(from = null) {
      if (!from) {
        mine = { run: crypto.randomUUID(), id: null, version: 0 };
        return;
      }
      const run = from.run ?? from.data?.run ?? from.id;
      // It may have been saved since `from` was read.
      const now = local.get(key(run), null);
      mine = { run, id: from.id ?? now?.id ?? null, version: Math.max(from.version ?? 0, now?.version ?? 0), was: from.was };
      // One that Handroll has whole may be written over here. One that still waits may be another window's.
      seen = now && !now.due ? now.data.state : from.data.state;
    },
    /** Lets go of the country being played. */
    rest() {
      mine = null;
    },
    /** Writes the game down on this phone at once. */
    jot(game) {
      if (!mine) return;
      const { state } = game;
      let old = local.get(key(mine.run), null);
      const text = pack(state);
      if (old?.data.state === text) return;
      if (old && old.data.state !== seen) {
        // Another window went on with the same country: this one becomes a country of its own.
        mine = { run: crypto.randomUUID(), id: null, version: 0 };
        old = null;
      }
      seen = text;
      local.set(latest(), mine.run);
      put({
        ...mine,
        tried: old?.tried ?? 0,
        queued: old?.queued ?? 0,
        at: Date.now(),
        due: true,
        data: {
          number: state.number,
          name: game.land.name,
          calm: state.calm,
          carried: state.carried,
          towns: state.towns.length,
          steps: state.t,
          over: Boolean(state.over),
          run: mine.run,
          device,
          state: text,
        },
      });
    },
    /** Writes it down and sends it. */
    save(game) {
      this.jot(game);
      return drain();
    },
    /** Reads what Handroll has, and sends what waits here. */
    load: drain,
    /** Tries again what Handroll would not take. */
    retry() {
      for (const e of entries()) if (e.refused) put({ ...e, refused: undefined, due: true });
      return drain();
    },
    /** The country to go on with: the last one that was played and not finished, here or on another of this person's phones. */
    last() {
      const here = entries();
      const played = local.get(latest(), null);
      const newest = here.find((e) => e.due && e.run === played)?.at ?? known.find((r) => r.data.run === played)?.updated ?? Infinity;
      const at = (c, time) => (c.data.device === device && c.data.run !== played ? Math.min(time, newest - 1) : time);
      const there = known.filter((r) => own(r) && !here.some((e) => e.due && (e.id === r.id || e.run === r.data.run)));
      return [
        ...here.filter((e) => e.due || !known.some((r) => r.id === e.id)).map((e) => ({ at: at(e, e.at), data: e.data, run: e.run, was: e.was, id: e.id, version: e.version })),
        ...there.map((r) => ({ at: at(r, r.updated ?? 0), data: r.data, run: r.data.run, id: r.id, version: r.version })),
      ]
        .filter((c) => !c.data.over && sound(c.data.state))
        .sort((a, b) => b.at - a.at)[0];
    },
    /** Every country, with those that only this phone has yet. `waits` marks these, and `refused` says why one was not taken. */
    all() {
      const here = entries().filter((e) => e.due);
      return [
        ...here.map((e) => ({ id: e.id, version: e.version, run: e.run, was: e.was, data: e.data, updated: e.at, mine: true, waits: true, refused: e.refused })),
        ...known.filter((r) => !here.some((e) => e.id === r.id || e.run === r.data.run)).map((r) => ({ ...r, run: r.data.run, maker: by(r), mine: own(r) })),
      ].sort((a, b) => b.updated - a.updated);
    },
    /** This person's other goes at a country, for the best and to know a first one. */
    goes(number, calm) {
      return this.all().filter((c) => c.mine && c.data.number === number && c.data.calm === calm && c.run !== mine?.run && (!mine?.id || c.id !== mine.id));
    },
  };
}

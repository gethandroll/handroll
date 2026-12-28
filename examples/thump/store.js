// Where beats and sounds are kept. Every change is written on this device first and sent after, so a reload, a dead
// connection or an answer that never came loses nothing. New records and files get their ids here and keep them however
// often they are sent, so nothing is saved twice.
//
// For each beat this device holds what is on the screen (`beat`) and the version the server was last seen to have
// (`base`, `version`). The two differ while there is something to send. When another phone saved in between, the three
// are made one (`merge`): each phone keeps its own work.
import { merge, read, same, write } from './beat.js';

/** The device's own database, or memory in a browser that has none: then `lasting` is false. */
export async function openDisk() {
  let db;
  try {
    db = await new Promise((resolve, reject) => {
      const ask = indexedDB.open('thump', 1);
      ask.onupgradeneeded = () => ['beats', 'sounds'].forEach((name) => ask.result.createObjectStore(name, { keyPath: 'id' }));
      ask.onsuccess = () => resolve(ask.result);
      ask.onerror = ask.onblocked = () => reject(ask.error);
      setTimeout(() => reject(new Error('The database did not open.')), 3000);
    });
  } catch {
    return memoryDisk();
  }
  return {
    lasting: true,
    all: (name) =>
      new Promise((resolve, reject) => {
        const ask = db.transaction(name).objectStore(name).getAll();
        ask.onsuccess = () => resolve(ask.result);
        ask.onerror = () => reject(ask.error);
      }),
    /** Reads one entry and writes what `fn` makes of it, with nothing in between; null removes it. */
    change: (name, id, fn) =>
      new Promise((resolve, reject) => {
        const work = db.transaction(name, 'readwrite');
        const store = work.objectStore(name);
        let made;
        store.get(id).onsuccess = (e) => {
          made = fn(e.target.result);
          if (made) store.put(made);
          else store.delete(id);
          work.commit?.(); // now, not when the page has a moment: it may be closing
        };
        work.oncomplete = () => resolve(made);
        work.onerror = work.onabort = () => reject(work.error);
      }),
  };
}
export function memoryDisk(kept = { beats: new Map(), sounds: new Map() }) {
  return {
    lasting: false,
    all: async (name) => structuredClone([...kept[name].values()]),
    async change(name, id, fn) {
      const made = fn(structuredClone(kept[name].get(id)));
      if (made) kept[name].set(id, structuredClone(made));
      else kept[name].delete(id);
      return made;
    },
  };
}

/**
 * Handroll as the store asks it: past the service worker (`no-store`), which would answer a read from what it kept, and
 * hold a write that failed without saying when it goes out. This store keeps the work itself, and can tell the person
 * and try again at the next change.
 */
export function createRemote(handroll, local) {
  let known; // the newest change seen
  async function ask(path, init) {
    let res;
    try {
      res = await fetch(path, { ...init, cache: 'no-store' });
    } catch {
      throw Object.assign(new Error('There is no connection.'), { status: 0, code: 'offline' });
    }
    // Kept for the next visit, which may begin with no connection.
    const person = res.headers.get('handroll-person');
    if (person) local.set('person', person);
    const body = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error(body?.error?.message ?? `HTTP ${res.status}`), body?.error, { status: res.status });
    return body;
  }
  const json = (method, body, key) => ({ method, headers: { 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(body) });
  return {
    /** Who is signed in on this device, as the server's last answer named them. */
    person: () => local.get('person'),
    async list(kind) {
      const found = [];
      let cursor = null;
      do {
        const page = await ask(`/api/records?kind=${kind}&limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        found.push(...page.records);
        cursor = page.cursor;
      } while (cursor);
      return found;
    },
    create: (kind, id, data) => ask('/api/records', json('POST', { kind, data, id }, id)),
    update: (id, data, version) => ask(`/api/records/${id}`, json('PUT', { data, version }, crypto.randomUUID())),
    remove: (id, version) => ask(`/api/records/${id}?version=${version}`, { method: 'DELETE', headers: { 'idempotency-key': crypto.randomUUID() } }),
    upload: (id, bytes) => ask(`/api/files/${id}?kind=sound`, { method: 'PUT', headers: { 'content-type': 'audio/wav' }, body: new Blob([bytes], { type: 'audio/wav' }) }),
    async download(id) {
      const res = await fetch(handroll.files.url(id));
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
      return res.arrayBuffer();
    },
    /** Whether anything was saved since this was last asked, on any device: one small question. */
    async news() {
      const { last } = await ask(`/api/changes${known === undefined ? '' : `?after=${known}`}`);
      const is = known !== undefined && last !== known;
      known = last;
      return is;
    },
  };
}

const soundOf = (data) => {
  const [start, end] = [data?.start, data?.end].map((v) => (Number.isInteger(v) && v >= 0 ? v : undefined));
  return {
    name: (typeof data?.name === 'string' && data.name.trim().slice(0, 40)) || 'Sound',
    file: typeof data?.file === 'string' ? data.file : null,
    start: start ?? 0,
    end: end > (start ?? 0) ? end : null,
  };
};
const written = ({ name, file, start, end }) => ({ name, ...(file && { file }), ...(start && { start }), ...(end && { end }) });

/**
 * @param {object} with
 * @param {(what: { beats?: boolean, sounds?: boolean }) => void} with.changed Something to draw again.
 * @param {(text: string) => void} with.trouble Something the server will not take, in words.
 */
export function createStore({ disk, remote, changed, trouble, alone = (fn) => fn(), tell = () => {}, later = (fn, ms) => setTimeout(fn, ms), now = Date.now }) {
  const beats = new Map();
  const sounds = new Map();
  const unkept = new Set(); // what the device had no room for: it is gone if the app closes before it is sent
  const state = { offline: false, signedOut: false, read: false, failed: null };
  let timer = null;
  let due = Infinity;
  let tries = 0;
  let running = null;
  let again = false;

  const dirty = (e) => (e.gone ? e.version > 0 : !same(e.beat, e.base));
  const refused = (e) => e.refused === JSON.stringify(e.gone ? null : write(e.beat));
  /** Made here and never sent, by somebody who is not signed in now: it waits for them, or it would be saved as this person's. */
  const theirs = (x) => !x.version && !!x.by && x.by !== remote.person();

  /**
   * Writes a beat's entry here. Another window of this app may have written it since this one last did: then that
   * window's changes are taken in, so neither window undoes the other.
   */
  const keep = async (e) => {
    const { seen, ...entry } = e;
    const was = e.beat;
    let made;
    try {
      made = await disk.change('beats', e.id, (old) => {
        if (!old || !seen || same(old.beat, seen)) return entry;
        const ahead = old.version > entry.version ? { base: old.base, version: old.version } : {};
        return { ...entry, ...ahead, gone: entry.gone || old.gone, beat: merge(seen, entry.beat, old.beat) };
      });
    } catch {
      return full(e.id); // the change is still sent
    }
    unkept.delete(e.id);
    // Changed again while it was written: that change is written by its own call.
    if (e.beat === was) Object.assign(e, made);
    else e.beat = merge(was, e.beat, made.beat);
    e.seen = made.beat;
    tell(e.id);
  };
  const full = (id) => {
    unkept.add(id);
    changed({ beats: true });
  };
  const keepSound = async (s) => {
    try {
      await disk.change('sounds', s.id, () => s);
    } catch {
      return full(s.id);
    }
    unkept.delete(s.id);
    tell(s.id);
  };
  const forget = (name, id) => {
    (name === 'beats' ? beats : sounds).delete(id);
    tell(id);
    return disk.change(name, id, () => null).catch(() => {});
  };

  /** Sends after a moment, or sooner if that was to be: a change never waits for a try that was put off. */
  function soon(ms = 1200) {
    if (due <= now() + ms) return;
    clearTimeout(timer);
    due = now() + ms;
    timer = later(sync, ms);
  }

  /** What the server has, laid beside what is here. */
  async function pull() {
    const [heard, got] = [await remote.list('sound'), await remote.list('beat')];
    for (const r of heard) {
      const s = sounds.get(r.id);
      if (s?.gone) s.version = r.version;
      else if (!s || r.version > s.version) sounds.set(r.id, { bytes: null, at: r.created, ...s, id: r.id, ...(s?.renamed ? { file: s.file } : soundOf(r.data)), version: r.version, sent: true });
    }
    const there = new Set([...heard, ...got].map((r) => r.id));
    for (const s of sounds.values()) if (s.version && !there.has(s.id)) await forget('sounds', s.id);
    for (const r of got) {
      const theirs = read(r.data);
      const e = beats.get(r.id);
      if (!e) {
        const made = { id: r.id, beat: theirs, base: theirs, version: r.version, at: r.updated };
        beats.set(r.id, made);
        await keep(made);
      } else if (r.version > e.version) {
        // Deleted here while it was changed elsewhere: that work stays, and the beat with it.
        if (e.gone && e.version && !same(theirs, e.base)) {
          delete e.gone;
          e.beat = theirs;
          trouble(`“${theirs.title}” was changed on another phone, so it was not deleted.`);
        } else if (!e.gone) e.beat = merge(e.base ?? e.first ?? theirs, e.beat, theirs);
        Object.assign(e, { base: theirs, version: r.version, at: r.updated });
        await keep(e);
      }
    }
    for (const e of beats.values()) {
      if (there.has(e.id)) continue;
      if (!e.version) {
        if (e.gone) await forget('beats', e.id);
        continue;
      }
      const work = !e.gone && dirty(e);
      await forget('beats', e.id);
      // Deleted elsewhere while it was changed here: the work stays, as a beat of its own.
      if (!work) continue;
      add(e.beat, e.id);
      trouble(`“${e.beat.title}” was deleted on another phone. Your change to it is kept, so it is back.`);
    }
  }

  /** Sends one entry; null when it was not taken. Throws when it is to be tried again. */
  async function send(e, what, work) {
    try {
      return await work();
    } catch (error) {
      if (!(error.status >= 400 && error.status < 500) || [401, 408, 429].includes(error.status)) throw error;
      // Another phone was first, or an earlier sending arrived after all: the next reading sees to it.
      if (['stale', 'conflict', 'not_found'].includes(error.code)) {
        if (error.current?.deleted) e.version = error.current.version;
        again = (e.tries = (e.tries ?? 0) + 1) < 5;
        return null;
      }
      e.refused = what;
      trouble(`Not saved: ${error.message}`);
      return null;
    }
  }

  async function push() {
    for (const s of sounds.values()) {
      if (s.gone) {
        if (!s.version || (await send(s, 'gone', () => remote.remove(s.id, s.version)))?.record) await forget('sounds', s.id);
        continue;
      }
      if (s.refused || (s.sent && !s.renamed) || theirs(s)) continue;
      const data = written(s);
      const { renamed } = s;
      const answer = await send(s, 'sound', async () => {
        if (s.sent) return remote.update(s.id, data, s.version);
        await remote.upload(s.file, s.bytes);
        return remote.create('sound', s.id, data);
      });
      if (answer?.record) {
        Object.assign(s, { sent: true, version: answer.record.version });
        if (s.renamed === renamed) delete s.renamed;
      }
      await keepSound(s);
    }
    for (const e of beats.values()) {
      if (refused(e) || theirs(e)) continue;
      if (e.gone && !e.version && !e.first) await forget('beats', e.id);
      if (!dirty(e)) continue;
      const { beat: sent, gone } = e;
      const data = write(sent);
      const what = JSON.stringify(gone ? null : data);
      const first = !e.version;
      if (first) {
        // Written down before it is sent: if the answer is lost, this is what the server may have.
        e.first = sent;
        await keep(e);
      }
      const answer = await send(e, what, () => (gone ? remote.remove(e.id, e.version) : first ? remote.create('beat', e.id, data) : remote.update(e.id, data, e.version)));
      // Deleted while a save of it was on its way: that answer is to the save, and the deleting is still to be sent.
      if (answer?.record && gone) await forget('beats', e.id);
      else {
        if (answer?.record) Object.assign(e, { base: sent, version: answer.record.version, at: answer.record.updated, tries: 0, refused: undefined });
        await keep(e);
        if (answer && dirty(e)) again = true;
      }
    }
  }

  async function round() {
    again = false;
    await pull();
    state.read = true;
    changed({ beats: true, sounds: true });
    await push();
  }

  /**
   * Reads and sends until there is nothing left to do. One at a time, in this window and among them all. What fails is
   * tried again after 3 seconds, then twice as long each time, up to a minute; and at once after the next change.
   */
  function sync() {
    if (running) {
      again = true;
      return running;
    }
    clearTimeout(timer);
    due = Infinity;
    running = (async () => {
      let failed = null;
      try {
        await alone(async () => {
          do await round();
          while (again);
        });
      } catch (error) {
        failed = error;
      }
      Object.assign(state, { failed, offline: failed?.status === 0, signedOut: failed?.status === 401 });
      tries = failed ? tries + 1 : 0;
    })().finally(() => {
      running = null;
      changed({ beats: true, sounds: true });
      if (state.failed) soon(Math.min(60_000, 1500 * 2 ** tries));
      else if (unsent()) soon(3000);
    });
    return running;
  }

  /** What the server would not take and is here alone: beats and sounds. */
  const only = () => [...beats.values()].filter((e) => dirty(e) && refused(e)).length + [...sounds.values()].filter((s) => s.refused && !s.gone).length;
  const unsent = () => [...beats.values()].filter((e) => dirty(e) && !refused(e) && !theirs(e)).length + [...sounds.values()].filter((s) => (!s.sent || s.renamed || s.gone) && !s.refused && !theirs(s)).length;

  function add(beat, instead) {
    const id = crypto.randomUUID();
    const e = { id, beat, base: null, version: 0, at: now(), by: remote.person(), ...(instead && { instead }) };
    beats.set(id, e);
    keep(e);
    soon();
    return id;
  }

  return {
    state,
    sync,
    unsent,
    only,
    /** What waits here for somebody else to sign in again. */
    others: () => [...beats.values(), ...sounds.values()].filter((x) => theirs(x) && !x.gone).length,
    /** Something not sent yet that the device had no room to keep. */
    unkept: () => [...unkept].some((id) => (beats.has(id) ? dirty(beats.get(id)) : sounds.get(id)?.sent === false)),
    /** Shows what this device has, before anything is asked of the server. What was refused is tried once more at each opening. */
    async open() {
      for (const e of await disk.all('beats').catch(() => [])) beats.set(e.id, { ...e, seen: e.beat, refused: undefined });
      for (const s of await disk.all('sounds').catch(() => [])) sounds.set(s.id, { ...s, refused: undefined });
    },
    /** Another window wrote something: its changes are taken in here. */
    async heard(id) {
      const [heard, got] = await Promise.all([disk.all('sounds'), disk.all('beats')]).catch(() => [[], []]);
      const sound = heard.find((s) => s.id === id);
      if (sound) sounds.set(id, sound);
      const kept = got.find((e) => e.id === id);
      const e = beats.get(id);
      if (kept && !e) beats.set(id, { ...kept, seen: kept.beat });
      else if (!kept && e && !dirty(e)) beats.delete(id);
      else if (kept && (kept.gone || !same(kept.beat, e.seen))) {
        const ahead = kept.version > e.version && { base: kept.base, version: kept.version };
        Object.assign(e, { beat: merge(e.seen ?? kept.beat, e.beat, kept.beat), seen: kept.beat, gone: kept.gone }, ahead);
      } else if (!sound) return;
      changed({ beats: true, sounds: true });
    },
    beats: () => [...beats.values()].filter((e) => !e.gone).sort((a, b) => b.at - a.at),
    /** The beat, or the one its work went on in when it was deleted elsewhere. */
    beat: (id) => (beats.get(id)?.gone ? undefined : (beats.get(id) ?? [...beats.values()].find((e) => e.instead === id))),
    add,
    change(id, beat) {
      const e = beats.get(id);
      if (!e || same(e.beat, beat)) return;
      Object.assign(e, { beat, at: now() });
      keep(e);
      soon();
    },
    remove(id) {
      const e = beats.get(id);
      if (!e) return;
      e.gone = true;
      keep(e);
      changed({ beats: true });
      soon(0);
    },

    sounds: () => [...sounds.values()].filter((s) => !s.gone).sort((a, b) => b.at - a.at),
    sound: (id) => (sounds.get(id)?.gone ? undefined : sounds.get(id)),
    addSound(name, bytes, { start, end }) {
      const s = { start, end, id: crypto.randomUUID(), file: crypto.randomUUID(), name, bytes, version: 0, sent: false, at: now(), by: remote.person() };
      sounds.set(s.id, s);
      keepSound(s);
      soon();
      return s.id;
    },
    rename(id, name) {
      const s = sounds.get(id);
      if (!s || !name || s.name === name) return;
      Object.assign(s, { name, renamed: now(), refused: undefined });
      keepSound(s);
      soon();
    },
    removeSound(id) {
      const s = sounds.get(id);
      if (!s) return;
      s.gone = true;
      keepSound(s);
      changed({ sounds: true });
      soon(0);
    },
    /** The bytes of a sound, fetched once and then kept here. Throws when they cannot be had now. */
    async bytes(id) {
      const s = sounds.get(id);
      if (!s?.file) throw Object.assign(new Error('This sound has no recording.'), { status: 404 });
      if (!s.bytes) {
        s.bytes = await remote.download(s.file);
        keepSound(s);
      }
      return s.bytes;
    },
  };
}

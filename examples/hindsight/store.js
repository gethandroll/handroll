// The journal on this device, and how it gets to Handroll and back. Three rules keep every word:
//
// 1. A change is a draft here from its first letter until Handroll has said that it holds it.
// 2. One thing at a time goes between here and Handroll, a read or a write. A write is noted down before it is sent and
//    repeated just as it was, with the same key, until there is an answer, so it is made once and nothing overtakes it.
// 3. A record is only changed from the words this device began with. Where it reads otherwise by now, it was changed
//    elsewhere: it stays as it is, and what was written here becomes a line of its own on that day.
//
// `records` is what Handroll holds, as last heard. A draft has a place, "line/<record>" or, for an entry brought in,
// "old/<record>/<entry>", and is `{day, text, photo, base, main, at, sending, out}`: `base` is what it was begun from, null for
// something new, `main` that it was typed in the day's page, `out` that it is to be taken out.
import { settled } from './rules.js';

const DRAFT = 'hindsight.draft.';
const NOTE = 'hindsight.note.';
const PERSON = 'hindsight.person';
const bare = (data) => ({ text: data?.text ?? '', photo: data?.photo ?? null });
const same = (a, b) => (a?.text ?? '') === (b?.text ?? '') && (a?.photo ?? null) === (b?.photo ?? null);
const blank = (line) => !line.text.trim() && !line.photo;
/** The same whatever order an object's keys are in. */
const flat = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
/** No answer yet, rather than a no: the same request is made again later. */
const later = (status) => status >= 500 || [401, 408, 429].includes(status);

/**
 * An entry's name in its record: what the other journal calls it, or where that is missing or not its own, all that
 * never changes about it. Never its number: when one before it is taken out, that is another entry's.
 */
function nameOf(data, i) {
  const { keys, days, times, moments, photos, photo_of } = data;
  if (keys[i] && keys.indexOf(keys[i]) === keys.lastIndexOf(keys[i])) return keys[i];
  const about = (k) => JSON.stringify([keys[k] ?? '', days[k], times[k] ?? '', moments[k] ?? 0, photos.filter((_, n) => photo_of[n] === k)]);
  const name = about(i);
  return `#${name}${days.slice(0, i).filter((_, k) => about(k) === name).length || ''}`;
}

/**
 * `ask` is Handroll (server.js). `storage` is localStorage or null, `shelf` a slow place for the whole journal (`get()`, `set(value)`),
 * and `photos` for pictures not yet sent (`get(id)`, `drop(id)`). `changed()` says there is something new to show, and
 * `told(what, day)` what a person should know: 'both' (changed elsewhere too, and what was written here is a line of its own),
 * 'stays' (something taken out here was changed elsewhere) and 'photo' (Handroll will not take it).
 */
export function createStore({ ask, storage = null, shelf = null, photos = null, locks = null, changed, told = () => {}, wait = 20_000 }) {
  const records = new Map();
  const memory = new Map(); // drafts the browser has no room for: newer than what it kept of them
  const notes = new Map(); // and what was typed in a box, likewise
  let person = null;
  let loaded = false; // read from Handroll since the page opened
  let met = false; // Handroll said who is signed in
  let cut = false; // the last question met no network at all
  let known = false; // something to show, if only from the last time
  let failure = null;
  let trouble = null; // `{place, message}`: Handroll will not take this as it is
  let holding = () => false;

  // ---- drafts ----
  // They carry the name of who wrote them: on a device two people use, nothing is sent as somebody else's.
  try {
    person = storage?.getItem(PERSON) ?? null;
  } catch {}
  const prefix = () => `${DRAFT}${person ?? ''}.`;
  const main = new Map(); // by day, the place of the line in the page
  let index = null; // what there is by day, made anew after a change
  const typed = new Set(); // places a person wrote in since the page opened
  // Drafts of an earlier time stay shut until it is known who is here, as another person may have signed in since. The day
  // says that there are some. They open once Handroll names the same person, once there is plainly no network, or for who
  // says that they are theirs. Handroll merely being slow opens nothing. What is typed meanwhile is kept with a note of
  // what it was typed over (`over`), and joined to them then.
  const shut = new Set();
  const readDraft = (place) => (shut.has(place) ? null : kept(place));
  const kept = (place) => {
    if (memory.has(prefix() + place)) return memory.get(prefix() + place);
    try {
      const kept = storage?.getItem(prefix() + place);
      if (kept) return JSON.parse(kept);
    } catch {}
    return null;
  };
  const writeDraft = (place, draft) => {
    memory.set(prefix() + place, draft);
    try {
      storage?.setItem(prefix() + place, JSON.stringify(draft));
      if (storage) memory.delete(prefix() + place);
    } catch {} // full or refused: it is in memory, which the page says, and sent as ever
    index = null;
  };
  const dropDraft = (place) => {
    memory.delete(prefix() + place);
    try {
      storage?.removeItem(prefix() + place);
    } catch {}
    index = null;
  };
  const drafts = () => {
    const names = new Set(memory.keys());
    try {
      for (let i = 0; i < (storage?.length ?? 0); i++) names.add(storage.key(i));
    } catch {}
    const places = [...names].filter((name) => name.startsWith(prefix())).map((name) => name.slice(prefix().length));
    return places.filter((place) => !shut.has(place)).map((place) => [place, readDraft(place)]).sort(([, a], [, b]) => a.at - b.at);
  };
  for (const [place] of drafts()) shut.add(place);
  let opened = new Map(); // drafts as they were when they were shown to somebody Handroll has not named
  /** Opens what was shut. What was typed over it goes on after it. */
  function release() {
    if (!shut.size) return;
    const places = [...shut];
    shut.clear();
    index = null;
    if (!met) opened = new Map(places.map((place) => [place, readDraft(place)]));
    for (const [place, { over, ...draft }] of drafts()) {
      if (!over) continue;
      const older = readDraft(over.place);
      // Typed inside the words that were there, not after them: it stays a line of its own.
      if (!older || !draft.text.startsWith(over.text)) {
        writeDraft(place, draft);
        continue;
      }
      const more = draft.text.slice(over.text.length);
      dropDraft(place);
      writeDraft(over.place, { ...older, text: over.text || !older.text || !more ? older.text + more : `${older.text}\n${more}`, photo: draft.photo === over.photo ? older.photo : draft.photo });
      typed.add(over.place);
      if (main.get(draft.day) === place) main.set(draft.day, over.place);
    }
    touch();
  }
  /**
   * Handroll said who is here. When it is another than the device remembers, what was typed since the page opened is
   * theirs, unless the page had already met the other one; the rest waits for its writer. Nobody remembered: it is theirs.
   */
  function meet(who) {
    if (!who) return;
    const early = !met;
    met = true;
    if (who === person || person === null) release();
    if (who === person) return;
    shut.clear();
    index = null;
    const own = person === null ? drafts().map(([place]) => place) : early ? [...typed] : [];
    typed.clear();
    const moved = [];
    for (const place of own) {
      const draft = readDraft(place);
      if (!draft) continue;
      dropDraft(place);
      const { over, ...rest } = draft;
      const before = person !== null && opened.get(place);
      if (before) {
        // Shown while there was no network, and typed after: the other's words stay theirs.
        const more = draft.text.startsWith(before.text);
        writeDraft(place, more ? before : draft);
        if (more && draft.text.length > before.text.length) moved.push([`line/${crypto.randomUUID()}`, { day: draft.day, text: draft.text.slice(before.text.length).trim(), photo: null, base: null, main: draft.main, at: draft.at }]);
      } else if (over && records.has(over.place.slice(5))) moved.push([over.place, { ...rest, base: { text: over.text, photo: over.photo } }]);
      else moved.push([place, rest]);
    }
    person = who;
    try {
      storage?.setItem(PERSON, who);
    } catch {}
    index = null;
    for (const [place, draft] of moved) {
      writeDraft(place, draft);
      typed.add(place);
      if (draft.main) main.set(draft.day, place);
    }
  }

  // ---- what there is ----
  const touch = () => {
    index = null;
    changed();
  };
  function byDay() {
    if (index) return index;
    index = new Map();
    const at = (day) => index.get(day) ?? index.set(day, { lines: [], old: [] }).get(day);
    const mine = new Map(drafts());
    const under = new Set([...mine.values()].map((draft) => draft.over?.place)); // shown with what is typed over it
    const line = (place, day, draft, record) => {
      const it = draft ?? bare(record.data);
      if (!day || draft?.out || under.has(place)) return;
      at(day).lines.push({ place, day, text: it.text, photo: it.photo, photos: it.photo ? [it.photo] : [], record, main: !!draft?.main, unsent: !!draft, frail: memory.has(prefix() + place), time: '', line: true });
    };
    for (const r of [...records.values()].sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1))) {
      if (r.kind === 'line') {
        line(`line/${r.id}`, settled(r.data.day), mine.get(`line/${r.id}`), r);
        continue;
      }
      // An agent can write one of these too, so a list shorter than the days leaves a gap and nothing else.
      const { days, times, moments, zones, texts, photos: files, photo_of, source, keys } = r.data;
      days.forEach((said, i) => {
        const place = `old/${r.id}/${nameOf(r.data, i)}`;
        const draft = mine.get(place);
        const day = settled(said);
        if (!day || draft?.out) return;
        const text = draft?.text ?? texts[i] ?? '';
        at(day).old.push({ place, day, key: keys[i] || `${r.id}-${i}`, source, time: times[i] ?? '', moment: moments[i], zone: zones[i] ?? '', text, photos: files.filter((_, k) => photo_of[k] === i) });
      });
    }
    for (const [place, draft] of mine) if (place.startsWith('line/') && !records.has(place.slice(5))) line(place, draft.day, draft);
    for (const d of index.values()) d.old.sort((a, b) => (a.time < b.time ? -1 : 1));
    return index;
  }
  /** One day: the line to write in, other lines that landed beside it, and what was brought in. */
  function day(d) {
    const { lines = [], old = [] } = byDay().get(d) ?? {};
    const own = lines.find((l) => l.place === main.get(d)) ?? lines.find((l) => l.main) ?? lines[0];
    const waits = [...shut].map((place) => [place, kept(place)]).filter(([, draft]) => draft?.day === d);
    return { day: d, waits: waits.length > 0, text: '', photo: null, unsent: false, frail: false, ...own, twins: lines.filter((l) => l !== own && !blank(l)), old };
  }
  /** Writes down what a day says now, on this device. */
  function write(d, patch) {
    const now = day(d);
    // An older draft of this line may be shut still: it is not written over, but typed over.
    const older = now.waits && [...shut].find((p) => {
      const draft = kept(p); // none when another window has sent it meanwhile
      return now.place ? p === now.place : draft?.day === d && draft.main && !draft.over;
    });
    const over = older ? { place: older, text: now.text, photo: now.photo } : undefined;
    const place = now.place && !over ? now.place : `line/${crypto.randomUUID()}`;
    typed.add(place);
    const draft = readDraft(place) ?? { day: d, text: now.text, photo: now.photo, base: now.record && !over ? bare(now.record.data) : null, at: Date.now(), over };
    const next = { ...draft, ...patch, main: true };
    main.set(d, place);
    // While an older wording is on its way out, going back to the start is a change too.
    if (same(next, next.over ?? next.base) && !next.sending) dropDraft(place);
    else writeDraft(place, next);
  }
  /** Words on their own, beside whatever the day holds. */
  function another({ day: d, text, photo = null, main: page = false }, from) {
    const place = `line/${crypto.randomUUID()}`;
    if (!from || typed.has(from)) typed.add(place);
    writeDraft(place, { day: d, text, photo, base: null, main: page, at: Date.now() });
    if (page) main.set(d, place);
  }
  /** All of a day as one: its words, and its photos. */
  function whole(d) {
    const { lines = [], old = [] } = byDay().get(d) ?? {};
    const pieces = [...lines, ...old];
    return { day: d, text: pieces.map((p) => p.text.trim()).filter(Boolean).join('\n'), photos: pieces.flatMap((p) => p.photos) };
  }
  const days = () => [...byDay()].filter(([, { lines, old }]) => [...lines, ...old].some((l) => l.text.trim() || l.photos.length)).map(([d]) => d).sort();

  // ---- one thing at a time ----
  let tail = Promise.resolve();
  /** Runs `does` once everything before it is done, in this window and in the others. */
  const turn = (does) => {
    const run = () => (locks ? locks.request('hindsight', does) : does());
    const done = tail.then(run);
    tail = done.catch(() => {});
    return done;
  };
  const by = () => (person ? { 'handroll-by': person } : {});
  /** A write, made once however often it is sent. `{status, body}`; it throws when there is no answer. */
  async function make({ method, path, body, key }) {
    const res = await ask(method, path, body, { 'idempotency-key': key, ...by() });
    // Refused because somebody else has signed in here: not an answer to what was written.
    if (res.person && person && res.person !== person && res.status === 409) {
      meet(res.person);
      throw new Error('Somebody else is signed in on this device now.');
    }
    if (later(res.status)) throw Object.assign(new Error('Handroll did not answer.'), { status: res.status });
    return res;
  }
  const put = async () => {
    // Before a draft goes, so that the line is on the device one way or the other. A shelf that hangs holds nothing up.
    if (shelf) await Promise.race([shelf.set([...records.values()]).catch(() => {}), new Promise((r) => setTimeout(r, 2000))]);
  };
  const keep = (record) => {
    if (record.deleted) records.delete(record.id);
    else records.set(record.id, record);
    index = null;
  };

  /** What Handroll holds at a place: `{record, i, theirs}`, `i` being the entry's number in its record, or nothing. */
  function held(place) {
    const [kind, id] = place.split('/', 2);
    const record = records.get(id);
    if (!record) return {};
    if (kind === 'line') return { record, theirs: bare(record.data) };
    const name = place.slice(kind.length + id.length + 2);
    const i = record.data.days.findIndex((_, k) => nameOf(record.data, k) === name);
    return i < 0 ? {} : { record, i, theirs: bare({ text: record.data.texts[i] }) };
  }
  /** A record's data with one entry changed, or taken out; null when nothing is left in it. */
  function entries(data, i, text) {
    const { days: all, times, moments, zones, texts, keys, photos: files, photo_of } = data;
    if (text !== null) return { ...data, texts: all.map((_, k) => (k === i ? text : (texts[k] ?? ''))) };
    if (all.length === 1) return null;
    const but = (list) => list.filter((_, k) => k !== i);
    const lists = { days: but(all), times: but(times), moments: but(moments), zones: but(zones), texts: but(texts), keys: but(keys) };
    return { ...data, ...lists, photos: files.filter((_, k) => photo_of[k] !== i), photo_of: photo_of.filter((n) => n !== i).map((n) => (n > i ? n - 1 : n)) };
  }

  /** The next write for a draft, or null when there is none to make: it is done, or has become a line of its own. */
  function planned(place, draft) {
    const { record, i, theirs } = held(place);
    const want = draft.out ? bare() : bare(draft);
    if (!record && draft.base && !loaded) return null; // not read yet
    const done = record ? !draft.out && same(want, theirs) : draft.out || blank(want);
    if (done || (draft.base && !draft.out && same(want, draft.base))) return void dropDraft(place);
    if (record ? !same(theirs, draft.base) : draft.base) {
      // Changed or taken out elsewhere. Rule 3.
      dropDraft(place);
      const own = { text: want.text === draft.base?.text ? '' : want.text, photo: want.photo === draft.base?.photo ? null : want.photo };
      if (draft.out || blank(own)) {
        if (record) told('stays', draft.day);
      } else {
        another({ ...own, day: draft.day, main: draft.main && !!own.text }, place);
        told('both', draft.day);
      }
      return null;
    }
    const key = crypto.randomUUID();
    const path = record && `/api/records/${record.id}`;
    const data = i === undefined ? (blank(want) ? null : { day: draft.day, text: want.text, ...(want.photo && { photo: want.photo }) }) : entries(record.data, i, draft.out ? null : want.text);
    if (!record) return { method: 'POST', path: '/api/records', body: { kind: 'line', id: place.slice(5), data }, key, saved: want };
    const saved = draft.out ? null : want; // null: once it is out the draft is done, and must not take out another
    if (!data) return { method: 'DELETE', path: `${path}?version=${record.version}`, key, saved: null };
    return { method: 'PUT', path, body: { data, version: record.version }, key, saved };
  }

  /** Of entries alike in all but their words, those after one taken out move up by one, and what was changed in them with them. */
  function renumber(place) {
    const [, alike, n] = /^(old\/[^/]+\/#\[.*\])(\d*)$/s.exec(place) ?? [];
    if (!alike) return;
    for (const [other, draft] of drafts().sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))) {
      const m = other.startsWith(alike) ? other.slice(alike.length) : '';
      if (!/^\d+$/.test(m) || Number(m) <= Number(n)) continue;
      dropDraft(other);
      writeDraft(`${alike}${Number(m) - 1 || ''}`, draft);
      send();
    }
  }

  const uploaded = new Set();
  /** Sends one draft. */
  async function save(place) {
    for (let tries = 0; tries < 6; tries++) {
      const draft = readDraft(place);
      if (!draft) return;
      const sending = draft.sending ?? planned(place, draft);
      if (!sending) return;
      if (!draft.sending) writeDraft(place, { ...draft, sending });
      const id = place.split('/', 2)[1];
      const photo = sending.saved?.photo;
      let res;
      if (photo && !uploaded.has(photo)) {
        const blob = await photos?.get(photo).catch(() => null);
        if (blob) res = await make({ method: 'PUT', path: `/api/files/${photo}?kind=line`, body: blob, key: photo });
        if (!res || res.status < 300) uploaded.add(photo);
      }
      if (!res || res.status < 300) res = await make(sending);
      const { status, body } = res;
      const now = body?.error?.current;
      // The answer to an earlier sending was lost: what is there is what was sent.
      const landed = now && (sending.body ? !now.deleted && flat(now.data) === flat(sending.body.data) : now.deleted);
      const record = status < 300 ? body.record : landed ? now : null;
      const { sending: _, ...rest } = readDraft(place) ?? draft;
      if (!record) {
        writeDraft(place, rest);
        if (now) keep(now);
        else if (status === 404) records.delete(id);
        else if (photo && photo !== rest.base?.photo && body?.error?.code !== 'quota') {
          // The words are not held up by a photo Handroll will not take.
          writeDraft(place, { ...rest, photo: rest.photo === photo ? (rest.base?.photo ?? null) : rest.photo });
          await photos?.drop(photo).catch(() => {});
          told('photo', rest.day);
        } else if (JSON.stringify(sending.body ?? '').length > 250_000) throw Object.assign(new Error('It is too long for one day. A line holds some 200,000 letters: move a part of it to another day.'), { status });
        else throw Object.assign(new Error(body?.error?.code === 'quota' ? body.error.message : 'Handroll refused it. Change something in it and it is tried again.'), { status });
        continue;
      }
      keep(record);
      await put();
      if (photo) await photos?.drop(photo).catch(() => {});
      // What was typed meanwhile goes on from what was just saved.
      const { sending: __, ...more } = readDraft(place) ?? draft;
      if (sending.saved) {
        if (same(more, sending.saved) && !more.out) dropDraft(place);
        else {
          writeDraft(place, { ...more, base: sending.saved });
          if (!holding(place)) continue;
        }
      } else {
        dropDraft(place); // a record that is gone takes no more words: they are a new one
        if (!more.out && !blank(more)) another(more, place);
        renumber(place);
      }
      return;
    }
  }

  let retry;
  /** Sends every draft but the one being typed in. One that is refused never keeps the others back. */
  async function sendAll() {
    clearTimeout(retry);
    trouble = null;
    const seen = new Set();
    for (let place; (place = drafts().find(([p, draft]) => !seen.has(p) && !draft.over && !holding(p))?.[0]); ) {
      seen.add(place);
      try {
        await save(place);
      } catch (error) {
        if (error.status < 500 && !later(error.status)) trouble = { place, message: error.message };
        else {
          retry = setTimeout(sync, wait);
          break;
        }
      }
      touch();
    }
    touch();
  }
  /** Reads everything. True when Handroll answered; without that, what is here stays. */
  async function readAll() {
    try {
      const fresh = new Map();
      for (const kind of ['line', 'old']) {
        const page = async (cursor) => {
          const res = await ask('GET', `/api/records?kind=${kind}&limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
          if (res.status >= 300) throw new Error(res.body?.error?.message ?? 'Handroll did not answer.');
          meet(res.person);
          for (const r of res.body.records) fresh.set(r.id, r);
          return res.body.cursor;
        };
        let cursor = await page();
        const long = !!cursor;
        while (cursor) cursor = await page(cursor);
        // A record changed meanwhile moved to the front, past the pages still to come.
        if (long) await page();
      }
      records.clear();
      for (const [id, r] of fresh) records.set(id, r);
      loaded = known = true;
      failure = null;
      cut = false;
    } catch (error) {
      failure = error;
      cut = error instanceof TypeError; // as fetch says it
      if (cut) release();
      touch();
      return false;
    }
    touch();
    await put();
    return true;
  }
  let sync = () => {};
  /** Asked for many times while something is going on, it is done once after. */
  const once = (does) => {
    let next = null;
    return () =>
      (next ??= turn(() => {
        next = null;
        return does();
      }));
  };
  const send = once(sendAll);
  const load = once(async () => {
    const read = await readAll();
    await sendAll();
    // Until Handroll says who is here, what is shut waits for it alone.
    if (!read && shut.size) retry = setTimeout(sync, wait);
    return read;
  });
  sync = load;

  /** For an import, where a person waits: the same request again, a few times, before it is given up. */
  async function insist(request) {
    for (let tries = 0; ; tries++) {
      try {
        return await make(request);
      } catch (error) {
        if (tries >= 4) throw error;
        await new Promise((r) => setTimeout(r, error.status === 429 ? 61_000 : 3000));
      }
    }
  }
  const refused = ({ status, body }) => {
    if (status >= 300) throw Object.assign(new Error(body?.error?.message ?? 'Handroll refused it.'), { code: body?.error?.code, refused: true });
  };

  return {
    async start() {
      const kept = await shelf?.get().catch(() => null);
      if (kept && !loaded) {
        for (const r of kept) records.set(r.id, r);
        known = true;
        touch();
      }
      return load();
    },
    load,
    send,
    /** The person here says that the words waiting are theirs. */
    claim: release,
    /** Another window wrote a draft, or is done with one. */
    heard(key, gone) {
      if (!key?.startsWith(DRAFT)) return;
      touch();
      if (gone) load();
    },
    /** `fn(place)` says which draft is not to be sent yet. */
    hold: (fn) => (holding = fn),
    day,
    whole,
    days,
    get ready() {
      return known;
    },
    get failure() {
      return known ? null : failure;
    },
    get trouble() {
      return trouble;
    },
    unsent: () => drafts().length,
    /** The ids of the photos some draft names, whoever wrote it. */
    waiting() {
      const ids = [...memory.values()].flatMap((d) => [d.photo, d.sending?.saved?.photo]);
      try {
        for (let i = 0; i < (storage?.length ?? 0); i++) {
          if (!storage.key(i).startsWith(DRAFT)) continue;
          const draft = JSON.parse(storage.getItem(storage.key(i)));
          ids.push(draft.photo, draft.sending?.saved?.photo);
        }
      } catch {}
      return new Set(ids.filter(Boolean));
    },
    write,
    /**
     * Changes a line beside the day's own or something brought in, as `day` gives them: `{text}`, `{photo}`, or `{out: true}` to
     * take it out. `from` is the text the change was begun from, which may be a while ago.
     */
    async change(piece, patch, from = piece.text) {
      if (shut.size) await load();
      if (shut.has(piece.place)) return patch.text?.trim() && another({ day: piece.day, text: patch.text }), touch();
      const { place } = piece;
      const { theirs } = held(place);
      const draft = readDraft(place) ?? { day: piece.day, ...bare(theirs), base: theirs ?? null, at: Date.now() };
      if ((!theirs && !readDraft(place)) || draft.text !== from) {
        if (patch.text?.trim()) another({ day: piece.day, text: patch.text });
        told(patch.text?.trim() ? 'both' : 'stays', piece.day);
      } else {
        typed.add(place);
        writeDraft(place, { ...draft, ...patch });
      }
      touch();
      return send();
    },
    /**
     * What was typed in a box and not saved, by place: given a value it is kept, given null it goes. It is its writer's
     * alone, as a draft is, so before anything is read Handroll is asked who is here. While that is not known it answers
     * undefined where something is kept, which is neither to be shown nor written over.
     */
    async note(place, value) {
      if (value === undefined && !met) await load();
      const name = `${NOTE}${person ?? ''}.${place}`;
      if (value === undefined && !met && !cut) return storage?.getItem(name) ? undefined : null;
      if (value === undefined && notes.has(name)) return notes.get(name);
      notes.delete(name);
      try {
        if (value) storage?.setItem(name, JSON.stringify(value));
        else if (value === null) storage?.removeItem(name);
        else return JSON.parse(storage?.getItem(name) ?? 'null');
      } catch {
        if (value) notes.set(name, value);
      }
      return null;
    },
    /** What the entries here are called and when they were written, `{key, moment}`, so that none comes in twice. A line made here has no moment. */
    known: () => [...records.values()].flatMap((r) => (r.kind === 'old' ? r.data.keys.map((key, i) => ({ key, moment: r.data.moments[i] })) : [{ key: r.id.replaceAll('-', '').toUpperCase() }])),
    /** What was brought in, newest first: `{batch, sources, at, entries, records}`. */
    batches() {
      const out = new Map();
      for (const r of records.values()) {
        if (r.kind !== 'old') continue;
        const b = out.get(r.data.batch) ?? { batch: r.data.batch, sources: [], at: r.data.at, entries: 0, records: [] };
        if (!b.sources.includes(r.data.source)) b.sources.push(r.data.source);
        b.entries += r.data.days.length;
        b.records.push(r);
        out.set(b.batch, b);
      }
      return [...out.values()].sort((a, b) => b.at - a.at);
    },
    /** Sends a picture for something brought in, and gives its id. */
    upload: (blob) =>
      turn(async () => {
        const id = crypto.randomUUID();
        refused(await insist({ method: 'PUT', path: `/api/files/${id}?kind=old`, body: blob, key: id }));
        return id;
      }),
    bring: (data) =>
      turn(async () => {
        const id = crypto.randomUUID();
        const res = await insist({ method: 'POST', path: '/api/records', body: { kind: 'old', id, data }, key: id });
        const record = res.body.record ?? res.body.error?.current;
        if (!record) refused(res);
        keep(record);
        await put();
        touch();
      }),
    /** Takes one record of a batch out again, as it is by now. */
    takeOut: ({ id }) =>
      turn(async () => {
        for (let tries = 0; records.has(id) && tries < 5; tries++) {
          const { version } = records.get(id);
          const res = await insist({ method: 'DELETE', path: `/api/records/${id}?version=${version}`, key: `${id}-${version}` });
          const now = res.body.error?.current;
          if (res.status < 300 || res.status === 404) records.delete(id);
          else if (now) keep(now);
          else refused(res);
        }
        for (const [place] of drafts()) if (place.startsWith(`old/${id}/`)) dropDraft(place);
        await put();
        touch();
      }),
  };
}

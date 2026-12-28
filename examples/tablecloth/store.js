// What this phone knows and what it still has to send. A round that is over is written down here before anything is sent,
// under an id made here, and stays written down until Handroll is known to have it: so a phone with no signal, a write
// that hangs, an answer that never came and an app closed at any moment lose nothing. Sent twice, it is the same record.
//
// There are two things to keep in step. Rounds are only ever added, so the practice of two phones adds up. The settings
// are one record: a change to them is kept as the fields it changes, and is made again on what is there now when another
// phone was first.
import { BY_HEART, HIGHEST, LOWEST, dayOf, tablesOf } from './facts.js';

const AT = 'tablecloth.';
const ROUND = `${AT}round.`; // one entry for each round not known to have arrived
const FIELD = `${AT}field.`; // one for each field of the settings changed and not saved
const TABLE = 'table:';
const KNOWN = `${AT}known`; // the records as last read
const NOW = `${AT}now`; // the round going on
const RETRY = 20_000;
const HOUR = 36e5;

/** What the phone keeps. Where it keeps nothing, as some private windows do, it lasts until the page closes and `keeps` is false. */
export function keeper(storage) {
  const held = new Map();
  const box = {
    keeps: true,
    get(key) {
      if (held.has(key)) return held.get(key);
      try {
        return JSON.parse(storage.getItem(key));
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        storage.setItem(key, JSON.stringify(value));
        held.delete(key);
      } catch {
        // Full, or refused. The copy of what Handroll has can go: it is read again.
        try {
          storage.removeItem(KNOWN);
          if (key !== KNOWN) storage.setItem(key, JSON.stringify(value));
          held.delete(key);
        } catch {
          held.set(key, value);
          box.keeps = false;
        }
      }
    },
    drop(key) {
      held.delete(key);
      try {
        storage.removeItem(key);
      } catch {}
    },
    keys(start) {
      const keys = new Set(held.keys());
      try {
        for (let i = 0; i < storage.length; i++) keys.add(storage.key(i));
      } catch {}
      return [...keys].filter((key) => key.startsWith(start));
    },
  };
  return box;
}

const text = (value, most) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : '');

/** The settings as the app uses them, whatever the record holds. */
export function settingsOf(data = {}) {
  const upto = data.upto === 10 ? 10 : HIGHEST;
  const seconds = Number(data.by_heart_seconds);
  return {
    name: text(data.name, 30),
    note: text(data.note, 140),
    upto,
    tables: tablesOf(data.tables, upto),
    byHeart: seconds >= 2 && seconds <= 60 ? seconds : BY_HEART,
  };
}

const whole = (n) => Number.isInteger(n) && n >= LOWEST && n <= HIGHEST;

/**
 * Settings with some changes made. A field is replaced. A change `table:7` takes one table on or off, so that two phones that
 * each change another table both have their way. Taking the last one off is no change: none would mean all.
 */
export function changedBy(data, change) {
  const next = { ...data };
  for (const [key, value] of Object.entries(change)) {
    if (!key.startsWith(TABLE)) {
      next[key] = value;
      continue;
    }
    const { upto } = settingsOf({ ...data, ...change });
    const others = tablesOf(next.tables, upto).filter((t) => t !== Number(key.slice(TABLE.length)));
    if (value || others.length) next.tables = value ? tablesOf([...others, Number(key.slice(TABLE.length))], upto) : others;
  }
  return next;
}

/**
 * A round's record as the rules read it, or null when it holds no answer that can be. Its day is the one written in it. One
 * that cannot be read, or lies more than a day after Handroll got the record, is the day Handroll got it.
 */
export function roundOf(record) {
  const { at, answers, by_heart_seconds: limit } = record.data ?? {};
  const good = (Array.isArray(answers) ? answers : []).filter((x) => x && whole(x.a) && whole(x.b));
  if (!good.length) return null;
  const got = record.created ?? NaN;
  const time = Date.parse(at);
  const day = dayOf(at);
  const wrong = Number.isNaN(day) || time > got + 24 * HOUR;
  const there = new Date(got);
  return {
    id: record.id,
    time: wrong ? got : time,
    day: wrong ? Date.UTC(there.getFullYear(), there.getMonth(), there.getDate()) / 864e5 : day,
    byHeart: limit >= 2 && limit <= 60 ? limit : BY_HEART,
    answers: good,
  };
}

/** This moment as a record holds it: the time on the phone's clock, and how far that is from UTC. */
export function stamp(time) {
  const d = new Date(time);
  const off = -d.getTimezoneOffset();
  const two = (n) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  return `${day}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}${off < 0 ? '-' : '+'}${two(off / 60)}:${two(off % 60)}`;
}

/** A record id that is always the same for one app, so that two phones cannot make the settings twice. */
export async function idFor(name) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name)));
  hash[6] = (hash[6] & 0x0f) | 0x40;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = Array.from(hash.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/**
 * Sends a write to the app's own host. The data client picks a new id at each `create`, so a round sent twice would be
 * two; here the id is the caller's. `now` goes past Handroll's queue: the write arrives at once or fails.
 */
async function request(method, path, body, now) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: { 'content-type': 'application/json', 'idempotency-key': now ? crypto.randomUUID() : body.id },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(RETRY),
      ...(now && { cache: 'no-store' }),
    });
  } catch {
    throw Object.assign(new Error('There is no connection.'), { status: 0, code: 'offline' });
  }
  const answer = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(answer?.error?.message ?? `HTTP ${res.status}`), answer?.error, { status: res.status });
  return answer;
}

/** Whether Handroll itself answers, not the copy its worker keeps on the phone. */
async function answers() {
  const res = await fetch('/api/me', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).catch(() => null);
  return res?.status ?? 0;
}

export function createStore(handroll, { changed, storage, host, send = request, live = answers, now = Date.now, later = setTimeout }) {
  const box = keeper(storage);
  let known = new Map((box.get(KNOWN) ?? []).map((r) => [r.id, r]));
  const state = { read: box.get(KNOWN) !== null, failed: false, signedOut: false, refused: null, full: null };
  const landed = new Map(); // what this page saw saved, by when: a reading that began before may lack it
  const queued = new Set(); // rounds Handroll's own queue has: it sends them, and a reading tells when they are there
  let reading = null;
  let again = false;
  let sending = null;
  let wanted = false; // something new to send came while sending
  let timer = 0;

  const waiting = () => box.keys(ROUND).map((key) => ({ id: key.slice(ROUND.length), data: box.get(key) }));
  const patch = () => Object.fromEntries(box.keys(FIELD).map((key) => [key.slice(FIELD.length), box.get(key)?.value]));
  /** Settings records, the one changed last at the end. The app makes one; an agent may have made another. */
  const setups = () => [...known.values()].filter((r) => r.kind === 'settings').sort((x, y) => x.updated - y.updated || (x.id < y.id ? -1 : 1));
  const keep = () => box.set(KNOWN, [...known.values()]);

  const hold = (record) => {
    if (!(known.get(record.id)?.version > record.version)) known.set(record.id, record);
    landed.set(record.id, now());
  };
  const arrived = (id) => {
    box.drop(ROUND + id);
    queued.delete(id);
  };

  /** Reads every record, page by page. What Handroll's worker answers offline can be old, so then nothing known is given up. */
  async function readAll() {
    const began = now();
    const found = [];
    try {
      for (const kind of ['round', 'settings']) {
        let cursor;
        do {
          const page = await handroll.records.list({ kind, limit: 200, cursor });
          found.push(...page.records);
          cursor = page.cursor;
        } while (cursor);
      }
    } catch (error) {
      state.failed = true;
      if (error.status === 401) state.signedOut = true;
      return;
    }
    const slow = now() - began > 4500; // the worker gives up on the server after five seconds
    const status = await live();
    state.signedOut = status === 401;
    state.failed = false;
    state.read = true;
    const next = new Map(status === 200 && !slow ? [...known].filter(([id]) => landed.get(id) >= began) : known);
    for (const r of found) {
      if (r.pending) queued.add(r.id);
      else if (!(next.get(r.id)?.version > r.version)) next.set(r.id, r);
    }
    known = next;
    for (const { id } of waiting()) if (known.has(id)) arrived(id);
    keep();
  }
  /** Reads, and once more if asked for while reading. */
  function read() {
    if (reading) {
      again = true;
      return reading;
    }
    reading = readAll().finally(() => {
      reading = null;
      changed();
      if (again) {
        again = false;
        read();
      } else drain();
    });
    return reading;
  }

  async function sendRound({ id, data }) {
    try {
      const answer = await send('POST', '/api/records', { id, kind: 'round', data }, false);
      if (answer?.queued) return void queued.add(id);
      hold({ kind: 'round', ...answer.record });
    } catch (error) {
      // It is there: an earlier sending arrived, and only the answer was lost.
      if (!error.current) throw error;
      if (!error.current.deleted) hold(error.current);
    }
    arrived(id);
  }

  async function sendSettings() {
    for (let tries = 0; tries < 6; tries++) {
      const change = patch();
      if (!Object.keys(change).length) return;
      const record = setups().at(-1);
      const data = changedBy(record?.data, change);
      try {
        const { record: saved } = record
          ? await send('PUT', `/api/records/${record.id}`, { data, version: record.version }, true)
          : await send('POST', '/api/records', { id: tries ? crypto.randomUUID() : await idFor(host), kind: 'settings', data }, true);
        hold({ kind: 'settings', ...saved });
        // Changed again while this was on its way: that stays to be sent.
        for (const key of Object.keys(change)) if (JSON.stringify(box.get(FIELD + key)?.value) === JSON.stringify(change[key])) box.drop(FIELD + key);
        keep();
      } catch (error) {
        if (error.code === 'quota' || (error.status !== 409 && error.status !== 404)) throw error;
        if (error.current && !error.current.deleted) hold(error.current);
        else if (record) known.delete(record.id);
      }
    }
  }

  /** Sends what waits. What fails for want of a connection or a sign-in stays, and is tried again in a while and at each reading. */
  function drain() {
    clearTimeout(timer);
    wanted = true;
    sending ??= (async () => {
      let more = false;
      state.refused = state.full = null;
      const attempt = async (one) => {
        try {
          await one();
        } catch (error) {
          state.signedOut ||= error.status === 401;
          if ([400, 403, 413, 422].includes(error.status)) state.refused = error.message;
          else more = true;
          if (error.code === 'quota') state.full = error.message;
        }
      };
      while (wanted) {
        wanted = false;
        for (const round of waiting()) if (!queued.has(round.id)) await attempt(() => sendRound(round));
        // Before the first reading it is not known whether there are settings to change.
        if (state.read && Object.keys(patch()).length) await attempt(sendSettings);
      }
      keep();
      if (more) timer = later(read, RETRY);
    })().finally(() => {
      sending = null;
      changed();
    });
    return sending;
  }

  handroll.on('change', read);
  handroll.on('auth-required', () => {
    state.signedOut = true;
    changed();
  });
  // A round that waited in Handroll's queue and was not taken. It is still written down here: one that waited too long is
  // sent again, one that is there already is found at the next reading.
  handroll.on('write-failed', (error) => {
    queued.delete(error.request?.body?.id);
    if (error.status === 422 || error.status === 403) state.refused = error.message;
    read();
  });

  return {
    state,
    read,
    drain,
    /** Whether what a round needs is kept on the phone at once. */
    keeps: () => box.keeps,
    settings: () => settingsOf(changedBy(Object.assign({}, ...setups().map((r) => r.data)), patch())),
    /** Every round, those not sent and the one going on among them, oldest first, as `learn` takes them. */
    rounds() {
      const all = new Map([...known.values()].filter((r) => r.kind === 'round').map((r) => [r.id, r]));
      for (const { id, data } of waiting()) if (!all.has(id) && data) all.set(id, { id, data, created: now() });
      const going = box.get(NOW);
      if (going?.answers.length && !all.has(going.id)) all.set(going.id, { id: going.id, data: { at: going.at, by_heart_seconds: going.byHeart, answers: going.answers }, created: now() });
      return [...all.values()].map(roundOf).filter(Boolean).sort((x, y) => x.time - y.time || (x.id < y.id ? -1 : 1));
    },
    add(id, data) {
      box.set(ROUND + id, data);
      changed();
      return drain();
    },
    set(change) {
      for (const [key, value] of Object.entries(change)) box.set(FIELD + key, { value });
      changed();
      return drain();
    },
    /** Rounds, and whether settings, that are on this phone only as far as is known. */
    unsent: () => ({ rounds: waiting().length, settings: box.keys(FIELD).length > 0 }),
    /** The round going on: written at each answer. */
    get going() {
      return box.get(NOW);
    },
    set going(round) {
      if (round) box.set(NOW, round);
      else box.drop(NOW);
    },
    /** Another window of the app on this phone changed something. Whether it was the round going on. */
    heard(key) {
      if (key === KNOWN) known = new Map((box.get(KNOWN) ?? []).map((r) => [r.id, r]));
      return key === null || key === NOW;
    },
  };
}

// The flights that are kept: records in Handroll, and on this phone those still on their way there. A flight is written down
// on the phone first and crossed off once Handroll shows it, so no lost answer, closed app or ended sign-in loses one. Each
// has a key of its own: one that was sent twice is still one flight.
import { numberOf } from './islands.js';
import { MARKS } from './flight.js';

const OUT = 'westering.out.';
const KNOWN = 'westering.known';
const DAY = 24 * 3600_000;

/** What the phone keeps by itself. With storage refused it keeps nothing, and the game goes on. */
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
      if (value === null) localStorage.removeItem(name);
      else localStorage.setItem(name, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  names(start) {
    try {
      return Object.keys(localStorage).filter((k) => k.startsWith(start));
    } catch {
      return [];
    }
  },
};

export const dayOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
/** Noon of a day, in the phone's own time: a day before noon is the day before, whatever the clocks do. */
export const noon = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
const isDay = (day) => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && dayOf(noon(day)) === day;
const whole = (n, from, to) => Number.isInteger(n) && n >= from && n <= to;

/**
 * A flight as it can be shown and counted, or null when it cannot be true: an agent or an older phone may write what the
 * schema lets through. No glider goes 110 metres in a second, and a flight of the day is over the day's own islands.
 */
export function flightFrom(data) {
  if (!data || typeof data !== 'object') return null;
  const { key, day, number, metres, seconds, mode } = data;
  if (typeof key !== 'string' || !key || !isDay(day) || !whole(number, 1, 999_999) || !whole(metres, 1, 500_000) || !whole(seconds, 1, 100_000)) return null;
  if (metres > 250 + seconds * 110 || !['day', 'own'].includes(mode) || (mode === 'day' && number !== numberOf(day))) return null;
  const marks = Array.isArray(data.marks) ? MARKS.filter((m) => data.marks.includes(m)) : [];
  return { key, day, number, metres, seconds, mode, marks: marks.filter((m) => !m.startsWith('far') || metres >= Number(m.slice(3)) * 1000) };
}

/** Each flight once, by its key: the farthest there is of it. `flights` are `{ ...flight, by }`. */
export function once(flights) {
  const by = new Map();
  for (const f of flights) if (!by.has(f.key) || by.get(f.key).metres < f.metres) by.set(f.key, f);
  return [...by.values()];
}
export const farthest = (flights) => flights.reduce((a, b) => (b.metres > (a?.metres ?? 0) ? b : a), null);

/** What one person has flown: their farthest ever, today and on the last day before it, and the marks they have. */
export function standing(flights, me, today) {
  const mine = flights.filter((f) => f.by === me);
  const days = mine.filter((f) => f.mode === 'day');
  const past = days.filter((f) => f.day < today).reduce((a, f) => (f.day > a ? f.day : a), '');
  return {
    best: farthest(mine),
    today: farthest(days.filter((f) => f.day === today)),
    last: past ? farthest(days.filter((f) => f.day === past)) : null,
    marks: MARKS.filter((m) => mine.some((f) => f.marks.includes(m))),
  };
}
/** The farthest of each person on a day, the farthest first. */
export function table(flights, day) {
  const people = [...new Set(flights.map((f) => f.by))];
  return people
    .map((by) => farthest(flights.filter((f) => f.by === by && f.mode === 'day' && f.day === day)))
    .filter(Boolean)
    .sort((a, b) => b.metres - a.metres);
}
/** Whether a flight is worth a record: it is farther than the person had flown that day, or ever, or brought a mark. */
export function counts(flight, had) {
  if (flight.metres > (had.best?.metres ?? 0)) return true;
  if (flight.marks.some((m) => !had.marks.includes(m))) return true;
  return flight.mode === 'day' && flight.metres > (had.today?.metres ?? 0);
}

/** `changed()` is called when there is something new to show, `told(what)` for 'signin' and 'refused'. */
export function createLogbook(handroll, { changed, told }) {
  let me; // the person here, null for the owner; not known until Handroll has said it once on this phone
  let sure = false; // said since the app opened: before, it is whoever was here last
  let away = false; // signed out at some time since the app opened: who signs in after that may be another
  const guessed = new Set(); // flights kept under the last person's name before this one was said
  let people = [];
  let odd = 0;
  // The last reading starts the next visit, so the bests are there at once, with no signal and signed out too.
  const known = local.get(KNOWN, null);
  let kept = [];
  if (known && typeof known === 'object') {
    me = known.me;
    people = Array.isArray(known.people) ? known.people.filter((p) => p && typeof p === 'object') : [];
    kept = (Array.isArray(known.flights) ? known.flights : []).flatMap((f) => (flightFrom(f) ? [{ ...flightFrom(f), by: f.by ?? null }] : []));
  }
  const out = new Map();
  let sending = null;
  let retry = 0;

  const put = (one) => {
    out.set(one.data.key, one);
    local.set(OUT + one.data.key, one);
  };
  const cross = (key) => {
    out.delete(key);
    local.set(OUT + key, null);
  };
  /** Another window of the app may have written some down. */
  const gather = () => {
    for (const name of local.names(OUT)) {
      const one = local.get(name, null);
      if (one && flightFrom(one.data) && !out.has(one.data.key)) out.set(one.data.key, one);
    }
  };
  gather();

  // A flight waiting here is of whoever flew it, who may not be the one signed in now. One from before anybody was known
  // is of the first who is.
  const whose = (one) => (one.by === undefined ? me : one.by);
  const all = () => once([...kept, ...[...out.values()].map((one) => ({ ...flightFrom(one.data), by: whose(one) }))]);

  async function read() {
    gather();
    let answer;
    try {
      const { me: whoami } = handroll;
      const who = await whoami();
      answer = [];
      let cursor;
      do {
        const page = await handroll.records.list({ kind: 'flight', limit: 100, cursor });
        answer.push(...page.records);
        cursor = page.cursor;
      } while (cursor);
      me = who.me?.id ?? null;
      people = Array.isArray(who.people) ? who.people : [];
    } catch {
      return false; // no signal, or signed out: what the phone knew stands
    }
    sure = true;
    // Whoever is here now flew what was kept since the app opened, unless it was signed out in between.
    for (const one of out.values()) if (one.by === undefined || (guessed.has(one.data.key) && !away)) put({ ...one, by: me });
    guessed.clear();
    odd = 0;
    kept = [];
    const landed = new Set();
    for (const r of answer) {
      const f = r.deleted ? null : flightFrom(r.data);
      if (!f) {
        if (!r.deleted) odd++;
        continue;
      }
      // One still in the phone's queue has no name on it yet: it is of whoever flies here.
      kept.push({ ...f, by: !r.pending ? (r.created_by ?? null) : out.has(f.key) ? whose(out.get(f.key)) : me });
      if (!r.pending) landed.add(f.key);
    }
    for (const [key, one] of out) {
      if (landed.has(key)) cross(key);
      // The queue holds a write for a week. One neither there nor here was lost with it, and is sent again.
      else if (one.sent && one.sent < Date.now() - 8 * DAY) put({ ...one, sent: 0 });
    }
    kept = once(kept);
    local.set(KNOWN, { me, people, flights: kept.slice(0, 400) });
    changed();
    void send();
    return true;
  }

  /** Sends what waits, one after another. What fails stays, and is tried again once the flights have been read. */
  function send() {
    clearTimeout(retry);
    sending ??= (async () => {
      for (const one of out.values()) {
        // Sent now, another person's flight would be kept as this one's: it waits until they are back.
        if (one.sent || one.refused || whose(one) !== me) continue;
        try {
          // Somebody else may have signed in since the flights were read. Then they are read first, as that person.
          const { me: whoami } = handroll;
          const who = await whoami();
          const now = who.me?.id ?? null;
          if (me === undefined) me = now; // nobody was known: what waits is of the first who is
          if (now !== me) {
            retry = setTimeout(() => void read().then((ok) => ok || (retry = setTimeout(() => void send(), 15_000))));
            break;
          }
          const res = await handroll.records.create('flight', one.data);
          if (res.queued) put({ ...one, sent: Date.now() });
          else {
            kept = once([...kept, { ...flightFrom(one.data), by: me }]);
            local.set(KNOWN, { me, people, flights: kept.slice(0, 400) });
            cross(one.data.key);
          }
        } catch (error) {
          if (error.status === 403 || error.status === 422) {
            put({ ...one, refused: true });
            told('refused');
            continue;
          }
          // It may have landed with its answer lost: read first, and what is there is crossed off.
          retry = setTimeout(() => void read().then((ok) => ok || send()), 15_000);
          break;
        }
        changed();
      }
    })().finally(() => (sending = null));
    return sending;
  }

  handroll.on('change', () => void read());
  handroll.on('auth-required', () => {
    away = true;
    told('signin');
  });
  handroll.on('write-failed', (error) => {
    const key = error.request?.body?.data?.key;
    const one = out.get(key);
    if (!one) return;
    const gone = error.code === 'expired';
    put({ ...one, sent: 0, refused: !gone });
    if (gone) void send();
    else told('refused');
  });

  return {
    read,
    all,
    standing: (today) => standing(all(), me, today),
    table: (day) => table(all(), day),
    nameOf: (by) => people.find((p) => (p.id ?? null) === by)?.name ?? 'Someone who left',
    isMe: (by) => by === me,
    get shared() {
      return people.filter((p) => !p.left).length > 1;
    },
    /** Records that hold no flight that can be shown. */
    get odd() {
      return odd;
    },
    get waiting() {
      return [...out.values()].filter((o) => !o.refused && whose(o) === me).length;
    },
    /** Who flies here, when that is certain. */
    get pilot() {
      return sure ? me : undefined;
    },
    /** Who flies here as far as this phone knows: the last person it was told of. */
    get person() {
      return me;
    },
    get away() {
      return away;
    },
    /** Flights Handroll would not take. */
    get refused() {
      return [...out.values()].filter((o) => o.refused && whose(o) === me).length;
    },
    /** Writes a flight down and sends it, once it is known who is here or that nobody can say. */
    keep(data, by = me, guess = !sure) {
      if (guess) guessed.add(data.key);
      put({ data, sent: 0, by });
      changed();
      if (sure) void send();
      else void read().then((ok) => ok || send());
    },
  };
}

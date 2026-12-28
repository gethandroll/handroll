// The log as the screens see it: the records of this phone, and what is worked out from them, kept until something changes.
import { handroll } from '/_handroll/client.js';
import { EXERCISES } from './exercises.js';
import * as R from './rules.js';
import { createStore } from './store.js';

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
let kept = new Map();
const changed = () => {
  kept = new Map();
  for (const fn of listeners) fn();
};
/** Works something out once for each change of the log. */
const once = (name, make) => {
  if (!kept.has(name)) kept.set(name, make());
  return kept.get(name);
};

/**
 * Sends one write of a record under a key the store gave it. The client's own calls take a new key, and for a new record a new
 * id, each time: a write repeated after a stalled connection would then be another one. Offline it waits in Handroll's
 * queue as theirs do, and the queue sends it under the same key.
 */
async function write({ kind, id, key, data, version }) {
  const path = `/api/records${version === undefined ? '' : `/${encodeURIComponent(id)}${data === null ? `?version=${version}` : ''}`}`;
  const method = version === undefined ? 'POST' : data === null ? 'DELETE' : 'PUT';
  const body = { POST: { kind, id, data }, PUT: { data, version } }[method];
  let res;
  try {
    res = await fetch(path, { method, headers: { 'idempotency-key': key, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error('There is no connection.'), { status: 0 });
  }
  const answer = await res.json().catch(() => null);
  if (res.status === 202) return { queued: true };
  if (!res.ok) throw Object.assign(new Error(answer?.error?.message ?? `HTTP ${res.status}`), answer?.error, { status: res.status });
  return answer;
}

/** The whole log as last read, in the browser's cache: years of it are more than `localStorage` takes. */
const copy = {
  read: async (person) => (await (await caches.open('iron')).match(`/log/${person}`))?.json(),
  write: async (person, records) => (await caches.open('iron')).put(`/log/${person}`, Response.json(records)),
};

/** Records too long for `localStorage`, or that find no room there, until they are sent: each by itself. */
const ASIDE = '/aside/';
const aside = {
  async all(person) {
    const cache = await caches.open('iron');
    const mine = (await cache.keys()).filter(({ url }) => new URL(url).pathname.startsWith(`${ASIDE}${person}/`));
    return Promise.all(mine.map(async (request) => (await cache.match(request)).json()));
  },
  put: async (person, d) => (await caches.open('iron')).put(`${ASIDE}${person}/${d.id}`, Response.json(d)),
  drop: async (person, id) => (await caches.open('iron')).delete(`${ASIDE}${person}/${id}`),
};

export const troubles = [];
const WORDS = {
  undeleted: (d, error) => `${d.base.data.name ?? 'That entry'} could not be deleted, so it is still here. ${error.message}`,
  copied: (d) => `${d.data.name ?? 'A weight'} was deleted on another device while it was changed here. It is kept as a new one.`,
  gone: (d) => `${d.data.name ?? 'Something'} was deleted on another device, so your last change to it has nowhere to go.`,
  full: () => 'This phone has no room to keep your log safe before it is sent. Free some space, and stay online until “not sent yet” is gone.',
};
const PERSON = 'iron.person';
const noted = () => {
  try {
    return localStorage.getItem(PERSON);
  } catch {
    return null;
  }
};
export const store = createStore({
  person: noted(),
  kinds: ['workout', 'routine', 'setting', 'exercise', 'weighin', 'history'],
  api: { write, list: handroll.records.list },
  copy,
  aside,
  storage: (() => {
    try {
      return localStorage;
    } catch {
      return { length: 0, key: () => null, getItem: () => null, removeItem() {}, setItem() {} }; // not allowed: the log is kept only once it is sent
    }
  })(),
  // Past Handroll's offline copy, to the server itself.
  live: () =>
    fetch('/api/me', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then(
      async (res) => (res.ok ? ((await res.json()).me.id ?? 'owner') : null),
      () => null,
    ).catch(() => null),
  changed,
  told(what, d, error) {
    if (what === 'here' || what === 'person') {
      try {
        localStorage.setItem(PERSON, d);
      } catch {}
      // The log of the one who is here now, from its beginning, and nothing offered to the one before.
      if (what === 'person') {
        setOffer(null);
        location.reload();
      }
      return;
    }
    const text = WORDS[what](d, error);
    if (!troubles.includes(text)) troubles.push(text);
    changed();
  },
});

// ---- settings ----

const HOME = (() => {
  try {
    return new Intl.Locale(navigator.language).maximize().region;
  } catch {
    return 'GB';
  }
})();
const DEFAULTS = { unit: HOME === 'US' ? 'lb' : 'kg', far: ['US', 'GB'].includes(HOME) ? 'mi' : 'km', rest: 120, awake: true };
/** The day a week begins, where the person is. */
export const FIRST = 'US CA MX BR JP KR IN IL ZA PH SG'.split(' ').includes(HOME) ? 0 : 1;
/** Two devices can each have made one: the same is used everywhere. */
const settingRecord = () => store.all('setting').sort((a, b) => (a.id < b.id ? -1 : 1))[0];
export const settings = () => once('settings', () => ({ ...DEFAULTS, ...settingRecord()?.data }));
export function set(patch) {
  const record = settingRecord();
  if (record) store.edit(record.id, (d) => ({ ...d, ...patch }));
  else store.create('setting', { ...DEFAULTS, ...patch });
}
export const barOf = (unit) => (settings().bar !== undefined && settings().unit === unit ? settings().bar : R.BARS[unit]);
export const unitFor = (exercise) => settings().units?.[exercise] ?? settings().unit;
export const restFor = (entry) => entry.rest ?? settings().rests?.[entry.exercise] ?? settings().rest;

// ---- exercises ----

/** Every exercise by id: the list, and the person's own. */
export const exercises = () => once('exercises', () => new Map([...EXERCISES, ...store.all('exercise').map(({ id, data }) => ({ id, own: true, also: [], ...data }))].map((e) => [e.id, e])));
export const exercise = (id) => exercises().get(id);

// ---- workouts ----

/**
 * A past workout as it is offered to be put in, `{key, data}`: a routine's sets, ticked. Nobody has said yet that it was done,
 * so it is in nothing that is saved, compared or counted, and its screen says so, until something in it is changed or
 * "Save" is tapped. This window keeps it, through a reload, for as long as it is open or until another is offered.
 */
const OFFER = 'iron.offer';
let offered = (() => {
  try {
    return JSON.parse(sessionStorage.getItem(OFFER));
  } catch {
    return null;
  }
})();
function setOffer(next) {
  offered = next;
  try {
    if (next) sessionStorage.setItem(OFFER, JSON.stringify(next));
    else sessionStorage.removeItem(OFFER);
  } catch {} // then it is there until the page is loaded again
}
export function offer(data) {
  setOffer({ key: crypto.randomUUID(), data });
  return offered.key;
}
/** Whether a workout is only offered. One saved in another window meanwhile is not. */
export const isOffered = (key) => offered?.key === key && !store.get(key);

/** Every workout, those from files too, the newest first: `{key, id, inside, data}`, `inside` for one of many in a record. */
export const workouts = () =>
  once('workouts', () =>
    [
      ...store.all('workout').map(({ id, data }) => ({ key: id, id, data })),
      ...store.all('history').flatMap(({ id, data }) => data.workouts.map((w) => ({ key: `${id}.${w.key}`, id, inside: true, data: w }))),
    ].sort((a, b) => b.data.start - a.data.start || (a.key < b.key ? -1 : 1)),
  );
export const workout = (key) => (isOffered(key) ? offered : workouts().find((w) => w.key === key));
export const past = () => once('past', () => workouts().filter((w) => w.data.end !== undefined));
export const running = () => once('running', () => workouts().filter((w) => w.data.end === undefined));
/** The address of a screen about one thing. An agent's key can hold any character. */
export const to = (screen, key) => `#/${screen}/${encodeURIComponent(key)}`;
/** The parts of an address, as `to` made it. */
export const partsOf = (hash) =>
  hash.split('/').map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part; // typed by hand
    }
  });

export const flags = () => once('flags', () => R.newBests(workouts()));
const flagsIn = (key) => flags().get(key) ?? {};
export const flagsOf = (key) => Object.values(flagsIn(key));
export const flagOf = (key, entry, set) => flagsIn(key)[R.spot(entry, set)];
/** Every time each exercise was done, by its id, the oldest first. */
export const times = () =>
  once('times', () => {
    const out = new Map();
    for (const workout of [...past()].reverse())
      for (const entry of workout.data.exercises) if (R.doneSets(entry).length) out.set(entry.exercise, [...(out.get(entry.exercise) ?? []), { workout, entry }]);
    return out;
  });
export const lastTime = (id, before) => R.lastTime(workouts(), id, before);

/** Changes a workout, wherever it is kept, and gives what takes the change back. */
export function change(key, fn) {
  if (isOffered(key)) {
    const { data } = offered;
    store.create('workout', data, key);
    setOffer(null);
  }
  const w = workout(key);
  if (!w) return () => {};
  if (!w.inside) return store.edit(w.id, fn);
  return store.edit(w.id, (d) => ({ ...d, workouts: d.workouts.map((x) => (x.key === w.data.key ? (fn(x) ?? x) : x)) }));
}
export function removeWorkout(key) {
  const w = workout(key);
  if (!w) return () => {};
  return w.inside ? store.edit(w.id, (d) => ({ ...d, workouts: d.workouts.filter((x) => x.key !== w.data.key) })) : store.remove(w.id);
}

export const routines = () => once('routines', () => store.all('routine'));
/** When a routine was last done: by the workouts that came from it. */
export const routineDone = (id) => past().find((w) => w.data.routine === id)?.data.start;

/** A workout from a routine, an old workout or nothing, filled with last time's numbers. */
export function made({ name, routine, exercises: list = [], from } = {}) {
  const now = Date.now();
  const pairs = new Map();
  const pairOf = (p) => p && (pairs.has(p) || pairs.set(p, R.newKey()), pairs.get(p));
  return {
    name: name ?? dayPart(now),
    start: from ?? now,
    ...(routine && { routine }),
    exercises: list.map((e) => R.planned({ ...e, pair: pairOf(e.pair) }, lastTime(e.exercise, from ?? now))),
  };
}
/** Starts it, and gives its key. */
export const start = (plan) => store.create('workout', made(plan));
function dayPart(t) {
  const hour = new Date(t).getHours();
  return `${hour < 5 ? 'Night' : hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening'} workout`;
}

// ---- words ----

const number = (n, places = 2) => new Intl.NumberFormat(undefined, { maximumFractionDigits: places }).format(n);
export { number };
export const plural = (n, one, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
export const day = (t, more = {}) => {
  const days = Math.round((R.dayStart(Date.now()) - R.dayStart(t)) / R.DAY);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }), ...more }).format(t);
};
/** The same inside a sentence. */
export const onDay = (t) => day(t).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase());
export const ago = (t) => {
  const days = Math.round((R.dayStart(Date.now()) - R.dayStart(t)) / R.DAY);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 14 ? `${days} days ago` : days < 70 ? `${Math.round(days / 7)} weeks ago` : `${Math.round(days / 30.4)} months ago`;
};
export const time = (t) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(t);
/** A value of `rules.js`'s MEASURES in words, in the unit of the exercise. */
export function measured(value, what, unit) {
  if (what === 'weight') return `${number(R.even(value, unit))} ${unit}`;
  if (what === 'help') return `${number(R.even(1000 - value, unit))} ${unit} of help`;
  if (what === 'seconds') return R.clock(value);
  if (what === 'metres') return `${number(R.metresTo(value, settings().far))} ${settings().far}`;
  return plural(value, 'rep');
}
/** A set in a few characters: `80 × 8`, `+10 × 6`, `1:30`, `5 km · 25:00`. */
export function told(set, tracks, unit, short = false) {
  const w = set.weight === undefined ? '' : number(R.weightIn(set, unit));
  if (tracks === 'time') return [R.clock(set.seconds ?? 0), set.weight > 0 && `${w} ${unit}`].filter(Boolean).join(' · ');
  if (tracks === 'distance') return [`${number(R.metresTo(set.metres ?? 0, settings().far))} ${settings().far}`, set.seconds && R.clock(set.seconds)].filter(Boolean).join(' · ');
  const kg = short ? '' : ` ${unit}`;
  if (tracks === 'body') return set.weight > 0 ? `+${w}${kg} × ${set.reps ?? 0}` : short ? `× ${set.reps ?? 0}` : plural(set.reps ?? 0, 'rep');
  if (tracks === 'assisted') return `−${w || 0}${kg} × ${set.reps ?? 0}`;
  return `${w || 0}${kg} × ${set.reps ?? 0}`;
}

/** Why Handroll would not take something, in words. */
export const whyNot = ({ refused }) => (refused.status === 403 ? 'Iron may not save it now. If the app’s permissions were changed, change them back in Handroll and try again.' : refused.message);

handroll.on('change', () => store.load().catch(() => changed()));
handroll.on('queue', ({ count }) => !count && store.send());
handroll.on('write-failed', () => store.load().catch(() => {}));
addEventListener('online', () => store.load().catch(() => {}));
addEventListener('storage', (e) => store.heard(e.key));
store.open();

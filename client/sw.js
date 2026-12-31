// The app's service worker. The Worker serves it at /sw.js with `const MANIFEST = [{url, revision}]`
// prepended: the live version's files and the platform files, each with its hash, so a publish or a
// release that changes a platform file changes these bytes and the browser installs the new worker. A release that
// changes nothing the app serves leaves them as they were, so the app shows no update.
//
// `const ATTACHMENT_TYPES = [...]` comes before it too (src/contract.ts). Nothing from src/ is bundled (client/build.mjs
// refuses it): a change there would shift the minified names, and so every app's worker, with nothing it serves changed.
//
// Ten stores, kept apart so an update never touches data: Workbox's precache (code), the `api` cache
// (last answers to GET /api/*), the `apart` cache (those of a person whose place there another's took), the `kinds` cache
// (each kind the app reads whole), the `files` cache (records' files read online), the `shared` cache (a share from the
// share sheet that the app has not taken yet), the `libraries` cache (every file of each library the app's own files
// name), the `refused` cache (the answer to each record's last refused write, while others wait), the `who` cache
// (who is signed in here) and Workbox's `writes` queue (IndexedDB).
import { getCacheKeyForURL, matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { Queue, QueueStore, StorableRequest } from 'workbox-background-sync';
import { registerRoute } from 'workbox-routing';
import { named, stale } from './sw-libraries.js';

/* global MANIFEST, ATTACHMENT_TYPES */
self.__WB_DISABLE_DEV_LOGS = true;

const tell = async (msg) => {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ handroll: msg.type, ...msg });
};

// A request made with `cache: 'no-store'` asks the server itself, so the worker leaves it alone and it goes to the
// network, as it would with no worker: a speed test, or a check for something newer than the offline copy. The browser
// never loads a page or a file that way, and the data client never asks that way, so opening the app offline and its
// cached reads and queued writes work as before. This listener is added before Workbox's, so stopping the event here
// keeps the precache, which matches every query string, from answering it.
self.addEventListener('fetch', (event) => {
  if (event.request.cache === 'no-store') event.stopImmediatePropagation();
  // Opening the app finishes what a stopped run of the libraries left. The answer to the navigation does not wait for it.
  // It starts here because a request the precache answers never reaches the listeners below it.
  else if (event.request.mode === 'navigate') event.waitUntil(keepLibraries());
  else if (event.request.method === 'GET' && event.request.headers.has('range')) {
    // Safari plays an app's own sound or video only from an answer to the range it asks for, and the precache's is whole.
    // As on the server, a page is always whole.
    const { origin, pathname } = new URL(event.request.url);
    if (origin !== location.origin || pathname.endsWith('.html') || !getCacheKeyForURL(pathname)) return;
    event.stopImmediatePropagation();
    event.respondWith(matchPrecache(pathname).then((kept) => (kept ? ranged(event.request, kept) : fetch(event.request))));
  }
});

precacheAndRoute(MANIFEST, { ignoreURLParametersMatching: [/.*/] });

// A path with no extension that no file has (an Expo Router deep link) is the app's start page, as on the server. The
// precache answers first, `<path>.html` included; past it, a navigation goes to the network and, offline, gets index.html.
const ROUTE = /^\/(?!(api|auth|_handroll|install|share)(\/|$))(?:[^/]*\/)*[^/.]+$/;
registerRoute(
  ({ request, url }) => request.mode === 'navigate' && url.origin === location.origin && ROUTE.test(url.pathname),
  ({ request }) => fetch(request).catch(async () => (await matchPrecache('/index.html')) ?? Response.error()),
);

// ---- libraries: the files of each library the app names stay on the device ----

const LIBRARY_PREFIX = '/_handroll/lib/';
// Every served library's files by id, `{<id>: [{url, revision}]}`. Asked for on each run, not written into the worker,
// so a library added or withdrawn reaches an installed app without a new worker.
const LIBRARY_INDEX = '/_handroll/libraries.json';
const SCANNED = /\.(html|m?js)$/;

// A library file is answered from the `libraries` cache, then the network, which fills the cache. The bytes under an id
// never change, so a copy is never out of date. Only this origin and this path are stored.
registerRoute(
  ({ url }) => url.origin === location.origin && url.pathname.startsWith(LIBRARY_PREFIX),
  async ({ url, request }) => {
    const cache = await caches.open('libraries');
    const kept = await cache.match(url.pathname);
    if (kept) return kept;
    const res = await fetch(request);
    if (res.status === 200) await cache.put(url.pathname, res.clone()).catch(() => {}); // a full disk still gets the answer
    return res;
  },
);

let keeping = null;

/**
 * Runs `keep` once at a time: a call made while one is running joins it, so two tabs opened together fetch no file twice.
 * Each activation and each navigation starts it, and a navigation hands it to `waitUntil` so the browser keeps the worker
 * until it is done. A run the browser stopped is thus finished the next time the app is opened online.
 */
function keepLibraries() {
  keeping ??= keep()
    .catch(() => {}) // a file that cannot be kept is left for the route, so the app still opens
    .finally(() => {
      keeping = null;
    });
  return keeping;
}

/**
 * Fetches each file of the libraries the app's precached pages and scripts name that the device does not hold, and
 * forgets the files of a library they no longer name. A run that stops midway leaves the cache part filled, which is safe:
 * a stored file is whole (the cache takes a response only when its body has arrived) and its bytes never change under its
 * URL, and a delete of a file nothing names is a delete of nothing. A worker started twice, such as two activations in
 * two tabs, stores the same bytes under the same URLs.
 */
async function keep() {
  const texts = [];
  for (const { url } of MANIFEST) {
    if (!SCANNED.test(new URL(url, location.origin).pathname)) continue;
    const res = await matchPrecache(url);
    if (res) texts.push(await res.text());
  }
  const index = await fetch(LIBRARY_INDEX);
  if (!index.ok) throw new Error(`library index ${index.status}`); // offline or failing: nothing is dropped
  const wanted = named(texts, await index.json());
  const cache = await caches.open('libraries');
  const held = (await cache.keys()).map((request) => new URL(request.url).pathname);
  for (const { url } of wanted) {
    if (held.includes(url)) continue;
    try {
      const res = await fetch(url);
      if (res.status === 200) await cache.put(url, res);
    } catch {}
  }
  for (const url of stale(held, wanted)) await cache.delete(url);
}

// ---- who is signed in: a waiting write never goes out as another person than the one known to have made it ----
// The cookie is the server's alone, so the worker learns who it stands for from the `handroll-person` header of each
// /api answer, and names that person in each write it keeps. It may not know: no answer has come yet, or the record
// below is gone. Then the write has no name and goes out as whoever is signed in, so that a person alone on their
// device never loses one to what the worker does not know.

/**
 * `{person, since, alone, out}`: who the last answer named, or null, when somebody last signed in here, whether the server said
 * then that nobody else has ever been in the app, and whether it has said since that nobody is signed in. In memory once read.
 */
let known;
const who = () =>
  (known ??= (async () => (await (await caches.open('who')).match('/_who'))?.json())()
    .catch(() => null)
    .then((kept) => ({ person: null, since: 0, ...kept })));
/** Keeps it. An older record left after a failure (a full disk) could name the wrong person, so then there is none. */
const keepWho = async (now) => (await caches.open('who')).put('/_who', Response.json(now)).catch(() => caches.delete('who').catch(() => {}));

let signIns = 0; // since this worker started: a request on its way ends with the worker
let outs = 0; // answers that nobody is signed in, since then too

/** A request to /api, whose answer says who is signed in. One asked before a sign-in says nothing of who is here after it. */
async function api(request, init) {
  const now = await who();
  const [asked, before] = [signIns, outs];
  const res = await fetch(request, init);
  const person = res.headers.get('handroll-person');
  // A name asked for before a sign-in, or before the server said that nobody is here, says nothing now.
  const other = person && signIns === asked && now.person !== person;
  const back = person && signIns === asked && res.status !== 401 && now.out && outs === before;
  const learned = other && !now.person; // nobody was known: not another person's turn
  // Both before anything is awaited: in between, the person before would be back.
  if (other) now.person = person;
  if (back) now.out = false;
  // The sign-in ended, or its person is no longer in the app: what they read whole goes, and the rest is shown to nobody.
  if (res.status === 401 && signIns === asked) {
    outs++;
    now.out = true;
    await keepWho(now);
    await dropOthers();
  }
  if (other || back) await keepWho(now);
  if (other) {
    await dropOthers();
    if (learned) await nameKept().catch(() => {});
    // What this person left here before: the page asks for the refusals, and shows what still waits.
    await tell({ type: 'rejected' });
    if (await queue.size()) await tell({ type: 'queue', count: (await mine()).length });
  }
  return res;
}

/**
 * The last step of a sign-in, which sets the cookie. Anything else it answers leaves the cookie as it was. The page
 * opens once the server has said who it is, so it asks for what is this person's. The page it replaces is told nothing:
 * it may be another person's, and would take their refusals with it.
 */
async function signIn(request) {
  const res = await fetch(request);
  if (res.type === 'opaqueredirect') {
    const turn = ++signIns;
    const now = await who();
    Object.assign(now, { person: null, since: Date.now(), alone: false, out: false });
    await keepWho(now); // before the server is asked: the browser can stop the worker while it waits
    const api = await caches.open('api').catch(() => null);
    await api?.delete('/api/me').catch(() => {}); // it says who was here before
    const me = await fetch('/api/me', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).catch(() => null);
    const fresh = me?.ok && me.clone();
    const { people } = (await me?.json().catch(() => null)) ?? {}; // those who left too
    // A later sign-in, in another tab, asks for itself.
    if (turn === signIns) {
      now.person = me?.headers.get('handroll-person') ?? null;
      now.alone = people?.length === 1;
      await keepWho(now);
      if (now.person) await dropOthers();
      await nameKept().catch(() => {});
      if (fresh) await api?.put('/api/me', fresh).catch(() => {}); // for an app opened offline before it has asked
    }
  }
  return res;
}

// ---- whose the kept answers and files are ----
// What is kept is shown only to the person it was answered for, whom its `handroll-person` names. The worker before this one
// kept a file it had sent from the queue with no name, and a server from before the names gave none: such a copy is shown to
// nobody, but where the record of who is here leaves only one person it can be of (`nameKept`).

/** Those a kept answer or file is for: `''` with no name. */
const namesOf = (res) => (res.headers.get('handroll-person') ?? '').split(',');

/**
 * Names the copies kept with no name as the person's who is here, if they are the only one it can be: no sign-in was seen
 * since there is a record of who is here, or the server said at the last one that nobody else has ever been in the app, and
 * no copy names another. Else they stay as they are. It is written on the copy, once, since a later sign-in ends the proof.
 */
async function nameKept() {
  const { person, since, alone } = await who();
  if (!person || (since && !alone)) return;
  const unnamed = [];
  for (const name of ['api', 'apart', 'files']) {
    const cache = await caches.open(name);
    for (const key of await cache.keys()) {
      const res = await cache.match(key);
      const names = res ? namesOf(res) : [person];
      if (names.some((other) => other && other !== person)) return;
      if (!names[0]) unnamed.push([cache, key, res]);
    }
  }
  for (const [cache, key, res] of unnamed) {
    const headers = new Headers(res.headers);
    headers.set('handroll-person', person);
    await cache.put(key, new Response(res.body, { headers })).catch(() => {}); // a full disk: it stays unnamed
  }
}

/** Every answer kept, whoever it was for. */
const keptAnswers = async () => (await Promise.all(['api', 'apart'].map(async (name) => (await caches.open(name)).matchAll()))).flat();

/**
 * Whose kept answers may be shown now, or null. A phone that is offline takes whoever it last knew to be here still to be,
 * unless the server has said since that nobody is: so its owner, opening an app with no signal, has what is theirs.
 * After a sign-in whose person the worker could not learn, it is nobody until the server answers: it may be somebody new,
 * even in an app only one person has used. With no sign-in seen and no name, as when the browser took the record of who
 * is here, it is the one person any kept answer or file names, or `''`, for the copies with no name, when none does.
 */
async function reader() {
  const now = await who();
  if (now.out) return null;
  if (now.person) return now.person;
  if (now.since) return null;
  const kept = [...(await keptAnswers()), ...(await (await caches.open('files')).matchAll())];
  const names = new Set(kept.flatMap(namesOf).filter(Boolean));
  if (names.size > 1) return null;
  const [name = ''] = names;
  return name;
}

/** Every answer kept for `person`, or none for null. */
async function answersOf(person) {
  return person === null ? [] : (await keptAnswers()).filter((res) => namesOf(res).includes(person));
}

const apart = (person, request) => {
  const { pathname, search } = new URL(request.url);
  return `/_apart/${person}${pathname}${search}`;
};

/**
 * Before `res` takes the place of the answer kept for a request: one of another person moves to the `apart` cache, where
 * they find it when they are back, and what was there of this person is out of date. The `api` cache keeps its name and
 * its keys, which the worker from before the `apart` cache reads after a rollback.
 */
async function makeRoom(request, res) {
  const kept = await (await caches.open('api')).match(request);
  const person = res.headers.get('handroll-person');
  const [before] = kept ? namesOf(kept) : [];
  const others = await caches.open('apart');
  if (before && before !== person) await others.put(apart(before, request), kept);
  await others.delete(apart(person, request));
}

// ---- reads: network first, the last answer when offline or the server fails ----

const offline = () => Response.json({ error: { code: 'offline', message: 'Offline, and this was never loaded before' } }, { status: 503 });

/**
 * When the server read what it answers, `{asked, answered}`: no sooner than the one, no later than the other. By the server's
 * clock alone: a device's can be hours off, and be set right between two answers. A server from before `handroll-at` says in
 * `date` the second it answered, within the 5 seconds a read waits. With neither, nothing is known.
 */
function times(res) {
  const at = /^(\d+)-(\d+)$/.exec(res.headers.get('handroll-at') ?? '');
  if (at) return { asked: Number(at[1]), answered: Number(at[2]) };
  const date = Date.parse(res.headers.get('date') ?? '');
  return Number.isNaN(date) ? { asked: 0, answered: Number.MAX_SAFE_INTEGER } : { asked: date - 5000, answered: date + 999 };
}

/**
 * Whether the server told of `b` after `a`, each `{record, asked, answered}`. A version alone does not say: a record deleted
 * for good and made again, or one in a database taken back in time, is at a lower version than before. It does for two
 * whose times overlap.
 */
const after = (a, b) => b.asked > a.answered || (a.asked <= b.answered && b.record.version > a.record.version);

/**
 * When the server took a write, `{asked, answered}`: from the time its record carries, for as long as a write takes. Not the
 * time of the answer: one sent again gets the first answer again, from before what another device has saved since.
 */
function writeTimes(res, { updated }) {
  return { asked: updated, answered: Math.min(times(res).answered, updated + 5000) };
}

/** Every record in some kept answers, once for each answer that holds it, with its times. */
async function answers(all) {
  const held = [];
  for (const res of all) {
    const body = await res.json().catch(() => null);
    for (const record of body?.records ?? [body]) if (record?.id && record.version) held.push({ record, ...times(res) });
  }
  return held;
}

/**
 * What this device was last told of each record, by its id: `{record, asked, answered}`, and `loose` when one of
 * the kept answers `all` said it and no kept kind. One that a kept kind has lost since is left out: it is in the trash or gone.
 */
async function lastTold(all) {
  const kinds = await copies();
  const loose = (await answers(all))
    .filter(({ record, answered }) => {
      const kind = kinds.find((k) => k.kind === record.kind);
      return !kind || kind.asked <= answered || kind.told.has(record.id);
    })
    .map((said) => ({ ...said, loose: true }));
  const last = new Map();
  for (const said of [...kinds.flatMap((kind) => [...kind.told.values()]), ...loose].sort((a, b) => a.answered - b.answered)) {
    const before = last.get(said.record.id);
    if (!before || after(before, said)) last.set(said.record.id, said);
  }
  return last;
}

/**
 * The answer kept for a request, with each record as the server last told this device of it. `list`, `search` and `get` are
 * kept apart, so one can hold a record older than another does. An edit made from the older one names a version the server
 * has passed, and an edit made from that edit would name the version the server is at, and replace what was saved there.
 */
async function kept(request) {
  const person = await reader();
  if (person === null) return offline();
  let res = await (await caches.open('api')).match(request);
  if (!res || !namesOf(res).includes(person)) res = await (await caches.open('apart')).match(apart(person, request));
  if (!res) return offline();
  const body = await res
    .clone()
    .json()
    .catch(() => null);
  if (!body?.records && !body?.id) return res;
  const last = await lastTold(await answersOf(person));
  if (body.records) {
    const records = body.records.filter((r) => last.has(r.id) && (r.deleted || !last.get(r.id).record.deleted));
    return Response.json({ ...body, records: records.map((r) => last.get(r.id).record) });
  }
  if (last.has(body.id)) return Response.json(last.get(body.id).record);
  return Response.json({ error: { code: 'not_found', message: `no record ${body.id}` } }, { status: 404 });
}

async function read(request) {
  const cache = await caches.open('api');
  try {
    const res = await api(request, { signal: AbortSignal.timeout(5000) });
    if (res.status >= 500) throw new Error(`server ${res.status}`);
    if (res.ok) await makeRoom(request, res).catch(() => {}); // a full disk: the other person's is replaced
    if (res.ok) await cache.put(request, res.clone());
    return res;
  } catch {
    return kept(request);
  }
}

// ---- whole kinds: every record of a kind the app reads with records.all, kept here and brought up to date by its changes ----
// A copy is one JSON entry of the `kinds` cache under its person and kind, and its `pages`, each an answer of the server
// kept as the text it came as. So opening a large kind costs this worker nothing: it hands the texts on, and the page
// reads them. (Measured in Chromium with 20 MB: 8 ms here, against 200 ms for one value in IndexedDB and 1.8 s for a row
// each.) What changed since is in `tail`, a small page of its own, and what this device wrote since is in `own`.
//
// The server says when a copy is of no use any more, by an answer that is `fresh`: the copy's `mark` names its app,
// person and kind and the last event in it. So nothing here knows of a purge, a restored database or another person,
// but for one rule: a copy is only ever shown to the person it is of.

const FOLD_BYTES = 1_000_000;
const copyName = (person, kind) => `/_kinds/${person}/${kind}`;
const kindsCache = () => caches.open('kinds');
/** One at a time for each kind: a read brings the copy up to date, and a write the server took joins it after. */
const onKind = (kind, run) => navigator.locks.request(`kind ${kind}`, run);

/** The copy as it is kept: `{kind, mark, last, synced, asked, answered, names, tail: {records, gone}, own}`, or null. `own` has
 * `{event_id, record, asked, answered}` for each write; `asked` and `answered` are as in `writeTimes`. */
const copyAt = async (name) => (await (await kindsCache()).match(name))?.json();

/** The copy with its pages as Blobs in `parts`; null when there is none, or not all of it, or nobody is known to be here. */
async function copyOf(kind) {
  const { person, out } = await who();
  if (!person || out) return null;
  try {
    const cache = await kindsCache();
    const copy = await copyAt(copyName(person, kind));
    return copy ? { ...copy, person, parts: await Promise.all(copy.names.map(async (name) => (await cache.match(name)).blob())) } : null;
  } catch {
    return null; // the browser took a part of it, or keeps nothing here
  }
}

/** What goes over the copy's pages: what changed since they were kept, then this device's own writes. */
const over = ({ tail, own }) => [tail, ...own.map(({ record }) => (record.deleted ? { records: [], gone: [record.id] } : { records: [record], gone: [] }))];

/** Every kind kept for whoever is here: `{kind, asked, told}`, where `told` has each record it holds as `lastTold` gives it. */
async function copies() {
  const { person } = await who();
  const cache = await kindsCache().catch(() => null);
  const kinds = ((await cache?.keys()) ?? []).map(({ url }) => new URL(url).pathname.split('/')).filter((at) => at[2] === person && at.length === 4);
  const all = await Promise.all(kinds.map((at) => copyOf(at[3])));
  return Promise.all(
    all.filter(Boolean).map(async ({ kind, asked, answered, parts, tail, own }) => {
      const told = new Map();
      for (const page of [...(await Promise.all(parts.map(async (part) => JSON.parse(await part.text())))), tail]) {
        for (const id of page.gone) told.delete(id);
        for (const record of page.records) told.set(record.id, { record, asked, answered });
      }
      for (const { record, ...times } of own) told.set(record.id, { record, ...times });
      return { kind, asked, told };
    }),
  );
}

/**
 * Keeps a copy whose `parts` are its pages: a Blob is kept already, under the name in the same place of `names`, and
 * a text is new. The entry that names the pages is put last, so a worker stopped midway, or a full disk, leaves the
 * copy as it was before, which is whole. Then what no copy names goes.
 */
async function keepCopy({ person, parts, ...copy }) {
  const cache = await kindsCache();
  const entry = copyName(person, copy.kind);
  try {
    const names = [];
    for (const [i, part] of parts.entries()) {
      const kept = typeof part !== 'string';
      names.push(kept ? copy.names[i] : `${entry}/${crypto.randomUUID()}`);
      if (!kept) await cache.put(names[i], new Response(part));
    }
    await cache.put(entry, Response.json({ ...copy, names }));
  } finally {
    const names = (await copyAt(entry))?.names ?? [];
    await drop((name) => name.startsWith(`${entry}/`) && !names.includes(name));
  }
  await dropOthers(); // somebody else may have signed in meanwhile
}

/** Forgets each entry and page whose name `goes`. */
async function drop(goes) {
  try {
    const cache = await kindsCache();
    for (const { url } of await cache.keys()) if (goes(new URL(url).pathname)) await cache.delete(url);
  } catch {} // a browser that keeps nothing here
}

/** Forgets every copy that is not of the person who is here, and each of them once nobody is signed in. */
async function dropOthers() {
  const { person, out } = await who();
  await drop((name) => out || !name.startsWith(copyName(person, '')));
}

/**
 * Before this worker takes over: a worker from before the kept kinds, in charge after a release was taken back, brought no copy
 * up to date and let none go when a sign-in ended. It does not answer this message, and then every copy goes.
 */
async function dropUnkept() {
  if (!(await (await kindsCache()).keys()).length) return;
  const { port1, port2 } = new MessageChannel();
  const answer = new Promise((resolve) => {
    port1.onmessage = () => resolve(true);
    setTimeout(resolve, 2000);
  });
  self.registration.active?.postMessage({ type: 'KEEPS_KINDS' }, [port2]);
  if (!(await answer)) await drop(() => true);
}
self.addEventListener('install', (event) => event.waitUntil(dropUnkept().catch(() => {})));

/** One answer of the server, `{res, text}`: 5 seconds for it to begin, as for any read, and 30 more for its up to 4 MB. */
async function changedSince(kind, mark) {
  const abort = new AbortController();
  let timer = setTimeout(() => abort.abort(), 5000);
  try {
    const res = await api(`/api/changed?${new URLSearchParams({ kind, ...(mark && { after: mark }) })}`, { signal: abort.signal });
    clearTimeout(timer);
    timer = setTimeout(() => abort.abort(), 30_000);
    if (res.status >= 500) throw new Error(`server ${res.status}`);
    return { res, text: res.ok && (await res.text()) };
  } finally {
    clearTimeout(timer);
  }
}

/** The copy brought up to date by the server, and whether that `changed` it, or its refusal as `{refused}`. Throws when the server cannot be asked. */
async function syncCopy(kind) {
  let copy = await copyOf(kind);
  let began = false; // the kind is being read from the start
  let changed = false;
  for (let more = true; more;) {
    const { res, text } = await changedSince(kind, copy?.mark);
    if (!res.ok) return { refused: res };
    const page = JSON.parse(text);
    more = page.more;
    changed ||= page.fresh || page.records.length > 0 || page.gone.length > 0;
    if (page.fresh) {
      began = true;
      copy = { kind, person: res.headers.get('handroll-person'), names: [], parts: [], tail: { records: [], gone: [] } };
    }
    // What this device wrote was in the server's records before it asked for them, so the copy needs it no more.
    copy = { ...copy, mark: page.mark, last: page.last, synced: page.synced, ...times(res), own: [] };
    if (began) copy.parts.push(text);
    else copy.tail = laid(copy.tail, page);
  }
  return { copy, changed };
}

/** One page that says what `page` and then `next` say. */
const laid = (page, next) => {
  const said = new Set([...next.records.map((r) => r.id), ...next.gone]);
  return {
    records: [...page.records.filter((r) => !said.has(r.id)), ...next.records],
    gone: [...new Set([...page.gone.filter((id) => !said.has(id)), ...next.gone])],
  };
};

/**
 * Answers a page's `GET /api/changed?kind=`: every page of the kind at once, `{pages, synced}`, up to date when the server
 * can be asked and as last kept when not. Then `newer` has the records of the kind that `get` or `list` was told of
 * since: an edit must be made from the last this device was told (`kept`).
 */
async function readKind(kind) {
  return onKind(kind, async () => {
    let copy;
    let newer = [];
    try {
      const read = await syncCopy(kind);
      if (read.refused) {
        // The app may no longer read it, so it is not read offline either.
        if (read.refused.status === 403) await drop((name) => name.split('/')[3] === kind);
        return read.refused;
      }
      copy = read.copy;
      // A full disk, or a browser that keeps nothing, still gets the answer. The copy from before stays only if nothing has
      // changed since: it would bring back what the page has just shown deleted.
      await keepCopy(copy).catch(() => read.changed && drop((name) => name.split('/')[3] === kind));
    } catch {
      copy = await copyOf(kind);
      if (!copy) return offline();
      const theirs = () => reader().then(answersOf);
      if ((await answers(await theirs()).catch(() => [])).some(({ record }) => record.kind === kind))
        newer = [...(await lastTold(await theirs())).values()].filter((said) => said.loose && said.record.kind === kind).map((said) => said.record);
    }
    const pages = [...copy.parts, ...over(copy).map((page) => JSON.stringify(page))];
    const body = new Blob([
      '{"pages":[',
      ...pages.flatMap((page, i) => (i ? [',', page] : [page])),
      `],"newer":${JSON.stringify(newer)},"synced":${copy.synced}}`,
    ]);
    return new Response(body, { headers: { 'content-type': 'application/json' } });
  });
}

/**
 * After an answer: takes what changed out of the pages kept before it, once that is much, or once a record is gone, whose
 * words are then on this device no more.
 */
async function foldKind(kind) {
  await onKind(kind, async () => {
    const copy = await copyOf(kind);
    const big = copy && JSON.stringify(copy.tail).length > FOLD_BYTES;
    if (!big && !copy?.tail.gone.length) return;
    const said = new Set([...copy.tail.records.map((r) => r.id), ...copy.tail.gone]);
    const parts = [];
    const names = [];
    for (const [i, part] of copy.parts.entries()) {
      const page = JSON.parse(await part.text());
      const records = page.records.filter((r) => !said.has(r.id));
      if (records.length === page.records.length) parts.push(part);
      else parts.push(JSON.stringify({ records, gone: page.gone }));
      names.push(copy.names[i]);
    }
    if (big) parts.push(JSON.stringify({ records: copy.tail.records, gone: [] }));
    await keepCopy({ ...copy, parts, names, tail: { records: big ? [] : copy.tail.records, gone: [] } });
  });
}

/**
 * A write or an undo the server took joins the copy of its kind at once, so a read with no signal just after has it. The
 * copy has it already when it goes as far as the write's event. Resolves once it is the next thing to happen to the
 * copy, before the page has the answer, to `{done}`, which settles when it is kept. A copy it cannot be kept in would be
 * wrong from now on, so that one goes.
 */
async function taken(res) {
  const { record, event_id } =
    (res.ok &&
      (await res
        .clone()
        .json()
        .catch(() => null))) ||
    {};
  const person = res.headers.get('handroll-person');
  if (!record?.kind || !person) return {};
  const name = copyName(person, record.kind);
  const done = onKind(record.kind, async () => {
    const cache = await kindsCache();
    const copy = await copyAt(name);
    if (!copy || event_id <= copy.last) return;
    // Two tabs' answers can come in another order than their writes.
    if (copy.own.some((o) => o.record.id === record.id && o.event_id > event_id)) return;
    copy.own = [...copy.own.filter((o) => o.record.id !== record.id), { event_id, record, ...writeTimes(res, record) }];
    await cache.put(name, Response.json(copy)).catch(() => cache.delete(name));
    await dropOthers(); // somebody else may have signed in meanwhile
  }).catch(() => {});
  return { done };
}

async function undo(event) {
  const res = await api(event.request);
  event.waitUntil((await taken(res)).done);
  return res;
}

// ---- writes: Workbox's Queue for storage and Background Sync, with our own replay ----
// Not Workbox's replayRequests(): it treats a 500 as delivered, removes an entry before sending it and
// can send one entry twice (seen in a trial on Android and desktop Chrome). Ours holds a Web Lock so there is one flusher, removes
// an entry only after the server answered, keeps it on a 5xx or network error and drops it on a 4xx. It sends the
// writes in order, and holds back those of another person than the one signed in until that person is back.
// Three 4xx answers are not about the write, so it stays first: 401 (this device's sign-in ended) and
// 408 or 429 (the server asks for a pause).

// Infinite retention: Workbox's getAll() silently deletes an entry older than maxRetentionTime, and the person who wrote
// it would never hear of it. So only flush removes an entry, and it reports each one it drops for age.
const queue = new Queue('writes', { maxRetentionTime: Infinity, onSync: () => flush('sync') });
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const expired = (entry) => Date.now() - entry.timestamp > MAX_AGE_MS;
// The same entries with their ids: Queue itself removes only the first or the last.
const store = new QueueStore('writes');

/** Every waiting write, oldest first, each with the `person` known to have made it. */
const waiting = async () =>
  (await store.getAll()).map((entry) => ({ ...entry, person: entry.metadata?.person, request: new StorableRequest(entry.requestData).toRequest() }));

/** Those not held back: a write is only while the person known to have made it is not the one known to be signed in. */
async function mine() {
  const { person } = await who();
  return (await waiting()).filter((entry) => !entry.person || !person || entry.person === person);
}

/** Those of them the page is shown and counts. While nobody is known, that leaves out a named one from before the last sign-in. */
async function shown() {
  const { person, since } = await who();
  return (await mine()).filter((entry) => !entry.person || person || entry.timestamp >= since);
}

// A write the server refused on replay, or that waited too long. Kept in a cache, so it reaches the app even if no page was open.
const rejected = () => caches.open('rejected');

/** A queued request's body: its JSON, its text when that is not JSON (an app can send anything), or null when empty. */
async function bodyOf(request) {
  const text = await request.clone().text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

/** The record a write is about and the version it was made from, 0 for a create. Null for an upload. */
async function recordWrite(request) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/records')) return null;
  const body = await bodyOf(request);
  if (request.method === 'POST') return { id: body?.id, version: 0 };
  return { id: url.pathname.split('/')[3], version: request.method === 'DELETE' ? Number(url.searchParams.get('version')) : body?.version };
}

/**
 * Whether a write was made from one still queued, whose version it names, so it means nothing once that one is refused.
 * Another device's save may have taken the same version: if the server has answered this device with the record at that
 * version, the write was made from what the server holds, and follows nothing.
 */
async function followsQueued(request) {
  const write = await recordWrite(request);
  if (!write?.version) return false;
  const queued = await Promise.all((await mine()).map((entry) => recordWrite(entry.request)));
  if (!queued.some((w) => w?.id === write.id && w.version + 1 === write.version)) return false;
  // Only what this person was told: a version another person read here is not one this write can have been made from. While the
  // worker knows no name that is as `reader` has it, and with nobody at all a write follows: refused, the person hears of it.
  const told = await answersOf((await who()).person ?? (await reader()));
  return !((await lastTold(told)).get(write.id)?.record.version >= write.version);
}

// The answer to the last refused write of a record, in the `refused` cache while other writes wait, so a flush cut short
// still knows. A write that follows it gets the same answer: sent, it could match a version another device saved, and
// replace what that device wrote. A record that reached that version by this device's own write leaves no answer: a later
// write is then made from the one that was saved.
// It is the record's, whoever made the writes. One made from the server's record after the refusal ends it for the writes
// after that one: `before` is its id, and an older write, held back until its maker returned, is still answered.
const refusal = (write) => `/_refused/${write.id}`;
const refused = () => caches.open('refused');

/**
 * Keeps what the app is told about a waiting write, takes it off the queue and tells the page.
 * `saved` has the version each record reached by the writes this flush delivered.
 * The request is named, with its body; a file's bytes are not JSON and can be 10 MB, so an upload is named alone.
 */
async function refuse(entry, status, body, saved) {
  const now = await who();
  const url = new URL(entry.request.url);
  const request = { method: entry.request.method, path: url.pathname + url.search };
  // One too old and with no name was never sent as anybody's. If somebody signed in after it was made, they may not be
  // its maker, so they hear of it without what it says, unless nobody else has been in the app.
  const unsure = status === 0 && !entry.person && entry.timestamp < now.since && !now.alone;
  if (!isFile(url) && !unsure) request.body = await bodyOf(entry.request);
  const write = await recordWrite(entry.request);
  if (write && saved.get(write.id) !== write.version + 1) await (await refused()).put(refusal(write), Response.json({ status, body }));
  const person = entry.person ?? (unsure ? undefined : (now.person ?? undefined));
  await (await rejected()).put(`/_rejected/${crypto.randomUUID()}`, Response.json({ status, body, request, person, at: Date.now() }));
  await store.deleteEntry(entry.id);
  await tell({ type: 'rejected' });
}

const EXPIRED = {
  error: {
    code: 'expired',
    message: 'This change waited 7 days on this device without reaching Handroll, so it was not saved.',
  },
};

/** Answers that keep a write queued and stop the flush: the same write is sent again later. */
const later = (status) => status >= 500 || status === 401 || status === 408 || status === 429;

// A retry comes from Background Sync (minutes apart) or from the page (opened, online, shown again, and some time after a
// flush that failed); nothing here outlives the event that started the flush. So Retry-After is waited out inside this flush
// only when it is short, and once; a longer one is told to the page, which asks no sooner.
const WAIT_MAX_S = 10;
const DAY_S = 24 * 60 * 60; // the most the page is told: past 24 days its timer would go off at once
function retryAfter(res) {
  const value = res.headers.get('retry-after')?.trim();
  if (!value) return null;
  const s = /^\d+$/.test(value) ? Number(value) : (Date.parse(value) - Date.now()) / 1000; // seconds, or an HTTP date
  return Number.isNaN(s) ? null : Math.max(0, s);
}

// A write that gets no answer in this time is given up, or it would hold back every other for as long as the browser lets it
// hang. It may have been taken: sent again, a save has the same key and an upload the same id and bytes, and gets the first
// answer. An upload has the time its bytes take on a very slow line, 5 kB a second, up to 8 minutes: nothing tells a slow one
// from one that hangs, which is far more common. So one that needs over 8 minutes begins again at least once, and each try
// gets twice as long as the last, or it would for ever. That is kept beside the refusals, which go when nothing waits. The
// writes behind an upload wait for it, since a record may name its file.
const SEND_MS = 60_000;
const SLOW_BYTES_MS = 5;
const UPLOAD_MS = 8 * SEND_MS; // the most a first try gets
const limitOf = (entry) => `/_limit/${entry.id}`;

/** One waiting write, sent as `request`. */
async function resend(entry, request) {
  const upload = isFile(request.url);
  const last = Number(upload && (await (await (await refused()).match(limitOf(entry)))?.text()));
  const limit = last * 2 || (upload ? Math.min(Math.max(entry.requestData.body.byteLength / SLOW_BYTES_MS, SEND_MS), UPLOAD_MS) : SEND_MS);
  try {
    return await api(request, { signal: AbortSignal.timeout(limit) });
  } catch (error) {
    if (upload && error.name === 'TimeoutError') await (await refused()).put(limitOf(entry), new Response(String(limit))).catch(() => {});
    throw error;
  }
}

let running; // the flush under way, or the last

/** `wait` is for the pages: how long the one that asked waits before it asks again. */
async function flush(why, wait) {
  // A page that asks again while a flush runs needs none of its own: that one tells every page how it went. It lasts as long,
  // though: Chromium ends a worker once an event has lasted 5 minutes, unless a later one still does, and an upload may need more.
  const asked = navigator.locks.request('flush-writes', { ifAvailable: why === 'again' }, async (lock) => {
    if (!lock) return running;
    running = asked;
    const before = (await mine()).length;
    let sent = 0;
    let waited = false;
    const saved = new Map();
    let unknown;
    let failed = false; // the network or the server, so that the page asks again: not a sign-in that ended
    let after = 0; // milliseconds the server wants to be left alone
    try {
      // Needs no request, so it holds offline and signed out too, and whoever is here: a write is kept 7 days, no longer.
      for (const entry of await waiting()) {
        if (!expired(entry)) continue;
        await refuse(entry, 0, EXPIRED, saved);
        sent++;
      }
      // While writes are held back, the server is asked first who is here: they may be this person's.
      if ((await queue.size()) > (await mine()).length)
        await api('/api/me', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
          .then((res) => {
            if (res.status >= 500) throw new Error(`server ${res.status}`);
          })
          .catch((error) => {
            failed = true;
            unknown = error;
          });
      for (;;) {
        const [head] = await mine();
        if (!head) break;
        const write = await recordWrite(head.request);
        const kept = write && (await (await refused()).match(refusal(write)));
        const earlier = kept && (await kept.json());
        if (earlier && head.metadata?.follows && !(earlier.before < head.id)) {
          await refuse(head, earlier.status, earlier.body, saved);
          sent++;
          continue;
        }
        // Made from the server's record, so the writes that follow this one do not follow the refused one.
        if (earlier && !head.metadata?.follows) await (await refused()).put(refusal(write), Response.json({ ...earlier, before: head.id }));
        // Named, so the server refuses it if somebody else's cookie has come since the entry was read.
        const named = new Request(
          head.request.clone(),
          head.person && { headers: { ...Object.fromEntries(head.request.headers), 'handroll-by': head.person } },
        );
        const res = await resend(head, named).catch((error) => {
          failed = true; // as it can for a moment after the browser says that the network is back
          throw error; // the entry stays
        });
        const person = res.headers.get('handroll-person');
        if (person && head.person && person !== head.person) continue; // it stays too, and the next one is that person's
        if (res.status === 401) {
          // Every write behind it would get the same answer. The app asks the user to sign in, and the next flush sends it.
          await tell({ type: 'auth-required' });
          break;
        }
        if (res.status === 408 || res.status === 429) {
          const s = retryAfter(res);
          if (!waited && s !== null && s <= WAIT_MAX_S) {
            waited = true;
            await new Promise((resolve) => setTimeout(resolve, s * 1000));
            continue;
          }
        }
        if (later(res.status)) {
          failed = true;
          after = Math.min(retryAfter(res) ?? 0, DAY_S) * 1000;
          throw new Error(`server ${res.status}`);
        }
        if (res.status >= 400) await refuse(head, res.status, await res.json().catch(() => null), saved);
        else {
          if (write) saved.set(write.id, write.version + 1);
          if (write) await (await taken(res)).done; // before it leaves the queue, so a read has it from one or the other
          const url = new URL(head.request.url);
          // Delivered: keep it, so the file still shows offline once it has left the queue. A full cache is no reason to send it again.
          if (res.ok && isFile(url)) await keepFile(url, await fileAnswer(head.request)).catch(() => {});
          await store.deleteEntry(head.id);
        }
        sent++;
      }
      if (unknown) throw unknown; // Background Sync asks again
    } finally {
      const left = (await mine()).length;
      if (!(await queue.size())) await caches.delete('refused').catch(() => {});
      await tell({ type: 'flushed', why, wait, sent, left, failed, after });
      // Delivered, or dropped after a refusal or for its age: the page shows what still waits.
      if (left !== before) await tell({ type: 'queue', count: (await shown()).length });
    }
  });
  await asked;
}

async function write(event) {
  // The client names each save with a key. One an app sends by itself gets one here, so that no save is ever made twice.
  const { headers } = event.request;
  const request = headers.has('idempotency-key')
    ? event.request
    : new Request(event.request, { headers: { ...Object.fromEntries(headers), 'idempotency-key': crypto.randomUUID() } });
  const copy = request.clone();
  let person = (await who()).person ?? undefined;
  try {
    // Keep order: a new write never overtakes ones still queued, but for those held back.
    if ((await mine()).length) throw new Error('behind the queue');
    // An upload that hangs here holds back nothing, and may only be slow.
    const res = await api(request, isFile(request.url) ? undefined : { signal: AbortSignal.timeout(SEND_MS) });
    person = res.headers.get('handroll-person') ?? person; // who it was sent as, which the worker may not have known
    // Not a refusal of the write itself: queue it, so it is sent once the sign-in or the pause is over.
    if (later(res.status)) throw new Error(`server ${res.status}`);
    if (!isFile(event.request.url)) event.waitUntil((await taken(res)).done);
    return res;
  } catch {
    let at;
    // One at a time, so writes made together keep their order and each sees the ones before it.
    await navigator.locks.request('queue-write', async () => {
      const follows = await followsQueued(copy).catch(() => false); // never a reason to lose the write
      at = Date.now();
      await queue.pushRequest({ request: copy, metadata: { follows, person }, timestamp: at }); // also registers the Background Sync tag
    });
    await tell({ type: 'queue', count: (await shown()).length });
    event.waitUntil(flush('write').catch(() => {}));
    return Response.json({ queued: true, at }, { status: 202 });
  }
}

// Only record writes: the page lays these over what it reads, and an upload is not a record. A POST or PUT carries a
// record, so one whose body is not a JSON object is left out: the server will refuse it, and laid over a read it would
// show a record with no id or blank a real one. A write with no body, such as a DELETE, stays.
const carriesRecord = (method) => method === 'POST' || method === 'PUT';
const isObject = (body) => typeof body === 'object' && body !== null && !Array.isArray(body);
const pending = async () =>
  (
    await Promise.all(
      (await shown())
        .filter(({ request }) => !isFile(request.url))
        .map(async ({ request, timestamp }) => {
          const url = new URL(request.url);
          return { method: request.method, path: url.pathname + url.search, body: await bodyOf(request), at: timestamp };
        }),
    )
  ).filter((w) => !carriesRecord(w.method) || isObject(w.body));

// ---- files on records: an upload rides the writes queue; a read is answered from the queue, the network or the `files` cache ----

const FILE = /^\/api\/files\/[^/]+$/;
const isFile = (url) => FILE.test(new URL(url).pathname);
const FILES_CACHE_ENTRIES = 200;

/** An upload's bytes as the server serves them (`GET /files/:id` in src/hosting/api.ts): sandboxed, and a type it does not keep is a download. */
async function fileAnswer(request) {
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const headers = { 'content-type': type, 'content-security-policy': "default-src 'none'; sandbox", 'x-content-type-options': 'nosniff' };
  if (!ATTACHMENT_TYPES.includes(type)) Object.assign(headers, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment' });
  return new Response(await request.clone().blob(), { headers });
}

/**
 * Keeps a whole file under its path alone (an upload's `?kind=` is not part of it), newest last; past the cap the oldest goes.
 * The bytes under an id never change, so one copy serves everyone it was answered for, and names them all. An upload
 * this device sent went as the person who is here.
 */
async function keepFile(url, res) {
  const cache = await caches.open('files');
  const key = new URL(url).pathname;
  const now = await who();
  const before = await cache.match(key);
  const names = new Set([...(before ? namesOf(before) : []), res.headers.get('handroll-person') ?? now.person].filter(Boolean));
  const headers = new Headers(res.headers);
  if (names.size) headers.set('handroll-person', [...names].join());
  await cache.delete(key); // so a file kept again counts as the newest
  await cache.put(key, new Response(res.body, { headers }));
  const keys = await cache.keys(); // in the order they were put
  for (const old of keys.slice(0, Math.max(0, keys.length - FILES_CACHE_ENTRIES))) await cache.delete(old);
}

/** The newest upload of this path still queued, answered as the server will once it is delivered. */
async function queuedFile(path) {
  if ((await queue.size()) === 0) return null; // a count, so a read with nothing queued loads no bodies
  const hit = (await shown()).findLast(({ request }) => request.method === 'PUT' && new URL(request.url).pathname === path);
  return hit ? fileAnswer(hit.request) : null;
}

/**
 * The request's `Range` cut from a whole answer: 206 with `content-range`, or 416 when it starts past the end. Kept
 * files are whole, since the Cache API refuses a 206, so every range is cut here. A Range that is not one span of bytes
 * gets the whole file, as a server may answer, and so does one asked of other bytes than these (`If-Range`).
 */
async function ranged(request, res) {
  const of = request.headers.get('if-range');
  if (of && of !== res.headers.get('etag')) return res;
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range')?.trim() ?? '');
  if (!m || res.status !== 200 || (!m[1] && !m[2]) || (m[1] && m[2] && Number(m[2]) < Number(m[1]))) return res;
  const blob = await res.blob();
  const size = blob.size;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  const headers = new Headers(res.headers);
  headers.set('content-range', `bytes ${start}-${end}/${size}`);
  headers.set('content-length', String(end - start + 1));
  return new Response(blob.slice(start, end + 1), { status: 206, headers });
}

async function readFile(request) {
  const url = new URL(request.url);
  const queued = await queuedFile(url.pathname);
  if (queued) return ranged(request, queued);
  let res;
  try {
    // The whole file whatever the Range, so it can be kept. The timeout covers the wait for an answer, not the bytes.
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 5000);
    // The browser keeps a file for a year in a cache of its own, by its address: so each person asks at one of their own,
    // and with nobody known the server itself is, which says who is here: an app can ask for all else past this worker.
    const { person, out } = await who();
    const { signal } = abort;
    const asked = person && !out ? fetch(`${url.pathname}?for=${person}`, { signal }) : api(url.pathname, { cache: 'no-cache', signal });
    res = await asked.finally(() => clearTimeout(timer));
    if (res.status >= 500) throw new Error(`server ${res.status}`);
  } catch {
    const kept = await (await caches.open('files')).match(url.pathname);
    return ranged(request, kept && namesOf(kept).includes(await reader()) ? kept : offline());
  }
  if (res.status === 200) await keepFile(url, res.clone()).catch(() => {}); // a full disk still gets the answer
  return ranged(request, res);
}

// How many pages hand one notice to the app: one the browser closes at once, the next, and one more in case that one moves on
// too. It ends there, since a page whose handler reloads it never says that the person was told.
const HANDS = 3;

/** Runs `change` of the kept notices alone: each reads one and writes it back. */
const noticing = (change) => navigator.locks.request('notices', change);

/**
 * The notices for whoever is here. The client of a page that sent `keep` says of each, by its `id`, when it was reported,
 * when it is about to hand it to the app and when the person was told: only then does it go, since a page on its way out
 * would take it along. It goes all the same once HANDS pages handed it over, or seven days after its report. A page with no
 * handler hands nothing over, so it leaves the notice for one that has. A page with an older client never says: what it is
 * given goes at once.
 */
async function takeRejected(keep) {
  const cache = await rejected();
  const { person, since, alone } = await who();
  const out = [];
  for (const key of await cache.keys()) {
    const kept = await (await cache.match(key))?.json();
    const others = kept?.person && kept.person !== person;
    // Another's goes when its maker has not been back for 7 days since.
    if (expired({ timestamp: (others ? kept.at : kept?.reported) ?? Date.now() })) {
      await cache.delete(key);
      continue;
    }
    if (others) continue;
    // With no name, and from before somebody signed in here: it may not be theirs, so it goes without what it says.
    if (kept && !kept.person && (kept.at ?? 0) < since && !alone) delete kept.request?.body;
    if (keep && kept) {
      const { given, ...notice } = kept;
      out.push({ ...notice, id: new URL(key.url).pathname });
    } else if (await cache.delete(key)) out.push(kept);
  }
  return out;
}

/** The page `asker` is about to hand a notice to the app. One that cannot be saved (a full disk) goes, or it would never end. */
async function markHanded(id, asker) {
  const cache = await rejected();
  const kept = await (await cache.match(id))?.json();
  if (!kept) return;
  const given = [...(kept.given ?? []), asker];
  if (given.length >= HANDS) await cache.delete(id);
  else await cache.put(id, Response.json({ ...kept, given })).catch(() => cache.delete(id));
}

async function markReported(id) {
  const cache = await rejected();
  const kept = await (await cache.match(id))?.json();
  if (kept) await cache.put(id, Response.json({ ...kept, reported: Date.now() }));
}

// ---- the share target: a share from the share sheet waits in the `shared` cache until the page has handed it to the app ----
// The browser may stop the worker between its answer and the page's load, so the share is kept in the cache, never in
// memory: one JSON entry, and one entry for each file's bytes.

const SHARE = '/_shared/share';
const sharedFile = (i) => `/_shared/files/${i}`;

/** Keeps the multipart POST the share sheet sent, in place of any share still waiting, and sends the page to read it. */
async function takeShare(request) {
  const form = await request.formData();
  const field = (name) => (typeof form.get(name) === 'string' ? form.get(name) : '');
  // A file input left empty still sends one part, with no name and no bytes.
  const files = form.getAll('files').filter((f) => typeof f !== 'string' && (f.name || f.size));
  await caches.delete('shared');
  const cache = await caches.open('shared');
  for (const [i, f] of files.entries()) await cache.put(sharedFile(i), new Response(f));
  const list = files.map((f) => ({ name: f.name, type: f.type, lastModified: f.lastModified }));
  await cache.put(SHARE, Response.json({ title: field('title'), text: field('text'), url: field('url'), files: list }));
  return Response.redirect(new URL('/share?shared=1', location.origin).href, 303);
}

/** The waiting share, `{title, text, url, files}` with each file a File again, or null. */
async function waitingShare() {
  const cache = await caches.open('shared');
  const entry = await cache.match(SHARE);
  if (!entry) return null;
  const share = await entry.json();
  const files = await Promise.all(
    share.files.map(async ({ name, type, lastModified }, i) => new File([await (await cache.match(sharedFile(i))).blob()], name, { type, lastModified })),
  );
  return { ...share, files };
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname === '/share' && event.request.method === 'POST') {
    // A share the worker cannot keep (a full disk) goes on to the server, which hands its text to the page and drops the files.
    const sent = event.request.clone();
    return event.respondWith(takeShare(event.request).catch(() => fetch(sent)));
  }
  if (url.pathname === '/share' && event.request.mode === 'navigate') {
    // /share?title=&text=&url= (the iOS app's share extension, and older installs) and /share?shared=1 (after a
    // share the worker took): the app's own page handles both, offline too.
    return event.respondWith(matchPrecache('/index.html').then((res) => res ?? fetch(event.request)));
  }
  if (url.pathname === '/auth/grant/callback' && event.request.mode === 'navigate') return event.respondWith(signIn(event.request));
  if (url.pathname === '/api/push') return; // notification state is never answered from a cache
  if (FILE.test(url.pathname)) {
    if (event.request.method === 'GET') return event.respondWith(readFile(event.request));
    if (event.request.method === 'PUT') return event.respondWith(write(event)); // in the one queue, so it lands before the record that names it
    return;
  }
  if (url.pathname.startsWith('/api/records')) {
    if (event.request.method === 'GET') return event.respondWith(read(event.request));
    return event.respondWith(write(event));
  }
  if (url.pathname === '/api/undo') return event.respondWith(undo(event));
  // One that names a mark was begun with the server, by a page this worker was not yet in charge of: it goes on there.
  if (url.pathname === '/api/changed' && url.searchParams.has('after')) return;
  if (url.pathname === '/api/changed') {
    const kind = url.searchParams.get('kind');
    const answer = readKind(kind);
    event.respondWith(answer);
    return event.waitUntil(answer.then(() => foldKind(kind)).catch(() => {}));
  }
  if (url.pathname.startsWith('/api/') && event.request.method === 'GET') return event.respondWith(read(event.request));
});

/**
 * Takes charge of the pages already open, so that an app opened for the first time works offline from then on. An install
 * page alone is left as it is: it needs no worker, and a page in a worker's charge holds back every later version while
 * it is open, which in a forgotten browser tab is for good.
 */
async function claim() {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (pages.some((page) => new URL(page.url).pathname !== '/install')) await self.clients.claim();
}

// The libraries are not part of the activation: a page waits for an activating worker to answer its requests, and the
// files can be megabytes. So the run starts here outside `waitUntil`, and a navigation starts it again, kept alive.
self.addEventListener('activate', (event) => {
  known = undefined; // read while the worker before this one was in charge, which may have seen a sign-in since
  event.waitUntil(claim());
  event.waitUntil(dropOthers());
  event.waitUntil(nameKept().catch(() => {}));
  keepLibraries();
});

self.addEventListener('message', (event) => {
  const { type, why, wait } = event.data ?? {};
  // A new version waits until the page asks, so an open page keeps the files it started with.
  if (type === 'SKIP_WAITING') {
    known = undefined; // here too: Chrome can hand this worker a page's request before its `activate`
    self.skipWaiting();
  }
  if (type === 'FLUSH') event.waitUntil(flush(why, wait).catch(() => {}));
  if (type === 'PENDING') event.waitUntil(pending().then((list) => event.ports[0].postMessage(list)));
  if (type === 'REJECTED') event.waitUntil(noticing(() => takeRejected(event.data.keep)).then((list) => event.ports[0].postMessage(list)));
  if (type === 'REPORTED') event.waitUntil(noticing(() => markReported(event.data.id)));
  if (type === 'HANDED') event.waitUntil(noticing(() => markHanded(event.data.id, event.source.id)).then(() => event.ports[0].postMessage(null)));
  if (type === 'TOLD') event.waitUntil(noticing(async () => (await rejected()).delete(event.data.id)));
  if (type === 'KEEPS_KINDS') event.ports[0].postMessage(true);
  if (type === 'COUNT') event.waitUntil(shown().then((list) => event.ports[0].postMessage(list.length)));
  if (type === 'SHARED') event.waitUntil(waitingShare().then((share) => event.ports[0].postMessage(share)));
  if (type === 'SHARED_TAKEN') event.waitUntil(caches.delete('shared'));
});

// ---- notifications: the owner's agent sent something from this app (see handroll.push in client.js) ----

self.addEventListener('push', (event) => {
  let note = {};
  try {
    note = event.data.json();
  } catch {}
  // A push must show something, so a payload we cannot read still says that something happened.
  // One tag per app unless the sender names one, so a newer notification replaces the last instead of piling up.
  event.waitUntil(
    Promise.all([
      Number.isInteger(note.badge) && note.badge >= 0 ? setBadge(note.badge) : null,
      self.registration.showNotification(String(note.title || 'New notification'), {
        body: String(note.body || ''),
        icon: '/icon-192.png',
        badge: '/badge-96.png',
        tag: String(note.tag || 'handroll-app'),
        data: { url: note.url },
      }),
    ]),
  );
});

/** The count on the app's icon, cleared at 0. A browser without the Badging API, or one that refuses it, shows none. */
async function setBadge(count) {
  try {
    await (count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge());
  } catch {}
}

// The push service ended or rotated this device's subscription. Subscribe again as handroll.push.enable() does
// (the server's key from GET /api/push, then POST the new subscription), so notifications keep arriving unasked.
const bytes = (b64url) => Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = { 'content-type': 'application/json' };

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      const subscribe = async () => {
        const { public_key } = await (await fetch('/api/push')).json();
        return self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(public_key) });
      };
      const sub = event.newSubscription ?? (await subscribe()); // some browsers hand over the new one
      const { endpoint, keys } = sub.toJSON();
      await fetch('/api/push', { method: 'POST', headers: json, body: JSON.stringify({ endpoint, keys }) });
      const old = event.oldSubscription?.endpoint;
      if (old && old !== endpoint) await fetch('/api/push', { method: 'DELETE', headers: json, body: JSON.stringify({ endpoint: old }) });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only a page of this app: whatever the payload says, a tap never leaves its origin.
  const target = new URL(event.notification.data?.url || '/', location.origin);
  const url = target.origin === location.origin ? target.href : `${location.origin}/`;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((w) => new URL(w.url).origin === location.origin);
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      return open.navigate(url).catch(() => self.clients.openWindow(url));
    }),
  );
});

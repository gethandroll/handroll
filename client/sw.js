// The app's service worker. The Worker serves it at /sw.js with `const MANIFEST = [{url, revision}]`
// prepended: the live version's files and the platform files, each with its hash, so a publish or a
// release that changes a platform file changes these bytes and the browser installs the new worker. A release that
// changes nothing the app serves leaves them as they were, so the app shows no update.
//
// `const ATTACHMENT_TYPES = [...]` comes before it too (src/contract.ts). Nothing from src/ is bundled (client/build.mjs
// refuses it): a change there would shift the minified names, and so every app's worker, with nothing it serves changed.
//
// Six stores, kept apart so an update never touches data: Workbox's precache (code), the `api` cache
// (last answers to GET /api/*), the `files` cache (records' files read online), the `shared` cache (a share from the
// share sheet that the app has not taken yet), the `libraries` cache (every file of each library the app's own files
// name) and Workbox's `writes` queue (IndexedDB).
import { matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { Queue } from 'workbox-background-sync';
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

// ---- reads: network first, the last answer when offline or the server fails ----

const offline = () => Response.json({ error: { code: 'offline', message: 'Offline, and this was never loaded before' } }, { status: 503 });

async function read(request) {
  const cache = await caches.open('api');
  try {
    const res = await fetch(request, { signal: AbortSignal.timeout(5000) });
    if (res.status >= 500) throw new Error(`server ${res.status}`);
    if (res.ok) await cache.put(request, res.clone());
    return res;
  } catch {
    return (await cache.match(request)) ?? offline();
  }
}

// ---- writes: Workbox's Queue for storage and Background Sync, with our own replay ----
// Not Workbox's replayRequests(): it treats a 500 as delivered, removes an entry before sending it and
// can send one entry twice (seen in a trial on Android and desktop Chrome). Ours holds a Web Lock so there is one flusher, removes
// the head only after the server answered, keeps it on a 5xx or network error and drops it on a 4xx.
// Three 4xx answers are not about the write, so it stays at the head: 401 (this device's sign-in ended) and
// 408 or 429 (the server asks for a pause).

const queue = new Queue('writes', { maxRetentionTime: 7 * 24 * 60, onSync: () => flush('sync') });

// A write the server refused on replay. Kept in a cache, so it reaches the app even if no page was open.
const rejected = () => caches.open('rejected');

/** Answers that keep a write queued and stop the flush: the same write is sent again later. */
const later = (status) => status >= 500 || status === 401 || status === 408 || status === 429;

// A retry comes from Background Sync (minutes apart) or from the page (opened, online, shown again); nothing here
// outlives the event that started the flush. So Retry-After is honoured only when it is short enough to wait out
// inside this flush, once; a longer one, or none, leaves the write for the next of those.
const WAIT_MAX_S = 10;
function retryAfter(res) {
  const value = res.headers.get('retry-after')?.trim();
  if (!value) return null;
  const s = /^\d+$/.test(value) ? Number(value) : (Date.parse(value) - Date.now()) / 1000; // seconds, or an HTTP date
  return Number.isNaN(s) ? null : Math.max(0, s);
}

async function flush(why) {
  await navigator.locks.request('flush-writes', async () => {
    const before = await queue.size();
    let sent = 0;
    let waited = false;
    try {
      for (;;) {
        const [head] = await queue.getAll(); // oldest first; also drops entries past maxRetentionTime
        if (!head) break;
        const res = await fetch(head.request.clone()); // a network error throws: the entry stays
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
        if (later(res.status)) throw new Error(`server ${res.status}`);
        const url = new URL(head.request.url);
        if (res.status >= 400) {
          const request = { method: head.request.method, path: url.pathname + url.search };
          // A file's bytes are not JSON and can be 10 MB: the entry names the upload and leaves its body out.
          if (!isFile(url)) {
            const body = await head.request.clone().text();
            request.body = body ? JSON.parse(body) : null;
          }
          const entry = { status: res.status, body: await res.json().catch(() => null), request };
          await (await rejected()).put(`/_rejected/${crypto.randomUUID()}`, Response.json(entry));
        } else if (res.ok && isFile(url)) {
          // Delivered: keep it, so the file still shows offline once it has left the queue. A full cache is no reason to send it again.
          await keepFile(url, await fileAnswer(head.request)).catch(() => {});
        }
        await queue.shiftRequest(); // safe under the lock: new writes are appended, so the head is still this entry
        sent++;
        if (res.status >= 400) await tell({ type: 'rejected' });
      }
    } finally {
      const left = (await queue.getAll()).length;
      await tell({ type: 'flushed', why, sent, left });
      // Delivered, dropped after a refusal, or past its retention time: the page shows what still waits.
      if (left !== before) await tell({ type: 'queue', count: left });
    }
  });
}

async function write(event) {
  const copy = event.request.clone();
  try {
    // Keep order: a new write never overtakes ones still queued.
    if ((await queue.size()) > 0) throw new Error('behind the queue');
    const res = await fetch(event.request);
    // Not a refusal of the write itself: queue it, so it is sent once the sign-in or the pause is over.
    if (later(res.status)) throw new Error(`server ${res.status}`);
    return res;
  } catch {
    await queue.pushRequest({ request: copy }); // also registers the Background Sync tag
    await tell({ type: 'queue', count: await queue.size() });
    event.waitUntil(flush('write').catch(() => {}));
    return Response.json({ queued: true }, { status: 202 });
  }
}

// Only record writes: the page lays these over what it reads, and an upload is not a record.
const pending = async () =>
  Promise.all(
    (await queue.getAll())
      .filter(({ request }) => !isFile(request.url))
      .map(async ({ request }) => {
        const url = new URL(request.url);
        const body = await request.clone().text();
        return { method: request.method, path: url.pathname + url.search, body: body ? JSON.parse(body) : null };
      }),
  );

// ---- files on records: an upload rides the writes queue; a read is answered from the queue, the network or the `files` cache ----

const FILE = /^\/api\/files\/[^/]+$/;
const isFile = (url) => FILE.test(new URL(url).pathname);
const FILES_CACHE_ENTRIES = 200;

/** An upload's bytes as the server serves them: a type it does not keep is a download, `application/octet-stream`. */
async function fileAnswer(request) {
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  return new Response(await request.clone().blob(), {
    headers: { 'content-type': ATTACHMENT_TYPES.includes(type) ? type : 'application/octet-stream', 'x-content-type-options': 'nosniff' },
  });
}

/** Keeps a whole file under its path alone (an upload's `?kind=` is not part of it), newest last; past the cap the oldest goes. */
async function keepFile(url, res) {
  const cache = await caches.open('files');
  const key = new URL(url).pathname;
  await cache.delete(key); // so a file kept again counts as the newest
  await cache.put(key, res);
  const keys = await cache.keys(); // in the order they were put
  for (const old of keys.slice(0, Math.max(0, keys.length - FILES_CACHE_ENTRIES))) await cache.delete(old);
}

/** The newest upload of this path still queued, answered as the server will once it is delivered. */
async function queuedFile(path) {
  if ((await queue.size()) === 0) return null; // a count, so a read with nothing queued loads no bodies
  const hit = (await queue.getAll()).findLast(({ request }) => request.method === 'PUT' && new URL(request.url).pathname === path);
  return hit ? fileAnswer(hit.request) : null;
}

/**
 * The request's `Range` cut from a whole answer: 206 with `content-range`, or 416 when it starts past the end. Kept
 * files are whole, since the Cache API refuses a 206, so every range is cut here. A Range that is not one span of bytes
 * gets the whole file, as a server may answer.
 */
async function ranged(request, res) {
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
    res = await fetch(url.href, { signal: abort.signal }).finally(() => clearTimeout(timer));
    if (res.status >= 500) throw new Error(`server ${res.status}`);
  } catch {
    return ranged(request, (await (await caches.open('files')).match(url.pathname)) ?? offline());
  }
  if (res.status === 200) await keepFile(url, res.clone()).catch(() => {}); // a full disk still gets the answer
  return ranged(request, res);
}

async function takeRejected() {
  const cache = await rejected();
  const out = [];
  for (const key of await cache.keys()) {
    out.push(await (await cache.match(key)).json());
    await cache.delete(key);
  }
  return out;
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
  if (url.pathname.startsWith('/api/') && event.request.method === 'GET') return event.respondWith(read(event.request));
});

// The libraries are not part of the activation: a page waits for an activating worker to answer its requests, and the
// files can be megabytes. So the run starts here outside `waitUntil`, and a navigation starts it again, kept alive.
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
  keepLibraries();
});

self.addEventListener('message', (event) => {
  const { type, why } = event.data ?? {};
  // A new version waits until the page asks, so an open page keeps the files it started with.
  if (type === 'SKIP_WAITING') self.skipWaiting();
  if (type === 'FLUSH') event.waitUntil(flush(why).catch(() => {}));
  if (type === 'PENDING') event.waitUntil(pending().then((list) => event.ports[0].postMessage(list)));
  if (type === 'REJECTED') event.waitUntil(takeRejected().then((list) => event.ports[0].postMessage(list)));
  if (type === 'COUNT') event.waitUntil(queue.size().then((n) => event.ports[0].postMessage(n)));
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

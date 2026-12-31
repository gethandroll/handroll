// The handroll data client: import { handroll } from '/_handroll/client.js'
// The platform also adds this script to every page it serves, so the service worker (offline open,
// the write queue, updates) runs even on a page that never imports it.

export class HandrollError extends Error {
  constructor(status, body, request) {
    const { code = status ? 'http' : 'offline', message = status ? `HTTP ${status}` : 'Offline', ...detail } = body?.error ?? {};
    super(message);
    this.name = 'HandrollError';
    Object.assign(this, detail); // `current` on a 409, `field` and `schema` on a 422
    this.status = status;
    this.code = code;
    if (request) this.request = request;
  }
}

const handlers = {
  change: new Set(),
  'update-ready': new Set(), // never fires, since Handroll draws the notice itself: live apps listen for it, and `on` must not throw in them
  'write-failed': new Set(),
  'auth-required': new Set(),
  shared: new Set(),
  queue: new Set(),
};
const emit = (type, detail) => handlers[type].forEach((fn) => queueMicrotask(() => fn(detail)));
const failed = []; // refused and expired writes that came before the app listened, kept for its first handler
let shared = null; // `{share, taken}`: a share that arrived before the app listened, and what to do once it is handed over

// A draft, or the app in a demo's frame: neither is an installed app, so neither is counted, reviewed or worked offline.
const PREVIEW = /^[^.]+?--[^.]+?--(preview|f)(--|\.)/.test(location.hostname);
const sw = (!PREVIEW || document.querySelector('meta[name="handroll-worker"]')) && 'serviceWorker' in navigator ? navigator.serviceWorker : null;
let registration = null;

async function call(method, path, body, write) {
  const headers = {};
  const raw = body instanceof Blob; // a file's bytes, sent as they are
  if (body !== undefined) headers['content-type'] = raw ? body.type || 'application/octet-stream' : 'application/json';
  if (write) headers['idempotency-key'] = crypto.randomUUID();
  let res;
  try {
    res = await fetch(path, { method, headers, body: body === undefined || raw ? body : JSON.stringify(body) });
  } catch {
    throw new HandrollError(0, null);
  }
  const json = await res.json().catch(() => null);
  if (res.status === 202 && json?.queued) return json; // `{queued: true, at}`, `at` when it was queued
  if (saysShared(res)) shareFound();
  if (res.status === 401) emit('auth-required'); // a read answered online; a write met by it was queued and the worker says so
  if (!res.ok) throw new HandrollError(res.status, json);
  if (json?.event_id) ownChanges.add(json.event_id);
  return json;
}

/**
 * Ask the service worker for something over a MessageChannel; `fallback` when there is no worker, or when it has not
 * answered within `wait` milliseconds. A `wait` of null waits for the answer however long it takes.
 */
function ask(type, fallback, wait = 2000, more) {
  const worker = sw?.controller;
  if (!worker) return Promise.resolve(fallback);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (e) => resolve(e.data);
    worker.postMessage({ type, ...more }, [channel.port2]);
    if (wait !== null) setTimeout(() => resolve(fallback), wait);
  });
}

const idOf = (path) => decodeURIComponent(path.split('?')[0].split('/')[3] ?? '');

/**
 * A read of records (`load` asks for them), with the queue laid over it. Writes still in the queue are not on the
 * server yet, so they are shown in what the app reads, marked `pending`. A write that left the queue while the read was
 * on its way can be missing from the answer too: the server answered before the write landed. So the queue is read
 * before and after, and a write that was in it before and is gone after is laid over the answer as well, as delivered.
 * A write made from an older version than the answer's is not laid over it: it was delivered already, or the server will
 * refuse it, and an edit made from it would undo what another device saved. `trash` takes the records whose delete was
 * laid over.
 *
 * Only the server names who made a record. So one this device made is marked `made_here`, waiting or delivered, until a
 * read has it from the server: without a maker alone it would look like the owner's.
 *
 * The server dates a write when it lands. Until then it has this device's time, which is only for showing and sorting:
 * it is never sent, and versions alone decide which write is stale.
 */
async function overlaid(load, { kind, cursor } = {}, trash = []) {
  const before = await ask('PENDING', []);
  const res = await load();
  const after = await ask('PENDING', []);
  const queued = new Set(after.map((w) => JSON.stringify(w)));
  const records = res.records;
  const lay = (w, pending) => {
    const mark = pending ? { pending: true } : {};
    if (w.method === 'POST') {
      const { id, kind: k, data } = w.body;
      if (!cursor && (!kind || kind === k) && !records.some((r) => r.id === id)) records.unshift({ id, kind: k, data, version: 1, created: w.at, updated: w.at, deleted: null, made_here: true, ...mark });
    } else if (w.method === 'PUT') {
      const i = records.findIndex((r) => r.id === idOf(w.path));
      const r = records[i];
      if (!r || r.version > w.body.version) return;
      // Never older than the version it was made from, on a device whose clock is behind.
      Object.assign(r, { data: w.body.data, version: w.body.version + 1, updated: Math.max(r.updated, w.at), ...mark });
      if (!cursor) records.unshift(...records.splice(i, 1)); // a list is newest first, by `updated`
    } else if (w.method === 'DELETE') {
      const version = Number(new URLSearchParams(w.path.split('?')[1]).get('version'));
      const i = records.findIndex((r) => r.id === idOf(w.path) && (r.deleted || r.version <= version));
      if (i < 0) return;
      const [r] = records.splice(i, 1);
      trash.push(r.deleted ? r : { ...r, updated: Math.max(r.updated, w.at), deleted: w.at, version: r.version + 1, ...mark });
    }
  };
  for (const w of before) if (!queued.has(JSON.stringify(w))) lay(w, false);
  for (const w of after) lay(w, true);
  return res;
}

const read = (path, q) => overlaid(() => call('GET', path), q);

/**
 * One record, with the queue laid over it, so an edit made from it starts from the last one made on this device. A
 * deleted record is answered with `deleted` set, as the server answers it, while the delete still waits too.
 */
async function readOne(id) {
  id = String(id);
  let failure;
  const trash = [];
  const { records } = await overlaid(async () => {
    try {
      return { records: [await call('GET', `/api/records/${encodeURIComponent(id)}`)] };
    } catch (error) {
      failure = error; // a record made offline is not on the server yet: the queue may still have it
      return { records: [] };
    }
  }, {}, trash);
  const record = [...records, ...trash].find((r) => r.id === id);
  if (!record) throw failure;
  return record;
}

const query = (q) => {
  const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  return p.size ? `?${p}` : '';
};

/** A picture whose longer edge is over `edge` pixels, drawn smaller and sent as a JPEG; anything else as it is. */
async function shrink(blob, edge) {
  if (!blob.type.startsWith('image/')) return blob;
  const picture = await createImageBitmap(blob);
  const scale = edge / Math.max(picture.width, picture.height);
  if (scale >= 1) {
    picture.close();
    return blob;
  }
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(picture.width * scale)), Math.max(1, Math.round(picture.height * scale)));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // a JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
}

// ---- notifications ----

const pushSupported = () => !PREVIEW && !!sw && 'PushManager' in window && 'Notification' in window;
const bytes = (b64url) => Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sha256Hex = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Where this browser keeps whose notifications it gets: the id of who turned them on here, or 'owner'. */
const PUSH_WHOSE = 'handroll.push';
// Not `call`, which would tell the app that a sign-in is needed: this was not the app's request. `no-store`, so the worker
// never answers with who was here before.
const pushPerson = async () => (await (await fetch('/api/me', { cache: 'no-store' })).json()).me.id ?? 'owner';
async function tellPush(sub) {
  const person = await pushPerson();
  const { endpoint, keys } = sub.toJSON();
  await call('POST', '/api/push', { endpoint, keys });
  try {
    localStorage.setItem(PUSH_WHOSE, person);
  } catch {} // no storage: the next load tells again all the same
}

/**
 * A browser with notifications on says so once per load, so that the server keeps them under the sign-in it has now:
 * signing out ended them there, and only there. Someone else using the app here now gives them up instead, so neither
 * gets the other's. A failure changes nothing the app sees.
 */
const pushTold = (async () => {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  const sub = await (await sw.getRegistration())?.pushManager.getSubscription();
  if (!sub) return;
  let whose = null;
  try {
    whose = localStorage.getItem(PUSH_WHOSE);
  } catch {}
  if (whose !== null && whose !== (await pushPerson())) await sub.unsubscribe();
  else await tellPush(sub);
})().catch(() => {});

/** On only when this browser holds a subscription and the server still has it (a push service can end one). */
async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  await pushTold;
  const sub = await (await sw.ready).pushManager.getSubscription();
  if (!sub) return 'off';
  const [{ devices }, mine] = await Promise.all([call('GET', '/api/push'), sha256Hex(sub.endpoint)]);
  return devices.some((d) => d.endpoint_hash === mine) ? 'on' : 'off';
}

// ---- the phone: the screen kept on, the icon's count ----

let lock = null; // the WakeLockSentinel while the screen is kept on
let keepAwake = false; // the app holds the lock, or takes it again when shown
let taking = null; // a request to the browser on its way, so two calls at once take one lock; a release forgets it

/**
 * Asks the browser to keep the screen on. False where it has no wake lock or refuses one (a hidden page, a low battery),
 * and when the app released the lock before the browser gave it.
 */
function takeLock() {
  if (taking) return taking;
  const mine = (async () => {
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (taking !== mine) {
        await sentinel.release();
        return false;
      }
      // The browser lets go whenever the page is hidden; the lock is taken again when it is shown.
      sentinel.addEventListener('release', () => {
        if (lock === sentinel) lock = null;
      });
      lock = sentinel;
      keepAwake = true;
      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    if (taking === mine) taking = null;
  });
  taking = mine;
  return mine;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && keepAwake && !lock) takeLock();
});

/** Calls a Badging API method: true once done, false where the browser has none or refuses it. */
async function badge(method, ...args) {
  try {
    await navigator[method](...args);
    return true;
  } catch {
    return false;
  }
}

export const handroll = {
  /**
   * The app, its kinds and what this device may do with each: `{name, slug, accent, kinds: [{name, schema, access}]}`; and who
   * is in it: `me: {id, name}` and `people: [{id, name, left}]`, the owner first with `id` null.
   */
  me: () => call('GET', '/api/me'),

  records: {
    /** Newest first. `{records, cursor}`; pass `cursor` back for the next page: a page may hold fewer than `limit`, and only a null `cursor` is the end. */
    list({ kind, cursor, limit } = {}) {
      return read(`/api/records${query({ kind, cursor, limit })}`, { kind, cursor });
    },
    /** Full-text search, best match first, in pages as `list`'s. */
    async search(text, { kind, cursor, limit } = {}) {
      const res = await read(`/api/records${query({ q: text, kind, cursor, limit })}`, { kind, cursor: 'search' });
      return { records: res.records, cursor: res.cursor };
    },
    get: readOne,
    /** `{record, event_id}`, or `{record, queued: true}` offline (the record carries `pending: true` and `made_here: true`). */
    async create(kind, data) {
      const id = crypto.randomUUID();
      const res = await call('POST', '/api/records', { kind, data, id }, true);
      return res.queued ? { record: { id, kind, data, version: 1, created: res.at, updated: res.at, deleted: null, pending: true, made_here: true }, queued: true } : res;
    },
    /** `version` is the one you read. A stale one throws a HandrollError with status 409 and `current`. */
    async update(id, data, version) {
      const res = await call('PUT', `/api/records/${encodeURIComponent(id)}`, { data, version }, true);
      return res.queued ? { record: { id, data, version: version + 1, updated: res.at, pending: true }, queued: true } : res;
    },
    /** Soft delete; `undo(event_id)` brings it back. */
    async remove(id, version) {
      const res = await call('DELETE', `/api/records/${encodeURIComponent(id)}?version=${version}`, undefined, true);
      return res.queued ? { record: { id, version: version + 1, pending: true }, queued: true } : res;
    },
  },

  /** Files for records: a picture, a recording, a PDF of at most 10 MB. A kind's `file_fields` (see `me()`) hold file ids. */
  files: {
    /**
     * Uploads `blob` for a record of `kind`: `{id}`, or `{id, queued: true}` offline (the upload waits in the same queue
     * as record writes, and is sent in order). `resize` is the longest edge in pixels, for a picture: a larger one is
     * drawn smaller and sent as a JPEG; a smaller one, and anything that is not a picture, is sent as it is.
     *
     * Online, `await` the upload before the record write that names its id in a file field: a record can only name a
     * file already stored, and the write is refused otherwise. Offline, both calls return at once and the queue sends
     * the file first, then the record.
     */
    async put(blob, { kind, resize } = {}) {
      const id = crypto.randomUUID();
      const res = await call('PUT', `/api/files/${id}?kind=${encodeURIComponent(kind)}`, resize ? await shrink(blob, resize) : blob);
      return res.queued ? { id, queued: true } : { id };
    },
    /** Where the file is read, in an `<img>` or `<audio>`: the same address online and off, delivered or still queued. */
    url: (id) => `/api/files/${encodeURIComponent(id)}`,
  },

  /** Reverse a write by the `event_id` it returned. Needs a connection. */
  undo: (eventId) => call('POST', '/api/undo', { event_id: eventId }),

  /**
   * The screen kept on while the app is in front. `request()` resolves true once held, false where the browser has no
   * wake lock or refuses it; the browser lets go whenever the app is hidden, and it is taken again each time the app is
   * shown, until `release()`.
   */
  wakeLock: {
    async request() {
      return lock ? true : takeLock();
    },
    async release() {
      keepAwake = false;
      taking = null;
      const held = lock;
      lock = null;
      await held?.release().catch(() => {});
    },
    get held() {
      return !!lock && !lock.released;
    },
  },

  /**
   * Counts one use of something the app wants to know is used, such as a screen shown or a button pressed: `name` is up
   * to 32 lowercase letters, digits and hyphens, else a TypeError. The counts go to the server when the page is hidden,
   * and the owner's agents read them in get_app's `usage.actions`. A preview counts nothing.
   */
  count(name) {
    if (typeof name !== 'string' || !/^[a-z0-9-]{1,32}$/.test(name)) throw new TypeError('A count name is up to 32 lowercase letters, digits and hyphens');
    counted.set(name, (counted.get(name) ?? 0) + 1);
  },

  /**
   * The count on the app's icon. Each call resolves true once done, false where the browser shows no count or refuses
   * it. `set` takes a whole number from 0 to 9,999, and 0 clears the count; anything else rejects with a TypeError.
   */
  badge: {
    async set(count) {
      if (!Number.isInteger(count) || count < 0 || count > 9999) throw new TypeError(`handroll.badge.set: ${count} is not a whole number from 0 to 9999`);
      return count === 0 ? badge('clearAppBadge') : badge('setAppBadge', count);
    },
    clear: () => badge('clearAppBadge'),
  },

  /** The writes this device still holds to send, record writes and file uploads both: 0 with no service worker. */
  queue: {
    count: () => ask('COUNT', 0),
  },

  /**
   * 'change': data may have changed: read again. `{why}` says why: 'synced' (queued writes delivered), 'visible' (the app is
   *   shown or used again, or something changed while it was in view beside another window), or 'shared' (the app is shared
   *   and another person may have changed something, within about 15 seconds).
   *   Keep what is being typed. This is not the 'shared' event below.
   * 'write-failed': a queued write was refused, or waited over 7 days (a HandrollError with `request`). It can fire
   *   more than once for one write, in another tab or when a page closed within a second of it, so the handler must not
   *   reload the page or save the write again.
   * 'auth-required': this device's sign-in ended; queued writes wait until the user signs in again.
   * 'shared': `{title, text, url, files}` shared to the app from the share sheet (not a person sharing the app); `files` is a list of File, [] when none.
   * 'queue': `{count}`, the writes still held to send, when a write is queued and when sending changes the count.
   * Returns a function that removes the handler.
   */
  on(type, fn) {
    if (!handlers[type]) throw new Error(`handroll.on: no event "${type}"`);
    handlers[type].add(fn);
    if (type === 'write-failed') for (const notice of failed.splice(0)) tellFailed(notice, [fn]);
    if (type === 'shared' && shared) {
      const { share, taken } = shared;
      shared = null;
      queueMicrotask(() => fn(share));
      if (taken) queueMicrotask(taken);
    }
    return () => handlers[type].delete(fn);
  },

  /**
   * Notifications from your agent, on this device. Offer them behind a button: `enable()` asks the browser
   * for permission, and a browser only asks in answer to a tap. Each call resolves to the state afterwards:
   * 'on', 'off', 'blocked' (the user said no in the browser; only its settings can undo that) or
   * 'unsupported' (no push here: on iPhone only the app added to the home screen has it).
   */
  push: {
    status: () => pushState(),
    async enable() {
      if (!pushSupported()) return 'unsupported';
      if ((await Notification.requestPermission()) !== 'granted') return pushState();
      const { public_key } = await call('GET', '/api/push');
      const sub = await (await sw.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(public_key) });
      await tellPush(sub);
      return 'on';
    },
    async disable() {
      if (!pushSupported()) return 'unsupported';
      await pushTold;
      const sub = await (await sw.ready).pushManager.getSubscription();
      if (sub) {
        await call('DELETE', '/api/push', { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      return pushState();
    },
  },

  /** Switch to the waiting version and reload. The notice of a new version calls it; an app may from a button of its own. */
  applyUpdate() {
    const waiting = registration?.waiting;
    if (!waiting) return location.reload();
    // In Chromium a request that comes as the old worker is stopped for this starts it again, and the new one then stays
    // waiting, however often it is asked. Starting a worker of any kind has the browser look at the one that waits again. This
    // one is a file the app keeps that is no script, so nothing runs. Not once the new one is here: started as the page
    // reloads, it can leave the next page with no service worker.
    const nudge = setInterval(() => new Worker('/_handroll/base.css'), 1000);
    const reload = () => {
      clearInterval(nudge);
      location.reload();
    };
    sw.addEventListener('controllerchange', reload, { once: true });
    waiting.postMessage({ type: 'SKIP_WAITING' });
  },
};

// ---- share target ----

/** Hands a share to the app's 'shared' handlers, or keeps it for the first one; then `taken`, if given, runs. */
function hand({ title, text, url, files }, taken) {
  // Android apps often put the link in `text`.
  const share = { title, text, url: url || (text.match(/https?:\/\/\S+/)?.[0] ?? ''), files };
  if (!handlers.shared.size) {
    shared = { share, taken };
    return;
  }
  emit('shared', share);
  if (taken) queueMicrotask(taken);
}

if (location.pathname === '/share') {
  const p = new URLSearchParams(location.search);
  if (p.has('shared')) {
    // The service worker took a share from the share sheet and kept it. Wait for it however long the worker takes (a
    // share must not be lost to a time-out), and let the worker forget it only once the app has it.
    ask('SHARED', null, null).then((share) => {
      if (share) hand(share, () => sw.controller?.postMessage({ type: 'SHARED_TAKEN' }));
    });
  } else {
    hand({ title: p.get('title') ?? '', text: p.get('text') ?? '', url: p.get('url') ?? '', files: [] });
  }
  history.replaceState(null, '', '/');
}

// ---- uses the page counts, sent when it is hidden (src/core/app-usage.ts) ----

const counted = new Map();
function sendCounts() {
  if (PREVIEW || !counted.size) return;
  // At most 20 names a call, as the server takes them.
  const names = [...counted].slice(0, 20);
  for (const [name] of names) counted.delete(name);
  fetch('/api/usage', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ counts: Object.fromEntries(names.map(([name, n]) => [name, Math.min(n, 10_000)])) }),
    keepalive: true,
  }).catch(() => {});
  sendCounts();
}
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && sendCounts());
addEventListener('pagehide', sendCounts);

// ---- asking whether something changed ----

// An app other people use too says so in the `handroll-shared` header of its /api answers, so a page learns it from an
// answer it asked for anyway, and an app nobody shares sends nothing more while it is in use. While the page is shown and
// online, it asks for the changes since the newest it knows every CHANGES_SECONDS, and fires `change` with `why: 'shared'`
// when there are any. What this page wrote is left out: an app may draw its screen again at a `change`, and lose what is
// being typed.
//
// At a computer the page can also be in view beside the window in use, such as the chat with the owner's agent. It is never
// hidden, so nothing would tell it to read again. So any app asks while another window has the focus, until AWAY_MINUTES
// after this one last had it, and the reason is 'visible'. It looks for a new version then too: a publish is no record.

const AWAY_MINUTES = 10;
const CHANGES_SECONDS = 15; // LIMITS.changes_poll_seconds, which the client cannot import
let sharedApp = false; // other people use the app too
let knownChange = null; // the newest number this page knows of; kept while it is hidden
const ownChanges = new Set(); // the numbers of this page's own writes
let changesTimer = 0; // the one timer for the next ask
let changesAsking = false; // an ask is on its way
let changesRefused = false; // the sign-in ended: no more asking until the page is shown again
let lastUsed = Date.now(); // when this window last had the focus

const beside = () => RECORDS && !document.hasFocus() && Date.now() - lastUsed < AWAY_MINUTES * 60_000;
const watching = () => (sharedApp || beside()) && !changesRefused && document.visibilityState === 'visible' && navigator.onLine;

/** Asks at once, then every CHANGES_SECONDS, while `watching`; stops the timer otherwise. `once` asks at once in any case. */
function watch(once) {
  clearTimeout(changesTimer);
  changesTimer = 0;
  if (changesAsking || !(watching() || once === true)) return;
  if (beside()) registration?.update().catch(() => {});
  askChanges();
}

async function askChanges() {
  changesAsking = true;
  try {
    // The service worker leaves it alone: offline it must fail, not answer from a cache.
    const res = await fetch(`/api/changes${knownChange === null ? '' : `?after=${knownChange}`}`, { cache: 'no-store' });
    if (res.status === 401) {
      changesRefused = true;
      emit('auth-required');
      return;
    }
    if (!res.ok) return;
    sharedApp = saysShared(res);
    const { last, ids } = await res.json();
    // No `ids`: too many changes to tell apart, or no number to start from, since sayOpened has no answer yet.
    const others = !ids || ids.some((id) => !ownChanges.has(id));
    knownChange = Math.max(knownChange ?? 0, last);
    if (others) emit('change', { why: sharedApp ? 'shared' : 'visible' });
  } catch {
    // dropped: the next ask comes in its turn
  } finally {
    changesAsking = false;
    clearTimeout(changesTimer);
    changesTimer = watching() ? setTimeout(watch, CHANGES_SECONDS * 1000) : 0;
  }
}

const saysShared = (res) => res.headers.get('handroll-shared') === '1';

/**
 * An answer said the app is shared: starts asking. Only /api/changes itself, asked past the service worker, says that it
 * no longer is: an answer the worker kept and an error carry no header either, and must not end the asking.
 */
function shareFound() {
  if (sharedApp) return;
  sharedApp = true;
  watch();
}

// Leaving for another tab or app takes the focus just before it hides the page, and a page is shown just before it gets
// the focus back. So without the focus, the first ask waits a second to see.
const leftBeside = () => {
  if (!document.hasFocus()) changesTimer ||= setTimeout(watch, 1000);
};
document.addEventListener('visibilitychange', () => {
  changesRefused = false;
  if (sharedApp) return watch();
  clearTimeout(changesTimer);
  changesTimer = 0;
  leftBeside();
});
addEventListener('blur', () => {
  lastUsed = Date.now();
  leftBeside();
});
leftBeside();
// The window is used again. It was in view all along, so the app is told only if something changed. On a computer it also
// looks for a new version, since a publish may have come after the last look.
addEventListener('focus', () => {
  lastUsed = Date.now();
  changesRefused = false;
  if (Date.now() - shownAt < 1000 || document.visibilityState !== 'visible' || !RECORDS) return;
  if (matchMedia('(hover: hover)').matches) registration?.update().catch(() => {});
  watch(true);
});
addEventListener('online', () => watch());
addEventListener('offline', () => watch());

// ---- opened: the page came into view (src/core/app-usage.ts) ----

// Said on a load in view and on each return, since the browser and the service worker also ask the server with nobody
// there. With no network it is said once that returns. The install page is Handroll's, seen before the app is opened.
// The answer says whether the owner has the app in Review mode.
let asked = 0; // the newest ask: a slower answer to an older one is stale
let shownAt = 0; // when it was last said: a focus that comes with it has nothing to add
function sayOpened() {
  if (document.visibilityState !== 'visible') return;
  shownAt = Date.now();
  const ask = ++asked;
  fetch('/api/opened', { method: 'POST', keepalive: true }).then(
    (res) => {
      if (saysShared(res)) shareFound();
      // The browser keeps a request open until its answer has been read, so a refusal is read too.
      return res.json().then(
        (answer) => {
          if (!res.ok) return;
          // The app reads its records as this is said, so it has seen the changes up to here. A shared app hears of them.
          if (!sharedApp) knownChange = Math.max(knownChange ?? 0, answer.last);
          if (ask === asked) review(answer.review_mode === true, true);
        },
        () => {},
      );
    },
    () => addEventListener('online', sayLate, { once: true }),
  );
}
/** The network is back for a page shown without it: what it shows came from the cache, so it reads again. */
function sayLate() {
  if (document.visibilityState !== 'visible') return;
  sayOpened();
  emit('change', { why: 'visible' });
}
if (!PREVIEW && location.pathname !== '/install') {
  sayOpened();
  document.addEventListener('visibilitychange', sayOpened);
}

// ---- errors: what the page met, kept for the owner's agent ----

// An uncaught error, a rejection nobody handled and a queued write the server refused are reported to the app's own
// host, which keeps the last few for the owner's agent to read in get_app. Only the message, cut short, and where it
// happened (path, line, column) are sent: never a record, a query string or the rest of the stack. A page sends each
// error once and at most REPORTS in all, so an error in a loop costs one request.

const REPORTS = 10;
const reported = new Set();
const version = Number(document.querySelector('meta[name="handroll-version"]')?.content) || undefined;

/** `<path>:<line>:<column>` of the first stack frame on this origin, or ''. */
function placeOf(stack) {
  for (const line of String(stack ?? '').split('\n')) {
    const m = line.match(/(https?:\/\/[^\s)]+):(\d+):(\d+)/);
    if (!m) continue;
    try {
      const url = new URL(m[1]);
      if (url.origin === location.origin) return `${url.pathname}:${m[2]}:${m[3]}`;
    } catch {}
  }
  return '';
}

function report(message, at) {
  message = String(message).slice(0, 300); // LIMITS.app_error_chars: the server cuts it there too
  if (reviewing && !heldErrors.some((e) => e.message === message && e.at === at)) heldErrors = [...heldErrors, { message, at: at.slice(0, 220) }].slice(-10);
  const key = `${message}\n${at}`;
  if (reported.has(key) || reported.size >= REPORTS) return;
  reported.add(key);
  fetch('/api/errors', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ errors: [{ message, at, version }] }),
    keepalive: true,
  }).catch(() => {});
}

const describe = (e) => (e instanceof Error ? `${e.name}: ${e.message}` : typeof e === 'string' ? e : 'Non-Error thrown');

addEventListener('error', (e) => {
  // A resource that failed to load is an event on its element, not a script error: it carries no `error` and no message.
  if (!e.message && !e.error) return;
  const place = placeOf(e.error?.stack) || (e.filename ? placeOf(`${e.filename}:${e.lineno}:${e.colno}`) : '');
  report(e.error ? describe(e.error) : e.message, place);
});
addEventListener('unhandledrejection', (e) => report(`Unhandled rejection: ${describe(e.reason)}`, placeOf(e.reason?.stack)));

// ---- Review mode: what the owner just did, for a report they send from the app (client/report/) ----

// While the owner has the app in Review mode, the page keeps in memory the last actions of the last minute and the
// last errors it met, and shows a tab that opens a sheet to send them. Nothing of it leaves the page but by that
// sheet's Send. A reload, hiding the page or the switch going off forgets it all. The last answer is stored, so a load
// with no network does as it was last told. A preview and the install page never record.
//
// What a person typed is never kept: a typing step names the field, a tap names the control, and neither ever reads a
// field's value, placeholder or chosen option. A field an app built itself, a suggestion and a button that shows a
// choice are named by their label alone, since their text is what was typed or chosen. A tap on a key of a PIN pad or a
// calculator or inside [data-private] keeps neither name nor point, and a drag there is not kept. While a password,
// one-time code or card field is on screen, nothing is kept at all, nor while one shows what was typed in it.

const REVIEW = 'handroll-review';
const RECORDS = !PREVIEW && location.pathname !== '/install';
const KEEP_MS = 60_000;
const KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Space', 'Tab'];
const SECRET = 'input[type=password i],[autocomplete*=password i],[autocomplete*=one-time-code i],[autocomplete*=cc- i]';
const NOT_TEXT = /^(button|submit|reset|image|checkbox|radio|range|color|file|hidden)$/;
const ROLES = 'button checkbox combobox gridcell link listbox menuitem menuitemcheckbox menuitemradio option radio searchbox slider spinbutton switch tab textbox treeitem';
const CONTROL = `a[href],button,input,select,textarea,summary,label,[contenteditable]:not([contenteditable=false]),[tabindex]:not([tabindex^="-"]),${ROLES.replace(/\w+/g, '[role=$&]').replaceAll(' ', ',')}`;
const OPAQUE = 'input,select,textarea,[contenteditable],[data-private],[aria-hidden=true],script,style';
// What such a control shows is what was typed or chosen.
const SHOWS_VALUE = `[aria-haspopup]:not([aria-haspopup=menu],[aria-haspopup=true]),${['textbox', 'searchbox', 'combobox', 'spinbutton', 'slider', 'listbox', 'option'].map((r) => `[role=${r}]`)}`;
// A key of a pad: "1", "+", "00", "2 ABC", "0 +", "Digit 1", "Seven".
const PAD_KEY = /^\S$|^\d{2,3}$|^\d ?([A-Z]{3,4}|\+)$|\b(digit|number|key|button) \S$|^(zero|one|two|three|four|five|six|seven|eight|nine)$/i;
const INPUT_ROLES = { button: 'button', submit: 'button', reset: 'button', image: 'button', checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton', search: 'searchbox' };

let reviewing = false;
let dismissed = false; // the owner hid the tab until the next load
let sheet = null; // the import of report.js, which resolves to null if it could not load
let listening = null;
let held = []; // {t, step}, the oldest first
let heldErrors = [];
let press = null; // the pointer that is down: {id, t, path, points}
let typing = null; // the field the newest step typed in
const secrets = new Set(); // the secret fields seen: "Show password" makes one a plain field

const recorder = {
  version: version ?? null,
  /** The steps of the last minute, each `ago` counted from now. */
  steps() {
    const now = performance.now();
    return held.filter((s) => now - s.t <= KEEP_MS).map(({ t, step }) => ({ ago: Math.round(now - t), ...step }));
  },
  errors: () => heldErrors.map((e) => ({ ...e })),
  /** Stops recording and takes the tab away until the page is loaded again. */
  hide() {
    dismissed = true;
    review(false);
  },
  /** The server turned Review mode off, asked by the sheet: an answer to an older ask, still on its way, is stale. */
  off() {
    asked++;
    review(false, true);
  },
};

function forget() {
  held = [];
  heldErrors = [];
  press = typing = null;
}

/** Follows the switch: `heard` when the server said so, which is then stored. */
function review(on, heard) {
  if (heard)
    try {
      if (on) localStorage.setItem(REVIEW, '1');
      else localStorage.removeItem(REVIEW);
    } catch {}
  on = on && RECORDS && !dismissed;
  if (on === reviewing) return;
  reviewing = on;
  forget();
  listening?.abort();
  if (!on) return void sheet?.then((m) => m?.stop());
  listening = new AbortController();
  for (const [type, fn] of Object.entries(listeners)) addEventListener(type, fn, { capture: true, passive: true, signal: listening.signal });
  // The tab's code is loaded only in Review mode, once the page has done its own work: a busy page may have no idle
  // moment for long, so it waits two seconds at most.
  (self.requestIdleCallback ?? setTimeout)(
    () => {
      if (!reviewing) return;
      sheet ??= import('/_handroll/report.js').catch(() => (sheet = null));
      sheet.then((m) => reviewing && m?.start(recorder));
    },
    { timeout: 2000 },
  );
}

function keep(step, field = null) {
  const t = performance.now();
  held = held.filter((s) => t - s.t <= KEEP_MS).slice(-39); // LIMITS.report_steps: 40
  held.push({ t, step });
  typing = field;
}

// What is done in the tab, the sheet and the notice is Handroll's own, never a step.
const ours = (path) => path.some((n) => n.localName === 'handroll-report' || n.localName === 'handroll-notice');
const hidden = (path) => path.some((n) => n.nodeType === 1 && n.hasAttribute('data-private'));
const textField = (el) => el.isContentEditable || el.localName === 'textarea' || (el.localName === 'input' && !NOT_TEXT.test(el.type));
const point = (e) => [Math.round(e.clientX), Math.round(e.clientY)];

/** Whether a password, one-time code or card field is on screen, in the page or an open shadow root on `path`. */
function secret(path) {
  for (const root of [document, ...path.filter((n) => n instanceof ShadowRoot)])
    for (const el of root.querySelectorAll(SECRET)) secrets.add(el);
  for (const el of secrets) {
    if (!el.isConnected) secrets.delete(el);
    const r = el.getBoundingClientRect();
    if (r.width && r.height && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && el.checkVisibility?.({ visibilityProperty: true }) !== false)
      return true;
  }
  return false;
}

/** The text an element shows, leaving out fields and private parts. */
function textOf(el) {
  if (!el || el.matches(OPAQUE)) return '';
  let s = '';
  for (const n of el.childNodes) {
    if (s.length > 120) break;
    s += n.nodeType === 3 ? n.data : n.nodeType === 1 ? textOf(n) : '';
  }
  return s;
}

/** A control's name: its aria-label, its own text or an image's alt; that of a field, or of what shows a choice, only from its label. */
function nameOf(el) {
  const clean = (s) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const shown = (n) => (n && !n.closest('[data-private]') ? textOf(n) : '');
  const by = el.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => el.getRootNode().getElementById?.(id));
  const own = clean(el.getAttribute('aria-label') || by?.map((n) => (n && !n.contains(el) && !el.contains(n) ? shown(n) : '')).join(' '));
  if (own) return own;
  if (el.matches(OPAQUE) || el.matches(SHOWS_VALUE)) return clean([...(el.labels ?? [])].map(shown).join(' ') || el.title);
  return clean(shown(el) || [...el.querySelectorAll('img[alt]')].find((img) => !img.closest('[data-private]'))?.alt || el.title);
}

function roleOf(el) {
  const own = el.getAttribute('role')?.trim().split(/\s+/)[0];
  if (own) return own.slice(0, 30);
  if (el.localName === 'input') return INPUT_ROLES[el.type] ?? 'textbox';
  if (el.localName === 'select') return el.multiple || el.size > 1 ? 'listbox' : 'combobox';
  return { a: 'link', button: 'button', summary: 'button', textarea: 'textbox' }[el.localName] ?? (el.isContentEditable ? 'textbox' : '');
}

function tap(path, at) {
  let el = path.find((n) => n.nodeType === 1 && n.matches(CONTROL));
  if (el?.localName === 'label') el = el.control ?? el; // a tap on a field's label is a tap in the field
  const role = el ? roleOf(el) : '';
  const name = el && !hidden(path) ? nameOf(el) : '';
  return hidden(path) || PAD_KEY.test(name) ? { did: 'tap', role, name: '', at: null } : { did: 'tap', role, name, at };
}

/** A press ends: a tap where it moved less than 10 px, else a drag of up to 20 of its points. */
function lift(e) {
  const p = press;
  if (p?.id !== e.pointerId) return;
  press = null;
  if (secret(p.path)) return;
  const [x, y] = p.points[0];
  if (e.type === 'pointerup') p.points.push(point(e));
  const { points } = p;
  if (points.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) > 10)) {
    if (hidden(p.path)) return; // an unlock pattern, a signature
    const n = Math.min(points.length, 20);
    const ms = Math.min(Math.round(performance.now() - p.t), KEEP_MS);
    keep({ did: 'drag', points: Array.from({ length: n }, (_, i) => points[Math.round((i * (points.length - 1)) / (n - 1))]), ms });
  } else if (e.type === 'pointerup') keep(tap(p.path, [x, y]));
}

const listeners = {
  pointerdown(e) {
    const path = e.composedPath();
    press = e.isPrimary && !ours(path) && !secret(path) ? { id: e.pointerId, t: performance.now(), path, points: [point(e)] } : null;
  },
  pointermove(e) {
    if (press?.id !== e.pointerId) return;
    press.points.push(point(e));
    if (press.points.length > 400) press.points = press.points.filter((_, i) => i % 2 === 0); // a hold in a game
  },
  pointerup: lift,
  pointercancel: lift,
  keydown(e) {
    const key = e.key === ' ' ? 'Space' : e.key;
    if (e.repeat || !KEYS.includes(key)) return;
    const path = e.composedPath();
    // In a field the arrows and Space move through what is typed; only these three are steps.
    const inField = path[0].nodeType === 1 && (textField(path[0]) || path[0].localName === 'select');
    if (ours(path) || (inField && !['Enter', 'Escape', 'Tab'].includes(key)) || secret(path)) return;
    keep({ did: 'key', key });
  },
  input(e) {
    const path = e.composedPath();
    const el = path[0];
    if (el === typing || el.nodeType !== 1 || !textField(el) || ours(path) || secret(path)) return;
    keep({ did: 'type', name: hidden(path) ? '' : nameOf(el) }, el);
  },
};

if (RECORDS) {
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && forget());
  let stored = false;
  try {
    stored = localStorage.getItem(REVIEW) === '1';
  } catch {}
  review(stored);
}

// ---- the notice: a new version, or a way onto the Home Screen ----

// Handroll's one line over an app, whatever the app's own code draws. It lives as Review mode's tab does: on <html>, over
// the app, in a closed shadow root with a constructed style sheet. It takes no focus. For the first second where it stands
// a tap goes through to the app, as the thumb was on its way before the notice was. It stands as low as it can where little
// to tap or read is under it.

const NOTICE_CSS = `
:host{all:initial!important;display:block!important;position:fixed!important;inset:0!important;z-index:2147483647!important;width:auto!important;height:auto!important;margin:0!important;padding:calc(env(safe-area-inset-top) + 8px) 0 calc(env(safe-area-inset-bottom) + 8px)!important;border:0!important;background:none!important;overflow:visible!important;pointer-events:none!important;color-scheme:light dark!important;-webkit-text-size-adjust:100%!important;
--bg:#fff;--ink:#1d1d1f;--line:#c7c7cc;--focus:#0a64d6}
@media (prefers-color-scheme:dark){:host{--bg:#1c1c1e;--ink:#f5f5f7;--line:#6c6c70;--focus:#6cb2ff}}
:host([hidden]){display:none!important}
@media print{:host{display:none!important}}
div{position:absolute;left:50%;transform:translateX(-50%);box-sizing:border-box;display:flex;width:max-content;max-width:calc(100% - 16px);pointer-events:auto}
div:not(:empty){background:var(--bg);border:1px solid var(--line);border-left:4px solid #c23a2b;border-radius:10px;box-shadow:0 2px 10px rgb(0 0 0/.3)}
button{all:unset;box-sizing:border-box;min-height:44px;padding:8px 6px 8px 14px;color:var(--ink);font:600 16px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer;-webkit-tap-highlight-color:transparent}
button+button{flex:none;width:44px;padding:0;text-align:center;font-size:22px;font-weight:400}
button:focus-visible{outline:3px solid var(--focus);outline-offset:-3px;border-radius:8px}`;
const POPOVER = 'showPopover' in HTMLElement.prototype; // a browser from before 2024 has none
// What the notice waits under. An inert <html> would leave it drawn and dead to a tap.
const OVER = `html[inert],${POPOVER ? 'dialog:modal,[role=dialog]:popover-open,[role=alertdialog]:popover-open' : 'dialog[open]'}`;
const NEWER = 'New version ready. Tap to reload.';
const STEP = 12; // how far apart the points are where the page is asked what is there, in px
const CONTROL_COST = 100; // what a point on a control weighs, against 1 on words
const EARLY_MS = 1000; // how long a tap is too early to be an answer to what the notice says

let notice = null; // {host, bar, hides, yields}: `hides` says whether what it says now has to wait, `yields` from when it may not stand on a control
let stood = null; // where the notice stands: `{y, cost}`, its top in px and what is under it there
let deaf = 0; // the timer that runs while a tap goes through the notice

const button = (text, onclick) => Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick });

/** A button that would lose what the person typed. Where `risky()`, it asks `question` first and acts at the next tap. */
function careful(text, risky, question, act) {
  let asked = 0; // when it last asked
  const take = button(text, () => {
    if (asked ? performance.now() - asked < EARLY_MS : risky()) {
      asked = performance.now(); // again at each early tap, so a double click or a held key is no answer
      take.textContent = question;
      return place(true);
    }
    act(take);
  });
  document.addEventListener('visibilitychange', () => {
    if (asked) take.textContent = text; // what was typed may be saved by now
    asked = 0;
    place();
  });
  return take;
}

/** Puts a button and the × that puts it away in the notice, in place of what it said before. */
function say(take, putAway, hides) {
  const later = button('×', () => {
    putAway();
    place();
  });
  later.setAttribute('aria-label', 'Not now');
  notice ??= hang();
  notice.hides = hides;
  notice.yields = 0;
  stood = null; // so a tap meant for what it said before goes through
  notice.bar.replaceChildren();
  place();
  // A screen reader speaks what comes into a status line that is already there.
  clearTimeout(notice.timer);
  notice.timer = setTimeout(() => {
    notice.bar.append(take, later);
    place();
  }, 100);
}

/** The notice's place in the page, with nothing in it yet. */
function hang() {
  const host = document.createElement('handroll-notice');
  if (POPOVER) host.popover = 'manual';
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(NOTICE_CSS);
  root.adoptedStyleSheets = [sheet];
  const bar = document.createElement('div');
  bar.setAttribute('role', 'status');
  root.append(bar);
  // A tap here is not one in the app: it plays no game and closes nothing.
  for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend'])
    host.addEventListener(type, (e) => e.stopPropagation());

  // An app draws again as it likes, so what it changes is looked at, twice a second at most.
  let timer = 0;
  const soon = () => (timer ||= setTimeout(() => ((timer = 0), place()), 500));
  new MutationObserver((list) => list.some((m) => m.target !== host) && soon()).observe(document, { subtree: true, childList: true, attributeFilter: ['class', 'hidden', 'open', 'inert'] });
  for (const type of ['toggle', 'focusout', 'fullscreenchange', 'scroll']) addEventListener(type, soon, true);
  visualViewport.addEventListener('resize', () => {
    stood = null;
    soon();
  });
  return { host, bar };
}

/** Whether an element can be scrolled up, or down, by `by` px with what it is in. */
function scrolls(el, up, by) {
  while (!/fixed|sticky/.test(getComputedStyle(el).position) && (el = el.parentElement)) {
    const { overflowY } = getComputedStyle(el);
    const can = el === document.documentElement ? !/hidden|clip/.test(overflowY + getComputedStyle(document.body).overflowY) : /auto|scroll/.test(overflowY);
    if (can && (up ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop) >= by) return true;
  }
  return false;
}

/**
 * What a notice of `height` px would cover: a control weighs more than a line of text, and what can be scrolled clear of
 * it nothing. The page is asked what is at a few points, not where all its elements are, which takes longer the more it
 * has. Every other row of points is shifted by half a gap, so no button fits between them.
 */
function coverage(left, width, height) {
  const middle = visualViewport.offsetTop + visualViewport.height / 2;
  const weigh = (el, up) => {
    const control = el.closest(CONTROL);
    if (!control && ![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) return 0;
    return scrolls(el, up, height + STEP) ? 0 : control ? CONTROL_COST : 1;
  };
  return (top) => {
    let sum = 0;
    for (let i = 0; i * STEP < height + STEP; i++) {
      const y = top + i * STEP;
      for (let j = 0; j < 5; j++) {
        const el = document.elementFromPoint(left + (width * (j + (i % 2) / 2)) / 4.5, y);
        if (el) sum += weigh(el, y > middle);
      }
    }
    return sum;
  };
}

/** Stands the notice where it is least in the way, or hides it. `still`: a tap on it goes on being one on it. */
function place(still = false) {
  const { host, bar } = notice;
  if (!host.isConnected) document.documentElement.append(host); // the app may have drawn the whole page again
  if (POPOVER && !host.matches(':popover-open')) host.showPopover();
  const hide = (yes) => host.hidden !== yes && (host.hidden = yes);
  const shown = !host.hidden && !!stood;
  if (notice.hides() || document.fullscreenElement || document.querySelector(OVER)) return hide(true);
  hide(false);
  const { offsetTop, height } = visualViewport; // less than the page's while the keyboard is up
  const { paddingTop, paddingBottom } = getComputedStyle(host);
  const at = bar.getBoundingClientRect();
  const first = offsetTop + parseFloat(paddingTop);
  const last = offsetTop + height - parseFloat(paddingBottom) - at.height;
  const { pointerEvents } = bar.style;
  bar.style.pointerEvents = 'none'; // so the points below are the app's
  const cost = coverage(at.left, at.width, at.height);
  const was = stood?.y;
  if (!stood || stood.y > last || cost(stood.y) !== stood.cost) {
    stood = { y: last, cost: cost(last) };
    for (let y = last - STEP; stood.cost && y >= first; y -= STEP) {
      const n = cost(y);
      if (n < stood.cost) stood = { y, cost: n };
    }
  }
  bar.style.top = `${stood.y}px`;
  if (notice.yields && performance.now() > notice.yields && stood.cost >= CONTROL_COST) {
    stood = null; // the next look is for a place anywhere
    return hide(true);
  }
  if (still || (shown && was === stood.y)) return (bar.style.pointerEvents = pointerEvents);
  clearTimeout(deaf);
  deaf = setTimeout(() => (bar.style.pointerEvents = ''), EARLY_MS);
}

// A new version waits until its owner takes it, so an open page keeps the files it started with, and nothing but a tap
// reloads. This shows only as the app is opened or shown again, and goes at the first touch, key or wheel until the next
// time, so it is never drawn over a page in use.

let away = document.hidden; // the app is in use, or the notice was put away: until the app is next shown
let updating = false;

function tellUpdate() {
  if (updating || !RECORDS || self !== top) return;
  updating = true;
  const take = careful(
    NEWER,
    () => unsaved,
    'What you typed may be lost. Reload anyway?',
    () => {
      take.textContent = 'Reloading…';
      take.disabled = true;
      handroll.applyUpdate();
    },
  );
  say(
    take,
    () => (away = true),
    () => away,
  );
}

let unsaved = 0; // what the person typed since the last record was saved, counted in input events

/**
 * Once a record is saved, or queued by the worker, what was typed before it was sent is saved. An app may send it with a
 * `fetch` of its own, past the worker too, so every one the page makes is looked at here. The app gets the browser's own
 * promise, and a write that is refused or never answered changes nothing.
 */
function watchSaves() {
  const send = window.fetch;
  window.fetch = function (input, init) {
    const before = unsaved;
    const sent = send.apply(this, arguments);
    const { method, url } = input instanceof Request ? { url: input.url, method: init?.method ?? input.method } : { url: input, method: init?.method };
    if (/^(post|put)$/i.test(method))
      sent.then((res) => {
        const { origin, pathname } = new URL(url, document.baseURI);
        if (res.ok && unsaved === before && origin === location.origin && pathname.startsWith('/api/records')) unsaved = 0;
      }).catch(() => {});
    return sent;
  };
}

if (RECORDS) {
  watchSaves();
  const used = (e) => {
    // An app sends itself `input` too, as when it draws a form. Tab is how a keyboard reaches the notice, and a key held
    // for another does nothing alone.
    if (!e.isTrusted || ours(e.composedPath()) || ['Tab', 'Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    const field = e.composedPath()[0];
    if (e.type === 'input' && (textField(field) || field.type === 'file')) unsaved++;
    away = true;
    if (notice) place();
  };
  for (const type of ['pointerdown', 'keydown', 'wheel', 'input']) addEventListener(type, used, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => (away = document.hidden));
}

// A phone's browser says nothing of the Home Screen, and a tab is soon lost. So the first times an app is opened in one,
// the notice leads there, and stays until it is tapped, put away or in the way of a game: Chrome's own install where it is
// offered, which makes a real Android app of it, else the steps on Handroll's install page. A new version, which is the
// more urgent, takes its place.

const INVITE = 'handroll-install'; // stored: how often the app was opened in this browser, and in the tab's session whether it was put away
const INVITES = 2;
const INSTALLED = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const SEEN_MS = 8000; // how long the invitation may stand on a control where the app has no other room: after it, it waits for some
/** The keyboard is up: it takes a good part of the height that is seen and none of the page's. A browser's own bars take less. */
const typingNow = () => {
  const { width, height } = visualViewport;
  const { clientWidth, clientHeight } = document.documentElement;
  return height / width < (0.75 * clientHeight) / clientWidth;
};

/** A touch on a surface an app draws itself, or beside a large one: a game, where the next touch may land on the notice. */
const plays = (e) =>
  e.composedPath().some((n) => n.localName === 'canvas' || (n.nodeType === 1 && getComputedStyle(n).touchAction === 'none')) ||
  [...document.querySelectorAll('canvas')].some((c) => c.clientWidth * c.clientHeight > (innerWidth * innerHeight) / 2);

async function invite() {
  let offer = null; // Chrome's prompt, which works once
  const caught = new AbortController();
  addEventListener(
    'beforeinstallprompt',
    (e) => {
      e.preventDefault(); // the notice offers it in place of Chrome's own banner
      offer = e;
    },
    { signal: caught.signal },
  );
  try {
    const session = sessionStorage.getItem(INVITE);
    const opened = Number(localStorage.getItem(INVITE));
    if (session === 'away' || (!session && opened >= INVITES)) return caught.abort();
    // Chrome on Android knows whether the app is on this phone already: the manifest names it, and is fetched for this.
    if ((await navigator.getInstalledRelatedApps?.().catch(() => []))?.length) return caught.abort();
    if (!session) localStorage.setItem(INVITE, String(opened + 1)); // a reload, or another page of the app, is the same opening
    sessionStorage.setItem(INVITE, 'open');
  } catch {
    return caught.abort(); // a browser that keeps nothing would be asked every time
  }
  let gone = false;
  const go = () => {
    gone = true;
    caught.abort();
    try {
      sessionStorage.setItem(INVITE, 'away');
    } catch {}
  };
  addEventListener('appinstalled', () => {
    go();
    try {
      localStorage.setItem(INVITE, String(INVITES));
    } catch {}
    if (!updating) place();
  });
  if (updating) return;
  const take = careful(
    'Add this app to your Home Screen',
    () => unsaved && !offer,
    'What you typed may be lost. Leave anyway?',
    async () => {
      go();
      place();
      try {
        await offer.prompt();
      } catch {
        location.href = '/install'; // no prompt was offered, or the app used it itself
      }
    },
  );
  const touched = (e) => {
    if (updating || ours(e.composedPath()) || !plays(e)) return;
    go();
    place();
  };
  addEventListener('pointerdown', touched, { capture: true, passive: true, signal: caught.signal });
  say(take, go, () => gone || typingNow());
  notice.yields = performance.now() + SEEN_MS;
  setTimeout(place, SEEN_MS + 100);
}
if (RECORDS && self === top && !INSTALLED && matchMedia('(pointer: coarse)').matches) invite();

// ---- service worker: queue flushes, updates, refused writes ----

// The browser says once that the network is back, and a request made then can still fail, as can the server. Nothing else would send what
// waits while the app stays open, but for Background Sync, minutes later and not in every browser. So the page asks again,
// each time after twice as long, and starts over when something new asks: the network is back, a save, the app opened or shown.
const AGAIN_MS = 5000;
const AGAIN_MAX_MS = 180_000;
let again = null;
let wait = AGAIN_MS; // before the page asks next
function askAgain(after = 0) {
  clearTimeout(again);
  again = setTimeout(() => flush('again'), Math.max(wait, after));
}

/** Asks the worker to send what waits. The next time is set now, since the browser may end the worker before it says how this went. */
function flush(why) {
  if (!registration?.active) return; // the first visit: nothing waits yet
  wait = why === 'again' ? Math.min(wait * 2, AGAIN_MAX_MS) : AGAIN_MS;
  registration.active.postMessage({ type: 'FLUSH', why, wait });
  askAgain();
}

/**
 * Every open window hears how a flush went, whoever asked, and takes the wait of the one that did: so they all count the
 * same. Without Background Sync, `sync` is only a worker that started, which says nothing new to a page that will ask anyway.
 * `after` is how long the server wants to be left alone.
 */
function flushed({ why, wait: theirs, sent, failed, after }) {
  if (!failed) {
    wait = AGAIN_MS;
    clearTimeout(again);
    again = null;
  } else if (why !== 'sync' || !again) {
    wait = theirs ?? AGAIN_MS;
    askAgain(after);
  }
  if (sent) emit('change', { why: 'synced' });
}

const heard = new Set(); // the ids of the notices this page has: the worker gives each until it hears that the person was told

/**
 * Gives the app one notice. The worker counts it first, since a handler that reloads the page would otherwise be given it
 * without end, and forgets it once this page has stayed open long enough for it to be read.
 */
async function tellFailed({ error, id }, fns) {
  if (id) await ask('HANDED', null, 2000, { id });
  for (const fn of fns) queueMicrotask(() => fn(error));
  if (id) setTimeout(() => sw.controller?.postMessage({ type: 'TOLD', id }), 1000);
}

async function collectRejected() {
  // An older worker does not know `keep`: it forgets a notice as it gives it, which then has no `id`.
  for (const r of await ask('REJECTED', [], 2000, { keep: true })) {
    if (r.id && heard.has(r.id)) continue;
    heard.add(r.id);
    const error = new HandrollError(r.status, r.body, r.request);
    if (!r.reported) {
      // The code and field say what the server refused; the record's value stays out.
      report(`Queued write refused: ${error.status} ${error.code}${error.field ? ` on ${error.field}` : ''}`, '');
      if (r.id) sw.controller?.postMessage({ type: 'REPORTED', id: r.id });
    }
    if (handlers['write-failed'].size) tellFailed({ error, id: r.id }, [...handlers['write-failed']]);
    else failed.push({ error, id: r.id });
  }
}

if (sw) {
  sw.addEventListener('message', (e) => {
    if (e.data?.handroll === 'flushed') flushed(e.data);
    if (e.data?.handroll === 'rejected') collectRejected();
    if (e.data?.handroll === 'auth-required') emit('auth-required');
    if (e.data?.handroll === 'queue') {
      // Said before the worker sends what it has just queued: the browser may end it before it says how that went.
      if (e.data.count && !again) askAgain();
      emit('queue', { count: e.data.count });
    }
  });
  sw.register('/sw.js').then((reg) => {
    registration = reg;
    const ready = () => {
      // Gate on an active worker, not on this page having had a controller: a first session starts uncontrolled.
      if (reg.waiting && reg.active) tellUpdate();
    };
    // A new worker may already be installing by the time this runs (the browser checks on every load), and then
    // `updatefound` has come and gone: watch that worker too, or its update is never announced.
    const watch = () => reg.installing?.addEventListener('statechange', ready);
    reg.addEventListener('updatefound', watch);
    watch();
    ready();
    flush('open');
  });
  sw.ready.then(collectRejected);
  // Installed, the queue and the cached records are the app's data: ask the browser not to evict them under storage pressure.
  if (INSTALLED) navigator.storage?.persist?.().catch(() => {});
  addEventListener('online', () => flush('online'));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    flush('visible');
    registration?.update().catch(() => {}); // an open app is not told of a publish otherwise
    emit('change', { why: 'visible' });
  });
}

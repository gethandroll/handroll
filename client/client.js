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
  'update-ready': new Set(),
  'write-failed': new Set(),
  'auth-required': new Set(),
  shared: new Set(),
  queue: new Set(),
};
const emit = (type, detail) => handlers[type].forEach((fn) => queueMicrotask(() => fn(detail)));
let updateReady = false;
let shared = null; // `{share, taken}`: a share that arrived before the app listened, and what to do once it is handed over

const PREVIEW = location.hostname.split('.')[0].includes('--preview');
const sw = !PREVIEW && 'serviceWorker' in navigator ? navigator.serviceWorker : null;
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
  if (res.status === 202 && json?.queued) return { queued: true };
  if (res.status === 401) emit('auth-required'); // a read answered online; a write met by it was queued and the worker says so
  if (!res.ok) throw new HandrollError(res.status, json);
  return json;
}

/**
 * Ask the service worker for something over a MessageChannel; `fallback` when there is no worker, or when it has not
 * answered within `wait` milliseconds. A `wait` of null waits for the answer however long it takes.
 */
function ask(type, fallback, wait = 2000) {
  const worker = sw?.controller;
  if (!worker) return Promise.resolve(fallback);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (e) => resolve(e.data);
    worker.postMessage({ type }, [channel.port2]);
    if (wait !== null) setTimeout(() => resolve(fallback), wait);
  });
}

const idOf = (path) => decodeURIComponent(path.split('?')[0].split('/')[3] ?? '');

/**
 * A read of records, with the queue laid over it. Writes still in the queue are not on the server yet, so they are
 * shown in what the app reads, marked `pending`. A write that left the queue while the read was on its way can be
 * missing from the answer too: the server answered before the write landed. So the queue is read before and after,
 * and a write that was in it before and is gone after is laid over the answer as well, as delivered.
 */
async function read(path, { kind, cursor } = {}) {
  const before = await ask('PENDING', []);
  const res = await call('GET', path);
  const after = await ask('PENDING', []);
  const queued = new Set(after.map((w) => JSON.stringify(w)));
  const records = res.records;
  const lay = (w, pending) => {
    const mark = pending ? { pending: true } : {};
    if (w.method === 'POST') {
      const { id, kind: k, data } = w.body;
      if (!cursor && (!kind || kind === k) && !records.some((r) => r.id === id)) records.unshift({ id, kind: k, data, version: 1, created: 0, updated: 0, deleted: null, ...mark });
    } else if (w.method === 'PUT') {
      const r = records.find((r) => r.id === idOf(w.path));
      // A delivered edit the answer already holds is left as the server gave it.
      if (r && (pending || r.version <= w.body.version)) Object.assign(r, { data: w.body.data, version: w.body.version + 1, ...mark });
    } else if (w.method === 'DELETE') {
      const i = records.findIndex((r) => r.id === idOf(w.path));
      if (i >= 0) records.splice(i, 1);
    }
  };
  for (const w of before) if (!queued.has(JSON.stringify(w))) lay(w, false);
  for (const w of after) lay(w, true);
  return res;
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

const pushSupported = () => !!sw && 'PushManager' in window && 'Notification' in window;
const bytes = (b64url) => Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sha256Hex = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** On only when this browser holds a subscription and the server still has it (a push service can end one). */
async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const sub = await (await sw.ready).pushManager.getSubscription();
  if (!sub) return 'off';
  const [{ devices }, mine] = await Promise.all([call('GET', '/api/push'), sha256Hex(sub.endpoint)]);
  return devices.some((d) => d.endpoint_hash === mine) ? 'on' : 'off';
}

// ---- the phone: the screen kept on, the icon's count ----

let lock = null; // the WakeLockSentinel while the screen is kept on
let keepAwake = false; // the app asked for the lock and has not released it
let taking = null; // a request to the browser on its way, so two calls at once take one lock

/** Asks the browser to keep the screen on. False where it has no wake lock or refuses one (a hidden page, a low battery). */
function takeLock() {
  taking ??= (async () => {
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      // The browser lets go whenever the page is hidden; the lock is taken again when it is shown.
      sentinel.addEventListener('release', () => {
        if (lock === sentinel) lock = null;
      });
      lock = sentinel;
      return true;
    } catch {
      return false;
    }
  })().finally(() => (taking = null));
  return taking;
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
  /** The app, its kinds and what this device may do with each: `{name, slug, accent, kinds: [{name, schema, access}]}`. */
  me: () => call('GET', '/api/me'),

  records: {
    /** Newest first. `{records, cursor}`; pass `cursor` back for the next page. */
    list({ kind, cursor, limit } = {}) {
      return read(`/api/records${query({ kind, cursor, limit })}`, { kind, cursor });
    },
    /** Full-text search. `{records}`. */
    async search(text, { kind, limit } = {}) {
      const res = await read(`/api/records${query({ q: text, kind, limit })}`, { kind, cursor: 'search' });
      return { records: res.records };
    },
    get: (id) => call('GET', `/api/records/${encodeURIComponent(id)}`),
    /** `{record, event_id}`, or `{record, queued: true}` offline (the record carries `pending: true`). */
    async create(kind, data) {
      const id = crypto.randomUUID();
      const res = await call('POST', '/api/records', { kind, data, id }, true);
      return res.queued ? { record: { id, kind, data, version: 1, created: 0, updated: 0, deleted: null, pending: true }, queued: true } : res;
    },
    /** `version` is the one you read. A stale one throws a HandrollError with status 409 and `current`. */
    async update(id, data, version) {
      const res = await call('PUT', `/api/records/${encodeURIComponent(id)}`, { data, version }, true);
      return res.queued ? { record: { id, data, version: version + 1, pending: true }, queued: true } : res;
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
      if (lock) return true;
      if (!(await takeLock())) return false;
      keepAwake = true;
      return true;
    },
    async release() {
      keepAwake = false;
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
   * 'change': data may have changed (queued writes delivered, app shown again): read again.
   * 'update-ready': a new version is installed; call applyUpdate() when the user agrees.
   * 'write-failed': a queued write was refused (a HandrollError with `request`).
   * 'auth-required': this device's sign-in ended; queued writes wait until the user signs in again.
   * 'shared': `{title, text, url, files}` shared to the app from the share sheet; `files` is a list of File, [] when none.
   * 'queue': `{count}`, the writes still held to send, when a write is queued and when sending changes the count.
   * Returns a function that removes the handler.
   */
  on(type, fn) {
    if (!handlers[type]) throw new Error(`handroll.on: no event "${type}"`);
    handlers[type].add(fn);
    if (type === 'update-ready' && updateReady) queueMicrotask(() => fn());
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
      const { endpoint, keys } = sub.toJSON();
      await call('POST', '/api/push', { endpoint, keys });
      return 'on';
    },
    async disable() {
      if (!pushSupported()) return 'unsupported';
      const sub = await (await sw.ready).pushManager.getSubscription();
      if (sub) {
        await call('DELETE', '/api/push', { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      return pushState();
    },
  },

  /** Switch to the waiting version and reload. */
  applyUpdate() {
    const waiting = registration?.waiting;
    if (!waiting) return location.reload();
    sw.addEventListener('controllerchange', () => location.reload(), { once: true });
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

// ---- service worker: queue flushes, updates, refused writes ----

const flush = (why) => registration?.active?.postMessage({ type: 'FLUSH', why });

async function collectRejected() {
  for (const r of await ask('REJECTED', [])) {
    const error = new HandrollError(r.status, r.body, r.request);
    // The code and field say what the server refused; the record's value stays out.
    report(`Queued write refused: ${error.status} ${error.code}${error.field ? ` on ${error.field}` : ''}`, '');
    emit('write-failed', error);
  }
}

if (sw) {
  sw.addEventListener('message', (e) => {
    if (e.data?.handroll === 'flushed' && e.data.sent) emit('change', { why: 'synced' });
    if (e.data?.handroll === 'rejected') collectRejected();
    if (e.data?.handroll === 'auth-required') emit('auth-required');
    if (e.data?.handroll === 'queue') emit('queue', { count: e.data.count });
  });
  sw.register('/sw.js').then((reg) => {
    registration = reg;
    const ready = () => {
      // Gate on an active worker, not on this page having had a controller: a first session starts uncontrolled.
      if (reg.waiting && reg.active && !updateReady) {
        updateReady = true;
        emit('update-ready');
      }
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
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) navigator.storage?.persist?.().catch(() => {});
  addEventListener('online', () => flush('online'));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    flush('visible');
    registration?.update().catch(() => {}); // an open app is not told of a publish otherwise
    emit('change', { why: 'visible' });
  });
}

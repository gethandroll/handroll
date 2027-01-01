// The super app's service worker. It shows a push (an agent is waiting on you) and opens the right page when you tap
// it, and it keeps just enough to be useful without a connection: the hashed build files and brand images, a page that
// says you are offline and lists your apps, and the Apps screen as last seen. Pages themselves are never kept: `/` is the
// landing page or the app depending on the session, and `/signin` must be the deployed one, so every page comes from the
// server. The offline page holds nothing of anyone's: its script reads the saved apps when it is shown (offline.js).

// The build writes a hash of those files here (vite.config.ts). So a build that changes one is a new worker, which starts
// an empty cache and drops the one before: `/brand/*` and `/offline` have no hash in their names, and old builds go.
const STATIC = 'static-dev';
// The Apps screen as last seen. Its name never changes, so a page can drop it too (src/saved-apps.ts): the offline page
// shows it to whoever holds the device.
const APPS = 'apps';
const OFFLINE = ['/offline', '/offline.css', '/offline.js', '/brand/mark.svg'];
// What the Apps screen reads: the apps, and whether an agent is connected to ask for more.
const APPS_SCREEN = ['/s/apps', '/s/agents'];

// Sign-in, agent consent and the agent endpoints, the pages about installing any app and making an Android one, which
// are no part of this one, and the files a browser or Android reads about the site. A worker in the way could hand back
// a stale or redirected answer, so these always go straight to the server.
const UNTOUCHED = /^\/(auth\/|oauth\/|grant|mcp|add-to-home|phone-app|\.well-known\/|manifest\.webmanifest$)/;
// Anything but a GET here can change who is signed in, and not only from the super app's own page: an agent's consent page
// and a link to a shared app sign people in too. The saved Apps screen goes with it, and is saved again when Apps is next
// opened. The same as CHANGES_SESSION in src/saved-apps.ts, which the pages go by.
const WHO = /^\/(auth\/|shared\/|s\/(account\/remove$|passkeys\/))/;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(STATIC).then((cache) => cache.addAll(OFFLINE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name === STATIC || name === APPS) continue;
        // A worker that kept no offline.js did not drop the saved apps with the session, so whose they are is not known.
        if (!(await caches.match('/offline.js', { cacheName: name }))) await caches.delete(APPS);
        await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

/** From the cache when it is there, else from the server, kept for next time. For files that are the same as long as `STATIC` is. */
async function cacheFirst(request) {
  const cache = await caches.open(STATIC);
  // The server answers `Vary: Origin`, but a hashed file is the same whoever asks, script tag or fetch alike.
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

/** Drops the saved apps. A browser that will not is no reason to keep someone from signing in or out. */
const forget = () => caches.delete(APPS).catch(() => {});

/** From the server, keeping a copy to show when there is no connection. A refused session drops the copy. */
async function apps(request) {
  // Opened before the server is asked: when the saved apps are dropped meanwhile, the answer goes with them.
  const cache = await caches.open(APPS);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(request, res.clone());
    else if (res.status === 401) await forget();
    return res;
  } catch (err) {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw err;
  }
}

/**
 * A page from the server, else the offline page. The landing page is only for a browser with no session, so one that ran
 * out takes the saved Apps screen with it. Of the two pages at `/`, it is the one with this header (src/super/routes.ts).
 */
async function page(event) {
  try {
    const res = await fetch(event.request);
    if (new URL(event.request.url).pathname === '/' && res.headers.has('cross-origin-opener-policy')) event.waitUntil(forget());
    return res;
  } catch {
    return caches.match('/offline');
  }
}

/** A request that can change who is signed in. The saved apps go before it and after its answer: src/saved-apps.ts says why. */
async function changesWho(request) {
  await forget();
  try {
    return await fetch(request);
  } finally {
    await forget();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' && url.origin === self.location.origin && WHO.test(url.pathname)) return event.respondWith(changesWho(request));
  // `cache: 'no-store'` is a page asking the server itself, as update.tsx does to see whether a newer build is out.
  if (request.method !== 'GET' || request.cache === 'no-store' || url.origin !== self.location.origin || UNTOUCHED.test(url.pathname)) return;
  if (request.mode === 'navigate') {
    event.respondWith(page(event));
  } else if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/brand/') || OFFLINE.includes(url.pathname)) {
    event.respondWith(cacheFirst(request));
  } else if (APPS_SCREEN.includes(url.pathname) && !url.search) {
    event.respondWith(apps(request));
  }
});

const ICON = '/brand/app-icon-192.png';

/**
 * The app's icon a notification names, once it has loaded, else Handroll's: Android draws a grey letter for one that does
 * not. A 503 is an icon another device is having drawn, so it is asked for again, for 5 seconds in all.
 */
async function iconOf(path) {
  if (!path) return ICON;
  const signal = AbortSignal.timeout(5000);
  try {
    for (;;) {
      const res = await fetch(path, { signal });
      if (res.ok) return (await res.blob(), path); // read whole, so the browser has it when it draws
      if (res.status !== 503) return ICON;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  } catch {
    return ICON;
  }
}

async function show(note) {
  await self.registration.showNotification(String(note.title || 'Handroll'), {
    body: String(note.body || ''),
    // The worker's own policy must let these load (img-src, src/super/routes.ts), or Android draws a grey letter instead.
    icon: await iconOf(note.icon),
    badge: '/brand/badge-96.png',
    // A second push for the same page replaces the first rather than stacking up.
    tag: note.url || 'handroll-approval',
    data: { url: note.url },
  });
}

self.addEventListener('push', (event) => {
  // A push must show something, so a payload we cannot read still says that something happened.
  let note = {};
  try {
    note = event.data.json();
  } catch {}
  event.waitUntil(Promise.all([show(note), self.navigator.setAppBadge?.().catch(() => {})]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  self.navigator.clearAppBadge?.().catch(() => {});
  // Only a page on this origin: whatever the payload says, a tap never leaves Handroll.
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : `${self.location.origin}/`;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      return open.navigate(url).catch(() => self.clients.openWindow(url));
    }),
  );
});

// The push service replaced or dropped this device's subscription. Subscribe again with the server's key and tell
// the server, as the Notifications switch in Settings does, so approvals keep reaching this device.
self.addEventListener('pushsubscriptionchange', (event) => {
  const send = (method, body) => fetch('/s/push', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  event.waitUntil(
    (async () => {
      if (event.oldSubscription) await send('DELETE', { endpoint: event.oldSubscription.endpoint }).catch(() => {});
      const { public_key } = await (await fetch('/s/push')).json();
      const key = Uint8Array.from(atob(public_key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const { endpoint, keys } = sub.toJSON();
      await send('POST', { endpoint, keys });
    })(),
  );
});

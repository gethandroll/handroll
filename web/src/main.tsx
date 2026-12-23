import { render } from 'preact';
import { App } from './app';
import { UpdateNotice, build } from './update';
import './style.css';

render(
  <>
    <App />
    <UpdateNotice />
  </>,
  document.getElementById('app')!,
);

// The service worker (web/public/sw.js): notifications, and the offline page and saved app list. Without one, or if
// it fails to register, the app works the same, online only.
navigator.serviceWorker?.register('/sw.js').catch(() => {});

// The admin's screen is a file of its own, fetched when first opened. After a deploy the server no longer has the file
// this build names, so the page reloads into the new build, which names the one that exists. Once per build: if the
// file still fails after that, a second reload would not help, and the screen says it could not load. Offline, a reload
// would only trade a working screen for the offline page. Work done in a `.then` on an `import()` counts as the import, so
// a request that fails there would reload the page too: await the import, then do the work.
addEventListener('vite:preloadError', () => {
  if (!navigator.onLine) return;
  const RELOADED = 'handroll:reloaded';
  try {
    if (sessionStorage.getItem(RELOADED) === build(document)) return;
    sessionStorage.setItem(RELOADED, build(document));
    location.reload();
  } catch {}
});

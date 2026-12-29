import { useEffect, useState } from 'preact/hooks';
import { inApp } from './native';

// Installing the super app from the browser. Chrome offers it through `beforeinstallprompt`, which comes early and
// once, so it is caught here at startup and kept until Settings asks for it.

type Offer = Event & { prompt(): Promise<unknown> };
let offer: Offer | null = null;
let changed = () => {};

// Already an app: opened from the home screen, or inside the Android app or the iOS app. The first page the Android app
// opens carries ?source=twa, which app.tsx remembers for the visit after this module has run, so both are read. Storage
// can be blocked: then it throws.
const inside = () => {
  try {
    return location.search.includes('source=twa') || Boolean(sessionStorage.getItem('handroll:twa'));
  } catch {
    return false;
  }
};
// The Android app names itself in the referrer of the first page it opens, `android-app://<package>`. Kept for the
// visit, so a later page can hand a link to the app: see androidApp().
const ANDROID_APP = 'handroll:android-app';
const referred = /^android-app:\/\/([\w.]+)/.exec(document.referrer)?.[1];
try {
  if (referred) sessionStorage.setItem(ANDROID_APP, referred);
} catch {}

/** The package of the Android app this page runs inside, or null outside it. */
export function androidApp() {
  try {
    return sessionStorage.getItem(ANDROID_APP);
  } catch {
    return null;
  }
}

/**
 * Inside the Android or the iOS app, where a store's rules hold: such a page shows no price and nothing to buy. The
 * Android app also opens links to Settings, an app or an approval directly, with no ?source=twa: its referrer tells.
 */
export const inStoreApp = () => inside() || inApp() || androidApp() !== null;

/**
 * Where a link to an app's install page points. Inside the Android app, other sites open in an in-app browser, which
 * never offers an install, and Chrome will not hand a link to itself, so the app's own activity opens the page in the
 * person's default browser instead. Chrome launches that activity only from a tap on the link itself: a page that sets
 * `location` to it after waiting on a request gets the fallback, the same page in the in-app browser. An older app
 * without the activity gets the fallback too.
 */
export function installLink(page: string) {
  const app = androidApp();
  return app
    ? `intent://open?url=${encodeURIComponent(page)}#Intent;scheme=handroll;package=${app};S.browser_fallback_url=${encodeURIComponent(page)};end`
    : page;
}

/** The phone or tablet this browser runs on, where Handroll has an app in a store; null elsewhere and where Handroll is an app already. */
export function phoneHere() {
  const { userAgent, maxTouchPoints } = navigator;
  if (installed || inStoreApp()) return null;
  // An iPad says it is a Mac, and no Mac has a touch screen.
  return (/Android|iPhone|iPad/.exec(userAgent)?.[0] ?? (/Macintosh/.test(userAgent) && maxTouchPoints > 1 ? 'iPad' : null)) as
    | 'Android'
    | 'iPhone'
    | 'iPad'
    | null;
}

let installed = matchMedia('(display-mode: standalone)').matches || document.referrer.startsWith('android-app://') || inside() || inApp();
// The manifest names the Android app and itself, so Chrome can say whether either is on this phone already.
(navigator as any).getInstalledRelatedApps?.().then(
  (apps: unknown[]) => apps.length && ((installed = true), changed()),
  () => {},
);
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // Settings offers it instead of the browser's own banner
  offer = e as Offer;
  changed();
});
addEventListener('appinstalled', () => {
  installed = true;
  changed();
});

/**
 * Opens the browser's install dialog, settled once it is answered either way; null when there is nothing to install or
 * the browser has not offered it.
 */
export function useInstall() {
  const [, rerender] = useState(0);
  useEffect(() => {
    changed = () => rerender((n) => n + 1);
    return () => void (changed = () => {});
  }, []);
  const o = offer;
  return installed || !o ? null : () => o.prompt().then(() => ((offer = null), changed()));
}

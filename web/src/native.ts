import type { AppListItem } from '../../src/contract';

// The page's side of the iOS app's bridge: the one message it posts, which has no reply.

type Bridge = { webkit?: { messageHandlers?: { handroll?: { postMessage(message: unknown): void } } } };

/** Whether this page runs inside the iOS app. The first page carries ?source=ios, which app.tsx remembers for the visit. */
export function inApp(): boolean {
  try {
    return new URLSearchParams(location.search).get('source') === 'ios' || Boolean(sessionStorage.getItem('handroll:ios'));
  } catch {
    return false; // storage can be blocked: then it throws
  }
}

/** Tells the iOS app the Apps list, for its offline screen. Outside the app it posts nothing. */
export function appsChanged(apps: AppListItem[]): void {
  const handler = (window as Bridge).webkit?.messageHandlers?.handroll;
  if (!inApp() || !handler) return;
  handler.postMessage({
    type: 'apps.changed',
    // The icon is the app's own public one: the list's `icon_url` is on this host and needs the session.
    apps: apps.map(({ id, slug, name, accent, url }) => ({ id, slug, name, accent, host: new URL(url).host, icon_url: `${url}/icon-192.png` })),
  });
}

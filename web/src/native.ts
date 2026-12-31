import type { AppListItem, JoinedApp } from '../../src/contract';

// The page's side of the iOS app's bridge: the one message it posts, which has no reply.

type Bridge = {
  webkit?: { messageHandlers?: { handroll?: { postMessage(message: unknown): void }; handrollPush?: { postMessage(message: unknown): Promise<unknown> } } };
};

/** Whether this page runs inside the iOS app, whose web view names it. On Android the same name comes with Android. */
export const inApp = () => /^(?!.*Android).*HandrollApp/.test(navigator.userAgent);

/**
 * A link that takes the iOS app's user out to their browser: `to=` and the path of a screen (`#` as `%23`), or `agent=` and
 * the id of an agent to open. See src/super/routes.ts.
 */
export const OUT = '/add-to-home?';

/**
 * Whether this page was opened in the iOS app's sheet for making or recovering an account (`/join?app=ios`). The sheet
 * keeps cookies of its own, and closes itself when it is sent to `/signin` by a load (native/ios/Handroll/Shell/Routing.swift).
 */
export const inSheet = !inApp() && new URLSearchParams(location.search).get('app') === 'ios';

/** The iOS app's notifications handler, or undefined outside the app and in builds of it made before notifications. */
export function pushHandler() {
  return inApp() ? (window as Bridge).webkit?.messageHandlers?.handrollPush : undefined;
}

/** Whether this page runs inside a build of the iOS app that has notifications. */
export const pushAvailable = () => Boolean(pushHandler());

/** An app's icon as a PNG in base64, its drawing on its accent, or null when it cannot be drawn. iOS cuts the corners. */
async function drawnIcon({ icon_url, accent }: AppListItem | JoinedApp): Promise<string | null> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const at = canvas.getContext('2d');
  const image = new Image();
  image.src = icon_url;
  try {
    await image.decode();
    if (!at) return null;
    at.fillStyle = accent;
    at.fillRect(0, 0, 192, 192);
    at.drawImage(image, 38, 38, 116, 116);
    return canvas.toDataURL('image/png').split(',')[1];
  } catch {
    return null;
  }
}

let latest = 0;

/** Tells the iOS app the Apps list, others' apps the person is in among them, for its offline screen, widget and share extension. Outside the app it posts nothing. */
export async function appsChanged(apps: (AppListItem | JoinedApp)[]): Promise<void> {
  const handler = (window as Bridge).webkit?.messageHandlers?.handroll;
  if (!inApp() || !handler) return;
  const mine = ++latest;
  const icons = await Promise.all(apps.map(drawnIcon));
  if (mine !== latest) return; // a newer list is on its way
  handler.postMessage({
    type: 'apps.changed',
    // `share` is whether the iOS app's share extension offers the app; `owner_name` is on someone else's app only.
    apps: apps.map((app, i) => ({ ...app, host: new URL(app.url).host, icon: icons[i], share: app.shares })),
  });
}

/** The code for the iOS app's notifications, loaded where it is first needed. One `import()` for every use: the build wraps each it finds. */
export const nativePush = () => import('./native-push');

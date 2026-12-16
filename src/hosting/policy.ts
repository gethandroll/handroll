// The content security policies of an app's host: one for its pages, one for each other file.
import type { AppGrants } from '../contract';

/**
 * An app's own page: scripts only from the app's origin, plus the app's inline scripts by the hash of their text. No
 * script nonce, because a nonce trusts whatever carries it: a `<script src>` on any host, a module an inline script
 * imports from anywhere, or a new script tag that the page's code copies the nonce onto. Styles keep the nonce.
 * A picture, a sound and `fetch` may use a `blob:` URL: a page can make one only from bytes it already has. A worker may
 * not, since a worker started from a string is `eval` by another name.
 * WebAssembly may run: a module can do only what the page's own JavaScript hands it, so it reaches nothing new. `eval`
 * stays refused.
 */
export const appCsp = (nonce: string, scriptHashes: string[]) =>
  `default-src 'self'; img-src 'self' https: data: blob:; media-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval'${scriptHashes.map((h) => ` 'sha256-${h}'`).join('')}; style-src 'self' 'nonce-${nonce}'; connect-src 'self' blob:; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`;

// A file opened on its own is a document (an SVG runs its scripts; an image, a sound or a video gets the browser's
// viewer) and a script can be started as a worker. Neither inherits the page's policy, so each file carries one.
// - A script may reach this origin only. Started as a worker it may run WebAssembly, as the page may.
// - A raster image, a sound or a video may load itself into the browser's viewer, and nothing else. Without this
//   Chrome refuses to play a media file opened directly and strips the image viewer's styles.
// - The rest gets nothing: SVG, fonts, wasm, PDF, text and unknown bytes are data that a page loads under the page's
//   policy, and none of them needs to load anything itself.
export function fileCsp(contentType: string) {
  if (contentType.startsWith('text/javascript')) return "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'";
  if (contentType.startsWith('image/') && !contentType.startsWith('image/svg')) return "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'";
  if (/^(audio|video)\//.test(contentType)) return "default-src 'none'; media-src 'self'";
  return "default-src 'none'";
}

/**
 * The `Permissions-Policy` of every page an app's host sends: each device feature is the page's own with its grant, and
 * nothing without. The browser asks the person as well; this only keeps a page from asking for what it was not given.
 */
export const permissionsPolicy = (grants: AppGrants) => {
  const allow = (granted: boolean) => (granted ? '(self)' : '()');
  return `camera=${allow(grants.camera)}, microphone=${allow(grants.microphone)}, geolocation=${allow(grants.location)}`;
};

// What every host that serves an app's files shares: the headers, the bytes from R2, and the app's page with the
// platform's tags added. The hosts differ in who may ask, which each decides before it calls anything here.
import type { Context } from 'hono';
import { tryDecode } from 'hono/utils/url';
import type { AppGrants } from '../contract';
import { blobs } from '../core/blobs';
import type { ByteRange } from '../core/files';
import type { IconVariant } from '../icon-frame';
import { edgeCache, iconHash, iconPng } from '../icon-png';
import type { libraryFile } from '../libraries';
import { deviceGuard } from './device-guard';
import { accentVars } from './pages';
import { fileCsp } from './file-policy';
import { permissionsPolicy } from './policy';

type WithEnv = { Bindings: Env };

export const nonceOf = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
// Cross-Origin-Opener-Policy: an app page shares no window with another site, either way. Nothing on an app host takes
// part in a sign-in popup (those all run on the super host), so nothing here needs an opener.
export const SECURITY = { 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'cross-origin-opener-policy': 'same-origin' };

/**
 * What `appPage` must know of `html` before it writes: which of `selectors` match an element of its head, and
 * the sha-256 of each inline script, base64, as a CSP hash source. The browser hashes the text it parsed,
 * and its parser turns CRLF and lone CR into LF first, so the text is hashed that way too. A `<script src>` runs its
 * file, never its text, so it adds nothing. Nor does a text the browser could take as speculation rules, whatever its tag's
 * type: the page's code could put it in a tag of its own, and the browser would then fetch any address the rules name.
 */
async function readPage(html: string, selectors: string[]) {
  const present = new Set<string>();
  const texts: string[] = [];
  let headless = true; // so far: neither a <head> nor a <body> tag
  let inline = false;
  let rewriter = new HTMLRewriter().on('head, body', { element: () => void (headless = false) }).on('script', {
    element(e) {
      inline = !e.hasAttribute('src');
      if (inline) texts.push('');
      e.onEndTag(() => void (inline = false));
    },
    text(t) {
      if (inline) texts[texts.length - 1] += t.text;
    },
  });
  for (const selector of selectors)
    rewriter = rewriter
      .on(`head ${selector}`, { element: () => void present.add(selector) })
      .on(selector, { element: () => void (headless && present.add(selector)) });
  await rewriter.transform(new Response(html)).arrayBuffer();
  return { present, scriptHashes: [...new Set(await Promise.all(texts.filter((text) => !mayBeRules(text)).map(scriptHash)))] };
}

const IMPORT_MAP_KEYS = ['imports', 'scopes', 'integrity'];

/**
 * True for a text that opens as a JSON object with a key, unless it is an import map. No script opens so, and it is not left
 * to `JSON.parse` to say what the browser reads: Chromium also takes `\v` in a string.
 */
function mayBeRules(text: string) {
  if (!/^\s*\{\s*"(?:[^"\\]|\\.)*"\s*:/s.test(text)) return false;
  try {
    return Object.keys(JSON.parse(text) as object).some((key) => !IMPORT_MAP_KEYS.includes(key));
  } catch {
    return true;
  }
}

async function scriptHash(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.replace(/\r\n?/g, '\n')));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

export const fileHeaders = (f: { content_type: string; blob: string }, cache = 'no-cache') => ({
  'content-type': f.content_type,
  etag: `"${f.blob}"`,
  'cache-control': cache,
  'content-security-policy': fileCsp(f.content_type),
  ...SECURITY,
});

/** True when If-None-Match names this blob, or is `*`. A proxy that compresses may have weakened the tag (`W/"…"`). */
export const notModified = <E extends WithEnv>(c: Context<E>, blob: string) =>
  (c.req.header('if-none-match') ?? '').split(',').some((tag) => ['*', `"${blob}"`].includes(tag.trim().replace(/^W\//, '')));

/** The one range a `Range` header asks for, or undefined for no header or one that is not a single `bytes=start-end?`. */
export function rangeOf(header: string | undefined): ByteRange | undefined {
  const match = /^bytes=(\d+)-(\d*)$/.exec(header?.trim() ?? '');
  if (!match) return undefined;
  const start = Number(match[1]);
  const end = match[2] === '' ? undefined : Number(match[2]);
  return end !== undefined && end < start ? undefined : { start, end };
}

export function file<E extends WithEnv>(c: Context<E>, f: { content: string; content_type: string; blob: string }) {
  const headers = fileHeaders(f);
  return notModified(c, f.blob) ? c.body(null, 304, headers) : c.body(f.content, 200, headers);
}

/** Where an app's PNG icons are served, and how each is drawn. */
export const ICONS: Record<string, [IconVariant, number]> = {
  '/icon-192.png': ['any', 192],
  '/icon-512.png': ['any', 512],
  '/icon-maskable-192.png': ['maskable', 192],
  '/icon-maskable-512.png': ['maskable', 512],
  '/apple-touch-icon.png': ['apple', 180],
  '/badge-96.png': ['badge', 96],
};
export async function appIcon<E extends WithEnv>(c: Context<E>, app: { icon: string; accent: string }, path: string) {
  const [variant, size] = ICONS[path];
  const f = { content_type: 'image/png', blob: await iconHash(app.icon, app.accent, variant, size) };
  const headers = fileHeaders(f);
  if (notModified(c, f.blob)) return c.body(null, 304, headers);
  const { png, stand_in } = await iconPng(c.executionCtx, app, variant, size);
  if (!stand_in) return c.body(png, 200, headers);
  const { etag: _, ...rest } = headers;
  return c.body(png, 200, { ...rest, 'cache-control': 'no-store' });
}

/**
 * A blob's bytes as a stream: from the Cache API, else from R2 while a second branch fills the cache. The key is the
 * blob alone, on a host nothing routes to, so every app and version with the same content shares one entry and it
 * never goes stale. Callers check auth first: reaching this function is what a cookie buys.
 */
export async function blobBody<E extends WithEnv>(c: Context<E>, blob: string) {
  const key = `https://blobs.invalid/${blob}`;
  const hit = await edgeCache.match(key);
  if (hit?.body) return hit.body;
  const body = await blobs.get(c.env, blob);
  if (!body) return null;
  const [out, keep] = body.tee();
  c.executionCtx.waitUntil(edgeCache.put(key, new Response(keep, { headers: { 'cache-control': 'public, max-age=31536000, immutable' } })).catch(() => {}));
  return out;
}

// A library file is served only when the list holds it: the static files answer a missing path with the super app's page.
// Its bytes never change under an id, so the browser keeps them for good, and the hash is the tag.
export async function libraryAnswer<E extends WithEnv>(c: Context<E>, lib: NonNullable<ReturnType<typeof libraryFile>>) {
  if ('withdrawn' in lib) return c.text(`${lib.withdrawn} was withdrawn: import ${lib.instead} instead.`, 410, { 'cache-control': 'no-store', ...SECURITY });
  const headers = fileHeaders({ content_type: lib.type, blob: lib.sha256 }, 'public, max-age=2592000, immutable');
  if (notModified(c, lib.sha256)) return c.body(null, 304, headers);
  const res = await c.env.ASSETS.fetch(new Request(new URL(c.req.path, c.req.url)));
  return res.ok && res.body ? c.body(res.body, 200, headers) : c.text('Not found', 404, SECURITY);
}

// The router matches on a path decoded with decodeURI, which leaves the escapes of reserved characters alone ("%40",
// "%2B", "%2F"). A file is looked up by the fully decoded path, so these names are refused on that path as well.
const NEVER_A_FILE =
  /^(api|auth|_handroll)(\/|$)|^(script\.js|sw\.js|manifest\.webmanifest|icon\.svg|icon-(maskable-)?(192|512)\.png|apple-touch-icon\.png|badge-96\.png)$/;

/**
 * The file path a URL pathname names, fully percent-decoded, or null when no app file can have that name: a malformed
 * escape, a segment that starts with a dot or holds a slash, a backslash or a NUL once decoded, or a platform path.
 * Each segment is decoded on its own, so an encoded slash never becomes a separator.
 */
function filePath(pathname: string) {
  try {
    const segments = pathname.slice(1).split('/').map(decodeURIComponent);
    if (segments.some((s) => s.startsWith('.') || /[/\\\0]/.test(s))) return null;
    const path = segments.join('/');
    return NEVER_A_FILE.test(path) ? null : path;
  } catch {
    return null;
  }
}

/**
 * The app file a URL pathname names: its path (`decoded` is null when none can have that name), and whether it may be a
 * route of the app's own (an Expo Router deep link), a path with no extension: a page if no file has its name.
 */
export function fileTarget(pathname: string) {
  const decoded = filePath(pathname);
  let path = decoded ?? tryDecode(pathname, decodeURI).slice(1); // as the router reads it
  if (path === '' || path.endsWith('/')) path += 'index.html';
  if (path === 'share') path = 'index.html'; // the share target opens the app's start page; the data client hands over the share
  return { decoded, path, route: decoded !== null && !path.split('/').pop()!.includes('.') };
}

/**
 * Runs first on every app page: a `<style>` a script makes with createElement or createElementNS gets this response's
 * nonce, as React Native Web, Reanimated, expo-image and expo-font need. Markup the parser or innerHTML makes never
 * passes through either, so an injected `<style>` stays blocked, and a script could already read the nonce off any
 * styled element. The nonce is in the text, so the script runs by its hash like the app's own inline scripts. The
 * device guard shares the script, so one hash covers both.
 */
const styleNonceShim = (nonce: string) =>
  `{const n="${nonce}",d=Document.prototype,c=d.createElement,s=d.createElementNS,f=(e)=>(e instanceof HTMLStyleElement&&(e.nonce=n),e);d.createElement=function(){return f(c.apply(this,arguments))};d.createElementNS=function(){return f(s.apply(this,arguments))}}`;

/**
 * Raised when `appPage` puts other tags on a page, or puts them elsewhere: it is part of each page's revision in the service
 * worker, so an installed app then fetches its pages again. Without that it would keep them with the old tags.
 */
export const PAGE_TAGS = 1;

/**
 * An app's page: its own HTML with the platform's script, styles and tags, under a policy made for this response.
 * `head` is added at the start of the page's head, and each of `defaults` at its end unless the page has its own. `shim`
 * is more code for the platform's script: it sits in a <script>, so it holds no `<`, and its hash is in the policy.
 */
export async function appPage({
  source,
  contentType,
  accent,
  grants,
  csp,
  shim: more = '',
  head,
  headers = {},
  defaults = {},
}: {
  source: string;
  contentType: string;
  accent: string;
  grants: AppGrants;
  csp: (nonce: string, scriptHashes: string[]) => string;
  shim?: string;
  head: string;
  headers?: Record<string, string>;
  defaults?: Record<string, string>;
}) {
  const nonce = nonceOf();
  const shim = styleNonceShim(nonce) + deviceGuard(grants) + (more && `;${more}`);
  const first = `<script>${shim}</script>`;
  // The theme colour and the icons are defaults: each is added only if the app's head has none.
  const fallbacks: Record<string, string> = {
    'meta[name="theme-color"]': `<meta name="theme-color" content="${accent}">`,
    'link[rel~="icon"]': '<link rel="icon" href="/icon.svg" type="image/svg+xml">',
    ...defaults,
  };
  const { present, scriptHashes } = await readPage(source, Object.keys(fallbacks));
  const missing = Object.keys(fallbacks)
    .filter((selector) => !present.has(selector))
    .map((selector) => fallbacks[selector])
    .join('');
  // The accent sits in a layer of its own, above the base stylesheet's default and below every rule of the app's,
  // layered or not: an app that sets its own --accent inside an @layer still wins.
  const added = `<meta property="csp-nonce"><style nonce="${nonce}">@layer ui-sdk,handroll,handroll-accent;@layer handroll-accent{:root{${accentVars(accent)}}}</style>${head}<script type="module" src="/_handroll/client.js"></script>`;
  const res = new Response(source, {
    headers: {
      'content-type': contentType,
      'content-security-policy': csp(nonce, [await scriptHash(shim), ...scriptHashes]),
      'permissions-policy': permissionsPolicy(grants),
      'cache-control': 'no-cache',
      ...SECURITY,
      ...headers,
    },
  });
  // The platform's script goes before the first element, so it runs before any script of the page's, whether or not the
  // page has a <head> or an <html> tag. The rest goes in the <head> tag, the defaults at its end. A page with none gets it
  // all before the first element that is not <html>, where the browser starts the head it makes itself, unless text comes
  // first. A page with no element gets it at its end. Nothing precedes a <!doctype>.
  let started = false;
  let placed = false;
  const rewriter = new HTMLRewriter()
    .onDocument({ end: (end) => void end.append((started ? '' : first) + (placed ? '' : added + missing), { html: true }) })
    .on('*', {
      element: (e) => {
        if (!started) e.before(first, { html: true });
        started = true;
        if (placed || e.tagName === 'html') return;
        placed = true;
        if (e.tagName !== 'head') return void e.before(added + missing, { html: true });
        e.prepend(added, { html: true });
        e.onEndTag((end) => void end.before(missing, { html: true }));
      },
    });
  // The app's own <style> tags get the nonce, so a hand-written page works without knowing it. Its scripts carry none:
  // a file on the app's origin runs by 'self', an inline one by its hash, and one from any other host does not run.
  return rewriter
    .on('style', { element: (e) => void e.setAttribute('nonce', nonce) })
    .on('script', { element: (e) => void e.removeAttribute('nonce') })
    .transform(res);
}

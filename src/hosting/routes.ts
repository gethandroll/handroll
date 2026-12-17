import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { CoreError, GRANT_COOKIE, GRANT_STATE_TTL_MS, retryAfter, type Actor } from '../contract';
import { parseHost } from '../host';
import type { appBySlug } from '../core/apps';
import { apps } from '../core/apps';
import { appContext } from '../core/context';
import { platformOf } from '../core/counters';
import { blobs } from '../core/blobs';
import { asCoreError } from '../core/errors';
import { APP_COOKIE, appCookie, exchangePreviewToken, requestOrigin, sha256Hex } from '../core/auth';
import { grantCodes } from '../core/grantcodes';
import { TOO_MANY, overLimit, tooManyHeaders } from '../core/ratelimit';
import { actorOf, apiRoutes } from './api';
import type { IconVariant } from './icons';
import { accentVars, grantExpiredPage, installPage, messagePage } from './pages';
import { isPage, platformFile, serviceWorker, webManifest } from './platform';
import { deviceGuard } from './device-guard';
import { appCsp, fileCsp, permissionsPolicy } from './policy';
import { libraryFile } from '../libraries';

// App hosts, as appHost() in src/host.ts spells them: <slug>--<user> (live) and <slug>--<user>--preview (the draft). Never the super app's assets.
export type App = NonNullable<Awaited<ReturnType<typeof appBySlug>>>;
type AppActor = Extract<Actor, { type: 'app' | 'preview' }>;
/**
 * `address` is the slug and username the host spells; it says nothing about whether such an app exists. `held` is the
 * actor the request's cookie stands for, read with the app, or null: a request with no actor is a stranger. `app` is set
 * only with a cookie, so a route reads it only after the stranger's answer. `actor` is set by /api's auth middleware only.
 */
export type HostingEnv = {
  Bindings: Env;
  Variables: { address: { slug: string; user: string }; app: App; preview: boolean; held: AppActor | null; actor: AppActor };
};
export type C = Context<HostingEnv>;

const INSTALLED_TTL_S = 400 * 86_400; // Chrome's cap on a cookie's lifetime
const PREVIEW_TTL_S = 3600;
const NO_GRANT = 'Open the app and confirm with your passkey first';

export const hostingRoutes = new Hono<HostingEnv>();

hostingRoutes.onError((error, c) => {
  const known = asCoreError(error);
  if (known) return c.json(known.toJSON(), known.status, retryAfter(known));
  throw error;
});

const nonceOf = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
const csp = (nonce: string) =>
  `default-src 'self'; img-src 'self' https: data:; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`;
// Cross-Origin-Opener-Policy: an app page shares no window with another site, either way. Nothing on an app host takes
// part in a sign-in popup (those all run on the super host), so nothing here needs an opener.
const SECURITY = { 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'cross-origin-opener-policy': 'same-origin' };
/**
 * The sha-256 of each inline script in `html`, base64, as a CSP hash source. The browser hashes the text it parsed,
 * and its parser turns CRLF and lone CR into LF first, so the text is hashed that way too. A `<script src>` runs its
 * file, never its text, so it adds nothing.
 */
async function inlineScriptHashes(html: string) {
  const texts: string[] = [];
  let inline = false;
  await new HTMLRewriter()
    .on('script', {
      element(e) {
        inline = !e.hasAttribute('src');
        if (inline) texts.push('');
        e.onEndTag(() => void (inline = false));
      },
      text(t) {
        if (inline) texts[texts.length - 1] += t.text;
      },
    })
    .transform(new Response(html))
    .arrayBuffer();
  return [...new Set(await Promise.all(texts.map(scriptHash)))];
}

async function scriptHash(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.replace(/\r\n?/g, '\n')));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

// What a request with no app cookie is told: nothing of the app, so no device feature.
const STRANGER = { records: {}, share_target: false, camera: false, microphone: false, location: false };

/** Every HTML response: the app policy with a fresh nonce, never cached by the browser (the nonce is per response). */
function page(c: C, render: (nonce: string) => unknown, status: 200 | 400 | 403 | 404 | 429 = 200) {
  const nonce = nonceOf();
  // A cookie that stands for no actor of this host is a stranger's, though the app was read with it: it is told nothing.
  const grants = actorOf(c) ? c.get('app').grants : STRANGER;
  const extra = status === 429 ? tooManyHeaders : { 'cache-control': 'no-cache' };
  return c.html(render(nonce) as string, status, {
    'content-security-policy': csp(nonce),
    'permissions-policy': permissionsPolicy(grants),
    ...extra,
    ...SECURITY,
  });
}

/** The answer to a page opened once too often from one address: a sentence, as every page here gives. */
const tooManyPage = (c: C) => page(c, (n) => messagePage(n, 'Too many tries', TOO_MANY), 429);

const fileHeaders = (f: { content_type: string; blob: string }, cache = 'no-cache') => ({
  'content-type': f.content_type,
  etag: `"${f.blob}"`,
  'cache-control': cache,
  'content-security-policy': fileCsp(f.content_type),
  ...SECURITY,
});

// An Expo export names every file under _expo/static/ by a hash of its content, so the browser keeps it for a year
// without asking again. Private: an app's files are its owner's alone, and no shared cache may keep them.
const cacheOf = (path: string) => (path.startsWith('_expo/static/') ? 'private, max-age=31536000, immutable' : 'no-cache');

/**
 * Runs first on every app page: a `<style>` a script makes with createElement or createElementNS gets this response's
 * nonce, as React Native Web, Reanimated, expo-image and expo-font need. Markup the parser or innerHTML makes never
 * passes through either, so an injected `<style>` stays blocked, and a script could already read the nonce off any
 * styled element. The nonce is in the text, so the script runs by its hash like the app's own inline scripts. The
 * device guard shares the script, so one hash covers both.
 */
const styleNonceShim = (nonce: string) =>
  `{const n="${nonce}",d=Document.prototype,c=d.createElement,s=d.createElementNS,f=(e)=>(e instanceof HTMLStyleElement&&(e.nonce=n),e);d.createElement=function(){return f(c.apply(this,arguments))};d.createElementNS=function(){return f(s.apply(this,arguments))}}`;

/** True when If-None-Match names this blob. A proxy that compresses may have weakened the tag (`W/"…"`). */
const notModified = (c: C, blob: string) => (c.req.header('if-none-match') ?? '').split(',').some((tag) => tag.trim().replace(/^W\//, '') === `"${blob}"`);

function file(c: C, f: { content: string; content_type: string; blob: string }) {
  const headers = fileHeaders(f);
  return notModified(c, f.blob) ? c.body(null, 304, headers) : c.body(f.content, 200, headers);
}

// The Worker is typed with the DOM lib, which does not know the Workers default cache.
const edgeCache = (caches as unknown as { default: Cache }).default;

/**
 * A blob's bytes as a stream: from the Cache API, else from R2 while a second branch fills the cache. The key is the
 * blob alone, on a host nothing routes to, so every app and version with the same content shares one entry and it
 * never goes stale. Callers check auth first: reaching this function is what a cookie buys.
 */
async function blobBody(c: C, blob: string) {
  const key = `https://blobs.invalid/${blob}`;
  const hit = await edgeCache.match(key);
  if (hit?.body) return hit.body;
  const body = await blobs.get(c.env, blob);
  if (!body) return null;
  const [out, keep] = body.tee();
  c.executionCtx.waitUntil(edgeCache.put(key, new Response(keep, { headers: { 'cache-control': 'public, max-age=31536000, immutable' } })).catch(() => {}));
  return out;
}

// The host decides who is asking before it decides what exists. Only a request with the app cookie reads anything
// stored; the rest is a stranger, whose answer depends on the method, the path and whether the host is live or a
// preview, so a stranger cannot tell an app that is there from one that is not.
hostingRoutes.use('*', async (c, next) => {
  const host = parseHost(new URL(c.req.url).host, c.env);
  if (host.kind !== 'app') return c.notFound();
  c.set('address', { slug: host.slug, user: host.user });
  c.set('preview', host.preview);
  // A share that no service worker took (the app's first load, before a worker controls the page) reaches the server as
  // a POST. A navigation from the share sheet may carry no Origin, so this answers before the same-origin check below.
  // That is safe: it writes nothing and only redirects, with the text and link and without the files.
  if (c.req.method === 'POST' && c.req.path === '/share') {
    if (host.preview) return c.text('Not found', 404, SECURITY);
    const form = await c.req.formData().catch(() => new FormData());
    const query = new URLSearchParams();
    for (const field of ['title', 'text', 'url']) {
      const value = form.get(field);
      if (typeof value === 'string' && value !== '') query.set(field, value);
    }
    return c.redirect(`/share${query.size ? `?${query}` : ''}`, 303);
  }
  // Every state change must come from the app's own origin.
  if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('origin') !== requestOrigin(c.req.raw))
    throw new CoreError(403, 'forbidden', 'Cross-site request refused');
  const token = appCookie(c.req.raw);
  const found = token ? await appContext(c.env, token, host.slug, host.user, platformOf(c.req.raw)) : null;
  if (found) c.set('app', found.app);
  // Read before the preview middleware below may set a fresh cookie; a request that does redirects and never uses it.
  c.set('held', found?.actor ?? null);
  await next();
});

// The only service worker on an app host is the platform's. One of the app's own could answer for a page with no
// `Permissions-Policy` and no guard script, and would stay in the browser after the version that brought it was rolled
// back. The browser always names the request for a worker's script with a header, which a page cannot leave out, and asks
// again for a worker it already has: every such request but the platform's gets a worker that removes itself.
const NO_WORKER = "addEventListener('install',()=>skipWaiting());addEventListener('activate',(e)=>e.waitUntil(registration.unregister()))";
hostingRoutes.use('*', async (c, next) => {
  if (!c.req.header('service-worker') || c.req.path === '/sw.js') return next();
  return c.body(NO_WORKER, 200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store', ...SECURITY });
});

// A preview link carries ?t=<token> once: the first open spends it for a cookie of its own, and drops it from the address bar.
hostingRoutes.use('*', async (c, next) => {
  const t = c.req.query('t');
  if (!c.get('preview') || c.req.method !== 'GET' || t === undefined) return next();
  const url = new URL(c.req.url);
  url.searchParams.delete('t');
  const clean = () => c.redirect(url.pathname + url.search, 302);
  const { slug, user } = c.get('address');
  // A link nobody gave out is a guess, and each costs a statement: guesses share the sign-in allowance.
  if (await overLimit(c.env, c.req.raw, 'auth')) return tooManyPage(c);
  const fresh = await exchangePreviewToken(c.env, t, slug, user);
  if (fresh) {
    setCookie(c, APP_COOKIE, fresh.token, {
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: Math.min(PREVIEW_TTL_S, Math.ceil(fresh.ttlMs / 1000)),
    });
    return clean();
  }
  // The same link again in the browser that opened it (a reload, a second tab) still has that browser's cookie.
  if (actorOf(c)?.type === 'preview') return clean();
  return page(
    c,
    (n) => messagePage(n, 'Preview link used or expired', 'A preview link opens once, in one browser, for an hour. Ask your agent for a new preview link.'),
    403,
  );
});

hostingRoutes.route('/api', apiRoutes);

// ---- grant: the super host's /grant page confirms, and sends the browser back here with a one-time code ----

const GRANT_COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: 'Lax', path: '/' } as const;

/** Step 1: a page opened with no cookie. The state stays in this browser; only its hash travels to the super host. */
async function startGrant(c: C) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const state = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const url = new URL(c.req.url);
  const { slug, user } = c.get('address');
  const to = await grantCodes.start(c.env, slug, user, await sha256Hex(state), `/${url.pathname.replace(/^\/+/, '')}${url.search}`);
  setCookie(c, GRANT_COOKIE, state, { ...GRANT_COOKIE_OPTIONS, maxAge: GRANT_STATE_TTL_MS / 1000 });
  c.header('cache-control', 'no-store');
  return c.redirect(to, 302);
}

/** Step 5: the code back from the super host, good only in the browser that holds the state it was issued for. */
hostingRoutes.get('/auth/grant/callback', async (c) => {
  if (c.get('preview')) return c.json(new CoreError(404, 'not_found', 'No such path').toJSON(), 404);
  // As with a preview link: a code is spent by a statement, guessed or not.
  if (await overLimit(c.env, c.req.raw, 'auth')) return tooManyPage(c);
  const state = getCookie(c, GRANT_COOKIE);
  deleteCookie(c, GRANT_COOKIE, GRANT_COOKIE_OPTIONS);
  c.header('cache-control', 'no-store');
  try {
    const { slug, user } = c.get('address');
    const { token, path } = await grantCodes.redeem(c.env, c.req.query('code'), slug, user, state, platformOf(c.req.raw));
    setCookie(c, APP_COOKIE, token, { ...GRANT_COOKIE_OPTIONS, maxAge: INSTALLED_TTL_S });
    return c.redirect(`${requestOrigin(c.req.raw)}${path}`, 302);
  } catch (error) {
    if (error instanceof CoreError && error.status === 400) return page(c, (n) => grantExpiredPage(n, error.message), 400);
    throw error;
  }
});

hostingRoutes.all('/auth/*', (c) => c.json(new CoreError(404, 'not_found', 'No such path').toJSON(), 404));

// ---- what every host answers alike: nothing here reads the app ----

// A library file is served only when the list holds it: the static files answer a missing path with the super app's page.
// Its bytes never change under an id, so the browser keeps them for good, and the hash is the tag.
async function libraryAnswer(c: C, lib: NonNullable<ReturnType<typeof libraryFile>>) {
  if ('withdrawn' in lib) return c.text(`${lib.withdrawn} was withdrawn: import ${lib.instead} instead.`, 410, { 'cache-control': 'no-store', ...SECURITY });
  const headers = fileHeaders({ content_type: lib.type, blob: lib.sha256 }, 'public, max-age=2592000, immutable');
  if (notModified(c, lib.sha256)) return c.body(null, 304, headers);
  const res = await c.env.ASSETS.fetch(new Request(new URL(c.req.path, c.req.url)));
  return res.ok && res.body ? c.body(res.body, 200, headers) : c.text('Not found', 404, SECURITY);
}

hostingRoutes.get('/_handroll/*', async (c) => {
  const lib = libraryFile(c.req.path);
  if (lib) return libraryAnswer(c, lib);
  const f = await platformFile(c.req.path);
  return f ? file(c, f) : c.text('Not found', 404, SECURITY);
});

// The well-known files, such as the Digital Asset Links an Android app built from this one would need. None is served
// from an app host, and an app cannot upload a dot path, so the answer is the platform's.
hostingRoutes.get('/.well-known/*', (c) => c.text('Not found', 404, SECURITY));

// The app's server script is stored and versioned with its files and never served, on either host.
hostingRoutes.get('/script.js', (c) => c.text('Not found', 404, SECURITY));

// ---- the stranger's answer: from here on, a route may read the app ----

// Every file of an app is its owner's alone. A page sends the stranger to the grant, or on the preview origin tells
// them a link is needed; anything else is refused. Other methods fall through to the router's own 404.
hostingRoutes.use('*', async (c, next) => {
  if (actorOf(c) || !['GET', 'HEAD'].includes(c.req.method)) return next();
  if (!target(c).isPage) return c.text(NO_GRANT, 401, SECURITY);
  if (c.get('preview'))
    return page(c, (n) => messagePage(n, 'Preview link needed', 'Open this preview from the link your agent gave you. It lasts an hour.'), 403);
  return startGrant(c);
});

// ---- platform files of the app ----

hostingRoutes.get('/manifest.webmanifest', (c) =>
  c.body(JSON.stringify(webManifest(c.get('app'), requestOrigin(c.req.raw))), 200, {
    'content-type': 'application/manifest+json; charset=utf-8',
    'cache-control': 'no-cache',
    ...SECURITY,
  }),
);

// An icon is the agent's SVG: served as its own document with nothing allowed, never inlined into a page.
hostingRoutes.get('/icon.svg', (c) =>
  c.body(c.get('app').icon, 200, {
    'content-type': 'image/svg+xml; charset=utf-8',
    'content-security-policy': "default-src 'none'",
    'cache-control': 'no-cache',
    ...SECURITY,
  }),
);

// The icon as PNG, for what takes no SVG. The ETag is the hash of what it is drawn from, so a 304 and a cached copy
// cost no rendering; only a miss loads the renderer. The cache key is that hash, on a host nothing routes to.
// Exported for the test of a drawing that never finished.
export const iconCacheKey = (blob: string) => `https://icons.invalid/${blob}`;
const ICONS: Record<string, [IconVariant, number]> = {
  '/icon-192.png': ['any', 192],
  '/icon-512.png': ['any', 512],
  '/icon-maskable-192.png': ['maskable', 192],
  '/icon-maskable-512.png': ['maskable', 512],
  '/apple-touch-icon.png': ['apple', 180],
  '/badge-96.png': ['badge', 96],
};
for (const [path, [variant, size]] of Object.entries(ICONS))
  hostingRoutes.get(path, async (c) => {
    const { icon, accent } = c.get('app');
    const f = { content_type: 'image/png', blob: await sha256Hex(`${variant}\n${size}\n${accent}\n${icon}`) };
    if (notModified(c, f.blob)) return c.body(null, 304, fileHeaders(f));
    const key = iconCacheKey(f.blob);
    const hit = await edgeCache.match(key);
    if (hit?.body) return c.body(hit.body, 200, fileHeaders(f));
    const { renderIcon } = await import('./icons');
    // An SVG can be small and still cost more to draw than a request is allowed (a filter over a huge region), and
    // these routes are public. So a drawing is marked before it starts and the mark comes off when it ends. A mark
    // still there means a drawing is under way or died: this request gets the bare accent, uncached, and draws nothing.
    const drawing = `${key}/drawing`;
    if (await edgeCache.match(drawing)) {
      const { etag: _, ...headers } = fileHeaders(f);
      return c.body(await renderIcon('<svg xmlns="http://www.w3.org/2000/svg"/>', accent, variant, size), 200, { ...headers, 'cache-control': 'no-store' });
    }
    await edgeCache.put(drawing, new Response('', { headers: { 'cache-control': 'public, max-age=86400' } }));
    const png = await renderIcon(icon, accent, variant, size);
    c.executionCtx.waitUntil(
      Promise.all([
        edgeCache.put(key, new Response(png, { headers: { 'cache-control': 'public, max-age=31536000, immutable' } })),
        edgeCache.delete(drawing),
      ]).catch(() => {}),
    );
    return c.body(png, 200, fileHeaders(f));
  });

// The preview origin has no service worker: it must never cache a draft or queue writes.
hostingRoutes.get('/sw.js', async (c) => {
  if (c.get('preview') || c.get('app').live_version === null) return c.text('No service worker here', 404, SECURITY);
  const type = 'text/javascript; charset=utf-8';
  return c.body(await serviceWorker(c.env, c.get('app')), 200, {
    'content-type': type,
    'cache-control': 'no-cache',
    'content-security-policy': fileCsp(type),
    ...SECURITY,
  });
});

// ---- the app's own files ----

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
 * What a request for `c`'s path asks for: the path of the app's file it names (`decoded` is null when none can have that
 * name), and whether it is a page. A path with no extension may be a route of the app's own (an Expo Router deep link):
 * a page if no file has its name.
 */
function target(c: C) {
  const decoded = filePath(new URL(c.req.url).pathname);
  let path = decoded ?? c.req.path.slice(1);
  if (path === '' || path.endsWith('/')) path += 'index.html';
  if (path === 'share') path = 'index.html'; // the share target opens the app's start page; the data client hands over the share
  const route = decoded !== null && !path.split('/').pop()!.includes('.');
  return { decoded, path, route, isPage: path === 'install' || isPage(path) || route };
}

/** Pages: the app's HTML with the platform's tags added, or the not published screen. The cookie's owner only: the stranger's answer came before. */
hostingRoutes.get('*', async (c) => {
  const app = c.get('app');
  const preview = c.get('preview');
  const { decoded, path, route } = target(c);

  if (!preview && app.live_version === null)
    return page(
      c,
      (n) => messagePage(n, `${app.name} is not published yet`, 'Its agent is still building it. Check back once it has published a version.', app),
      404,
    );
  if (path === 'install') return page(c, (n) => installPage(n, app, `${new URL(c.req.url).origin}/install`));

  const missing = () => page(c, (n) => messagePage(n, 'Not found', `${app.name} has no page at /${path}.`, app), 404);
  const entry = (p: string) => apps.entry(c.env, app.owner, app.id, p, preview);
  let f = decoded === null ? null : await entry(path);
  // No file by that name: the route's own page (`/data` is data.html), else the app's start page, which routes itself.
  let html = isPage(path);
  if (!f && route) {
    f = (await entry(`${path}.html`)) ?? (await entry('index.html'));
    html = true;
  }
  if (!f) return missing();
  const headers = fileHeaders(f, cacheOf(path));
  if (!html && notModified(c, f.blob)) return c.body(null, 304, headers);
  const body = await blobBody(c, f.blob);
  if (!body) return missing();
  if (!html) return c.body(body, 200, headers);

  const nonce = nonceOf();
  const source = await new Response(body).text();
  const shim = styleNonceShim(nonce) + deviceGuard(app.grants);
  const first = `<script>${shim}</script>`;
  // The accent sits in a layer of its own, above the base stylesheet's default and below every rule of the app's,
  // layered or not: an app that sets its own --accent inside an @layer still wins.
  const head = `<meta property="csp-nonce">${preview ? '' : '<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">'}<style nonce="${nonce}">@layer ui-sdk,handroll,handroll-accent;@layer handroll-accent{:root{${accentVars(app.accent)}}}</style><meta name="handroll-version" content="${preview ? (app.draft_version ?? app.live_version) : app.live_version}"><script type="module" src="/_handroll/client.js"></script>`;
  const res = new Response(source, {
    headers: {
      'content-type': f.content_type,
      'content-security-policy': appCsp(nonce, [await scriptHash(shim), ...(await inlineScriptHashes(source))]),
      'permissions-policy': permissionsPolicy(app.grants),
      'cache-control': 'no-cache',
      ...SECURITY,
    },
  });
  // The theme colour and the icons are defaults: each is added at the end of <head> only if the app's head has none.
  const defaults = {
    'meta[name="theme-color"]': `<meta name="theme-color" content="${app.accent}">`,
    'link[rel~="icon"]': '<link rel="icon" href="/icon.svg" type="image/svg+xml">',
    'link[rel="apple-touch-icon"]': '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
  };
  const present = new Set<string>();
  // The platform's script goes before the first element, so it runs before any script of the page's, whether or not the
  // page has a <head> or an <html> tag. A page with no element gets it at its end. Nothing precedes a <!doctype>.
  let placed = false;
  let rewriter = new HTMLRewriter()
    .onDocument({ end: (end) => void (placed || end.append(first, { html: true })) })
    .on('*', {
      element: (e) => {
        if (!placed) e.before(first, { html: true });
        placed = true;
      },
    })
    .on('head', {
      element: (e) => {
        e.prepend(head, { html: true });
        e.onEndTag(
          (end) =>
            void end.before(
              Object.entries(defaults)
                .filter(([s]) => !present.has(s))
                .map(([, tag]) => tag)
                .join(''),
              { html: true },
            ),
        );
      },
    });
  for (const selector of Object.keys(defaults)) rewriter = rewriter.on(`head ${selector}`, { element: () => void present.add(selector) });
  // The app's own <style> tags get the nonce, so a hand-written page works without knowing it. Its scripts carry none:
  // a file on the app's origin runs by 'self', an inline one by its hash, and one from any other host does not run.
  return rewriter
    .on('style', { element: (e) => void e.setAttribute('nonce', nonce) })
    .on('script', { element: (e) => void e.removeAttribute('nonce') })
    .transform(res);
});

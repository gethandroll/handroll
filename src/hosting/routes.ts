import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { CoreError, GRANT_COOKIE, GRANT_STATE_TTL_MS, retryAfter, type Actor } from '../contract';
import { parseHost } from '../host';
import { apps, type HostedApp } from '../core/apps';
import type { OpenRow } from '../core/access';
import { appContext } from '../core/context';
import { randomText } from '../core/base64';
import { platformOf } from '../core/counters';
import { asCoreError } from '../core/errors';
import { APP_COOKIE, appCookie, auth, exchangePreviewToken, requestOrigin, sha256Hex } from '../core/auth';
import { blobs } from '../core/blobs';
import { exportedApps } from '../core/exported-apps';
import { grantCodes } from '../core/grantcodes';
import { lockedWords } from '../core/plan-sql';
import { TOO_MANY, overLimit, tooManyHeaders } from '../core/ratelimit';
import { actorOf, apiRoutes } from './api';
import { grantExpiredPage, installPage, messagePage } from './pages';
import { isPage, platformFile, serviceWorker, webManifest } from './platform';
import { fileCsp } from './file-policy';
import { BARE_CSP, NO_GRANTS, appCsp, permissionsPolicy } from './policy';
import { ICONS, SECURITY, appPage, blobBody, file, fileHeaders, fileTarget, appIcon, libraryAnswer, nonceOf, notModified, rangeOf } from './serve';
import { iconHeaders } from '../icon';
import { libraryFile } from '../libraries';
import { clockShim, readRunCookie } from '../preview-run';

// App hosts, as appHost() in src/host.ts spells them: <slug>--<user> (live) and <slug>--<user>--preview (the draft). Never the super app's assets.
export type App = HostedApp;
type AppActor = Extract<Actor, { type: 'app' | 'preview' }>;
/**
 * `address` is the slug and username the host spells; it says nothing about whether such an app exists. `held` is the
 * actor the request's cookie stands for, read with the app, or null: a request with no actor is a stranger. `app` is set
 * only with a cookie, so a route reads it only after the stranger's answer. `actor` is set by /api's auth middleware only.
 */
export type HostingEnv = {
  Bindings: Env;
  Variables: { address: { slug: string; user: string }; app: App; preview: boolean; held: AppActor | null; open: OpenRow | null; actor: AppActor };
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

const csp = (nonce: string) =>
  `default-src 'self'; img-src 'self' data:; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'nonce-${nonce}'; connect-src 'self'; frame-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`;

/** Every HTML response: the app policy with a fresh nonce, never cached by the browser (the nonce is per response). */
function page(c: C, render: (nonce: string) => unknown, status: 200 | 400 | 403 | 404 | 429 = 200) {
  const nonce = nonceOf();
  // A request with no app cookie is told nothing of the app, so it gets no device feature. Nor is one whose cookie stands
  // for no actor of this host, though the app was read with it.
  const grants = actorOf(c) ? c.get('app').grants : NO_GRANTS;
  const extra = status === 429 ? tooManyHeaders : { 'cache-control': 'no-cache' };
  return c.html(render(nonce) as string, status, {
    'content-security-policy': csp(nonce),
    'permissions-policy': permissionsPolicy(grants),
    ...extra,
  });
}

/** The answer to a page opened once too often from one address: a sentence, as every page here gives. */
const tooManyPage = (c: C) => page(c, (n) => messagePage(n, 'Too many tries', TOO_MANY), 429);

// On every answer, errors and redirects too. Cross-Origin-Resource-Policy: all apps are one site, so a page of one sends
// the visitor's cookie when it loads an address of another as an image or a script. The browser now refuses it the
// answer, which told whether it loaded and how large it was. An app's own pages, and whoever opens an address, still get it.
const EVERY_ANSWER = Object.entries({ ...SECURITY, 'cross-origin-resource-policy': 'same-origin' });
hostingRoutes.use('*', async (c, next) => {
  await next();
  for (const [name, value] of EVERY_ANSWER) c.header(name, value);
});

// No answer goes out without a policy. A 304 has its file's already.
hostingRoutes.use('*', async (c, next) => {
  await next();
  if (!c.res.headers.has('content-security-policy')) c.header('content-security-policy', BARE_CSP);
});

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
    if (host.preview) return c.text('Not found', 404);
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
  // What every host answers alike reads no app, so nobody is looked up for it.
  if (c.req.path.startsWith('/_handroll/')) return next();
  const token = appCookie(c.req.raw);
  const found = token ? await appContext(c.env, token, host.slug, host.user, platformOf(c.req.raw)) : null;
  if (found) c.set('app', found.app);
  // Read before the preview middleware below may set a fresh cookie; a request that does redirects and never uses it.
  c.set('held', found?.actor ?? null);
  c.set('open', found?.actor ? found.open : null);
  await next();
});

// The only service worker on an app host is the platform's. One of the app's own could answer for a page with no
// `Permissions-Policy` and no guard script, and would stay in the browser after the version that brought it was rolled
// back. The browser always names the request for a worker's script with a header, which a page cannot leave out, and asks
// again for a worker it already has: every such request but the platform's gets a worker that removes itself. On a
// preview the platform's is only for a run whose cookie asks for it, so any other browser that kept one drops it.
const NO_WORKER = "addEventListener('install',()=>skipWaiting());addEventListener('activate',(e)=>e.waitUntil(registration.unregister()))";
hostingRoutes.use('*', async (c, next) => {
  const platforms = c.req.path === '/sw.js' && (!c.get('preview') || readRunCookie(c.req.raw).worker);
  if (!c.req.header('service-worker') || platforms) return next();
  return c.body(NO_WORKER, 200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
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

// An app the owner's plan has no room for answers its own installed app that it is locked, page and /api alike, and
// serves nothing. A preview of it still opens. Strangers and other cookies reach the routes below as before.
hostingRoutes.use('*', async (c, next) => {
  const open = c.get('open');
  const actor = actorOf(c);
  if (!actor || !open?.locked || c.get('preview')) return next();
  const app = c.get('app');
  // Someone the owner let in is told whose plan it is, and nothing of their own.
  const why = lockedWords(app.name, actor.type === 'app' && actor.member !== undefined);
  if (c.req.path === '/api' || c.req.path.startsWith('/api/')) return c.json(new CoreError(403, 'plan', why).toJSON(), 403);
  return page(c, (n) => messagePage(n, `${app.name} is locked`, why, app), 403);
});

hostingRoutes.route('/api', apiRoutes);

// ---- grant: the super host's /grant page confirms, and sends the browser back here with a one-time code ----

const GRANT_COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: 'Lax', path: '/' } as const;

/** Step 1: a page opened with no cookie. The state stays in this browser; only its hash travels to the super host, with `landing`, the path to end on. */
async function startGrant(c: C, landing: string) {
  const state = randomText();
  const { slug, user } = c.get('address');
  const to = await grantCodes.start(c.env, slug, user, await sha256Hex(state), landing);
  setCookie(c, GRANT_COOKIE, state, { ...GRANT_COOKIE_OPTIONS, maxAge: GRANT_STATE_TTL_MS / 1000 });
  c.header('cache-control', 'no-store');
  return to;
}

/**
 * Where a browser goes once someone has joined the app in it: the grant again, though another person's cookie may still
 * be here. That cookie stays until a code replaces it, and /grant gives one only to a browser that just joined this app,
 * so a link to this address changes nothing for anyone else.
 */
hostingRoutes.get('/auth/grant', async (c) => {
  if (c.get('preview')) return c.json(new CoreError(404, 'not_found', 'No such path').toJSON(), 404);
  return c.redirect(`${await startGrant(c, '/')}&joined=1`, 302);
});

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
    // The cookie this one replaces is held nowhere else, so its token ends, and whoever it was hears nothing more here.
    const old = appCookie(c.req.raw);
    if (old && c.get('held')) await auth.revokeAppToken(c.env, c.get('app').owner, old);
    return c.redirect(`${requestOrigin(c.req.raw)}${path}`, 302);
  } catch (error) {
    if (error instanceof CoreError && error.status === 400) return page(c, (n) => grantExpiredPage(n, error.message), 400);
    throw error;
  }
});

hostingRoutes.all('/auth/*', (c) => c.json(new CoreError(404, 'not_found', 'No such path').toJSON(), 404));

// ---- what every host answers alike: nothing here reads the app ----

hostingRoutes.get('/_handroll/*', async (c) => {
  const lib = libraryFile(c.req.path);
  if (lib) return libraryAnswer(c, lib);
  const f = await platformFile(c.req.path);
  return f ? file(c, f) : c.text('Not found', 404);
});

// Digital Asset Links: which Android app may open this address with no address bar, for an app its owner made into one.
// The one answer to a stranger that reads the database, as Android asks it with no cookie. An app that has none answers as
// one that is not there. Cached for as long as a certificate its owner pastes may take to count.
hostingRoutes.get('/.well-known/assetlinks.json', async (c) => {
  const { slug, user } = c.get('address');
  const links = c.get('preview') ? null : await exportedApps.links(c.env, slug, user);
  if (!links) return c.text('Not found', 404);
  const sha256_cert_fingerprints = links.certs.map((cert) => cert.toUpperCase().match(/../g)!.join(':'));
  const target = { namespace: 'android_app', package_name: links.package, sha256_cert_fingerprints };
  return c.json([{ relation: ['delegate_permission/common.handle_all_urls'], target }], 200, { 'cache-control': 'public, max-age=300' });
});

// No other well-known file is served from an app host, and an app cannot upload a dot path, so the answer is the platform's.
hostingRoutes.get('/.well-known/*', (c) => c.text('Not found', 404));

// The app's server script is stored and versioned with its files and never served, on either host.
hostingRoutes.get('/script.js', (c) => c.text('Not found', 404));

// ---- the stranger's answer: from here on, a route may read the app ----

// Every file of an app is its owner's alone. A page sends the stranger to the grant, or on the preview origin tells
// them a link is needed; anything else is refused. Other methods fall through to the router's own 404.
hostingRoutes.use('*', async (c, next) => {
  if (actorOf(c) || !['GET', 'HEAD'].includes(c.req.method)) return next();
  if (!target(c).isPage) return c.text(NO_GRANT, 401);
  if (c.get('preview'))
    return page(c, (n) => messagePage(n, 'Preview link needed', 'Open this preview from the link your agent gave you. It lasts an hour.'), 403);
  const url = new URL(c.req.url);
  return c.redirect(await startGrant(c, `/${url.pathname.replace(/^\/+/, '')}${url.search}`), 302);
});

// ---- platform files of the app ----

hostingRoutes.get('/manifest.webmanifest', (c) =>
  c.body(JSON.stringify(webManifest(c.get('app'), requestOrigin(c.req.raw))), 200, {
    'content-type': 'application/manifest+json; charset=utf-8',
    'cache-control': 'no-cache',
  }),
);

// An icon is the agent's SVG: served as its own document with nothing allowed, never inlined into a page.
hostingRoutes.get('/icon.svg', (c) => c.body(c.get('app').icon, 200, iconHeaders('no-cache')));

for (const path of Object.keys(ICONS)) hostingRoutes.get(path, (c) => appIcon(c, c.get('app'), path));

// A preview has a service worker only in a run whose cookie asks for one, since the platform's browser is thrown away
// after the run: any other browser would keep a draft and queue writes. It lists the draft's files, with the run's clock
// before its text. The live host reads no cookie.
hostingRoutes.get('/sw.js', async (c) => {
  const preview = c.get('preview');
  const run = preview ? readRunCookie(c.req.raw) : { clock: 0, worker: false };
  if (preview ? !run.worker : c.get('app').live_version === null) return c.text('No service worker here', 404);
  const type = 'text/javascript; charset=utf-8';
  const worker = await serviceWorker(c.env, c.get('app'), preview);
  return c.body(run.clock ? `${clockShim(String(run.clock))};\n${worker}` : worker, 200, {
    'content-type': type,
    'cache-control': 'no-cache',
    'content-security-policy': fileCsp(type),
  });
});

// ---- the app's own files ----

/** What a request for `c`'s path asks for (`fileTarget`), and whether it is a page. */
function target(c: C) {
  const at = fileTarget(new URL(c.req.url).pathname);
  return { ...at, isPage: at.path === 'install' || isPage(at.path) || at.route };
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
  // `no-cache` whatever the name: one that looks like a hash of the content (an Expo export's) is not checked to be, and a
  // file kept by its path would outlive a rollback.
  const headers = fileHeaders(f);
  if (!html && notModified(c, f.blob)) return c.body(null, 304, headers);
  // Safari plays a sound or a video only from a server that answers a range. One asked of other bytes than these
  // (`If-Range`, after a publish) gets the whole file.
  const range = html || c.req.method === 'HEAD' || ![undefined, headers.etag].includes(c.req.header('if-range')) ? undefined : rangeOf(c.req.header('range'));
  if (range) {
    if (range.start >= f.size) return c.body(null, 416, { ...headers, 'content-range': `bytes */${f.size}` });
    const end = Math.min(range.end ?? f.size - 1, f.size - 1);
    const length = end - range.start + 1;
    const part = await blobs.get(c.env, f.blob, { offset: range.start, length });
    if (!part) return missing();
    return c.body(part, 206, { ...headers, 'content-range': `bytes ${range.start}-${end}/${f.size}`, 'content-length': String(length) });
  }
  const body = await blobBody(c, f.blob);
  if (!body) return missing();
  if (!html) return c.body(body, 200, headers);

  // A played preview's clock, from the run cookie: read on the preview host alone, so a live page never carries a shim.
  const { clock, worker } = preview ? readRunCookie(c.req.raw) : { clock: 0, worker: false };
  const version = preview ? (app.draft_version ?? app.live_version) : app.live_version;
  return appPage({
    source: await new Response(body).text(),
    contentType: f.content_type,
    accent: app.accent,
    grants: app.grants,
    csp: appCsp,
    shim: clock ? clockShim(String(clock)) : '',
    head: `${preview ? '' : '<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">'}<meta name="handroll-version" content="${version}">${worker ? '<meta name="handroll-worker">' : ''}`,
    defaults: { 'link[rel="apple-touch-icon"]': '<link rel="apple-touch-icon" href="/apple-touch-icon.png">' },
  });
});

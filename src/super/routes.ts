import { HEADERS } from 'add-to-home/page/headers.js';
import { Hono, type Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { html } from 'hono/html';
import { SESSION_COOKIE, originOf } from '../core/auth';
import { billing } from '../core/billing';
import { CHANNELS, fromIosApp, homeOpened, platformOf, refSource } from '../core/counters';
import { demoHost } from '../examples';
import { api, connectableHere } from './api';
import { associationRoutes } from './association';
import { copyCard } from './copies';
import { authRoutes } from './auth';
import { demoRoutes } from './demo';
import { answerCoreError } from './errors';
import { grantRoutes } from './grant';
import { healthzRoutes } from './healthz';
import { describedPage } from './about';
import { landingPage, landingRequest, landingRoutes } from './landing';
import { llmsRoutes } from './llms';
import { reachRoutes } from './reach';
import { tryPageRoutes } from './try-pages';
import { demoAt } from '../core/try-pages';
import { sharedRoutes } from './shared';
import { widgetRoutes } from './widget';
import { widgetClaims } from './widget-links';
import { outHost, superHost } from '../host';

// The super host (SUPER_HOST): super app API and the built super app's static files.
export const superRoutes = new Hono<{ Bindings: Env }>();

superRoutes.get('/healthz', (c) => c.json({ ok: true, env: superHost(c.env), commit: c.env.COMMIT }));

superRoutes.route('/', healthzRoutes);
superRoutes.route('/auth', authRoutes);
superRoutes.route('/s', api);
// Stripe's webhook. It needs no session: only a body whose signature verifies is acted on (src/core/billing.ts).
superRoutes.post('/hooks/stripe', async (c) => {
  try {
    await billing.webhook(c.env, await c.req.text(), c.req.header('stripe-signature') ?? '');
    return c.json({ received: true });
  } catch (error) {
    return answerCoreError(error, c);
  }
});
superRoutes.route('/', grantRoutes);
superRoutes.route('/', sharedRoutes);
superRoutes.route('/', copyCard);
superRoutes.route('/', reachRoutes);
superRoutes.route('/', tryPageRoutes);
superRoutes.route('/', demoRoutes);
superRoutes.route('/', landingRoutes);
superRoutes.route('/', llmsRoutes);
superRoutes.route('/', associationRoutes);
superRoutes.route('/', widgetRoutes);
superRoutes.route('/', widgetClaims);
// An unknown API path is a 404, never the app's page.
const noPage = (c: Context) => c.json({ error: { code: 'not_found', message: 'No such page' } }, 404);
// Every /auth route is a POST, so any other method there is a 405, never the app's page.
superRoutes.all('/auth/*', (c) =>
  c.req.method === 'POST' ? noPage(c) : c.json({ error: { code: 'method_not_allowed', message: 'Use POST' } }, 405, { Allow: 'POST' }),
);
superRoutes.all('/s/*', noPage);
superRoutes.all('/widget/*', noPage);

// The link to a demo that Handroll gives out: it opens the demo at the address it has in this environment, with the
// label of the link the visitor came by, which is counted there.
superRoutes.get('/try/:name', async (c) => {
  const demo = await demoAt(c.env, c.req.param('name'));
  if (!demo) return noPage(c);
  const ref = c.req.query('ref');
  return c.redirect(`${originOf(demoHost(c.env, demo.name))}/${ref ? `?ref=${refSource(ref)}` : ''}`, 302);
});

// A channel's short address opens the home page with its label, which the page passes on (web/public/landing.js).
for (const name of CHANNELS) superRoutes.get(`/${name}`, (c) => c.redirect(`/?ref=${name}`, 302));

// Paths the Android app must never take over: the passkey and OAuth consent pages, a link to join someone's app, a
// demo and what it leads to, the agent endpoints, sign-in, these well-known files themselves, the page of install steps, however it is written, and a channel's short address. They
// stay in the browser, where the passkey, the agent's redirect and an install work.
const NOT_IN_APP = [
  '/grant',
  '/grant/*',
  '/shared/*',
  '/try/*',
  '/demo/*',
  '/oauth/*',
  '/mcp',
  '/mcp/*',
  '/auth/*',
  '/.well-known/*',
  '/add-to-home*',
  ...CHANNELS.map((name) => `/${name}`),
];

// Digital Asset Links for the Android (Trusted Web Activity) build of the super app. With no package or fingerprint
// configured, a self-hosted Handroll has no Android app, so there is nothing to claim.
superRoutes.get('/.well-known/assetlinks.json', (c) => {
  const fingerprints = c.env.TWA_SHA256_FINGERPRINTS.split(',')
    .map((f) => f.trim())
    .filter(Boolean);
  if (!c.env.TWA_PACKAGE || !fingerprints.length) return c.notFound();
  const handleAll = 'delegate_permission/common.handle_all_urls';
  const statement = {
    relation: [handleAll, 'delegate_permission/common.get_login_creds'],
    target: { namespace: 'android_app', package_name: c.env.TWA_PACKAGE, sha256_cert_fingerprints: fingerprints },
    // Android 15+ reads these rules in order, first match wins; anything left over must be allowed by the last one.
    relation_extensions: { [handleAll]: { dynamic_app_link_components: [...NOT_IN_APP.map((path) => ({ '/': path, exclude: true })), { '/': '*' }] } },
  };
  return new Response(JSON.stringify([statement]), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
  });
});

// The token OpenAI gives the owner to verify the domain before listing the MCP server in its app directory. With none
// configured there is nothing to prove, so the path is a 404.
superRoutes.get('/.well-known/openai-apps-challenge', (c) => {
  const token = c.env.OPENAI_APPS_CHALLENGE;
  if (!token) return c.notFound();
  return new Response(token, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
});

// The built manifest, plus the Play listing once there is an Android app, so a browser can offer it instead. The web app
// is named beside it, so Chrome also tells the page when that is what is installed (web/src/install.ts).
superRoutes.get('/manifest.webmanifest', async (c) => {
  // A plain GET for the file, whatever was asked: a HEAD or a conditional request would bring back no body to read.
  const manifest = await (await c.env.ASSETS.fetch(new Request(c.req.url))).json<Record<string, unknown>>();
  const pkg = c.env.TWA_PACKAGE;
  if (pkg) {
    manifest.related_applications = [
      { platform: 'play', url: `https://play.google.com/store/apps/details?id=${pkg}`, id: pkg },
      { platform: 'webapp', url: new URL('/manifest.webmanifest', c.req.url).href },
    ];
    if (c.env.TWA_PREFER_PLAY === 'true') manifest.prefer_related_applications = true;
  }
  return new Response(JSON.stringify(manifest), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' },
  });
});

// Self only, nothing inline, but for the Turnstile widget the join screen loads: its script and its frame, both from
// Cloudflare. Icons arrive through <img> from our own origin, so img-src needs no more.
const CSP =
  "default-src 'none'; script-src 'self' https://challenges.cloudflare.com; style-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-src https://challenges.cloudflare.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

// The page that makes an Android app, and the frame in it that holds the key (web/public/phone-app/). Both go further once
// they have loaded: the frame forbids itself every request, and the page lets it go nowhere but to a `blob:`.
const PHONE_APP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; frame-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const PHONE_APP_SIGN =
  "default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts allow-downloads allow-forms";
const POLICY: Record<string, string> = { '/phone-app': PHONE_APP, '/phone-app/sign': PHONE_APP_SIGN };

// The landing page uses none of these, so it asks for none of them.
const LANDING_PERMISSIONS = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()';

// The way out of the iOS app: it hands this path to the person's browser, which goes on to the idea in `to`, or to the
// page of `agent` where it is connected (src/super/connect.ts). Only those, so the link leads nowhere else.
//
// A page that moves on, never a redirect: iOS opens the app for a redirect to an address the app claims, such as
// /settings, when the tab has shown nothing yet, and the person would be back where they tapped. Once this page is
// shown, an idea is on the same host, and stays in the browser.
superRoutes.get('/add-to-home', async (c, next) => {
  const { to: idea = '', agent } = c.req.query();
  const to = agent
    ? connectableHere(c.env)
        .find(({ id }) => id === agent)
        ?.steps.find(({ open }) => open)?.open!.url
    : /^\/explore\/[a-z0-9-]+#add$/.test(idea) && idea;
  if (!to) return next();
  // Build 0.1 of the app loads this path in its own view, and hands over only this address (outHost).
  if (fromIosApp(c.req.raw)) return c.redirect(`${originOf(outHost(c.env))}/install${new URL(c.req.url).search}`, 302);
  return c.html(
    html`<!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
          <meta name="color-scheme" content="light dark" />
          <meta http-equiv="refresh" content="0;url=${to}" />
          <title>Handroll</title>
          <link rel="stylesheet" href="/offline.css" />
        </head>
        <body>
          <main>
            <h1>One moment</h1>
            <a class="button" href="${to}">Go on</a>
          </main>
        </body>
      </html>`,
    200,
    {
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  );
});

superRoutes.all('*', async (c) => {
  // Whether the cookie is still a live session doesn't matter here: a stale one gets the super app's sign-in screen.
  const landing = landingRequest(c.req.raw, Boolean(getCookie(c, SESSION_COOKIE)));
  if (landing instanceof Response) return landing;
  const path = new URL(c.req.url).pathname;
  // `?waitlist` is the same visitor, back from the waitlist's form.
  if (landing && c.req.method === 'GET' && c.req.query('waitlist') === undefined)
    homeOpened(c.env, c.req.query('ref') ? refSource(c.req.query('ref')!) : '', platformOf(c.req.raw));
  const res = landing ? await landingPage(c.env, landing) : ((await describedPage(c.env, c.req.raw)) ?? (await c.env.ASSETS.fetch(c.req.raw)));
  const out = new Response(res.body, res);
  out.headers.set('X-Content-Type-Options', 'nosniff'); // every file, not only pages: a stylesheet or image is never sniffed into a script
  // A second environment holds the same pages as the first, and a search engine must not offer them. Its robots.txt lets
  // them be read, or this would never be seen.
  if (c.env.ENV_SUFFIX) out.headers.set('X-Robots-Tag', 'noindex');
  if (out.headers.get('content-type')?.startsWith('text/html')) {
    // The page of install steps shows an address that anyone can put in its link, on the origin that holds the sign-ins.
    // So it has a policy of its own: no connection, no form, and no string made into markup or script.
    const headers = path === '/add-to-home' ? HEADERS : { 'Content-Security-Policy': POLICY[path] ?? CSP, 'Referrer-Policy': 'no-referrer' };
    for (const [name, value] of Object.entries(headers)) out.headers.set(name, value);
    // The page names hashed files, so it must be fresh. Not no-cache: Chrome on Android shows a stored copy unchecked
    // when it brings an installed app back, which kept "Update ready" coming back after the tap reloaded.
    out.headers.set('Cache-Control', 'no-store');
    // The landing page keeps no window it did not open, and no other site's window keeps it. The super app's own pages
    // go without this: an agent's OAuth popup passes through /signin, and it would cut the popup off from the agent.
    if (landing) {
      out.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
      out.headers.set('Permissions-Policy', LANDING_PERMISSIONS);
    }
  } else if (path === '/sw.js') {
    // The service worker: scope `/` comes from its path, and a changed one must reach every browser at once.
    out.headers.set('Cache-Control', 'no-cache');
    // connect-src lets it fetch and cache our own files, and img-src lets a notification load its icon; nothing else.
    out.headers.set('Content-Security-Policy', "default-src 'none'; connect-src 'self'; img-src 'self'");
  } else if (path === '/phone-app/sign.js' || path === '/phone-app/fill.js') {
    out.headers.set('Access-Control-Allow-Origin', '*'); // the frame that loads them has an origin of its own
  } else if (path.startsWith('/assets/')) {
    out.headers.set('Cache-Control', 'public, max-age=31536000, immutable'); // file names carry a content hash
  }
  return out;
});

import { iconHeaders } from '../icon';
import { Hono, type Context } from 'hono';
import { contentTypeOf } from '../core/apps';
import { originOf, sha256Hex } from '../core/auth';
import { demoOpened, platformOf, refSource } from '../core/counters';
import { inviteOnly } from '../core/signup';
import { demoAt, lookedAt } from '../core/try-pages';
import { DEMO_USER, demoHost, type Demo } from '../examples';
import { parseHost, superHost } from '../host';
import { libraryFile } from '../libraries';
import { demoPage, messagePage } from './pages';
import { demoClient, demoScript, isPage, platformFile } from './platform';
import { NO_GRANTS, demoCsp } from './policy';
import { SECURITY, appPage, file, fileTarget, appIcon, libraryAnswer, nonceOf } from './serve';

// A demo: an example, or a try page (src/core/try-pages.ts), that anyone may use with no account, on two hosts of its own, as publicHost() in src/host.ts spells
// them. `--public` is the address people open and share: Handroll's page, with its tab. `--f` is the app itself, which
// that page holds in a sandboxed frame. They are two origins, so the app's code cannot read or change what the tab says,
// move the page elsewhere or open another. An example is served from the Worker's own text, a try page
// from the copy an admin let through or, for a few minutes, is looking at. Beside that and whether sign-up is open, no route here reads a table, and none takes a write or knows an account. What the visitor adds is kept by their browser (client/visitor.js).

/** A demo's address in this environment, without a path. */
const originFor = (env: Env, { name }: Demo, frame = false) => originOf(demoHost(env, name, frame));

type DemoEnv = { Bindings: Env; Variables: { demo: Demo; waiting: boolean } };
type C = Context<DemoEnv>;

// The front door finds demos by name, so a search engine is told to list neither address.
const OPEN = { ...SECURITY, 'x-robots-tag': 'noindex' };
const NOTHING = "default-src 'none'; frame-ancestors 'none'";

const notFound = (c: C) => c.text('Not found', 404, { ...OPEN, 'content-security-policy': NOTHING });

/** A page of Handroll's own. `policy` is what it may hold, or who may hold it. The agents' logos are the super host's. */
function page(c: C, render: (nonce: string) => unknown, status: 200 | 404, policy = "frame-ancestors 'none'") {
  const nonce = nonceOf();
  return c.html(render(nonce) as string, status, {
    'content-security-policy': `default-src 'none'; img-src 'self' ${originOf(superHost(c.env))}; script-src 'self'; style-src 'self' 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; ${policy}`,
    'cache-control': 'no-store', // it may say that sign-up is by invite, which ends the moment it opens
    ...OPEN,
  });
}

const isPageTarget = (path: string) => {
  const at = fileTarget(path);
  return at.route || isPage(at.path);
};

function routes() {
  const app = new Hono<DemoEnv>();
  app.use('*', async (c, next) => {
    // The only service worker an app has is the platform's, and a demo has none.
    if (!['GET', 'HEAD'].includes(c.req.method) || c.req.header('service-worker')) return notFound(c);
    const host = parseHost(new URL(c.req.url).host, c.env);
    const slug = host.kind === 'public' && host.user === DEMO_USER ? host.slug : '';
    const live = await demoAt(c.env, slug);
    const demo = live ?? (await lookedAt(c.env, slug));
    if (demo) {
      c.set('demo', demo);
      c.set('waiting', !live);
      return next();
    }
    if (!isPageTarget(new URL(c.req.url).pathname)) return notFound(c);
    return page(c, (n) => messagePage(n, 'Nothing here', 'There is no app to try at this address.'), 404);
  });
  app.get('/icon.svg', (c) => c.body(c.get('demo').app.icon, 200, { ...iconHeaders('no-cache'), ...OPEN }));
  return app;
}

const platformAnswer = async (c: C) => {
  const lib = libraryFile(c.req.path);
  if (lib) return libraryAnswer(c, lib);
  const f = await platformFile(c.req.path);
  return f ? file(c, f) : notFound(c);
};

// ---- the address people open ----

const outer = routes();

// Safari's "Add to Home Screen" reads this and the name in the page. A demo has no manifest: it is not an app to install.
outer.get('/apple-touch-icon.png', async (c) => {
  const res = await appIcon(c, c.get('demo').app, '/apple-touch-icon.png');
  res.headers.set('x-robots-tag', 'noindex');
  return res;
});

outer.get('/_handroll/demo.js', async (c) => file(c, await demoScript()));
outer.get('/_handroll/*', platformAnswer);

/**
 * Whether the tab says that joining takes an invite: only on the hosted Handroll, whose front page has a waitlist, and
 * only while it is so. Read for this answer, so the page asks for nothing. Unread, the tab says nothing of it.
 */
const saysInvite = async (env: Env) => env.POLICIES === 'true' && (await inviteOnly(env).catch(() => false));

outer.get('*', async (c) => {
  const { pathname, searchParams } = new URL(c.req.url);
  if (!isPageTarget(pathname)) return notFound(c);
  const demo = c.get('demo');
  const ref = searchParams.get('ref') && refSource(searchParams.get('ref')!);
  if (c.req.method === 'GET' && !c.get('waiting')) demoOpened(c.env, demo.name, ref ?? '', platformOf(c.req.raw));
  const frame = originFor(c.env, demo, true);
  const invite = await saysInvite(c.env);
  // The path only: a query could fill in the app's own forms with a stranger's words.
  return page(
    c,
    (n) => demoPage(n, demo.app, { about: demo.about, name: demo.name, frame, path: pathname, home: originOf(superHost(c.env)), ref: ref ?? '', invite }),
    200,
    `frame-src ${frame}; frame-ancestors 'none'`,
  );
});

// ---- the app, in that page's frame ----

const frame = routes();

frame.get('/_handroll/client.js', async (c) => file(c, await demoClient(c.get('demo'), originFor(c.env, c.get('demo')))));
frame.get('/_handroll/*', platformAnswer);

frame.get('*', async (c) => {
  const demo = c.get('demo');
  const url = new URL(c.req.url);
  const holder = originFor(c.env, demo);
  // Opened as a tab of its own, the app goes to the page that says what it is. The origin goes first, so a path such as
  // `//other.example` never names another host.
  if (c.req.header('sec-fetch-dest') === 'document') return c.redirect(`${holder}${url.pathname}`, 302);
  const { decoded, path, route } = fileTarget(url.pathname);
  const entry = (p: string) => (Object.hasOwn(demo.files, p) ? { path: p, content: demo.files[p] } : undefined);
  let f = decoded === null ? undefined : entry(path);
  if (!f && route) f = entry(`${path}.html`) ?? entry('index.html');
  if (!f || f.path === 'script.js')
    return isPage(path)
      ? page(c, (n) => messagePage(n, 'Not found', `${demo.app.name} has no page at this address.`), 404, `frame-ancestors ${holder}`)
      : notFound(c);
  const content_type = contentTypeOf(f.path);
  if (!isPage(f.path)) return file(c, { content: f.content, content_type, blob: await sha256Hex(f.content) });
  return appPage({
    source: f.content,
    contentType: content_type,
    accent: demo.app.accent,
    grants: NO_GRANTS,
    csp: demoCsp(holder),
    head: '<meta name="handroll-version" content="1">',
    headers: { ...OPEN, vary: 'Sec-Fetch-Dest' },
  });
});

/** The answer of a demo's address: its page (`outer`), or the app that page holds (`frame`). */
export const demoRoutes = { outer, frame };

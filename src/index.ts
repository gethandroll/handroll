import { Hono } from 'hono';
import { parseHost, superHost } from './host';
import { superRoutes } from './super/routes';
import { hostingRoutes } from './hosting/routes';
import { demoRoutes } from './hosting/public';
import { mcpRoutes } from './mcp/routes';
import { auth, originOf } from './core/auth';
import { repos } from './core/git';
import { scripts } from './core/scripts';
import { blobs } from './core/blobs';
import { libraries } from './core/libraries';
import { files } from './core/files';
import { appUsage } from './core/app-usage';
import { glance } from './core/glance';
import { health } from './core/health';
import { history } from './core/history';
import { removedApps } from './core/removed-apps';
import { scratch } from './core/scratch';
import { behind } from './core/behind';
import { idle } from './core/idle';
import { reports } from './core/reports';
import { billing } from './core/billing';
import { plans } from './core/plans';
import { tips } from './core/tips';
import { SMOKE_PATH, smoke } from './scripts';

// Entrypoints the Worker binds to itself through `ctx.exports`: a script's one binding, and the door its outbound requests go through.
export { Capabilities, Egress } from './scripts';

// Routes by Host before anything else, so app hosts never see the super app's files.
// Every well-known file is the OAuth provider's except assetlinks.json, which belongs to the super app's Android build,
// apple-app-site-association, which belongs to its iOS build, and openai-apps-challenge, the token with which OpenAI verifies the domain.
const MCP_PATH = /^\/(mcp|oauth\/|\.well-known\/(?!(?:assetlinks\.json|apple-app-site-association|openai-apps-challenge)$))/;

// One year, every subdomain (each app is a name under BASE_HOST, the apps' domain), and no `preload`: preload is all but permanent and
// binds every name under the zone, so it waits until the whole zone is known to be HTTPS-only for good.
const HSTS = 'max-age=31536000; includeSubDomains';
const LOCAL = /^([a-z0-9-]+\.)*localhost$/;

/**
 * Adds Strict-Transport-Security to a response that went out over HTTPS, on every host the Worker answers.
 * Never over plain HTTP (browsers ignore it there, and local dev is http://handroll.localhost), never on a localhost
 * name (it would pin the dev host to HTTPS in that browser for a year), and never on a WebSocket upgrade.
 */
function withHsts(req: Request, res: Response): Response {
  const url = new URL(req.url);
  if (url.protocol !== 'https:' || LOCAL.test(url.hostname) || res.status === 101 || res.headers.has('strict-transport-security')) return res;
  try {
    res.headers.set('Strict-Transport-Security', HSTS);
    return res;
  } catch {
    // A response passed through from fetch() or a binding has immutable headers: copy it.
    const copy = new Response(res.body, res);
    copy.headers.set('Strict-Transport-Security', HSTS);
    return copy;
  }
}

const app = new Hono<{ Bindings: Env }>();

app.all('*', (c) => {
  const host = parseHost(new URL(c.req.url).host, c.env);
  if (host.kind === 'super' && c.req.path === SMOKE_PATH) return smoke(c.req.raw, c.env); // only local, or where app hosts carry a suffix (ENV_SUFFIX)
  // The iPhone app's build 0.1 has handed this address to the browser (outHost): back to the super host, which goes on to `to`.
  if (host.kind === 'out')
    return c.req.path === '/install' ? c.redirect(`${originOf(superHost(c.env))}/add-to-home${new URL(c.req.url).search}`, 302) : c.notFound();
  const router = {
    app: hostingRoutes,
    public: host.kind === 'public' && host.frame ? demoRoutes.frame : demoRoutes.outer,
    super: MCP_PATH.test(c.req.path) ? mcpRoutes : superRoutes,
    unknown: null,
  }[host.kind];
  return router ? router.fetch(c.req.raw, c.env, c.executionCtx) : c.notFound();
});

export default {
  fetch: async (req: Request, env: Env, ctx: ExecutionContext) => withHsts(req, await app.fetch(req, env, ctx)),
  // The script tick, every 5 minutes: due schedules, and any app whose record events were left undelivered.
  // The handler's own promise, not a `waitUntil`: a tick can outlast one run's wall-clock limit many times over, and the
  // runtime waits for this promise for a cron invocation's full 15 minutes. So it settles only once every job has: one
  // that fails must not cut off those still at work. Then it rejects, so the run shows as failed.
  // The same tick repairs app repos whose last commit failed (`repos.repair` never rejects and does nothing with Artifacts off),
  // deletes app tokens that ended long enough ago, deletes app-file bytes no version names any more, reads which libraries new files name, prunes the change
  // history and apps' counts past their retention, deletes removed apps whose time is up, deletes scratches nobody has touched for a while,
  // deletes what old reports carried, tells the owners whose apps name a library with a known problem,
  // puts to sleep the apps of free accounts nobody has opened for a while, and the first time it finds billing on, gives
  // the accounts there are their plan (both only with billing on), and looks at Stripe again for what no event said. It settles the tips of the first four weeks, empties what
  // they kept from day 32 of an account on, and sends the one that is due to those who asked for notifications. On the first
  // tick of each hour it marks the routines whose agent has not come for them in over a day. It says once when D1 has
  // grown past each size its operator has to act on, and when the spots for new accounts are nearly or all taken. It counts
  // the script runs that ended, for the admin's overview.
  scheduled: async (controller, env) => {
    const jobs = [
      scripts.tick(env, controller.scheduledTime),
      repos.repair(env),
      auth.purgeTokens(env, controller.scheduledTime),
      files.sweep(env, controller.scheduledTime),
      blobs.sweep(env, controller.scheduledTime),
      libraries.sweep(env),
      libraries.tell(env, controller.scheduledTime),
      history.prune(env, controller.scheduledTime),
      appUsage.prune(env, controller.scheduledTime),
      removedApps.sweep(env, controller.scheduledTime),
      scratch.sweep(env, controller.scheduledTime),
      idle.sweep(env, controller.scheduledTime),
      behind.sweep(env, controller.scheduledTime),
      plans.start(env, controller.scheduledTime),
      billing.check(env, controller.scheduledTime),
      reports.sweep(env, controller.scheduledTime),
      tips.sweep(env, controller.scheduledTime),
      health.watchSize(env, controller.scheduledTime),
      glance.keep(env, controller.scheduledTime),
      health.watchSpots(env),
    ];
    // Logged as each fails, since a job that runs into the limit ends the run before the last line.
    const errors: unknown[] = [];
    const failed = (error: unknown) => (errors.push(error), console.error('scheduled job failed', error));
    await Promise.all(jobs.map((job: Promise<unknown>) => job.catch(failed)));
    if (errors.length) throw new AggregateError(errors, `${errors.length} of ${jobs.length} scheduled jobs failed`);
  },
} satisfies ExportedHandler<Env>;

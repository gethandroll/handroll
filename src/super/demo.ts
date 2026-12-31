import { Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { claudeConnect, PICKS } from '../agents';
import { auth, originOf } from '../core/auth';
import { demoAsked, platformOf, refSource } from '../core/counters';
import { ASKED_COOKIE, ASKED_OPTIONS, askedFor } from '../core/demos';
import { demoAt } from '../core/try-pages';
import { superHost } from '../host';

// Where the buttons on a demo lead: /demo/<name>/<agent>. The demo is on another site than the accounts, so what the
// person asked for is remembered here, in a cookie, and they are sent on to connect that agent. Whoever then answers the
// connect page in this browser is told of the app there, and gets it by pressing Allow (src/mcp/consent.ts), never by
// opening a link. The cookie names one of our own examples or a try page and an id for the app to be, and
// nothing of the person's. Nor the label of the link they came by: the privacy note says that no browser keeps it.

const ASKED_S = 60 * 60; // time to make an account with the agent as well

export const demoRoutes = new Hono<{ Bindings: Env }>();

demoRoutes.get('/demo/:name/:how', async (c, next) => {
  const { name, how } = c.req.param();
  const demo = await demoAt(c.env, name);
  const pick = PICKS.find((p) => p.id === how);
  if (!demo || !(pick || how === 'account')) return next();
  if (c.req.method === 'GET') demoAsked(c.env, demo.name, how, platformOf(c.req.raw));
  c.header('Cache-Control', 'no-store');
  // Without an agent: to sign-up and then the app's page in Explore, where it has one, or straight there. Nothing is
  // remembered. The sign-up is counted under the label of the link that led to the demo.
  if (!pick) {
    const ref = c.req.query('ref') ? refSource(c.req.query('ref')!) : '';
    if (await auth.session(c.env, c.req.raw)) return c.redirect(demo.explore ? `/explore/${demo.name}` : '/explore', 302);
    return c.redirect(`/join?ref=${ref || 'demo'}${demo.explore ? `&to=/explore/${demo.name}` : ''}`, 302);
  }
  // Pressed again, or for another agent, it is still the one app they asked for.
  const before = await askedFor(c.env, getCookie(c, ASKED_COOKIE));
  const id = before?.demo.name === demo.name ? before.id : crypto.randomUUID();
  setCookie(c, ASKED_COOKIE, `${demo.name}.${id}`, { ...ASKED_OPTIONS, maxAge: ASKED_S });
  // The help pages are the hosted Handroll's, as its policies are: another's owner connects an agent from their Settings,
  // where `ref` tells a newcomer from somebody the iOS app sent (web/src/signin.tsx).
  const steps = c.env.POLICIES === 'true' ? `/help/connect#${pick.steps}` : '/settings?ref=demo#connect';
  const mcp = `${originOf(superHost(c.env))}/mcp`;
  return c.redirect(pick.id === 'claude' ? claudeConnect(mcp, c.env.CLAUDE_LISTING).url : steps, 302);
});

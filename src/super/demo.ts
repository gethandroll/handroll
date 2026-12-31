import { Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { claudeConnect, PICKS } from '../agents';
import { auth, originOf } from '../core/auth';
import { demoAsked, platformOf } from '../core/counters';
import { ASKED_COOKIE, ASKED_OPTIONS, askedFor } from '../core/demos';
import { demoOf } from '../examples';
import { superHost } from '../host';

// Where the buttons on a demo lead: /demo/<name>/<agent>. The demo is on another site than the accounts, so what the
// person asked for is remembered here, in a cookie, and they are sent on to connect that agent. Whoever then answers the
// connect page in this browser is told of the app there, and gets it by pressing Allow (src/mcp/consent.ts), never by
// opening a link. The cookie names one of our own examples and an id for the app to be, and nothing of the person's.

const ASKED_S = 60 * 60; // time to make an account with the agent as well

export const demoRoutes = new Hono<{ Bindings: Env }>();

demoRoutes.get('/demo/:name/:how', async (c, next) => {
  const { name, how } = c.req.param();
  const demo = demoOf(name);
  const pick = PICKS.find((p) => p.id === how);
  if (!demo || !(pick || how === 'account')) return next();
  if (c.req.method === 'GET') demoAsked(c.env, demo.name, how, platformOf(c.req.raw));
  c.header('Cache-Control', 'no-store');
  // Without an agent: to sign-up and then the app's page in Explore, or straight there. Nothing is remembered.
  if (!pick) return c.redirect((await auth.session(c.env, c.req.raw)) ? `/explore/${demo.name}` : `/join?ref=demo&to=/explore/${demo.name}`, 302);
  // Pressed again, or for another agent, it is still the one app they asked for.
  const before = askedFor(getCookie(c, ASKED_COOKIE));
  const id = before?.demo.name === demo.name ? before.id : crypto.randomUUID();
  setCookie(c, ASKED_COOKIE, `${demo.name}.${id}`, { ...ASKED_OPTIONS, maxAge: ASKED_S });
  // The help pages are the hosted Handroll's, as its policies are: another's owner connects an agent from their Settings,
  // where `ref` tells a newcomer from somebody the iOS app sent (web/src/signin.tsx).
  const steps = c.env.POLICIES === 'true' ? `/help/connect#${pick.steps}` : '/settings?ref=demo#connect';
  const mcp = `${originOf(superHost(c.env))}/mcp`;
  return c.redirect(pick.id === 'claude' ? claudeConnect(mcp, c.env.CLAUDE_LISTING).url : steps, 302);
});

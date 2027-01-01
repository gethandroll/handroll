import { Hono } from 'hono';
import { CHANNELS } from '../core/counters';

// Paths the iOS app must never take over: the passkey and OAuth consent pages, the links to join Handroll or someone's app, to recover an account and to take a copy of an app, a demo and what it leads to, the agent endpoints, sign-in, the
// well-known files themselves, the page of install steps, and a channel's short address. They stay in the browser, where the passkey, the agent's redirect and an install work.
const NOT_IN_APP = [
  '/grant*',
  '/shared/*',
  '/copy/*',
  '/join*',
  '/recover*',
  '/try/*',
  '/demo/*',
  '/oauth/*',
  '/mcp*',
  '/auth/*',
  '/.well-known/*',
  '/add-to-home*',
  ...CHANNELS.map((name) => `/${name}`),
];

// Apple's association file for the iOS build of the super app. With no app ID configured, a self-hosted Handroll has no
// iOS app, so there is nothing to claim.
export const associationRoutes = new Hono<{ Bindings: Env }>();

associationRoutes.get('/.well-known/apple-app-site-association', (c) => {
  const appIDs = c.env.IOS_APP_IDS.split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  if (!appIDs.length) return c.notFound();
  const file = {
    webcredentials: { apps: appIDs },
    // Apple evaluates components in order, first match wins; anything left over must be allowed by the last one.
    applinks: { details: [{ appIDs, components: [...NOT_IN_APP.map((path) => ({ '/': path, exclude: true })), { '/': '*' }] }] },
  };
  // Not cached here, so a changed app ID is served at the next fetch.
  return new Response(JSON.stringify(file), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
});

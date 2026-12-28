import { Hono } from 'hono';
import { jsonBody } from '../body';
import type { Actor } from '../contract';
import { requestOrigin } from '../core/auth';
import { sharing } from '../core/sharing';

// The people in an app: the owner's side, `/s/apps/:id/people`, and the side of someone in another person's app,
// `/s/joined`. A link's own pages are in src/super/shared.ts.
// Mounted at /s by src/super/api.ts, after its session check: `c.var.me` is the signed-in session. Paths here are written in full.
export const people = new Hono<{ Bindings: Env; Variables: { me: Extract<Actor, { type: 'session' }> } }>();

people.get('/apps/:id/people', async (c) => c.json(await sharing.people(c.env, c.var.me, c.req.param('id'))));

people.post('/apps/:id/people', async (c) => {
  const { url, link } = await sharing.offer(c.env, c.var.me, c.req.param('id'), (await jsonBody(c)).agents);
  return c.json({ url, link });
});

people.delete('/apps/:id/people/links/:link', async (c) => {
  await sharing.cancel(c.env, c.var.me, c.req.param('id'), c.req.param('link'));
  return c.body(null, 204);
});

people.put('/apps/:id/people/agents', async (c) => {
  const { on, challengeId, response } = await jsonBody(c);
  await sharing.setAgents(c.env, c.var.me, c.req.param('id'), on, { challengeId: String(challengeId ?? ''), response, origin: requestOrigin(c.req.raw) });
  return c.body(null, 204);
});

people.delete('/apps/:id/people/:member', async (c) => {
  await sharing.remove(c.env, c.var.me, c.req.param('id'), c.req.param('member'));
  return c.body(null, 204);
});

people.get('/joined', async (c) => c.json(await sharing.joined(c.env, c.var.me)));

people.delete('/joined/:id', async (c) => {
  await sharing.leave(c.env, c.var.me, c.req.param('id'));
  return c.body(null, 204);
});

import { Hono } from 'hono';
import type { Actor } from '../contract';
import { sharing } from '../core/sharing';

// The people in an app: the owner's side, `/s/apps/:id/people`, and the side of someone in another person's app,
// `/s/joined`. A link's own pages are in src/super/shared.ts.
// Mounted at /s by src/super/api.ts, after its session check: `c.var.me` is the signed-in session. Paths here are written in full.
export const people = new Hono<{ Bindings: Env; Variables: { me: Extract<Actor, { type: 'session' }> } }>();

const body = (c: { req: { json<T>(): Promise<T> } }) => c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);

people.get('/apps/:id/people', async (c) => c.json(await sharing.people(c.env, c.var.me, c.req.param('id'))));

people.post('/apps/:id/people', async (c) => {
  const { url, link } = await sharing.offer(c.env, c.var.me, c.req.param('id'), (await body(c)).agents);
  return c.json({ url, link });
});

people.delete('/apps/:id/people/links/:link', async (c) => {
  await sharing.cancel(c.env, c.var.me, c.req.param('id'), c.req.param('link'));
  return c.body(null, 204);
});

people.put('/apps/:id/people/agents', async (c) => {
  await sharing.setAgents(c.env, c.var.me, c.req.param('id'), (await body(c)).on);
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

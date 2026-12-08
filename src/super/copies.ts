import { Hono } from 'hono';
import type { Actor } from '../contract';
import { copyLinks } from '../core/copies';

// Copy links. The giver's side is `POST` and `GET /s/apps/:id/copies` and `DELETE /s/apps/:id/copies/:link`; the
// receiver's is `GET /s/copies/:code`, its `/icon.svg` and `POST /s/copies/:code/accept`.
// Mounted at /s by src/super/api.ts, after its session check: `c.var.me` is the signed-in session. Paths here are written in full.
export const copies = new Hono<{ Bindings: Env; Variables: { me: Extract<Actor, { type: 'session' }> } }>();

copies.post('/apps/:id/copies', async (c) => {
  const { url, link } = await copyLinks.offer(c.env, c.var.me, c.req.param('id'));
  return c.json({ url, link });
});

copies.get('/apps/:id/copies', async (c) => c.json({ links: await copyLinks.list(c.env, c.var.me, c.req.param('id')) }));

copies.delete('/apps/:id/copies/:link', async (c) => {
  await copyLinks.cancel(c.env, c.var.me, c.req.param('id'), c.req.param('link'));
  return c.body(null, 204);
});

copies.get('/copies/:code', async (c) => c.json(await copyLinks.peek(c.env, c.req.param('code'))));

// The giver's icon, served as an owner's own is: it is app-written SVG, so a response that can load and run nothing,
// for use through <img>. The giver's address answers 404 to the receiver, and the app host's is an origin the super
// app's image policy refuses, so the code is what lets a receiver see it.
copies.get(
  '/copies/:code/icon.svg',
  async (c) =>
    new Response(await copyLinks.icon(c.env, c.req.param('code')), {
      headers: {
        'Content-Type': 'image/svg+xml',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
        'Cache-Control': 'private, no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    }),
);

copies.post('/copies/:code/accept', async (c) => {
  const app = await copyLinks.accept(c.env, c.var.me, c.req.param('code'));
  return c.json({ slug: app.slug });
});

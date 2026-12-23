import { Hono } from 'hono';
import { deleteCookie } from 'hono/cookie';
import type { Actor } from '../contract';
import { SESSION_COOKIE, requestOrigin } from '../core/auth';
import { ASKED_COOKIE } from '../core/demos';
import { removal } from '../core/removal';
import { removedApps } from '../core/removed-apps';
import { users } from '../core/users';
import { revokeAllGrants } from '../mcp/grants';

// Removing an account: `POST /s/account/remove/options`, `POST /s/account/remove`, and the admin's
// `GET /s/admin/users/removed` and `POST /s/admin/users/:id/release-username`. Deleting a removed app for good:
// `GET /s/removed-apps` and `DELETE /s/removed-apps/:id`.
// Mounted at /s by src/super/api.ts, after its session check and its admin check: `c.var.me` is the signed-in
// session, and only the admin reaches `/admin/*`. Paths here are written in full.
export const account = new Hono<{ Bindings: Env; Variables: { me: Extract<Actor, { type: 'session' }> } }>()
  .get('/removed-apps', async (c) => c.json({ apps: await removedApps.list(c.env, c.var.me) }))
  .delete('/removed-apps/:id', async (c) => {
    await removedApps.erase(c.env, c.var.me, c.req.param('id'));
    return c.json({ ok: true });
  })

  .post('/account/remove/options', async (c) => c.json(await removal.options(c.env, c.var.me)))

  // The body is read as `unknown` field by field: core checks each.
  .post('/account/remove', async (c) => {
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
    await removal.remove(c.env, c.var.me, {
      assert_challenge_id: body?.assert_challenge_id,
      assertion: body?.assertion,
      username: body?.username,
      origin: requestOrigin(c.req.raw),
    });
    // The account and its `agents` rows are already gone, so MCP calls are refused immediately; a KV failure is logged
    // rather than failing a removal that has already happened.
    await revokeAllGrants(c.env, c.var.me.owner).catch((error: unknown) =>
      console.error('removal: OAuth grants could not be revoked after the account was removed', error),
    );
    // The session went with the account; the browser forgets its cookie too, and what a demo asked for.
    for (const name of [SESSION_COOKIE, ASKED_COOKIE]) deleteCookie(c, name, { secure: true, path: '/' });
    return c.json({ ok: true });
  })

  // Removed accounts, newest first. `username` is '' once the admin has released it.
  .get('/admin/users/removed', async (c) => {
    const people = await users.users.list(c.env, c.var.me);
    const removed = people.filter((p) => p.removed !== null).map((p) => ({ id: p.id, username: p.username, removed: p.removed! }));
    return c.json({ users: removed.sort((x, y) => y.removed - x.removed) });
  })

  .post('/admin/users/:id/release-username', async (c) => {
    await users.users.releaseUsername(c.env, c.var.me, c.req.param('id'));
    return c.json({ ok: true });
  });

import { Hono } from 'hono';
import { deleteCookie } from 'hono/cookie';
import { jsonBody } from '../body';
import { SESSION_COOKIE, requestOrigin } from '../core/auth';
import { ASKED_COOKIE } from '../core/demos';
import { forever } from '../core/forever';
import { removal } from '../core/removal';
import { removedApps } from '../core/removed-apps';
import { users } from '../core/users';
import { revokeAllGrants } from '../mcp/grants';
import { proof, sends, type Proof, type SessionEnv } from './sends';

// Removing an account: `POST /s/account/remove/options`, `POST /s/account/remove`, and the admin's
// `POST /s/admin/users/:id/release-username`. Deleting a removed app for good:
// `GET /s/removed-apps` and `DELETE /s/removed-apps/:id`. Recovery links: `GET /s/recovery`, `POST /s/recovery/refuse`.
// Mounted at /s by src/super/api.ts, after its session check and its admin check: `c.var.me` is the signed-in
// session, and only the admin reaches `/admin/*`. Paths here are written in full.
export const account = new Hono<SessionEnv>()
  .get('/removed-apps', async (c) => c.json({ apps: await removedApps.list(c.env, c.var.me) }))
  .delete('/removed-apps/:id', sends.json<Proof>(), async (c) => {
    await forever.eraseRemovedApp(c.env, c.var.me, c.req.param('id'), proof(c, c.req.valid('json')));
    return c.json({ ok: true });
  })

  .post('/account/remove/options', async (c) => c.json(await removal.options(c.env, c.var.me)))

  // A recovery link the admin made for this account: whether one is live, and the way to refuse it.
  .get('/recovery', async (c) => c.json({ recovery: await users.recovery.pending(c.env, c.var.me) }))
  .post('/recovery/refuse', sends.json<Proof>(), async (c) => {
    await users.recovery.refuse(c.env, c.var.me, proof(c, c.req.valid('json')));
    return c.json({ ok: true });
  })

  // The body is read as `unknown` field by field: core checks each.
  .post('/account/remove', async (c) => {
    const body = await jsonBody(c);
    await removal.remove(c.env, c.var.me, {
      assert_challenge_id: body.assert_challenge_id,
      assertion: body.assertion,
      username: body.username,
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

  .post('/admin/users/:id/release-username', async (c) => {
    await users.users.releaseUsername(c.env, c.var.me, c.req.param('id'));
    return c.json({ ok: true });
  });

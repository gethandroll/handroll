import { Hono, type Context } from 'hono';
import { getCookie } from 'hono/cookie';
import type { Actor, NativeDeviceInput } from '../contract';
import { apns } from '../core/apns';
import { SESSION_COOKIE, sha256Hex } from '../core/auth';

type Session = Extract<Actor, { type: 'session' }>;
type SessionEnv = { Bindings: Env; Variables: { me: Session } };

// The iOS app's notifications: `POST /s/push/native` registers this device, `DELETE /s/push/native` removes it.
// Mounted at /s by src/super/api.ts, after its session check: `c.var.me` is the signed-in session. Paths here are written in full.
export const native = new Hono<SessionEnv>();

/** The caller as a device is registered under it: its owner, and the hash of its cookie as `sessions` holds it. */
const sessionOf = async (c: Context<SessionEnv>) => ({ owner: c.var.me.owner, hash: await sha256Hex(getCookie(c, SESSION_COOKIE) ?? '') });

native.post('/push/native', async (c) => {
  const body = await c.req.json<unknown>().catch(() => ({}));
  const { id } = await apns.register(c.env, await sessionOf(c), body as NativeDeviceInput);
  return c.json({ id }, 201);
});

native.delete('/push/native', async (c) => {
  const { token, session } = await c.req.json<{ token?: unknown; session?: unknown }>().catch(() => ({}) as { token?: unknown; session?: unknown });
  await apns.remove(c.env, await sessionOf(c), String(token), typeof session === 'string' ? session : undefined);
  return c.body(null, 204);
});

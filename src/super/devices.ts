import { Hono } from 'hono';
import type { Actor } from '../contract';
import { auth } from '../core/auth';

// An app's signed-in devices: `GET /s/apps/:id/devices`, `DELETE /s/apps/:id/devices/:device`.
// Mounted at /s by src/super/api.ts, after its session check: `c.var.me` is the signed-in session. Paths here are written in full.
export const devices = new Hono<{ Bindings: Env; Variables: { me: Extract<Actor, { type: 'session' }> } }>();

devices.get('/apps/:id/devices', async (c) => c.json({ devices: await auth.devices(c.env, c.var.me, c.req.param('id')) }));

devices.delete('/apps/:id/devices/:device', async (c) => {
  await auth.endDevice(c.env, c.var.me, c.req.param('id'), c.req.param('device'));
  return c.body(null, 204);
});

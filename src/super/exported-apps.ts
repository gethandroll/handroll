import { Hono } from 'hono';
import { exportedApps } from '../core/exported-apps';
import { proof, sends, type Proof, type SessionEnv } from './sends';

// An app as an Android app of its owner's: what /phone-app and the app's page ask. Mounted at /s by src/super/api.ts,
// after its session check. Paths here are written in full.
export const exported = new Hono<SessionEnv>()
  .get('/apps/:id/phone-app', async (c) => c.json(await exportedApps.get(c.env, c.var.me, c.req.param('id'))))
  .post('/apps/:id/phone-app', sends.json<Proof & { package: string; upload_cert: string; new_key?: boolean }>(), async (c) => {
    const body = c.req.valid('json');
    return c.json(await exportedApps.make(c.env, c.var.me, c.req.param('id'), body, proof(c, body)));
  })
  .put('/apps/:id/phone-app/certs', sends.json<Proof & { certs: string[] }>(), async (c) => {
    const body = c.req.valid('json');
    return c.json(await exportedApps.setStoreCerts(c.env, c.var.me, c.req.param('id'), body.certs, proof(c, body)));
  })
  .delete('/apps/:id/phone-app', async (c) => c.json(await exportedApps.end(c.env, c.var.me, c.req.param('id'))));

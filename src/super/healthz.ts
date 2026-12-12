import { Hono } from 'hono';
import { readDb } from '../core/health';
import { superHost } from '../host';

const TIMEOUT_MS = 3000;

type Check = { ok: boolean; ms: number };

/** Runs one read, timed. A read that throws, rejects or is silent for 3 seconds failed; its error is not kept. */
async function check(read: () => Promise<unknown>): Promise<Check> {
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const silent = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
  });
  let ok = true;
  try {
    await Promise.race([read(), silent]);
  } catch {
    ok = false;
  } finally {
    clearTimeout(timer);
  }
  return { ok, ms: Date.now() - start };
}

/**
 * A deeper health check than /healthz, which answers from the Worker alone: it reads one key that is never written from
 * each store the Worker needs. The body says which failed and never why, since an error can name a binding or a query
 * and this page is public.
 */
export const healthzRoutes = new Hono<{ Bindings: Env }>();

healthzRoutes.get('/healthz/deep', async (c) => {
  const [db, kv, files] = await Promise.all([
    check(() => readDb(c.env)),
    check(async () => c.env.OAUTH_KV.get('healthz:none')),
    check(async () => c.env.FILES.head('healthz/none')),
  ]);
  const ok = db.ok && kv.ok && files.ok;
  c.header('cache-control', 'no-store');
  return c.json({ ok, env: superHost(c.env), commit: c.env.COMMIT, checks: { db, kv, files } }, ok ? 200 : 503);
});

import { Hono } from 'hono';
import type { Actor } from '../contract';
import { accountExport } from '../core/export';
import { feedback } from '../core/feedback';
import { exportWait } from '../core/ratelimit';

// Export and feedback from people: `GET /s/export`, `POST /s/feedback`, and the admin's `GET /s/admin/feedback`.
// Mounted at /s by src/super/api.ts, after its session check: `c.var.me` is the signed-in session. Paths here are written in full.
export const data = new Hono<{ Bindings: Env; Variables: { me: Extract<Actor, { type: 'session' }> } }>();

// The file is made as it goes, so a failure after the first bytes ends the download early: the browser then shows it as failed.
// An export reads the whole account, so one may start every few minutes; a refusal is a page with a sentence, not a file.
data.get('/export', async (c) => {
  const wait = await exportWait(c.env, c.var.me.owner);
  if (wait > 0) {
    const minutes = Math.ceil(wait / 60_000);
    return c.text(`You exported your data a moment ago. You can export it again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`, 429, {
      'Retry-After': String(Math.ceil(wait / 1000)),
      'Cache-Control': 'no-store',
    });
  }
  return c.body(accountExport.stream(c.env, c.var.me), 200, {
    'Content-Type': 'application/json',
    'Content-Disposition': `attachment; filename="${accountExport.filename(c.var.me, Date.now())}"`,
    'Cache-Control': 'no-store',
  });
});

data.post('/feedback', async (c) => {
  const { text, app_id, device } = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
  await feedback.send(c.env, c.var.me, { text, app_id, device });
  return c.json({ ok: true }, 201);
});

data.get('/admin/feedback', async (c) => c.json({ feedback: await feedback.all(c.env, c.var.me) }));

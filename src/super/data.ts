import { Hono } from 'hono';
import { html } from 'hono/html';
import type { Actor } from '../contract';
import { accountExport } from '../core/export';
import { feedback } from '../core/feedback';
import { exportWait } from '../core/ratelimit';
import { respond } from './grant';

// Export and feedback from people: `GET /s/export`, `POST /s/feedback`, and the admin's `GET /s/admin/feedback`.
// Mounted at /s by src/super/api.ts, after its session check: `c.var.me` is the signed-in session. Paths here are written in full.
export const data = new Hono<{ Bindings: Env; Variables: { me: Extract<Actor, { type: 'session' }> } }>();

// The file is made as it goes, so a failure after the first bytes ends the download early: the browser then shows it as failed.
// An export reads the whole account, so one may start every few minutes; a refusal is a page of its own, not a file. It has a
// way back, since the iOS app's view has no back button.
data.get('/export', async (c) => {
  const wait = await exportWait(c.env, c.var.me.owner);
  if (wait > 0) {
    const minutes = Math.ceil(wait / 60_000);
    const page = respond(
      crypto.randomUUID(),
      'Your data · Handroll',
      html`<h1>You exported your data a moment ago</h1>
<p>You can export it again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.</p>
<p><a class="alt" href="/settings">Back to Settings</a></p>`,
      429,
    );
    page.headers.set('Retry-After', String(Math.ceil(wait / 1000)));
    return page;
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

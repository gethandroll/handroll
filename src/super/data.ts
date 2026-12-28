import { Hono } from 'hono';
import { html } from 'hono/html';
import { jsonBody } from '../body';
import { accountExport } from '../core/export';
import { feedback } from '../core/feedback';
import { forever } from '../core/forever';
import { respond } from './grant';
import { proof, sends, type Proof, type SessionEnv } from './sends';

// Export and feedback from people: `POST /s/export` and `GET /s/export`, `POST /s/feedback`, and the admin's `POST /s/admin/feedback/:id/done`.
// Mounted at /s by src/super/api.ts, after its session check: `c.var.me` is the signed-in session. Paths here are written in full.
export const data = new Hono<SessionEnv>()
  // An export reads the whole account, so it takes the passkey again, and one may start every few minutes. What it answers
  // is an address for the browser to go to, good for one download: the browser saves a file only from an address.
  .post('/export', sends.json<Proof>(), async (c) => {
    const ticket = await forever.exportTicket(c.env, c.var.me, proof(c, c.req.valid('json')));
    return c.json({ url: `/s/export?ticket=${ticket}` });
  })

  // The file is made as it goes, so a failure after the first bytes ends the download early: the browser then shows it as
  // failed. A refusal is a page of its own, not a file. It has a way back, since the iOS app's view has no back button.
  .get('/export', async (c) => {
    if (!(await forever.takeExportTicket(c.env, c.var.me, c.req.query('ticket'))))
      return respond(
        crypto.randomUUID(),
        'Your data · Handroll',
        html`<h1>This download has ended</h1>
<p>A download works once, for a few minutes. Go back and export your data again.</p>
<p><a class="alt" href="/settings/data">Back to Your data</a></p>`,
        403,
      );
    return c.body(accountExport.stream(c.env, c.var.me), 200, {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="${accountExport.filename(c.var.me, Date.now())}"`,
      'Cache-Control': 'no-store',
    });
  })

  .post('/feedback', async (c) => {
    const { text, app_id, device } = await jsonBody(c);
    await feedback.send(c.env, c.var.me, { text, app_id, device });
    return c.json({ ok: true }, 201);
  })

  .post('/admin/feedback/:id/done', sends.json<{ done: boolean }>(), async (c) => {
    await feedback.mark(c.env, c.var.me, c.req.param('id'), c.req.valid('json').done);
    return c.json({ ok: true });
  });

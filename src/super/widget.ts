import { Hono, type Context } from 'hono';
import { jsonBody } from '../body';
import type { WidgetView } from '../contract';
import { asCoreError } from '../core/errors';
import { widgets } from '../core/widgets';

// What a home screen widget asks for with its key: its lines (`GET /widget`), and its one change (`POST /widget/tap`).
// A phone keeps the widget it was installed with, so what these answer may only be added to. It acts on three refusals: 401
// `unauthenticated`, the key has ended; 404 `not_found`, the app has no widget now; 403 `plan`, whose message it shows.
// It takes any other as not having reached Handroll, and keeps the lines it has.
export const widgetRoutes = new Hono<{ Bindings: Env }>();

/** The key, or '' for none, which is refused as an ended one is. No cookie is read, so another website gains nothing by calling. */
const keyOf = (c: Context) => /^Bearer +(\S+)$/i.exec(c.req.header('authorization') ?? '')?.[1] ?? '';

const SHOWN = ['unauthenticated', 'not_found', 'plan'];

async function answer(c: Context, view: Promise<WidgetView>) {
  c.header('Cache-Control', 'no-store');
  try {
    return c.json(await view);
  } catch (error) {
    const known = asCoreError(error);
    if (!known) throw error;
    // The rest of a refusal can hold a whole record or the kind's schema, and its words a field's name: none of it is the phone's.
    const message = SHOWN.includes(known.code) ? known.message : 'That was not saved. Try again.';
    return c.json({ error: { code: known.code, message } }, known.status);
  }
}

widgetRoutes.get('/widget', (c) => answer(c, widgets.view(c.env, keyOf(c))));
widgetRoutes.post('/widget/tap', async (c) => {
  const { id } = await jsonBody(c);
  // A body that names no record is a tap on nothing: it changes nothing, and is answered as any other.
  return answer(c, typeof id === 'string' ? widgets.tap(c.env, keyOf(c), id) : widgets.view(c.env, keyOf(c)));
});

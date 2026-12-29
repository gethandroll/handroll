import { Hono, type Context } from 'hono';
import type { Actor } from '../contract';

// How a home screen widget gets its key and gives it back: a signed-in person asks for a one-time code, their phone
// exchanges it, and ends the key when the widget is taken off. Not built yet.
const notBuilt = (c: Context) => c.json({ error: { code: 'not_built', message: 'Widgets are not built yet' } }, 501);

/** Under `/s`, behind the session. */
export const widgetLinks = new Hono<{ Bindings: Env; Variables: { me: Extract<Actor, { type: 'session' }> } }>();
widgetLinks.post('/apps/:id/widget', notBuilt);

/** On Handroll's own address, with no session: the code or the key is what the caller has. */
export const widgetClaims = new Hono<{ Bindings: Env }>();
widgetClaims.post('/widget/claim', notBuilt);
widgetClaims.delete('/widget', notBuilt);

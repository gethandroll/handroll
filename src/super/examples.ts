import { Hono } from 'hono';
import { CoreError, type Actor } from '../contract';
import { addExample } from '../core/demos';
import { examples as bundled } from '../examples';

// An example added as it is: `POST /s/examples/:name/install`. Explore lists the examples from its own static file.
// Mounted at /s by src/super/api.ts, after its session check: `c.var.me` is the signed-in session. Paths here are written in full.
// One chain, so the type of the router carries the route for the super app's typed client.
export const examples = new Hono<{ Bindings: Env; Variables: { me: Extract<Actor, { type: 'session' }> } }>().post('/examples/:name/install', async (c) => {
  const name = c.req.param('name');
  const example = Object.hasOwn(bundled, name) ? bundled[name] : undefined;
  if (!example) throw new CoreError(404, 'not_found', `No example "${name}"`);
  const app = await addExample(c.env, c.var.me, example);
  return c.json({ install_url: `${app.url}/install` });
});

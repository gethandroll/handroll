import { Hono } from 'hono';
import { CoreError, LIMITS, type Actor } from '../contract';
import { apps } from '../core/apps';
import { examples as bundled } from '../examples';

// An example added as it is: `POST /s/examples/:name/install`. Explore lists the examples from its own static file.
// Mounted at /s by src/super/api.ts, after its session check: `c.var.me` is the signed-in session. Paths here are written in full.
// One chain, so the type of the router carries the route for the super app's typed client.
export const examples = new Hono<{ Bindings: Env; Variables: { me: Extract<Actor, { type: 'session' }> } }>()
  // An example is installed under its own slug, or the first free "<slug>2", "<slug>3", ... when the owner already has one.
  // An owner cannot hold more apps than the quota, so one more try than that always finds a free slug or the quota.
  .post('/examples/:name/install', async (c) => {
    const name = c.req.param('name');
    const example = Object.hasOwn(bundled, name) ? bundled[name] : undefined;
    if (!example) throw new CoreError(404, 'not_found', `No example "${name}"`);
    const files = { write: example.files };
    for (let n = 1; ; n++) {
      const slug = n === 1 ? example.app.slug : `${example.app.slug}${n}`;
      try {
        const app = await apps.install(c.env, c.var.me, { ...example.app, slug, files });
        return c.json({ install_url: `${app.url}/install` });
      } catch (error) {
        if (!(error instanceof CoreError && error.code === 'conflict' && error.detail.field === 'slug') || n > LIMITS.user_apps) throw error;
      }
    }
  });

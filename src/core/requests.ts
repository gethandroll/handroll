// What the owner asked for in the super app: a new app, or a change to one. Saved before the words are handed to
// an agent, so an agent can read the request back with list_user_requests. Every query is scoped by owner.
import { CoreError, type Actor, type RequestView } from '../contract';
import { owned } from './db';
import { addDaily } from './quota';
import { reachParam } from './reach';

export const REQUEST_MAX = 2000;

/** A request as read with its app's slug and name, as `requestView` takes it. */
export type RequestRow = {
  id: string;
  text: string;
  source: RequestView['source'];
  created: number;
  app_id: string | null;
  app_slug: string | null;
  app_name: string | null;
};

export const requestView = (r: RequestRow): RequestView => ({
  id: r.id,
  text: r.text,
  source: r.source,
  created: r.created,
  app: r.app_id ? { id: r.app_id, slug: r.app_slug!, name: r.app_name! } : null,
});

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const requests = {
  /**
   * `id` is one the asking device made, so the link it opens can name the request without waiting for this answer.
   * The same id again from the same owner answers as the first time and saves nothing more.
   */
  async add(env: Env, actor: Actor, text: string, appId: string | null, id: string = crypto.randomUUID()) {
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can ask for an app');
    const words = text.trim();
    if (!words) throw new CoreError(422, 'invalid', 'Say what you would like', { field: 'text' });
    if (words.length > REQUEST_MAX) throw new CoreError(422, 'invalid', `Keep it under ${REQUEST_MAX} characters`, { field: 'text' });
    if (!UUID.test(id)) throw new CoreError(422, 'invalid', 'id must be a UUID in lower case', { field: 'id' });
    const db = owned(env, actor.owner);
    if (appId && !(await db.prepare('SELECT 1 FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL').bind(appId, actor.owner).first()))
      throw new CoreError(404, 'not_found', 'No such app');
    const ask = db
      .prepare('INSERT INTO requests (id, owner, app_id, text, created) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING')
      .bind(id, actor.owner, appId, words, Date.now());
    if (
      !(await addDaily(env, db, actor.owner, 'asks', ask, words)) &&
      !(await db.prepare('SELECT 1 FROM requests WHERE id = ? AND owner = ?').bind(id, actor.owner).first())
    )
      throw new CoreError(409, 'conflict', 'That request id is already in use');
    return { id };
  },

  /** Newest first. `appId` narrows to the requests about one app; `null` to requests for new apps. */
  async list(env: Env, actor: Actor, q: { appId?: string | null; limit?: number } = {}) {
    if (actor.type !== 'session' && actor.type !== 'agent') throw new CoreError(403, 'forbidden', 'App tokens cannot see requests');
    const limit = Math.min(Math.max(Math.trunc(q.limit ?? 10) || 10, 1), 50);
    const filter = q.appId === undefined ? '' : q.appId === null ? ' AND r.app_id IS NULL' : ' AND r.app_id = ?';
    // To a limited agent a request about an app out of its reach is not there; one for a new app is.
    const reach = reachParam(actor);
    const within = reach === null ? '' : ' AND (r.app_id IS NULL OR r.app_id IN (SELECT value FROM json_each(?)))';
    const args: unknown[] = [actor.owner, ...(q.appId ? [q.appId] : []), ...(reach === null ? [] : [reach]), limit];
    const { results } = await owned(env, actor.owner)
      .prepare(
        `SELECT r.id, r.text, r.source, r.created, r.app_id, a.slug AS app_slug, a.name AS app_name
         FROM requests r LEFT JOIN apps a ON a.id = r.app_id WHERE r.owner = ?${filter}${within} ORDER BY r.created DESC, r.rowid DESC LIMIT ?`,
      )
      .bind(...args)
      .all<RequestRow>();
    return results.map(requestView);
  },
};

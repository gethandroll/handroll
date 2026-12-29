// The activity feed: newest first, by owner. App and preview actors see only their app,
// and an app actor only the kinds its phone scope lets it read. A script never reads the feed. An agent or a preview
// reads nothing of an app whose agent switch is off: an event holds the whole record.
import { CoreError, type EventView, type EventsCore } from '../contract';
import { owned } from './db';
import { pageOf, pageSql, rowBytes } from './pages';
import { reachParam } from './reach';
import { loadApp, reachRecords, readableKinds } from './records';

type Row = Omit<EventView, 'before' | 'after'> & { before: string | null; after: string | null };

export const events: EventsCore = {
  async list(env, actor, q) {
    if (actor.type === 'script') throw new CoreError(403, 'forbidden', 'a script cannot read events');
    let appId = q.appId;
    if (actor.type === 'app' || actor.type === 'preview') {
      if (appId && appId !== actor.appId) throw new CoreError(404, 'not_found', `no app ${appId}`);
      appId = actor.appId;
    }
    const app = appId ? await loadApp(env, actor, appId) : null;
    if (app) reachRecords(actor, app);
    const kinds = app ? readableKinds(actor, app) : null;
    const limit = Math.min(Math.max(Math.trunc(q.limit ?? 50) || 50, 1), 200);
    let sql = `SELECT id AS at, ${rowBytes('before', 'after')} FROM events WHERE owner = ?`;
    const args: unknown[] = [actor.owner];
    if (appId) {
      sql += ' AND app_id = ?';
      args.push(appId);
    }
    if (!appId && actor.type === 'agent') {
      sql += ' AND (app_id IS NULL OR app_id IN (SELECT id FROM apps WHERE owner = ? AND agent_records = 1))';
      args.push(actor.owner);
    }
    const reach = reachParam(actor);
    if (!appId && reach !== null) {
      sql += ' AND (app_id IS NULL OR app_id IN (SELECT value FROM json_each(?)))';
      args.push(reach);
    }
    if (kinds) {
      sql += ` AND kind IN (${kinds.map(() => '?').join(',') || 'NULL'})`;
      args.push(...kinds);
    }
    if (q.cursor !== undefined) {
      sql += ' AND id < ?';
      args.push(q.cursor);
    }
    const { results } = await owned(env, actor.owner)
      .prepare(pageSql('events', `${sql} ORDER BY id DESC LIMIT ?`))
      .bind(...args, limit + 1, limit)
      .all<Row & { found: number }>();
    const { rows, more } = pageOf(results);
    const page = rows.map((r) => ({ ...r, before: r.before && JSON.parse(r.before), after: r.after && JSON.parse(r.after) }));
    return { events: page, cursor: more ? page[page.length - 1].id : null };
  },
};

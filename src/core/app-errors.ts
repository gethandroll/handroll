// The errors an app's pages meet, kept for the owner's agents to read in get_app and fix. The data client reports
// them from the page (client/client.js); each app keeps its LIMITS.app_errors errors seen last. All SQL for them is here.
//
// A draft is published under the number it had, so each error says whether only previews met it. The first report from
// the installed app makes the error its own, counted from there; what a preview reports of it later is left out.
import { CoreError, LIMITS, type AppErrorView, type AppErrorsCore } from '../contract';
import { owned } from './db';

/** Errors one report may carry: the client sends one at a time, and a page sends at most a few. */
const PER_CALL = 10;
/** `<path>:<line>:<column>` on the app's own host: no origin, no query, no fragment. */
const AT = /^\/[^\s?#]{0,200}:\d{1,7}:\d{1,7}$/;

const invalid = (message: string) => new CoreError(422, 'invalid', message, { field: 'errors' });
const notFound = () => new CoreError(404, 'not_found', 'No such app');

export const appErrors: AppErrorsCore = {
  async report(env, actor, appId, errors) {
    if (actor.type !== 'app' && actor.type !== 'preview') throw new CoreError(403, 'forbidden', "Only the app's own pages report its errors");
    if (actor.appId !== appId) throw notFound();
    if (!Array.isArray(errors) || errors.length === 0 || errors.length > PER_CALL) throw invalid(`errors is a list of 1 to ${PER_CALL} errors`);
    const db = owned(env, actor.owner);
    const app = await db
      .prepare('SELECT live_version, draft_version FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL')
      .bind(appId, actor.owner)
      .first<{ live_version: number | null; draft_version: number | null }>();
    if (!app) throw notFound();
    // The version the page says it is, if the app has it; else the one this token is shown.
    const shown = actor.type === 'preview' ? (app.draft_version ?? app.live_version) : app.live_version;
    const newest = Math.max(app.live_version ?? 0, app.draft_version ?? 0);
    if (shown === null) return;
    const now = Date.now();
    const upserts = [];
    for (const e of errors as unknown[]) {
      const { message, at, version } = (e ?? {}) as Record<string, unknown>;
      if (typeof message !== 'string' || !message.trim()) throw invalid('Each error has a message');
      upserts.push(
        db
          .prepare(
            `INSERT INTO app_errors (owner, app_id, version, message, at, count, first, last, preview) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
             ON CONFLICT (app_id, version, message, at) DO UPDATE SET
               count = CASE WHEN preview > excluded.preview THEN 1 ELSE count + 1 END,
               first = CASE WHEN preview > excluded.preview THEN excluded.first ELSE first END,
               last = excluded.last, preview = excluded.preview
             WHERE preview >= excluded.preview`,
          )
          .bind(
            actor.owner,
            appId,
            Number.isInteger(version) && (version as number) >= 1 && (version as number) <= newest ? version : shown,
            message.trim().slice(0, LIMITS.app_error_chars),
            typeof at === 'string' && AT.test(at) ? at : '',
            now,
            now,
            actor.type === 'preview' ? 1 : 0,
          ),
      );
    }
    // A member's page is answered as the owner's is, and nothing is kept: an error's text is the page's to choose, and
    // so can carry what a member wrote to the agents that read these.
    if (actor.type === 'app' && actor.member) return;
    await db.batch([
      ...upserts,
      db
        .prepare('DELETE FROM app_errors WHERE app_id = ?1 AND id NOT IN (SELECT id FROM app_errors WHERE app_id = ?1 ORDER BY last DESC, id DESC LIMIT ?2)')
        .bind(appId, LIMITS.app_errors),
    ]);
  },

  async list(env, owner, appId) {
    const { results } = await owned(env, owner)
      .prepare('SELECT message, at, version, preview, count, first, last FROM app_errors WHERE app_id = ? AND owner = ? ORDER BY last DESC, id DESC LIMIT ?')
      .bind(appId, owner, LIMITS.app_errors)
      .all<Omit<AppErrorView, 'preview'> & { preview: number }>();
    return results.map((e) => ({ ...e, preview: e.preview === 1 }));
  },
};

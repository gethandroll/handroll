import { CoreError, LIMITS, type Actor, type WidgetGrant, type WidgetView, type WidgetsCore } from '../contract';
import { appGrantsOf, appOrigin } from './apps';
import { owned } from './db';
import { idle, staleOpen } from './idle';
import { lockedWords } from './plan-sql';
import { plans } from './plans';
import { records } from './records';
import { users } from './users';
import { widgetKeys } from './widget-keys';

// What a home screen widget shows, and the one change a tap on it makes. The phone holds a key and sends a record's id: which
// records, which fields and what a tap sets are read from the app's grants on every call, so a change of them holds at once.

interface Shown {
  actor: Extract<Actor, { type: 'app' }>;
  app: { name: string; slug: string; accent: string; active: number; idle: number | null };
  widget: WidgetGrant;
}

/** Removed since the key was looked up, which ends the key. A 404 would tell the phone to keep it. */
const removed = () => new CoreError(401, 'unauthenticated', 'This app has been removed');

/** The app of a widget's key, as it is now. */
async function shown(env: Env, key: string): Promise<Shown> {
  const actor = await widgetKeys.holder(env, key);
  const [app, locked] = await Promise.all([
    owned(env, actor.owner)
      .prepare('SELECT name, slug, accent, grants, COALESCE(active, created) AS active, idle FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL')
      .bind(actor.appId, actor.owner)
      .first<Shown['app'] & { grants: string }>(),
    plans.locked(env, actor.owner, actor.appId),
  ]);
  if (!app) throw removed();
  if (locked) throw new CoreError(403, 'plan', lockedWords(app.name, actor.member !== undefined));
  const { widget } = appGrantsOf(app.grants);
  if (!widget) throw new CoreError(404, 'not_found', `${app.name} has no widget now`);
  return { actor, app, widget };
}

/** A field of a record as SQLite finds it: quoted, so that no name is read as a path. */
const path = (field: string) => `$.${JSON.stringify(field)}`;

/** A field's value, which SQLite answers as JSON, in the words of a line. Cut here, since an installed widget may not cut it. */
const text = (json: string | null) => String((json === null ? null : JSON.parse(json)) ?? '').slice(0, LIMITS.widget_text_chars);

async function lines(env: Env, { actor, app, widget }: Shown): Promise<WidgetView> {
  const { kind, where, title, detail, tap } = widget;
  // Compared as JSON, so the text "true" is not the value true. A record without the field counts as false.
  const wanted = Object.entries(where).flatMap(([field, value]) => [path(field), JSON.stringify(value)]);
  const matches = " AND COALESCE(data -> ?, 'false') = ?".repeat(wanted.length / 2);
  // The + keeps SQLite off the index by owner, which it would choose, and which reads the owner's records of every app.
  const [username, { results }] = await Promise.all([
    users.usernameOf(env, actor.owner),
    owned(env, actor.owner)
      .prepare(
        `SELECT id, data -> ? AS title, data -> ? AS detail, COUNT(*) OVER () AS found FROM records
         WHERE app_id = ? AND +owner = ? AND kind = ? AND deleted IS NULL${matches} ORDER BY updated, id LIMIT ?`,
      )
      .bind(path(title), detail === null ? null : path(detail), actor.appId, actor.owner, kind, ...wanted, LIMITS.widget_lines)
      .all<{ id: string; title: string | null; detail: string | null; found: number }>(),
  ]);
  return {
    app: { name: app.name, url: appOrigin(env, app.slug, username), accent: app.accent },
    lines: results.map((r) => ({ id: r.id, title: text(r.title), detail: text(r.detail) })),
    more: (results[0]?.found ?? 0) - results.length,
    tap: tap && tap.label,
    at: Date.now(),
  };
}

export const widgets: WidgetsCore = {
  view: async (env, key) => lines(env, await shown(env, key)),

  async tap(env, key, recordId) {
    const found = await shown(env, key);
    const { actor, app, widget } = found;
    const { kind, where, tap } = widget;
    if (tap) {
      const now = Date.now();
      // First, since waking skips the changes made until then, and this one is for the app's script.
      if (staleOpen(app, now)) await idle.wake(env, actor.owner, actor.appId, now);
      await records.patch(env, actor, actor.appId, recordId, { kind, where, set: tap.set }).catch((error) => {
        // A record that is not there is no error, so this is the app.
        throw error instanceof CoreError && error.code === 'not_found' ? removed() : error;
      });
    }
    return lines(env, found);
  },
};

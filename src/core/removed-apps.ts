import { CoreError, LIMITS, type Owner, type RemovedApp, type RemovedAppsCore } from '../contract';
import { commit, guard } from './apps';
import { crossing, owned } from './db';
import { key as fileKey } from './files';
import { repos } from './git';

// Removing an app is soft: it keeps its records and their files, which go on counting against the owner's quotas,
// for `LIMITS.removed_app_days`. Then the cron deletes it for good; the owner may do it sooner, from the super app. Only
// an app already removed is ever deleted, so a live app is never one tap from gone. The owner's button and the cron
// share one delete, `eraseApp`.
//
// An app removed before removed apps were deleted by the cron counts its days from `COUNTED_FROM`, not from its
// removal, so none is deleted without the owner having had the full time to see the date on the screen.
//
// The git repo goes first, as in removing an account: a failure stops there with nothing else changed, and trying
// again completes. Then one batch deletes every row of the app, in an order the foreign keys allow, and leaves a
// `file_removals` row for each of its records' files, whose bytes the cron deletes. App files in R2 are shared by hash
// with other versions and apps: the cron deletes those no app names any more (src/core/blobs.ts).

/** Tables with an owner column that hold rows of one app, deleted by both. `records` before `kinds`, which it names. */
const OWNED_BY_APP = [
  'scratch_idempotency',
  'scratch_events',
  'scratch_records',
  'scratches',
  'record_files',
  'records',
  'kinds',
  'events',
  'idempotency',
  'approvals',
  'app_tokens',
  'grant_codes',
  'copies',
  'exported_apps',
  'try_pages',
  'invites',
  'members',
  'feedback',
  'tester_feedback',
  'push_subscriptions',
  'report_evidence',
  'requests',
  'scripts',
  'script_runs',
  'routines',
  'agent_apps',
  'egress_log',
  'app_repos',
  'app_errors',
] as const;

/** Tables keyed only by an app. `app_versions` after `app_files`, which points at it. */
const APP_KEYED = ['records_fts', 'scratch_records_fts', 'usage', 'runs_in_flight', 'app_files', 'app_versions'] as const;

/** When the cron began deleting removed apps: an app removed before it counts its days from here. */
export const COUNTED_FROM = Date.UTC(2027, 0, 5);
const DAY = 24 * 60 * 60 * 1000;
/** Removed apps the cron deletes in one tick. Each is a repo deletion and a batch, so a tick stays short. */
const SWEEP_BATCH = 5;

/** When a removed app is deleted for good, in SQL, from its `deleted` column. */
const deleteOn = (deleted: string) => `MAX(${deleted}, ${COUNTED_FROM}) + ${LIMITS.removed_app_days * DAY}`;

/** Deletes one removed app of the owner's for good: its repo, then every row of it in one batch. */
async function eraseApp(env: Env, owner: Owner, appId: string) {
  await repos.purge(env, owner, appId);

  // A crossing: a link another owner gave may have made this app, and its `copies` row is theirs.
  const across = crossing(env, 'removed.erase');
  await commit(across, [
    guard(across, 'EXISTS (SELECT 1 FROM apps WHERE id = ?1 AND owner = ?2 AND deleted IS NOT NULL)', appId, owner),
    across.prepare('UPDATE copies SET used_by_app = NULL WHERE used_by_app = ?').bind(appId),
    // `fileKey(owner, '')` is the owner's prefix of each key.
    across
      .prepare('INSERT OR REPLACE INTO file_removals (key, at) SELECT ?1 || id, ?2 FROM record_files WHERE owner = ?3 AND app_id = ?4')
      .bind(fileKey(owner, ''), Date.now(), owner, appId),
    ...OWNED_BY_APP.map((t) => across.prepare(`DELETE FROM ${t} WHERE app_id = ? AND owner = ?`).bind(appId, owner)),
    ...APP_KEYED.map((t) => across.prepare(`DELETE FROM ${t} WHERE app_id = ?`).bind(appId)),
    across.prepare('DELETE FROM apps WHERE id = ? AND owner = ?').bind(appId, owner),
  ]);
}

/** 404 for an app `owner` does not have, 409 for one that is not removed. */
export async function mustBeRemoved(env: Env, owner: Owner, appId: string) {
  const app = await owned(env, owner).prepare('SELECT deleted FROM apps WHERE id = ? AND owner = ?').bind(appId, owner).first<{ deleted: number | null }>();
  if (!app) throw new CoreError(404, 'not_found', `No app "${appId}"`);
  if (app.deleted === null) throw new CoreError(409, 'conflict', 'Only a removed app can be deleted for good. Remove it first.');
}

export const removedApps: RemovedAppsCore = {
  async list(env, session) {
    const { results } = await owned(env, session.owner)
      .prepare(
        `SELECT a.id, a.slug, a.name, a.deleted AS removed, ${deleteOn('a.deleted')} AS delete_on,
           (SELECT COUNT(*) FROM records r WHERE r.app_id = a.id) AS records,
           (SELECT COALESCE(SUM(f.size), 0) FROM record_files f WHERE f.owner = a.owner AND f.app_id = a.id) AS file_bytes
         FROM apps a WHERE a.owner = ? AND a.deleted IS NOT NULL ORDER BY a.deleted DESC`,
      )
      .bind(session.owner)
      .all<RemovedApp>();
    return results;
  },

  async erase(env, session, appId) {
    if (session.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can delete an app for good');
    await mustBeRemoved(env, session.owner, appId);
    await eraseApp(env, session.owner, appId);
  },

  async sweep(env, now) {
    const { results } = await crossing(env, 'removed.sweep')
      .prepare(`SELECT id, owner FROM apps WHERE deleted IS NOT NULL AND ${deleteOn('deleted')} <= ? ORDER BY deleted LIMIT ${SWEEP_BATCH}`)
      .bind(now)
      .all<{ id: string; owner: Owner }>();
    // One at a time, so one that fails leaves the rest to go ahead; it is still due, and the next tick tries it again.
    for (const app of results)
      await eraseApp(env, app.owner, app.id).catch((error: unknown) => console.error('removed.sweep: a removed app could not be deleted', error));
  },
};

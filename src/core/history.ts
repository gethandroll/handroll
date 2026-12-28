// The change history: what record writes add to it, and how long it is kept.
//
// Every record write stores the whole record before and after in `events`, so the history grows with every edit while
// the record quotas count only what is live. Events about apps hold what changed too, a kind's whole definition among
// it, and a request for approval holds all it asks for. Two things bound it. A per-owner counter for the UTC day, in `usage`
// under `owner:<owner id>` and the counter `history_bytes`, takes the bytes each write adds to the history, in the
// write's own batch, so racing writes cannot pass it together: D1 runs one batch at a time. And the cron prunes what
// is older than `LIMITS.history_days`, a bounded batch a tick, oldest first. Events about apps are kept; approvals
// that were decided go when their owner's agent next asks for one (src/core/apps.ts).
import { CoreError, LIMITS, type Owner } from '../contract';
import { crossing, owned, type Batchable } from './db';
import { newcomerGuard, newcomerRefused } from './newcomers';

const DAY_MS = 24 * 3_600_000;

/** The UTF-8 bytes of an event's before or after JSON, as the column stores it. */
export const jsonBytes = (json: string | null) => (json === null ? 0 : new TextEncoder().encode(json).length);

/**
 * The statement that adds `bytes` to the owner's history counter for the UTC day of `now`, for the end of a record
 * write's batch. It raises once the day's total passes `LIMITS.user_history_bytes_per_day`, which rolls the whole batch
 * back, the counter with it; `historyRefused` turns that error into the 429. It must come after every statement that
 * reads `last_insert_rowid()`, since its insert of a new day's row moves it. With `refuse` false the bytes are still
 * counted but never refused: the owner's own undo, so a flood an agent wrote can always be reversed the same day.
 * `spare` is room past the limit, for what an owner must still be able to do when an agent has used the day up.
 */
export function historyGuard(env: Env, owner: Owner, bytes: number, now: number, refuse = true, spare = 0): Batchable<'owned'> {
  const limit = LIMITS.user_history_bytes_per_day + spare;
  return owned(env, owner)
    .prepare(
      `INSERT INTO usage (app_id, day, counter, n) VALUES (?1, ?2, 'history_bytes', ?3)
       ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + excluded.n
       RETURNING CASE WHEN n <= ${limit} OR ?4 = 0 THEN 1 ELSE json_extract('{}', 'history:' || n) END AS within`,
    )
    .bind(`owner:${owner}`, new Date(now).toISOString().slice(0, 10), bytes, refuse ? 1 : 0);
}

/** What a row that lists one file of a version takes in the database, its indexes too: about 400 bytes. */
export const FILE_ROW = 400;

/**
 * Counts the file list a new version starts with towards the day's history, after the statements that write it. Every
 * version keeps its own list, so an app of many files that is published over and over adds rows and no new file bytes.
 */
export function versionGuard(env: Env, owner: Owner, appId: string, version: number, now: number): Batchable<'owned'>[] {
  return [
    owned(env, owner)
      .prepare(
        `INSERT INTO usage (app_id, day, counter, n)
       SELECT ?1, ?2, 'history_bytes', COUNT(*) * ${FILE_ROW} FROM app_files WHERE app_id = ?3 AND version = ?4
       ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + excluded.n
       RETURNING CASE WHEN n <= ${LIMITS.user_history_bytes_per_day} THEN 1 ELSE json_extract('{}', 'history:' || n) END AS within`,
      )
      .bind(`owner:${owner}`, new Date(now).toISOString().slice(0, 10), appId, version),
    newcomerGuard(env, owner, { sql: `(SELECT COUNT(*) * ${FILE_ROW} FROM app_files WHERE app_id = ?5 AND version = ?6)`, binds: [appId, version] }, now),
  ];
}

/** The 429 a failed batch stands for, when `historyGuard` is what failed it, which waits until midnight UTC, or `newcomerGuard`; else null. */
export function historyRefused(error: unknown, now = Date.now()): CoreError | null {
  if (!/history:\d+/.test(String(error))) return newcomerRefused(error, now);
  return untilMidnight(
    `This account has written ${LIMITS.user_history_bytes_per_day / 1_000_000} MB of changes to its apps and records today, the most one account may write in a day. Nothing was written.`,
    now,
  );
}

/** The 429 of a limit for one UTC day: `what` says which and what became of the write, and this says when to come back. */
export function untilMidnight(what: string, now: number): CoreError {
  const seconds = Math.max(1, Math.ceil((DAY_MS - (now % DAY_MS)) / 1000));
  const hours = Math.ceil(seconds / 3600);
  return new CoreError(429, 'rate_limited', `${what} It starts again at midnight UTC, in ${hours} ${hours === 1 ? 'hour' : 'hours'}.`, {
    retry_after: seconds,
  });
}

/** Rows each table loses in one tick at most, so a tick stays cheap on the shared database; the next tick takes the rest. */
const PRUNE_BATCH = 500;

/**
 * The record events the cron may prune once they are old enough. A delete that was not undone is kept: the trash
 * restores a record by undoing it. Events about apps and scripts are few (`historyGuard` bounds a day's) and some are read for good (the
 * latest `script.pause` says why a script stopped), so only record events and `script.run` lines, whose runs go too,
 * are pruned here; `IMPORTS` has a read of its own. migrations/0001_init.sql indexes exactly these rows by `created`; the query must repeat the terms.
 */
const PRUNABLE = "(action LIKE 'record.%' OR action = 'script.run') AND (action != 'record.delete' OR undone_by IS NOT NULL)";

const EVENTS = `SELECT id FROM events WHERE created < ?1 AND ${PRUNABLE} ORDER BY created LIMIT ${PRUNE_BATCH}`;
/** Runs past the retention, but never one of an app's newest `LIMITS.last_runs`, which its Inside screen lists. */
const RUNS = `SELECT r.id FROM script_runs r WHERE r.started < ?1
  AND r.started < (SELECT n.started FROM script_runs n WHERE n.app_id = r.app_id ORDER BY n.started DESC LIMIT 1 OFFSET ${LIMITS.last_runs - 1})
  ORDER BY r.started LIMIT ${PRUNE_BATCH}`;
const EGRESS = `SELECT id FROM egress_log WHERE created < ?1 ORDER BY created LIMIT ${PRUNE_BATCH}`;
/** Addresses agents had pictures saved from. Nothing undoes or is undone by one. migrations/0020_picture_imports.sql indexes them. */
const IMPORTS = `SELECT id FROM events WHERE created < ?1 AND action = 'file.import' ORDER BY created LIMIT ${PRUNE_BATCH}`;
const IDEMPOTENCY = `SELECT rowid FROM idempotency WHERE created < ?1 ORDER BY created LIMIT ${PRUNE_BATCH}`;

export const history = {
  PRUNE_BATCH,
  /** The reads that pick what a tick prunes: each must find its rows through an index, never by reading the whole table. */
  PRUNE_READS: [EVENTS, IMPORTS, RUNS, EGRESS, IDEMPOTENCY],

  /**
   * Deletes what is older than `LIMITS.history_days` at `now`: record events, the addresses of imported pictures, script runs, the egress log and
   * idempotency keys, up to `PRUNE_BATCH` of each. Reads across owners, from the five-minute cron.
   *
   * An undo and the event it reversed point at each other (`undoes`, `undone_by`), with foreign keys. The events are
   * picked first, and the one batch then clears the links that kept events hold to them before deleting them: an undo
   * newer than the retention loses its link to the event it reversed, which is gone. An event linked to one that stays
   * can still be undone only if its record has not changed since, as for any undo.
   */
  async prune(env: Env, now: number) {
    const db = crossing(env, 'history.prune');
    const before = now - LIMITS.history_days * DAY_MS;
    const { results } = await db.prepare(EVENTS).bind(before).all<{ id: number }>();
    const ids = JSON.stringify(results.map((r) => r.id));
    const doomed = 'SELECT value FROM json_each(?1)';
    await db.batch([
      ...(results.length
        ? [
            db.prepare(`UPDATE events SET undoes = NULL WHERE id IN (SELECT undone_by FROM events WHERE id IN (${doomed}))`).bind(ids),
            db.prepare(`UPDATE events SET undone_by = NULL WHERE id IN (SELECT undoes FROM events WHERE id IN (${doomed}))`).bind(ids),
            db.prepare(`DELETE FROM events WHERE id IN (${doomed})`).bind(ids),
          ]
        : []),
      db.prepare(`DELETE FROM events WHERE id IN (${IMPORTS})`).bind(before),
      db.prepare(`DELETE FROM script_runs WHERE id IN (${RUNS})`).bind(before),
      db.prepare(`DELETE FROM egress_log WHERE id IN (${EGRESS})`).bind(before),
      db.prepare(`DELETE FROM idempotency WHERE rowid IN (${IDEMPOTENCY})`).bind(before),
    ]);
  },
};

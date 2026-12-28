// An app's scratch: its own set of records for its draft's preview, so a preview never reads or writes the records the
// owner keeps. The record store over it is `scratchRecords` in src/core/records.ts, which imports this file.
//
// A scratch is one `scratches` row and the app's rows in the four `scratch_*` tables. Whoever starts or first uses it
// does so in one batch, so a scratch is never half made.
import { CoreError, LIMITS, NEW_ACCOUNT, type Actor, type Owner, type ScratchCore, type ScratchState } from '../contract';
import { crossing, owned, type Batchable } from './db';
import { asCoreError } from './errors';
import { agentPaused, reads } from './reads';
import { appNotFound, reaches } from './reach';
import { searchTextSql } from './search-text';

const DAY_MS = 24 * 3_600_000;

interface Row {
  source: 'copy' | 'empty';
  records: number;
  of: number;
  created: number;
}
const READ = 'SELECT source, records, of, created FROM scratches WHERE app_id = ? AND owner = ?';
const stateOf = (row: Row): ScratchState => ({ from: row.source, records: row.records, of: row.of, started: row.created });

/** The scratch's age as `dry_run_script` and `run_preview` tell it, for an agent to hold against the app's records: they may have changed since. */
export const scratchAge = ({ from, started }: ScratchState) =>
  from === 'copy'
    ? `The scratch is a copy of the app's records made at ${new Date(started).toISOString()}: records: 'copy' makes a new one.`
    : `The scratch was started empty at ${new Date(started).toISOString()}.`;

const noApp = (appId: string) => new CoreError(404, 'not_found', `no app ${appId}`);

/** The tables a scratch's rows are in, besides `scratches`; each is keyed by the app's id in `app_id`. */
const ROWS = ['scratch_records', 'scratch_records_fts', 'scratch_events', 'scratch_idempotency'] as const;

/** The app's slug, if this owner has it outside the trash: another owner's reads as missing. */
async function slugOf(env: Env, owner: Owner, appId: string) {
  const slug = await owned(env, owner).prepare('SELECT slug FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL').bind(appId, owner).first<string>('slug');
  if (!slug) throw noApp(appId);
  return slug;
}

/**
 * The statements that make the app's scratch, the last of which reads its row. A first use inserts the row, so a
 * second first use at once fails on the key and rolls back; a start replaces the row and clears what the scratch held.
 * `copy` takes the app's records outside the trash, newest first, up to `LIMITS.scratch_records` and
 * `LIMITS.scratch_bytes` of their data, all inside the database: no record passes through the Worker. Their search text
 * is made again from the copies, since `records_fts` holds everyone's and could only be read whole, in the order they were last written: equal matches come in that order. The running sum of each record's data bytes makes the cut a prefix of the newest. While the app's agent switch
 * is off a scratch starts empty whatever was asked, since a scratch is what the owner's agents and previews read: the
 * switch is read inside the batch, and the copy follows the source the batch stored. A new account's scratches (src/core/newcomers.ts) share the
 * room of a small one: a copy is made again at each start, so what they hold is bounded and what is copied is not counted.
 */
function makeStmts(env: Env, owner: Owner, appId: string, from: 'copy' | 'empty', now: number, replace: boolean): Batchable<'owned'>[] {
  const db = owned(env, owner);
  const stmts: Batchable<'owned'>[] = [];
  if (replace) stmts.push(...dropStmts(env, owner, appId).slice(0, ROWS.length));
  stmts.push(
    db
      .prepare(
        `${replace ? 'INSERT OR REPLACE' : 'INSERT'} INTO scratches (app_id, owner, source, records, of, created, touched, written)
         VALUES (?1, ?2, CASE WHEN ?3 = 'copy' AND (SELECT agent_records FROM apps WHERE id = ?1 AND owner = ?2) = 1 THEN 'copy' ELSE 'empty' END,
                 0, (SELECT count(*) FROM records WHERE app_id = ?1 AND owner = ?2 AND deleted IS NULL), ?4, ?4, 0)`,
      )
      .bind(appId, owner, from, now),
  );
  if (from === 'copy')
    stmts.push(
      db
        .prepare(
          `INSERT INTO scratch_records (id, owner, app_id, kind, data, version, created, updated, created_by, updated_by)
           SELECT id, owner, app_id, kind, data, version, created, updated, created_by, updated_by FROM (
             SELECT *, ROW_NUMBER() OVER (ORDER BY updated DESC, id DESC) AS n, SUM(length(CAST(data AS BLOB))) OVER (ORDER BY updated DESC, id DESC) AS bytes
             FROM records WHERE app_id = ?1 AND owner = ?2 AND deleted IS NULL
           ) WHERE n <= ?3 AND bytes <= ?4 AND EXISTS (SELECT 1 FROM scratches WHERE app_id = ?1 AND source = 'copy')
             AND (NOT EXISTS (SELECT 1 FROM usage WHERE app_id = ?5 AND day = 'new' AND counter > ?6) OR (
               n <= ${NEW_ACCOUNT.scratch_records} - (SELECT count(*) FROM scratch_records WHERE owner = ?2)
               AND bytes <= ${NEW_ACCOUNT.scratch_bytes} - (SELECT COALESCE(SUM(length(CAST(data AS BLOB))), 0) FROM scratch_records WHERE owner = ?2)))`,
        )
        .bind(appId, owner, LIMITS.scratch_records, LIMITS.scratch_bytes, `owner:${owner}`, String(now)),
      db
        .prepare(
          `INSERT INTO scratch_records_fts (record_id, app_id, kind, text)
           SELECT r.id, r.app_id, r.kind, ${searchTextSql('r.data', 'k.search_fields')}
           FROM scratch_records r JOIN kinds k ON k.app_id = r.app_id AND k.name = r.kind JOIN records l ON l.id = r.id
           WHERE r.app_id = ?1 ORDER BY r.updated, l.rowid`,
        )
        .bind(appId),
      db.prepare('UPDATE scratches SET records = (SELECT count(*) FROM scratch_records WHERE app_id = ?1) WHERE app_id = ?1').bind(appId),
    );
  stmts.push(db.prepare(READ).bind(appId, owner));
  return stmts;
}

/**
 * Makes the app's scratch. A copy counts as read by the agent it is made for, or whose preview page is the first to use
 * it, since that agent's preview shows it whole: past a limit (src/core/reads.ts) the call is refused.
 */
async function make(env: Env, actor: Actor, appId: string, from: 'copy' | 'empty', replace: boolean): Promise<ScratchState> {
  const slug = await slugOf(env, actor.owner, appId);
  const results = await owned(env, actor.owner).batch<Row>(makeStmts(env, actor.owner, appId, from, Date.now(), replace));
  const state = stateOf(results[results.length - 1]!.results[0]!);
  if (state.from === 'copy' && (actor.type === 'agent' || actor.type === 'preview')) {
    const { paused } = await reads.count(env, actor, state.records, slug);
    if (paused) throw agentPaused(env, paused);
  }
  return state;
}

function dropStmts(env: Env, owner: Owner, appId: string): Batchable<'owned'>[] {
  const db = owned(env, owner);
  return [...ROWS, 'scratches'].map((table) =>
    // The fts table has no owner column; an app id is one owner's.
    table === 'scratch_records_fts'
      ? db.prepare(`DELETE FROM ${table} WHERE app_id = ?`).bind(appId)
      : db.prepare(`DELETE FROM ${table} WHERE app_id = ? AND owner = ?`).bind(appId, owner),
  );
}

/**
 * The two statements that go last in a write's batch on the scratch: they add `bytes` to what the scratch has taken
 * and mark it touched, and raise once that would pass `LIMITS.scratch_written_bytes`, which rolls the whole batch
 * back. `scratchRefused` turns the error into the 413.
 */
export function scratchGuard(env: Env, owner: Owner, appId: string, bytes: number, now: number): Batchable<'owned'>[] {
  const db = owned(env, owner);
  return [
    db
      .prepare('UPDATE scratches SET written = written + ?1, touched = ?2 WHERE app_id = ?3 AND owner = ?4 AND written + ?1 <= ?5')
      .bind(bytes, now, appId, owner, LIMITS.scratch_written_bytes),
    db.prepare("SELECT CASE changes() WHEN 1 THEN 1 ELSE json_extract('{}', 'scratch:' || changes()) END"),
  ];
}

/** The 413 a failed batch stands for, when `scratchGuard` is what failed it; else null. */
export function scratchRefused(error: unknown): CoreError | null {
  if (!/scratch:\d+/.test(String(error))) return null;
  return new CoreError(
    413,
    'scratch_full',
    `This scratch has taken ${LIMITS.scratch_written_bytes / 1_000_000} MB of writes, the most it keeps. Nothing was written. Start it again with preview_app and records: 'copy' or 'empty'.`,
  );
}

export const scratch: ScratchCore = {
  async start(env, actor, appId, from) {
    if (actor.type !== 'session' && actor.type !== 'agent') throw new CoreError(403, 'forbidden', 'only the owner or a connected agent can start a scratch');
    if (!reaches(actor, appId)) throw appNotFound(actor, 'No such app');
    try {
      return await make(env, actor, appId, from, true);
    } catch (error) {
      throw asCoreError(error) ?? error;
    }
  },

  async state(env, actor: Actor, appId) {
    if ('appId' in actor && actor.appId !== appId) throw noApp(appId);
    if (!reaches(actor, appId)) throw appNotFound(actor, 'No such app');
    const read = () => owned(env, actor.owner).prepare(READ).bind(appId, actor.owner).first<Row>();
    const found = await read();
    if (found) return stateOf(found);
    try {
      return await make(env, actor, appId, 'copy', false);
    } catch (error) {
      if (error instanceof CoreError) throw error;
      // Another first use won: its scratch is whole, and this one's batch rolled back.
      const winner = await read();
      if (winner) return stateOf(winner);
      throw asCoreError(error) ?? error;
    }
  },

  dropStmts,

  async sweep(env, now) {
    const before = now - LIMITS.scratch_days * DAY_MS;
    const db = crossing(env, 'scratch.sweep');
    const gone = 'SELECT app_id FROM scratches WHERE touched < ?1';
    // Most ticks find none, and the delete from the search table reads all of it whether or not there is one.
    if (!(await db.prepare(`${gone} LIMIT 1`).bind(before).first())) return 0;
    const results = await db.batch([
      ...ROWS.map((table) => db.prepare(`DELETE FROM ${table} WHERE app_id IN (${gone})`).bind(before)),
      db.prepare('DELETE FROM scratches WHERE touched < ?1').bind(before),
    ]);
    return results[results.length - 1]!.meta.changes;
  },
};

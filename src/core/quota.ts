import { CoreError, LIMITS, type QuotaCore } from '../contract';
import { quotaGuard, quotaRefused } from './apps';
import { owned } from './db';

// Per-owner quotas. Each guard is a statement for the caller's batch that counts after the writes before it, so two
// writes racing at a limit cannot both pass it: D1 runs one batch at a time. A removed app's place and its app files,
// and a record in the trash, hold no place, so removing one is how an owner makes room. A record's files are the
// exception: they stay until the record is purged, so undo always finds them. A removed app keeps its records and
// their files, and they count until the app is deleted for good (src/core/removed-apps.ts) or the account is removed.
//
// The owner's live records and their bytes are not counted over the records: `record_totals` holds them, kept by
// triggers on `records` in the transaction of each write (migrations/0014_record_totals.sql), so a guard reads one row.
// The writes of a batch come before its guard, so the guard sees the totals they moved.

/** Distinct blobs across the files of every version of the owner's apps: a file shared by versions or apps is counted once. */
const FILE_BYTES = `SELECT COALESCE(SUM(size), 0) FROM (
  SELECT MAX(f.size) AS size FROM app_files f JOIN apps a ON a.id = f.app_id WHERE a.owner = ?1 AND a.deleted IS NULL GROUP BY f.blob)`;

/** `FILE_BYTES` as it would be with the files of one version (?2, ?3; those at the paths in ?4, or all) taken out and the blobs in ?5 put in. */
const FILE_BYTES_AFTER = `SELECT COALESCE(SUM(size), 0) FROM (SELECT MAX(size) AS size FROM (
  SELECT f.blob, f.size FROM app_files f JOIN apps a ON a.id = f.app_id WHERE a.owner = ?1 AND a.deleted IS NULL
    AND NOT (f.app_id = ?2 AND f.version IS ?3 AND (?4 IS NULL OR f.path IN (SELECT value FROM json_each(?4))))
  UNION ALL SELECT value ->> 'blob', value ->> 'size' FROM json_each(?5)) GROUP BY blob)`;

const DAY_MS = 24 * 3_600_000;

/**
 * The blobs in ?3 that are new to the owner (?1) on the UTC day ?2: no file of theirs names one, in any app, removed
 * ones too, and none was counted for them today already (a `stored:<blob>` row in `usage`), so re-saving a file and
 * retrying a write that failed after its bytes were stored cost nothing. Bytes only another owner's app holds are new,
 * so the count says nothing of what others store.
 */
const NEW_TODAY = `SELECT s.blob, s.size FROM (SELECT value ->> 'blob' AS blob, MAX(value ->> 'size') AS size FROM json_each(?3) GROUP BY value ->> 'blob') s
  WHERE NOT EXISTS (SELECT 1 FROM app_files f JOIN apps a ON a.id = f.app_id WHERE a.owner = ?1 AND f.blob = s.blob)
    AND NOT EXISTS (SELECT 1 FROM usage u WHERE u.app_id = 'owner:' || ?1 AND u.day = ?2 AND u.counter = 'stored:' || s.blob)`;

/** Adds the new blobs' bytes to the owner's count for the day. It raises past the day's limit, which undoes the batch. */
const STORED_TODAY = `INSERT INTO usage (app_id, day, counter, n)
  SELECT 'owner:' || ?1, ?2, 'stored_bytes', COALESCE(SUM(size), 0) FROM (${NEW_TODAY}) WHERE true
  ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + excluded.n
  RETURNING CASE WHEN n <= ${LIMITS.user_stored_bytes_per_day} THEN 1 ELSE json_extract('{}', 'stored:' || n) END AS within`;

/** Notes each new blob as counted today, after the count. */
const COUNTED_TODAY = `INSERT OR IGNORE INTO usage (app_id, day, counter, n) SELECT 'owner:' || ?1, ?2, 'stored:' || blob, size FROM (${NEW_TODAY})`;

/** What earlier days noted per blob is no longer needed. */
const COUNTED_BEFORE = `DELETE FROM usage WHERE app_id = 'owner:' || ?1 AND day < ?2 AND counter LIKE 'stored:%'`;

/** The 429 for the daily limit on new app files, when that is what failed; else null. It waits until midnight UTC. */
function storedRefused(error: unknown, now = Date.now()): CoreError | null {
  if (!/stored:\d+/.test(String(error))) return null;
  const seconds = Math.max(1, Math.ceil((DAY_MS - (now % DAY_MS)) / 1000));
  const hours = Math.ceil(seconds / 3600);
  return new CoreError(
    429,
    'rate_limited',
    `This account has added ${LIMITS.user_stored_bytes_per_day / 1_000_000_000} GB of new app files today, the most one account may add in a day, and these files would go past it. Nothing was saved. It starts again at midnight UTC, in ${hours} ${hours === 1 ? 'hour' : 'hours'}.`,
    { retry_after: seconds },
  );
}

export const quota: QuotaCore = {
  appGuard: async (env, owner) => [
    quotaGuard(owned(env, owner), 'apps', LIMITS.user_apps, 'SELECT COUNT(*) FROM apps WHERE owner = ?1 AND deleted IS NULL', owner),
  ],

  bytesGuard: async (env, owner) => [quotaGuard(owned(env, owner), 'file_bytes', LIMITS.user_file_bytes, FILE_BYTES, owner)],

  // Bytes are stored before the batch that names them, so a write the batch would refuse is refused here first, or
  // every refused upload would leave its bytes in R2 until the sweep. The quota and the day's count of new bytes are
  // one transaction: a write refused by either counts nothing. `stores` is what this call is about to store, when
  // `adding` also holds files stored by earlier calls of the same write (a git sync reads one file at a time).
  async bytesBeforeStore(env, owner, replacing, adding, stores = adding) {
    const paths = replacing.paths && JSON.stringify(replacing.paths);
    const db = owned(env, owner);
    const now = Date.now();
    const day = new Date(now).toISOString().slice(0, 10);
    await db
      .batch([
        quotaGuard(db, 'file_bytes', LIMITS.user_file_bytes, FILE_BYTES_AFTER, owner, replacing.appId, replacing.version, paths, JSON.stringify(adding)),
        db.prepare(STORED_TODAY).bind(owner, day, JSON.stringify(stores)),
        db.prepare(COUNTED_TODAY).bind(owner, day, JSON.stringify(stores)),
        db.prepare(COUNTED_BEFORE).bind(owner, day),
      ])
      .catch((error: unknown) => {
        throw quotaRefused(error) ?? storedRefused(error, now) ?? error;
      });
  },

  // `n` is the records the batch adds; with none, only the bytes are guarded, so an edit at the record limit goes through.
  // `bytes` is octet_length: the bytes of the JSON as stored, not its characters.
  recordsGuard: async (env, owner, n) => [
    ...(n > 0
      ? [quotaGuard(owned(env, owner), 'records', LIMITS.user_records, 'SELECT COALESCE((SELECT records FROM record_totals WHERE owner = ?1), 0)', owner)]
      : []),
    quotaGuard(owned(env, owner), 'record_bytes', LIMITS.user_record_bytes, 'SELECT COALESCE((SELECT bytes FROM record_totals WHERE owner = ?1), 0)', owner),
  ],

  attachmentsGuard: async (env, owner) => [
    quotaGuard(owned(env, owner), 'attachment_bytes', LIMITS.user_attachment_bytes, 'SELECT COALESCE(SUM(size), 0) FROM record_files WHERE owner = ?1', owner),
  ],

  agentGuard: async (env, owner) => [
    quotaGuard(owned(env, owner), 'agents', LIMITS.user_agents, 'SELECT COUNT(*) FROM agents WHERE owner = ?1 AND revoked IS NULL', owner),
  ],
};

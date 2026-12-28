import { CoreError, LIMITS, type Batchable, type Handle, type Owner, type QuotaCore, type Store } from '../contract';
import { quotaGuard, quotaRefused } from './apps';
import { owned } from './db';
import { jsonBytes, untilMidnight } from './history';
import { newcomerGuard, newcomerRefused } from './newcomers';
import { plans } from './plans';
import { isAdmin } from './users';

// Per-owner quotas. Each guard is a statement for the caller's batch that counts after the writes before it, so two
// writes racing at a limit cannot both pass it: D1 runs one batch at a time. A removed app's place and its app files,
// and a record in the trash, hold no place, so removing one is how an owner makes room. A record's files are the
// exception: they stay until the record is purged, so undo always finds them. A removed app keeps its records and
// their files, and they count until the app is deleted for good (src/core/removed-apps.ts) or the account is removed.
//
// The owner's live records and their bytes are not counted over the records: `record_totals` holds them, kept by
// triggers on `records` in the transaction of each write (migrations/0001_init.sql), so a guard reads one row.
// The writes of a batch come before its guard, so the guard sees the totals they moved.

/** Distinct blobs across the files of every version of the owner's apps: a file shared by versions or apps is counted once. */
const FILE_BYTES = `SELECT COALESCE(SUM(size), 0) FROM (
  SELECT MAX(f.size) AS size FROM app_files f JOIN apps a ON a.id = f.app_id WHERE a.owner = ?1 AND a.deleted IS NULL GROUP BY f.blob)`;

/** `FILE_BYTES` as it would be with the files of one version (?2, ?3; those at the paths in ?4, or all) taken out and the blobs in ?5 put in. */
const FILE_BYTES_AFTER = `SELECT COALESCE(SUM(size), 0) FROM (SELECT MAX(size) AS size FROM (
  SELECT f.blob, f.size FROM app_files f JOIN apps a ON a.id = f.app_id WHERE a.owner = ?1 AND a.deleted IS NULL
    AND NOT (f.app_id = ?2 AND f.version IS ?3 AND (?4 IS NULL OR f.path IN (SELECT value FROM json_each(?4))))
  UNION ALL SELECT value ->> 'blob', value ->> 'size' FROM json_each(?5)) GROUP BY blob)`;

/** `FILE_BYTES_AFTER`, or 0 for a write that leaves no more bytes than there are: an owner already over the limit may still make things smaller. */
const FILE_BYTES_ADDED = `SELECT CASE WHEN after <= before THEN 0 ELSE after END FROM (SELECT (${FILE_BYTES_AFTER}) AS after, (${FILE_BYTES}) AS before)`;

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
  return untilMidnight(
    `This account has added ${LIMITS.user_stored_bytes_per_day / 1_000_000_000} GB of new app files today, the most one account may add in a day, and these files would go past it. Nothing was saved.`,
    now,
  );
}

/** Rows a person or their agents add by hand, each with its limit for a UTC day and the refusal past it. */
const DAILY = {
  feedback: [LIMITS.user_feedback_per_day, (n: number) => `You have sent ${n} notes today, the most one account may send in a day. This one was not sent.`],
  agent_feedback: [
    LIMITS.user_feedback_per_day,
    (n: number) => `This account's agents have sent ${n} notes today, the most they may send in a day. This one was not sent. Go on without it.`,
  ],
  asks: [LIMITS.user_asks_per_day, (n: number) => `You have asked for ${n} things today, the most one account may ask for in a day. This one was not saved.`],
  copy_links: [LIMITS.user_links_per_day, (n: number) => `You have made ${n} copy links today, the most one account may make in a day. No link was made.`],
  share_links: [
    LIMITS.user_links_per_day,
    (n: number) => `You have made ${n} links to share apps today, the most one account may make in a day. No link was made.`,
  ],
} as const;

/**
 * Runs `insert`, which adds one row or none, and counts the row against the owner's limit for the UTC day in the same
 * transaction. Past the limit both are undone and the call is refused with 429. Answers whether a row was added. `text`
 * is what the row holds of theirs, for what a new account may add (src/core/newcomers.ts).
 */
export async function addDaily<S extends Store>(
  env: Env,
  handle: Handle<S>,
  owner: Owner,
  counter: keyof typeof DAILY,
  insert: Batchable<S>,
  text = '',
): Promise<boolean> {
  const now = Date.now();
  const [limit, refusal] = DAILY[counter];
  const counted = handle
    .prepare(
      `INSERT INTO usage (app_id, day, counter, n) SELECT ?1, ?2, ?3, 1 WHERE changes() = 1
       ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + 1
       RETURNING CASE WHEN n <= ?4 THEN 1 ELSE json_extract('{}', 'daily:' || n) END AS within`,
    )
    .bind(`owner:${owner}`, new Date(now).toISOString().slice(0, 10), counter, limit);
  const newcomer = newcomerGuard(env, owner, 400 + jsonBytes(text), now);
  const [added] = await handle.batch([insert, ...([counted, newcomer] as unknown as Batchable<S>[])]).catch((error: unknown) => {
    throw newcomerRefused(error, now) ?? (/daily:\d+/.test(String(error)) ? untilMidnight(refusal(limit), now) : error);
  });
  return added!.meta.changes > 0;
}

export const quota: QuotaCore = {
  // With billing on the limits are the owner's plan's, and the guards' names say so, so the refusal speaks of the plan.
  // An admin may have any number of apps, on every plan and with billing off.
  appGuard: async (env, owner) => {
    if (await isAdmin(env, owner)) return [];
    const { plan, apps } = await plans.limits(env, owner);
    return [quotaGuard(owned(env, owner), plan === null ? 'apps' : 'plan_apps', apps, 'SELECT COUNT(*) FROM apps WHERE owner = ?1 AND deleted IS NULL', owner)];
  },

  bytesGuard: async (env, owner) => {
    const { plan, file_bytes } = await plans.limits(env, owner);
    const db = owned(env, owner);
    if (plan === null) return [quotaGuard(db, 'file_bytes', file_bytes, FILE_BYTES, owner)];
    // A plan that ended can leave an owner over the limit: then only a write that adds bytes to what they have now is refused.
    const before = await db.prepare(`SELECT (${FILE_BYTES}) AS n`).bind(owner).first<number>('n');
    return [quotaGuard(db, 'plan_file_bytes', file_bytes, `SELECT CASE WHEN n <= ?2 THEN 0 ELSE n END FROM (SELECT (${FILE_BYTES}) AS n)`, owner, before)];
  },

  // Bytes are stored before the batch that names them, so a write the batch would refuse is refused here first, or
  // every refused upload would leave its bytes in R2 until the sweep. The quota and the day's count of new bytes are
  // one transaction: a write refused by either counts nothing. `stores` is what this call is about to store, when
  // `adding` also holds files stored by earlier calls of the same write (a git sync reads one file at a time).
  async bytesBeforeStore(env, owner, replacing, adding, stores = adding) {
    const paths = replacing.paths && JSON.stringify(replacing.paths);
    const db = owned(env, owner);
    const now = Date.now();
    const day = new Date(now).toISOString().slice(0, 10);
    const { plan, file_bytes } = await plans.limits(env, owner);
    await db
      .batch([
        quotaGuard(
          db,
          plan === null ? 'file_bytes' : 'plan_file_bytes',
          file_bytes,
          plan === null ? FILE_BYTES_AFTER : FILE_BYTES_ADDED,
          owner,
          replacing.appId,
          replacing.version,
          paths,
          JSON.stringify(adding),
        ),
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

  approvalsGuard: (env, owner) => [
    quotaGuard(owned(env, owner), 'approvals', LIMITS.user_pending_approvals, "SELECT COUNT(*) FROM approvals WHERE owner = ?1 AND status = 'pending'", owner),
    quotaGuard(
      owned(env, owner),
      'approval_bytes',
      LIMITS.user_pending_approval_bytes,
      "SELECT COALESCE(SUM(octet_length(payload)), 0) FROM approvals WHERE owner = ?1 AND status = 'pending'",
      owner,
    ),
  ],

  attachmentsGuard: async (env, owner) => [
    quotaGuard(owned(env, owner), 'attachment_bytes', LIMITS.user_attachment_bytes, 'SELECT COALESCE(SUM(size), 0) FROM record_files WHERE owner = ?1', owner),
  ],

  agentGuard: async (env, owner) => [
    quotaGuard(owned(env, owner), 'agents', LIMITS.user_agents, 'SELECT COUNT(*) FROM agents WHERE owner = ?1 AND revoked IS NULL', owner),
  ],
};

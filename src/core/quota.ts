import { LIMITS, type QuotaCore } from '../contract';
import { quotaGuard } from './apps';
import { owned } from './db';

// Per-owner quotas. Each guard is a statement for the caller's batch that counts after the writes before it, so two
// writes racing at a limit cannot both pass it: D1 runs one batch at a time. An app in the trash, its files and a
// record in the trash hold no place, so removing one is how an owner makes room. A record's files are the exception:
// they stay until the record is purged, so undo always finds them, and a removed app keeps its records and so its
// files. They count until the record is purged or the account is removed.

/** Distinct blobs across the files of every version of the owner's apps: a file shared by versions or apps is counted once. */
const FILE_BYTES = `SELECT COALESCE(SUM(size), 0) FROM (
  SELECT MAX(f.size) AS size FROM app_files f JOIN apps a ON a.id = f.app_id WHERE a.owner = ?1 AND a.deleted IS NULL GROUP BY f.blob)`;

export const quota: QuotaCore = {
  appGuard: async (env, owner) => [
    quotaGuard(owned(env, owner), 'apps', LIMITS.user_apps, 'SELECT COUNT(*) FROM apps WHERE owner = ?1 AND deleted IS NULL', owner),
  ],

  bytesGuard: async (env, owner) => [quotaGuard(owned(env, owner), 'file_bytes', LIMITS.user_file_bytes, FILE_BYTES, owner)],

  // `n` is the records the batch adds; with none, only the bytes are guarded, so an edit at the record limit goes through.
  recordsGuard: async (env, owner, n) => [
    ...(n > 0
      ? [quotaGuard(owned(env, owner), 'records', LIMITS.user_records, 'SELECT COUNT(*) FROM records WHERE owner = ?1 AND deleted IS NULL', owner)]
      : []),
    // octet_length: the bytes of the JSON as stored, not its characters.
    quotaGuard(
      owned(env, owner),
      'record_bytes',
      LIMITS.user_record_bytes,
      'SELECT COALESCE(SUM(octet_length(data)), 0) FROM records WHERE owner = ?1 AND deleted IS NULL',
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

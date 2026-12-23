import { CoreError } from '../contract';

/**
 * What the database aborts an insert with when the row names an owner whose account is removed. The triggers in
 * migrations/0001_init.sql raise it, so a request that was past its checks when the account went still writes nothing.
 */
const OWNER_REMOVED = 'owner removed';

/** The same for a row naming a person who is not, or no longer, in that app (migrations/0009_sharing.sql). */
const NOT_A_MEMBER = 'not a member: SQLITE_CONSTRAINT';

/** What `batchAs` (src/core/auth.ts) fails a member's batch with: SQLite refuses it as a JSON path and names it. */
export const MEMBER_OUT = 'member:out';

/**
 * The CoreError a thrown error answers as: itself when it is one, a 401 when the database refused a write for a removed
 * owner or for someone who is not in the app, else null. Every place that turns errors into answers reads errors through this.
 */
export function asCoreError(error: unknown): CoreError | null {
  if (error instanceof CoreError) return error;
  if (String(error).includes(OWNER_REMOVED)) return new CoreError(401, 'unauthenticated', 'This account has been removed');
  if (String(error).includes(NOT_A_MEMBER) || String(error).includes(MEMBER_OUT)) return new CoreError(401, 'unauthenticated', 'You are not in this app');
  return null;
}

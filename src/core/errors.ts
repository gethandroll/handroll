import { CoreError } from '../contract';

/**
 * What the database aborts an insert with when the row names an owner whose account is removed. The triggers in
 * migrations/0006_removed.sql raise it, so a request that was past its checks when the account went still writes nothing.
 */
const OWNER_REMOVED = 'owner removed';

/**
 * The CoreError a thrown error answers as: itself when it is one, a 401 when the database refused a write for a removed
 * owner, else null. Every place that turns errors into answers reads errors through this.
 */
export function asCoreError(error: unknown): CoreError | null {
  if (error instanceof CoreError) return error;
  if (String(error).includes(OWNER_REMOVED)) return new CoreError(401, 'unauthenticated', 'This account has been removed');
  return null;
}

import type { Context } from 'hono';
import { asCoreError } from '../core/errors';

/** The JSON answer of a `CoreError`; anything else goes on as it was thrown. For `onError`, and for a catch of one's own. */
export function answerCoreError(error: unknown, c: Context) {
  const known = asCoreError(error);
  if (known) return c.json(known.toJSON(), known.status);
  throw error;
}

// The notice of a change to the terms: who is due it, and that they have seen it. `users.terms` holds the version an
// account accepted when it joined, and then the last one it was told of.
import { CoreError, type Owner } from '../contract';
import { TERMS_CHANGE, says } from '../terms';
import { directory } from './db';

const OLDER = 'id = ?1 AND removed IS NULL AND (terms IS NULL OR terms < ?2)';

/** What to tell `owner` now, or null. An account that accepted the change, or put its notice away, is not told again. */
async function notice(env: Env, owner: Owner, now: number, change = TERMS_CHANGE): Promise<{ version: string; says: string } | null> {
  const words = change && says(change, env.TERMS_START, now);
  if (!change || !words) return null;
  const due = await directory(env).prepare(`SELECT 1 FROM users WHERE ${OLDER}`).bind(owner, change.version).first();
  return due && { version: change.version, says: words };
}

/**
 * Puts the notice away for good. `version` is the one the page showed, so a page left open since before a newer change
 * cannot put that one away unseen.
 */
async function seen(env: Env, owner: Owner, version: unknown, change = TERMS_CHANGE): Promise<void> {
  if (!change || version !== change.version) throw new CoreError(409, 'conflict', 'This notice is out of date. Reload the page to see what applies now.');
  await directory(env).prepare(`UPDATE users SET terms = ?2 WHERE ${OLDER}`).bind(owner, change.version).run();
}

export const terms = { notice, seen };

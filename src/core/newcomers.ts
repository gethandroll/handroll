// What a new account may add to the shared database. D1 takes no writes at 10 GB, for anyone, and the limits an account
// has in the long run let one add gigabytes a day. So an account that joined without an invite of the admin's may add
// `NEW_ACCOUNT.bytes` in all over its first `NEW_ACCOUNT.days`, counted about as D1 stores it.
//
// The join writes the count: a row of `usage` on the day 'new', which sorts after every date, so the pruning of old
// counts leaves it, whose counter is when the account stops being new, in unix ms. An account without that row, one that
// had an invite or is older than this rule, is not counted. Paying for a plan removes the row (src/core/billing.ts).
// Money that goes back later does not bring it back: what was added meanwhile would be there all the same.
import { CoreError, NEW_ACCOUNT, type Handle, type Owner } from '../contract';
import { owned, type Batchable } from './db';

/** What the row of a preview link or a git token takes, its indexes too. Each lasts an hour, but an agent may ask for hundreds a minute. */
export const TOKEN_ROW = 500;

/** For `spare`: counted, and never refused. */
export const NEVER_REFUSED = 1e15;

/**
 * The statement that counts what a batch adds towards a new account's limit, for the end of that batch: D1 runs one batch
 * at a time, so racing writes cannot pass the limit together. It does nothing for any other account, and raises past the
 * limit, which rolls the batch back; `newcomerRefused` turns that error into the 429. `size` is bytes, or SQL for them
 * whose binds start at ?5. `spare` is room past the limit: `NEW_ACCOUNT.owner_bytes` for the owner's own undo and small
 * changes, which must still work once an agent has used the rest up, since the limit lasts for days.
 */
export function newcomerGuard(env: Env, owner: Owner, size: number | { sql: string; binds: unknown[] }, now: number, spare = 0): Batchable<'owned'> {
  const { sql, binds } = typeof size === 'number' ? { sql: '?5', binds: [Math.ceil(size)] } : size;
  return owned(env, owner)
    .prepare(
      `UPDATE usage SET n = n + ${sql} WHERE app_id = ?1 AND day = ?2 AND counter > ?3
       RETURNING CASE WHEN n <= ?4 THEN 1 ELSE json_extract('{}', 'newcomer:' || counter) END AS within`,
    )
    .bind(`owner:${owner}`, 'new', String(now), NEW_ACCOUNT.bytes + spare, ...binds);
}

/** The 429 a failed batch stands for, when `newcomerGuard` is what failed it; else null. */
export function newcomerRefused(error: unknown, now = Date.now()): CoreError | null {
  const until = Number(/newcomer:(\d+)/.exec(String(error))?.[1]);
  if (!until) return null;
  const day = new Date(until).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
  return new CoreError(
    429,
    'rate_limited',
    `This account is new, and in its first five days an account may add ${NEW_ACCOUNT.bytes / 1_000_000} MB, counting its history and indexes. This would go past that, so nothing was done. The limit ends on ${day} (UTC).`,
    { retry_after: Math.ceil((until - now) / 1000) },
  );
}

export const newcomers = {
  /** The statement that makes the account a new one, for the batch of a join without an invite. */
  start: (db: Handle<'crossing'>, owner: Owner, now: number) =>
    db.prepare("INSERT INTO usage (app_id, day, counter, n) VALUES (?, 'new', ?, 0)").bind(`owner:${owner}`, String(now + NEW_ACCOUNT.days * 86_400_000)),

  /** The statement that ends it for an account that paid, for right after the one that writes its plan: it does nothing when that wrote none. */
  end: (db: Handle<'owned'>, owner: Owner) => db.prepare("DELETE FROM usage WHERE app_id = ? AND day = 'new' AND changes() > 0").bind(`owner:${owner}`),

  /** Counts `bytes` before something whose rows are written elsewhere. Throws the 429 past the limit. */
  async charge(env: Env, owner: Owner, bytes: number, spare = 0) {
    await newcomerGuard(env, owner, bytes, Date.now(), spare)
      .run()
      .catch((error: unknown) => {
        throw newcomerRefused(error) ?? error;
      });
  },
};

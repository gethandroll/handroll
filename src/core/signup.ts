import { CoreError, SIGNUP_CAP_MAX, type SignupCore, type SignupDoor, type SignupState } from '../contract';
import { freshTouch } from './auth';
import { rpId } from '../host';
import { directory } from './db';
import { asAdmin } from './users';

// The door: whether a stranger may join without an invite, and how many may in one UTC day. One row in `signup`, read
// on every join, so the admin closes the door in seconds and with no deploy.

/**
 * Cloudflare's published Turnstile test secrets (developers.cloudflare.com/turnstile/troubleshooting/testing): always
 * passes, always fails, and "token already spent". They are answered without a network call, and a deployment that is
 * not local may not open its door with one.
 */
export const TURNSTILE_TEST_SECRETS = {
  pass: '1x0000000000000000000000000000000AA',
  fail: '2x0000000000000000000000000000000AA',
  spent: '3x0000000000000000000000000000000AA',
} as const;

const TEST_SECRETS: ReadonlySet<string> = new Set(Object.values(TURNSTILE_TEST_SECRETS));

/** Whether this deployment may open its door: it has both Turnstile values, and a test secret only where it is local. */
export const turnstileReady = (env: Env) =>
  !!env.TURNSTILE_SITE_KEY && !!env.TURNSTILE_SECRET && (!TEST_SECRETS.has(env.TURNSTILE_SECRET) || rpId(env).endsWith('localhost'));

/** The start of the current UTC day, in milliseconds. */
export const utcDayStart = (now = Date.now()) => now - (now % 86_400_000);

/** SQL for the count of open sign-ups since `?`, the start of the day, as a subquery. The join's cap guard uses it too. */
export const OPEN_TODAY = "(SELECT COUNT(*) FROM users WHERE joined_via = 'open' AND created >= ?)";

/** What the door is to someone with no invite now. */
export const doorOf = ({ open, turnstile, joined_today, daily_cap }: SignupState): SignupDoor =>
  !(open && turnstile) ? 'invite' : joined_today >= daily_cap ? 'full' : 'open';

/** Whether someone with no invite is turned away, whatever the day's count. Read alone, for a page anyone may open. */
export const inviteOnly = async (env: Env) =>
  !turnstileReady(env) || (await directory(env).prepare('SELECT open FROM signup WHERE id = 1').first<number>('open')) !== 1;

export const signup: SignupCore = {
  async state(env) {
    const row = await directory(env)
      .prepare(`SELECT open, daily_cap, ${OPEN_TODAY} AS joined_today FROM signup WHERE id = 1`)
      .bind(utcDayStart())
      .first<{ open: number; daily_cap: number; joined_today: number }>();
    return {
      open: row?.open === 1,
      daily_cap: row?.daily_cap ?? 100,
      joined_today: row?.joined_today ?? 0,
      turnstile: turnstileReady(env),
    } satisfies SignupState;
  },

  async set(env, admin, input, assertion) {
    await asAdmin(env, admin);
    const { open, daily_cap } = input ?? {};
    if (open !== undefined && typeof open !== 'boolean') throw new CoreError(422, 'invalid', 'open must be true or false.', { field: 'open' });
    if (daily_cap !== undefined && !(Number.isInteger(daily_cap) && (daily_cap as number) >= 1 && (daily_cap as number) <= SIGNUP_CAP_MAX))
      throw new CoreError(422, 'invalid', `The daily cap is a whole number from 1 to ${SIGNUP_CAP_MAX.toLocaleString('en-US')}.`, { field: 'daily_cap' });
    if (open === true && !turnstileReady(env))
      throw new CoreError(
        409,
        'turnstile_off',
        'Sign-up cannot open until this Handroll has its Turnstile keys: set TURNSTILE_SITE_KEY and the secret TURNSTILE_SECRET, then try again.',
      );
    // Opening the door takes a fresh touch of a passkey, not only the session.
    const touched = open === true && !(await signup.state(env)).open;
    if (touched) await freshTouch(env, admin.owner, assertion);
    // Without a touch, opening only keeps open a door that still is: one closed meanwhile stays closed.
    const done = await directory(env)
      .prepare(
        'UPDATE signup SET open = COALESCE(?1, open), daily_cap = COALESCE(?2, daily_cap), changed = ?3, changed_by = ?4 WHERE id = 1 AND (?1 IS NOT 1 OR ?5 OR open = 1)',
      )
      .bind(open === undefined ? null : open ? 1 : 0, daily_cap ?? null, Date.now(), admin.owner, touched ? 1 : 0)
      .run();
    if (!done.meta.changes) throw new CoreError(409, 'conflict', 'Sign-up was closed just now. Look again and try once more.');
    return signup.state(env);
  },
};

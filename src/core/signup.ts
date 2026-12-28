import { CoreError, SIGNUP_SPOTS_MAX, type SignupCore, type SignupDoor, type SignupState } from '../contract';
import { freshTouch } from './auth';
import { rpId } from '../host';
import { directory } from './db';
import { asAdmin } from './users';

// The door: whether a stranger may join without an invite. And the spots: how many accounts may be made without an invite
// of the admin's in all, through the door or by a link to a shared app, which makes them while the door is closed too.
// The admin raises the number to let more in. One row in `signup`, read on every join, so either changes in seconds and
// with no deploy.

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

/** SQL for how many spots are taken, as a subquery. An account that was removed or suspended keeps its spot. */
export const SPOTS_TAKEN = "(SELECT COUNT(*) FROM users WHERE joined_via IN ('open', 'share'))";

/** SQL for whether that, an account a batch has just made included, is within the number of spots. */
export const WITHIN_SPOTS = `${SPOTS_TAKEN} <= (SELECT spots FROM signup WHERE id = 1)`;

/** What the door is to someone with no invite now. */
export const doorOf = ({ open, turnstile, taken, spots }: SignupState): SignupDoor => (!(open && turnstile) ? 'invite' : taken >= spots ? 'full' : 'open');

/** Whether someone with no invite is turned away, whatever the spots. Read alone, for a page anyone may open. */
export const inviteOnly = async (env: Env) =>
  !turnstileReady(env) || (await directory(env).prepare('SELECT open FROM signup WHERE id = 1').first<number>('open')) !== 1;

export const signup: SignupCore = {
  async state(env) {
    const row = await directory(env)
      .prepare(`SELECT open, spots, ${SPOTS_TAKEN} AS taken FROM signup WHERE id = 1`)
      .first<{ open: number; spots: number; taken: number }>();
    return {
      open: row?.open === 1,
      spots: row?.spots ?? 0,
      taken: row?.taken ?? 0,
      turnstile: turnstileReady(env),
    } satisfies SignupState;
  },

  async set(env, admin, input, assertion) {
    await asAdmin(env, admin);
    const { open, spots } = input ?? {};
    if (open !== undefined && typeof open !== 'boolean') throw new CoreError(422, 'invalid', 'open must be true or false.', { field: 'open' });
    if (spots !== undefined && !(Number.isInteger(spots) && (spots as number) >= 1 && (spots as number) <= SIGNUP_SPOTS_MAX))
      throw new CoreError(422, 'invalid', `The number of spots is a whole number from 1 to ${SIGNUP_SPOTS_MAX.toLocaleString('en-US')}.`, { field: 'spots' });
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
        'UPDATE signup SET open = COALESCE(?1, open), spots = COALESCE(?2, spots), changed = ?3, changed_by = ?4 WHERE id = 1 AND (?1 IS NOT 1 OR ?5 OR open = 1)',
      )
      .bind(open === undefined ? null : open ? 1 : 0, spots ?? null, Date.now(), admin.owner, touched ? 1 : 0)
      .run();
    if (!done.meta.changes) throw new CoreError(409, 'conflict', 'Sign-up was closed just now. Look again and try once more.');
    return signup.state(env);
  },
};

import { verifyAuthenticationResponse, type AuthenticationResponseJSON, type WebAuthnCredential } from '@simplewebauthn/server';
import { CoreError, REMOVE_PURPOSE, type Actor, type RemovalCore } from '../contract';
import { rpId } from '../host';
import { guard } from './apps';
import { auth } from './auth';
import { billing } from './billing';
import { repos } from './git';
import { crossing, directory, owned } from './db';
import { key as fileKey } from './files';
import { STORED, endStored, type Stored } from './secrets';

// An owner removes their own account. It takes three steps, so that no repository of the owner's outlives the account
// and a failure leaves the account as it was:
//   1. Every repository named for one of the owner's apps is deleted, the trash included, whether or not an `app_repos`
//      row tracks it. A failure stops here with 502: the repositories already deleted stay deleted, and nothing else
//      has changed, so trying again completes.
//   2. One batch spends the passkey challenge, marks the `users` row removed and deletes every other row the owner has.
//      From then on nothing already under way can act for the owner: sessions of a removed owner are refused, an
//      install refuses a removed owner in its own batch, and any other write finds its app or token gone.
//   3. The repositories are deleted again, for one a commit made between the first two steps. A commit that makes one
//      after the second step finds its app gone and deletes it itself.
// Then each service the owner connected is asked to end the tokens that went with the batch, after the answer: nobody is
// signed in to be told how that went, so the page says beforehand where to end access too.
// The `users` row stays so the username stays taken until the admin releases it.

type Session = Extract<Actor, { type: 'session' }>;

/** The owner's apps, by any of their ids in the batch: the subquery each app-keyed table is deleted by. */
const OWNER_APPS = 'SELECT id FROM apps WHERE owner = ?1';

/** Tables keyed only by an app, emptied of the owner's apps' rows before the apps go. `usage` also counts per owner under `owner:<id>`. */
const APP_KEYED = ['records_fts', 'scratch_records_fts', 'app_files', 'runs_in_flight', 'usage'] as const;

/**
 * Every table with an owner column but `users`, and `connector_keys`, whose delete the batch reads the rows of, in an order the foreign keys allow: rows that point at an app or a
 * version before the app and its versions. `app_versions` is keyed by app and goes after `app_files`, which points at it.
 */
const OWNED = [
  'sessions',
  'passkeys',
  'settings',
  'agent_apps',
  'agents',
  'idempotency',
  'events',
  'approvals',
  'app_tokens',
  'feedback',
  'push_subscriptions',
  'native_push_devices',
  'report_evidence',
  'requests',
  'scripts',
  'script_runs',
  'app_errors',
  'egress_log',
  'oauth_flows',
  'app_repos',
  'invites',
  'members',
  'grant_codes',
  'copies',
  'exported_apps',
  'try_pages',
  'tester_feedback',
  'routines',
  'record_files',
  'record_totals',
  'scratch_idempotency',
  'scratch_events',
  'scratch_records',
  'scratches',
  'records',
  'kinds',
  'plans',
] as const;

/** The services the removed owner's connections are ended at: longer than one is given while a person waits, and under the 30 s a `waitUntil` has. */
const END_ALL_MS = 25_000;

/** Tables that name a person in someone else's app. Its records stay, naming nobody: a name is looked up, never written there. */
const BY_MEMBER = ['app_tokens', 'grant_codes', 'push_subscriptions', 'members'] as const;

const expired = () => new CoreError(400, 'bad_request', 'The passkey challenge expired or was already used. Start again.');

/**
 * Checks everything before anything changes: the challenge is unspent and for removal, the username is the account's,
 * the account is not an admin's, and the assertion is by one of the owner's own passkeys and verifies. Nothing is
 * written here, not even the passkey's counter: the passkeys go with the account, and a refusal leaves them as they were.
 */
async function check(env: Env, session: Session, input: Parameters<RemovalCore['remove']>[2]) {
  const challengeId = String(input.assert_challenge_id ?? '');
  const challenge = await directory(env)
    .prepare('SELECT challenge, purpose, expires FROM challenges WHERE id = ?')
    .bind(challengeId)
    .first<{ challenge: string; purpose: string; expires: number }>();
  if (!challenge || challenge.expires < Date.now()) throw expired();

  const user = await directory(env)
    .prepare('SELECT username, admin FROM users WHERE id = ? AND removed IS NULL')
    .bind(session.owner)
    .first<{ username: string | null; admin: number }>();
  if (!user) throw new CoreError(401, 'unauthenticated', 'Sign in first');
  const typed = typeof input.username === 'string' ? input.username.trim().toLowerCase() : '';
  if (!user.username || typed !== user.username) throw new CoreError(422, 'invalid', 'Type your username exactly as it is shown.', { field: 'username' });
  // The admin is who releases names and lifts suspensions: with no admin, nobody could.
  if (user.admin === 1) throw new CoreError(409, 'conflict', 'You cannot remove your own account while you are the admin.');

  const refused = new CoreError(401, 'unauthenticated', 'The passkey could not be verified');
  const assertion = input.assertion as AuthenticationResponseJSON;
  if (challenge.purpose !== REMOVE_PURPOSE || typeof assertion?.id !== 'string') throw refused;
  const passkey = await directory(env)
    .prepare('SELECT id, owner, public_key, counter, transports FROM passkeys WHERE id = ?')
    .bind(assertion.id)
    .first<{ id: string; owner: string; public_key: ArrayBuffer | number[]; counter: number; transports: string | null }>();
  if (!passkey) throw new CoreError(401, 'unauthenticated', 'This Handroll does not know that passkey. Try again and choose a different one.');
  if (passkey.owner !== session.owner) throw new CoreError(403, 'forbidden', 'That passkey belongs to someone else');
  const result = await verifyAuthenticationResponse({
    response: assertion,
    expectedChallenge: challenge.challenge,
    expectedOrigin: input.origin,
    expectedRPID: rpId(env),
    credential: {
      id: passkey.id,
      publicKey: new Uint8Array(passkey.public_key),
      counter: passkey.counter,
      transports: JSON.parse(passkey.transports ?? '[]') as WebAuthnCredential['transports'],
    },
    requireUserVerification: true,
  }).catch(() => null);
  if (!result?.verified) throw refused;
  return challengeId;
}

export const removal: RemovalCore = {
  async options(env, session) {
    const { challengeId, options } = await auth.assertionOptions(env, REMOVE_PURPOSE, session.owner);
    return { challenge_id: challengeId, options };
  },

  async remove(env, session, input) {
    const challengeId = await check(env, session, input);
    const owner = session.owner;
    // A removed account must not go on being charged. Stripe cannot be in the batch, so its last checkout is closed and
    // its subscription cancelled first; if Stripe refuses, nothing is removed. If the batch then fails, the account stays,
    // cancelled, with its plan until it ends, and removing it again works, since a subscription already cancelled counts
    // as cancelled.
    const cancelled = await billing.cancel(env, owner);

    const before = await owned(env, owner).prepare('SELECT id FROM apps WHERE owner = ?').bind(owner).all<{ id: string }>();
    const appIds = new Set(before.results.map((a) => a.id));
    // One at a time, so a failure stops with the ones before it deleted.
    for (const id of appIds) await repos.purge(env, owner, id);

    const now = Date.now();
    // One batch across both classes: the directory's rows of the owner and the owner's own tables.
    const across = crossing(env, 'removal.account');
    const statements = [
      // The challenge is still unspent and the account still removable: two removals with one touch make one.
      guard(
        across,
        'EXISTS (SELECT 1 FROM challenges WHERE id = ?1 AND expires >= ?2) AND EXISTS (SELECT 1 FROM users WHERE id = ?3 AND removed IS NULL AND admin = 0)',
        challengeId,
        now,
        owner,
      ),
      // A checkout that finished after the cancel left a subscription nobody cancelled: start again, and it is.
      guard(across, 'NOT EXISTS (SELECT 1 FROM plans WHERE owner = ?1 AND subscription IS NOT NULL AND subscription IS NOT ?2)', owner, cancelled),
      across.prepare('DELETE FROM challenges WHERE id = ?').bind(challengeId),
      across.prepare('UPDATE users SET removed = ?, recovery_hash = NULL, try_pages = 0 WHERE id = ?').bind(now, owner),
      // A link another owner gave stays spent, pointing at no app; a join invite the owner used stays used, by nobody.
      across.prepare(`UPDATE copies SET used_by_app = NULL WHERE used_by_app IN (${OWNER_APPS})`).bind(owner),
      across.prepare('UPDATE invites SET used_by = NULL WHERE used_by = ?').bind(owner),
      ...APP_KEYED.map((t) =>
        across.prepare(`DELETE FROM ${t} WHERE app_id IN (${OWNER_APPS})${t === 'usage' ? " OR app_id = 'owner:' || ?1" : ''}`).bind(owner),
      ),
      // Every file of the owner's, claimed or not, leaves its key in `file_removals`, which has no owner column and so
      // outlasts the account; the cron deletes the bytes. `fileKey(owner, '')` is the owner's prefix of each key.
      across
        .prepare('INSERT OR REPLACE INTO file_removals (key, at) SELECT ?1 || id, ?2 FROM record_files WHERE owner = ?3')
        .bind(fileKey(owner, ''), now, owner),
      ...OWNED.map((t) => across.prepare(`DELETE FROM ${t} WHERE owner = ?`).bind(owner)),
      ...BY_MEMBER.map((t) => across.prepare(`DELETE FROM ${t} WHERE member = ?`).bind(owner)),
      across.prepare(`DELETE FROM app_versions WHERE app_id IN (${OWNER_APPS})`).bind(owner),
      across.prepare(`DELETE FROM connector_keys WHERE owner = ? RETURNING ${STORED}`).bind(owner),
      across.prepare('DELETE FROM apps WHERE owner = ? RETURNING id').bind(owner),
    ];
    const done = await across.batch(statements).catch((error: unknown) => {
      if (String(error).includes('malformed JSON')) throw new CoreError(409, 'conflict', 'This account changed while it was being removed. Start again.');
      throw error;
    });
    for (const row of done.at(-2)!.results as Stored[]) void endStored(env, owner, row, END_ALL_MS);
    // An app installed after the first step has its id here.
    for (const row of done.at(-1)!.results as { id: string }[]) appIds.add(row.id);

    // The account is removed whatever happens here: what is left to delete is only a repository a commit made since
    // the first step, so a failure is logged and the next app is tried.
    for (const id of appIds)
      await repos
        .purge(env, owner, id)
        .catch((error: unknown) => console.error('removal: a repository could not be deleted after the account was removed', error));
  },
};

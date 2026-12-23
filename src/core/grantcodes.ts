import { CoreError, GRANT_CODE_TTL_MS, INSTALLED_TTL_MS, type GrantCore, type Owner } from '../contract';
import { USERNAME, appHost, isSlug, superHost } from '../host';
import { auth, originOf, sha256Hex } from './auth';
import { count } from './counters';
import { asCoreError } from './errors';
import { crossing, directory } from './db';

// The grant as a redirect: `GrantCore` in src/contract.ts says what each step does.

const EXPIRED = 'That link expired. Open the app again.';
const HASH = /^[0-9a-f]{64}$/;

/** A path on the app's own host: one leading `/`, then no second slash or backslash, and no control character anywhere. */
export const isGrantPath = (path: unknown): path is string =>
  typeof path === 'string' && path.length <= 2048 && /^\/(?![/\\])/.test(path) && !/[\\\x00-\x1f\x7f]/.test(path);

/** 400 unless `stateHash` is a sha-256 hash in hex and `path` is a path on the app's own host. */
export function checkGrant(stateHash: unknown, path: unknown): asserts stateHash is string {
  if (typeof stateHash !== 'string' || !HASH.test(stateHash)) throw new CoreError(400, 'bad_request', 'The state is not a sha-256 hash');
  if (!isGrantPath(path)) throw new CoreError(400, 'bad_request', 'The path must start with one /');
}

const randomCode = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
};

/** Whether `slug` and `username` are the two halves of an app's address: what /grant takes before it reads anything. */
export const isAppAddress = (slug: unknown, username: unknown): slug is string => isSlug(slug) && typeof username === 'string' && USERNAME.test(username);

/**
 * The app at `<slug>--<username>` as `person` may open it: its id, name and owner, its live host, and `member`, the
 * person when they are not its owner but in it now with an account neither suspended nor removed. Null when there is
 * no such app, it is deleted, its owner is suspended, or `person` is neither its owner nor such a member. Called only
 * once the person asking is known, since its answer tells apps apart.
 */
export async function grantApp(env: Env, slug: string, username: string, person: Owner) {
  // The app is found by its address, across owners, and so is who is in it: a crossing.
  const row = await crossing(env, 'grantcodes.app')
    .prepare(
      `SELECT a.id, a.name, a.owner FROM apps a JOIN users u ON u.id = a.owner
       WHERE a.slug = ?1 AND u.username = ?2 AND a.deleted IS NULL AND u.suspended IS NULL
         AND (a.owner = ?3 OR EXISTS (SELECT 1 FROM members m JOIN users mu ON mu.id = m.member WHERE m.app_id = a.id AND m.owner = a.owner
           AND m.member = ?3 AND m.ended IS NULL AND mu.suspended IS NULL AND mu.removed IS NULL))`,
    )
    .bind(slug, username, person)
    .first<{ id: string; name: string; owner: Owner }>();
  if (!row) return null;
  return { id: row.id, name: row.name, owner: row.owner, member: row.owner === person ? null : person, origin: originOf(appHost(env, slug, username)) };
}

/** Runs a write that names a member, answering `refusal` when the database finds they are no longer in the app. */
const whileIn = <T>(write: Promise<T>, refusal: CoreError) =>
  write.catch((error: unknown) => {
    if (asCoreError(error)?.status === 401) throw refusal;
    throw error;
  });

export const grantCodes: GrantCore = {
  async start(env, slug, username, stateHash, path) {
    checkGrant(stateHash, path);
    return `${originOf(superHost(env))}/grant?${new URLSearchParams({ slug, user: username, state: stateHash, path })}`;
  },

  async issue(env, who, slug, username, stateHash, path) {
    checkGrant(stateHash, path);
    // Missing, another owner's and one the person is not in answer alike, so the grant never tells anyone which apps
    // exist. A member who leaves between the read and the write gets the same.
    const missing = new CoreError(404, 'not_found', 'No app here');
    const app = isAppAddress(slug, username) ? await grantApp(env, slug, username, who.owner) : null;
    if (!app) throw missing;
    const code = randomCode();
    const now = Date.now();
    const db = directory(env);
    await whileIn(
      db.batch([
        db.prepare('DELETE FROM grant_codes WHERE expires <= ?').bind(now),
        db
          .prepare(
            'INSERT INTO grant_codes (code_hash, app_id, owner, actor_id, actor_name, state_hash, path, expires, member) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          )
          .bind(await sha256Hex(code), app.id, app.owner, who.id, `${app.name} app`, stateHash, path, now + GRANT_CODE_TTL_MS, app.member),
      ]),
      missing,
    );
    return `${app.origin}/auth/grant/callback?${new URLSearchParams({ code })}`;
  },

  async redeem(env, code, slug, username, state, platform) {
    const expired = new CoreError(400, 'bad_request', EXPIRED);
    if (typeof code !== 'string' || !code || !state) throw expired;
    // Presenting a code spends it, whatever else is wrong: one statement, so two racing get it once between them.
    const row = await directory(env)
      .prepare('DELETE FROM grant_codes WHERE code_hash = ? RETURNING app_id, owner, member, actor_id, actor_name, state_hash, path, expires')
      .bind(await sha256Hex(code))
      .first<{
        app_id: string;
        owner: Owner;
        member: Owner | null;
        actor_id: string;
        actor_name: string;
        state_hash: string;
        path: string;
        expires: number;
      }>();
    if (!row || row.expires <= Date.now() || row.state_hash !== (await sha256Hex(state))) throw expired;
    // Only a good code reaches the lookup, so a stranger's guess costs the one statement above on every host. A member's
    // code works only while they are still in the app, read here and again by the database as the token is written.
    const app = await grantApp(env, slug, username, row.member ?? row.owner);
    if (!app || app.id !== row.app_id || app.owner !== row.owner) throw expired;
    const who = { actorId: row.actor_id, actorName: row.actor_name, ...(row.member !== null && { member: row.member }) };
    const token = await whileIn(auth.issueAppToken(env, { owner: row.owner, appId: app.id, type: 'installed', ...who, ttlMs: INSTALLED_TTL_MS }), expired);
    // A passkey removed since the code was made signs nothing in. Read once the token is there: a removal after this read
    // finds the token and revokes it. A session no passkey opened names its person instead.
    if (row.actor_id !== (row.member ?? row.owner) && !(await directory(env).prepare('SELECT 1 FROM passkeys WHERE id = ?').bind(row.actor_id).first())) {
      await auth.revokeAppToken(env, row.owner, token);
      throw expired;
    }
    // The product counters name the person who installed it.
    count(env, 'app_installed', row.member ?? row.owner, app.id, platform);
    return { token, path: row.path };
  },
};

import { CoreError, GRANT_CODE_TTL_MS, INSTALLED_TTL_MS, type GrantCore, type Owner } from '../contract';
import { USERNAME, appHost, isSlug, superHost } from '../host';
import { auth, originOf, sha256Hex } from './auth';
import { count } from './counters';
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
 * The app at `<slug>--<username>`: its id, name and owner, and its live host. Null when there is no such app, it is
 * deleted, or its owner is suspended. Called only once the person asking is known, since its answer tells apps apart.
 */
export async function grantApp(env: Env, slug: string, username: string) {
  // The app is found by its address, across owners: a crossing.
  const row = await crossing(env, 'grantcodes.app')
    .prepare(
      'SELECT a.id, a.name, a.owner FROM apps a JOIN users u ON u.id = a.owner WHERE a.slug = ? AND u.username = ? AND a.deleted IS NULL AND u.suspended IS NULL',
    )
    .bind(slug, username)
    .first<{ id: string; name: string; owner: Owner }>();
  return row && { id: row.id, name: row.name, owner: row.owner, origin: originOf(appHost(env, slug, username)) };
}

export const grantCodes: GrantCore = {
  async start(env, slug, username, stateHash, path) {
    checkGrant(stateHash, path);
    return `${originOf(superHost(env))}/grant?${new URLSearchParams({ slug, user: username, state: stateHash, path })}`;
  },

  async issue(env, who, slug, username, stateHash, path) {
    checkGrant(stateHash, path);
    // Missing and another owner's answer alike, so the grant never tells anyone which apps exist.
    const app = isAppAddress(slug, username) ? await grantApp(env, slug, username) : null;
    if (!app || app.owner !== who.owner) throw new CoreError(404, 'not_found', 'No app here');
    const code = randomCode();
    const now = Date.now();
    const db = directory(env);
    await db.batch([
      db.prepare('DELETE FROM grant_codes WHERE expires <= ?').bind(now),
      db
        .prepare('INSERT INTO grant_codes (code_hash, app_id, owner, actor_id, actor_name, state_hash, path, expires) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(await sha256Hex(code), app.id, app.owner, who.id, `${app.name} app`, stateHash, path, now + GRANT_CODE_TTL_MS),
    ]);
    return `${app.origin}/auth/grant/callback?${new URLSearchParams({ code })}`;
  },

  async redeem(env, code, slug, username, state, platform) {
    const expired = new CoreError(400, 'bad_request', EXPIRED);
    if (typeof code !== 'string' || !code || !state) throw expired;
    // Presenting a code spends it, whatever else is wrong: one statement, so two racing get it once between them.
    const row = await directory(env)
      .prepare('DELETE FROM grant_codes WHERE code_hash = ? RETURNING app_id, owner, actor_id, actor_name, state_hash, path, expires')
      .bind(await sha256Hex(code))
      .first<{ app_id: string; owner: Owner; actor_id: string; actor_name: string; state_hash: string; path: string; expires: number }>();
    if (!row || row.expires <= Date.now() || row.state_hash !== (await sha256Hex(state))) throw expired;
    // Only a good code reaches the lookup, so a stranger's guess costs the one statement above on every host.
    const app = await grantApp(env, slug, username);
    if (!app || app.id !== row.app_id || app.owner !== row.owner) throw expired;
    const who = { actorId: row.actor_id, actorName: row.actor_name };
    const token = await auth.issueAppToken(env, { owner: row.owner, appId: app.id, type: 'installed', ...who, ttlMs: INSTALLED_TTL_MS });
    count(env, 'app_installed', row.owner, app.id, platform);
    return { token, path: row.path };
  },
};

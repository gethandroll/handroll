import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type WebAuthnCredential,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { parse } from 'hono/utils/cookie';
import {
  CoreError,
  INSTALLED_TTL_MS,
  SECRET_PURPOSE,
  type Actor,
  type AuthCore,
  type DeviceView,
  type FreshAssertion,
  type Gates,
  type Owner,
  type Platform,
  LIMITS,
} from '../contract';
import { rpId } from '../host';
import { openedStatement } from './app-usage';
import { active, platformOf } from './counters';
import { endRefused, guard, quotaRefused } from './apps';
import { TOKEN_ROW, newcomers } from './newcomers';
import { MEMBER_OUT, asCoreError } from './errors';
import { repos } from './git';
import { dropUnsigned, push } from './push';
import { quota } from './quota';
import { agentReach, inReachSql, letGo, reachOf, reachSql, sameAgentSql, widens } from './reach';
import { noReviewer, reviewMark } from './review';
import { checkUsername } from './users';
import { crossing, directory, owned, type Batchable } from './db';

export const SESSION_COOKIE = '__Host-session';
export const APP_COOKIE = '__Host-app';
export const SESSION_TTL_MS = 30 * 86_400_000;
const DAY_MS = 86_400_000;
const PURGE_AFTER_MS = 7 * DAY_MS; // how long a dead app token's row is kept
const CHALLENGE_TTL_MS = 5 * 60_000;
const NAME_MAX = 60; // a passkey's name

// Publishing is gated too: what an agent makes live runs on the owner's phone with the owner's records.
// Each gate is true when the owner is asked first, so turning one off is what loosens it and takes a fresh passkey touch.
export const DEFAULT_GATES: Gates = { create_app: true, change_kinds: true, change_grants: true, sensitive_grants: true, publish: true };

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (data: string | Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data));
export const sha256Hex = async (data: string | Uint8Array<ArrayBuffer>) => hex(await sha256(data));
export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));

/** `http` for localhost and its subdomains, `https` everywhere else. */
export const originOf = (host: string) => `${/^([a-z0-9-]+\.)*localhost(:\d+)?$/.test(host) ? 'http' : 'https'}://${host}`;
/** The origin a request arrived on: what a passkey assertion and the `Origin` header are checked against. */
export const requestOrigin = (req: Request) => originOf(new URL(req.url).host);

const cookie = (req: Request, name: string) => parse(req.headers.get('cookie') ?? '', name)[name];

/** What a session's cookie value starts with when the review code opened it. */
const REVIEW_PREFIX = 'review.';

/**
 * The `sessions.token_hash` a cookie value is stored under. A review session's also hashes the review mark, so it is
 * found only while the code and the account are the ones it was made under. Null for a review value while review is
 * off: nothing is stored under it.
 */
export async function storedSessionHash(env: Env, token: string) {
  if (!token.startsWith(REVIEW_PREFIX)) return sha256Hex(token);
  const mark = await reviewMark(env);
  return mark && sha256Hex(`${token}:${mark}`);
}

/** The raw app token this request's cookie carries, if any. */
export const appCookie = (req: Request) => cookie(req, APP_COOKIE);

/** Keeps `challenge` for `purpose`, five minutes and one use. Answers the id that takes it. */
export async function saveChallenge(env: Env, challenge: string, purpose: string) {
  const id = crypto.randomUUID();
  const now = Date.now();
  const db = directory(env);
  await db.batch([
    db.prepare('DELETE FROM challenges WHERE expires < ?').bind(now),
    db.prepare('INSERT INTO challenges (id, challenge, purpose, expires) VALUES (?, ?, ?, ?)').bind(id, challenge, purpose, now + CHALLENGE_TTL_MS),
  ]);
  return id;
}

/** Single use: the row is gone whether or not what follows succeeds. */
export async function takeChallenge(env: Env, id: unknown) {
  const row = await directory(env)
    .prepare('DELETE FROM challenges WHERE id = ? RETURNING challenge, purpose, expires')
    .bind(String(id))
    .first<{ challenge: string; purpose: string; expires: number }>();
  if (!row || row.expires < Date.now()) throw new CoreError(400, 'bad_request', 'The passkey challenge expired or was already used. Start again.');
  return row;
}

/**
 * The token a signed-in owner carries in `__Host-session`. `passkeyId` is the passkey that signed in: removing it ends the
 * session. A removed owner gets none, even when their passkey was verified before the removal: 401. `review`: the review
 * code opened it, so it ends when the code or the account changes (`storedSessionHash`).
 */
export async function createSession(env: Env, owner: Owner, passkeyId?: string, review = false) {
  const token = review ? `${REVIEW_PREFIX}${randomToken()}` : randomToken();
  const hash = await storedSessionHash(env, token);
  if (!hash) throw noReviewer();
  const now = Date.now();
  const db = directory(env);
  await db
    .batch([
      db.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
      db
        .prepare('INSERT INTO sessions (token_hash, owner, passkey_id, created, expires) VALUES (?, ?, ?, ?, ?)')
        .bind(hash, owner, passkeyId ?? null, now, now + SESSION_TTL_MS),
    ])
    .catch((error: unknown) => {
      throw asCoreError(error) ?? error;
    });
  return token;
}

/**
 * The passkey this request's session signed in with, or null when none opened it. 401 when the session has ended or its
 * person is suspended: what is made with this passkey ends with it, so one removed since the request was let in must not
 * read as a session without one.
 */
export async function sessionPasskey(env: Env, req: Request) {
  const row = await directory(env)
    .prepare(
      `SELECT s.passkey_id FROM sessions s JOIN users u ON u.id = s.owner
       WHERE s.token_hash = ? AND s.expires > ? AND u.suspended IS NULL AND u.removed IS NULL`,
    )
    .bind(await sessionHash(env, req), Date.now())
    .first<{ passkey_id: string | null }>();
  if (!row) throw new CoreError(401, 'unauthenticated', 'Sign in first');
  return row.passkey_id;
}

/**
 * Ends this request's session, and the notifications of the browser that holds it. `next` is the token of the session
 * that takes its place there: when that is the same person's, the notifications go on under it.
 */
export async function endSession(env: Env, req: Request, next?: string) {
  const hash = await sessionHash(env, req);
  if (!hash) return;
  const db = directory(env);
  await db.batch([
    db
      .prepare(
        `UPDATE push_subscriptions SET signin = ?2 WHERE signin = ?1 AND owner = (SELECT owner FROM sessions WHERE token_hash = ?1)
         AND owner = (SELECT owner FROM sessions WHERE token_hash = ?2)`,
      )
      .bind(hash, next === undefined ? null : await storedSessionHash(env, next)),
    db.prepare('DELETE FROM push_subscriptions WHERE owner = (SELECT owner FROM sessions WHERE token_hash = ?1) AND signin = ?1').bind(hash),
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash),
  ]);
}

/** The `purpose` of the assertion a signed-in owner makes before adding a passkey. */
export const ENROLL_PURPOSE = 'enroll-step-up';

const closed = () => new CoreError(403, 'forbidden', 'Enrollment is closed');

/**
 * Registration options for one more passkey of `owner`, which the passkey picker shows as `username`. `purpose` binds the challenge to its ceremony.
 * `steer` tells the browser where to offer making it: `here`, on this device; `elsewhere`, on a phone or a security key; absent, no hint.
 * Only hints are set, never an authenticator attachment, which would forbid the other choices outright.
 */
export async function registrationOptions(env: Env, owner: Owner, username: string, purpose: string, steer?: 'here' | 'elsewhere') {
  const existing = await directory(env).prepare('SELECT id FROM passkeys WHERE owner = ?').bind(owner).all<{ id: string }>();
  const options = await generateRegistrationOptions({
    rpName: 'Handroll',
    rpID: rpId(env),
    userName: username,
    userID: new TextEncoder().encode(owner),
    excludeCredentials: existing.results.map((p) => ({ id: p.id })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  if (steer) options.hints = steer === 'here' ? ['client-device'] : ['hybrid', 'security-key'];
  return { challenge_id: await saveChallenge(env, options.challenge, purpose), options };
}

/** Verifies a registration against a challenge already taken, and gives the statement that stores the passkey for `owner`. */
export async function verifiedPasskey(env: Env, req: Request, challenge: string, response: unknown, owner: Owner, name: unknown) {
  const result = await verifyRegistrationResponse({
    response: response as RegistrationResponseJSON,
    expectedChallenge: challenge,
    expectedOrigin: requestOrigin(req),
    expectedRPID: rpId(env),
    requireUserVerification: true,
  }).catch(() => null);
  if (!result?.verified || !result.registrationInfo) throw new CoreError(400, 'bad_request', 'The passkey could not be verified');
  const { id, publicKey, counter, transports } = result.registrationInfo.credential;
  const now = Date.now();
  // Unnamed, it is named by the day it was added (UTC), which says more than a bare "Passkey". It can be renamed later.
  const day = new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const label = typeof name === 'string' && name.trim() ? name.trim().slice(0, NAME_MAX) : `Passkey added ${day}`;
  const insert = directory(env)
    .prepare('INSERT INTO passkeys (id, owner, public_key, counter, transports, name, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, owner, publicKey, counter, JSON.stringify(transports ?? []), label, now);
  return { id, insert };
}

/** Tells the owner's super-app devices something about their sign-in. Never rejects. */
async function tellAccount(env: Env, owner: Owner, note: { title: string; body: string; url: string }) {
  try {
    await push.send(env, owner, null, note);
  } catch (error) {
    console.error('account push failed', error);
  }
}

/** Their account has one more passkey. */
export const passkeyAdded = (env: Env, owner: Owner) =>
  tellAccount(env, owner, {
    title: 'A passkey was added to your Handroll',
    body: 'If this was not you, remove it in Settings.',
    url: '/settings/passkeys',
  });

/** An admin made a recovery link for their account. Home shows it, with the way to refuse it. */
export const recoveryLinkMade = (env: Env, owner: Owner) =>
  tellAccount(env, owner, {
    title: 'A recovery link was made for your Handroll',
    body: 'It starts to work in 24 hours. If you did not ask for it, open Handroll and refuse it.',
    url: '/',
  });

/**
 * The setup secret, compared in constant time, and whether it opens anything: the admin while they have no passkey
 * (the admin's row is returned), or a database with no user (null). Anything else is closed.
 */
async function setupOpen(env: Env, setupSecret: unknown) {
  if (typeof setupSecret !== 'string' || !env.SETUP_SECRET) throw closed();
  // Hashing first gives timingSafeEqual the equal lengths it needs.
  // The cast: tsconfig has no "lib", so `crypto` resolves to the DOM type, which lacks the Workers-only timingSafeEqual.
  const subtle = crypto.subtle as unknown as { timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean };
  if (!subtle.timingSafeEqual(await sha256(setupSecret), await sha256(env.SETUP_SECRET))) throw closed();
  const db = directory(env);
  const admin = await db.prepare('SELECT id, username FROM users WHERE admin = 1 ORDER BY created LIMIT 1').first<{
    id: string;
    username: string | null;
  }>();
  if (admin ? await db.prepare('SELECT 1 FROM passkeys WHERE owner = ?').bind(admin.id).first() : await db.prepare('SELECT 1 FROM users LIMIT 1').first())
    throw closed();
  return admin;
}

type EnrollBody = {
  setup_secret?: unknown;
  username?: unknown;
  assert_challenge_id?: unknown;
  assertion?: unknown;
  challenge_id?: unknown;
  response?: unknown;
  name?: unknown;
  elsewhere?: unknown;
};

/**
 * Who may enrol a passkey. Signed in: the owner, after a fresh touch of a passkey they already have. Otherwise the
 * setup secret: for the admin while they have no passkey, or, on a database with no user, for the first user, who
 * becomes the admin with the username they chose. Each way leaves its own challenge purpose, which verify checks.
 */
export async function enrollOptions(env: Env, req: Request, body: EnrollBody) {
  const session = await auth.session(env, req);
  if (session) {
    if (body.assert_challenge_id === undefined || body.assertion === undefined)
      throw new CoreError(403, 'forbidden', 'Confirm with a passkey you already have first.');
    const proof = await auth.verifyAssertion(env, String(body.assert_challenge_id), ENROLL_PURPOSE, body.assertion, requestOrigin(req));
    if (proof.owner !== session.owner) throw new CoreError(403, 'forbidden', 'That passkey belongs to someone else');
    const steer = body.elsewhere === true ? 'elsewhere' : undefined;
    return registrationOptions(env, session.owner, session.username || 'Handroll', `enroll:${session.owner}`, steer);
  }
  // With no passkey left, the admin gets the new one and keeps their apps and records: the way back in after a
  // passkey is lost or the RP ID changes. An account from before accounts has no username until it picks one.
  const admin = await setupOpen(env, body.setup_secret);
  if (admin) return registrationOptions(env, admin.id, admin.username || 'Handroll', `setup:${admin.id}:`, 'here');
  const username = await checkUsername(env, body.username);
  const owner = crypto.randomUUID();
  return registrationOptions(env, owner, username, `setup:${owner}:${username}`, 'here');
}

/** Stores the passkey; on an empty database it also creates the admin and their settings. `signedIn` is false when the caller still needs a session. */
export async function enrollVerify(env: Env, req: Request, body: EnrollBody) {
  const session = await auth.session(env, req);
  if (!session) await setupOpen(env, body.setup_secret);
  const challenge = await takeChallenge(env, body.challenge_id);
  const setup = /^setup:([^:]+):(.*)$/.exec(challenge.purpose);
  if (session ? challenge.purpose !== `enroll:${session.owner}` : !setup)
    throw new CoreError(403, 'forbidden', session ? 'Confirm with a passkey you already have first.' : 'Enrollment is closed');
  const owner = session?.owner ?? setup![1]!;
  const username = setup?.[2] ?? '';
  const passkey = await verifiedPasskey(env, req, challenge.challenge, body.response, owner, body.name);
  // The conditions are checked again inside the batch, so two enrollments racing with the secret make one passkey or one admin.
  // The first setup writes the admin's user and settings together, so the batch is a crossing, whole.
  const db = crossing(env, 'auth.setup');
  const statements: Batchable<'crossing'>[] = session
    ? [passkey.insert]
    : username
      ? [
          guard(db, 'NOT EXISTS (SELECT 1 FROM users)'),
          db.prepare('INSERT INTO users (id, username, admin, created) VALUES (?, ?, 1, ?)').bind(owner, username, Date.now()),
          db.prepare('INSERT INTO settings (owner, gates) VALUES (?, ?)').bind(owner, JSON.stringify(DEFAULT_GATES)),
          passkey.insert,
        ]
      : [guard(db, 'NOT EXISTS (SELECT 1 FROM passkeys WHERE owner = ?)', owner), passkey.insert];
  await db.batch(statements).catch((error) => {
    if (!session && String(error).includes('malformed JSON')) throw closed();
    throw error;
  });
  if (session) await passkeyAdded(env, owner);
  return { owner, signedIn: !!session, passkeyId: passkey.id };
}

/**
 * A fresh touch of one of `owner`'s passkeys (`SECRET_PURPOSE`), for what a stolen session cookie must not do alone:
 * save a key, connect a service, loosen a gate, approve script grants that name a key, let agents into an app again,
 * let one agent into more apps,
 * open sign-up, and what `forever` does (src/core/forever.ts). 400
 * `bad_request` when it is missing or spent, 401 `unauthenticated` when it does not verify, 403 `forbidden` for
 * another owner's passkey.
 */
export async function freshTouch(env: Env, owner: Owner, assertion: FreshAssertion | undefined) {
  const proof = await auth.verifyAssertion(env, assertion?.challengeId ?? '', SECRET_PURPOSE, assertion?.response, assertion?.origin ?? '');
  if (proof.owner !== owner) throw new CoreError(403, 'forbidden', 'That passkey belongs to someone else');
}

/** The `purpose` of the assertion that removing a passkey needs. */
export const PASSKEY_PURPOSE = 'remove-passkey';

/** Give one of the owner's passkeys a new name: trimmed, 1 to 60 characters. */
export async function renamePasskey(env: Env, owner: Owner, id: string, name: unknown) {
  const clean = typeof name === 'string' ? name.trim() : '';
  if (!clean || clean.length > NAME_MAX) throw new CoreError(422, 'invalid', `Give the passkey a name of 1 to ${NAME_MAX} characters.`, { field: 'name' });
  const done = await directory(env).prepare('UPDATE passkeys SET name = ? WHERE id = ? AND owner = ?').bind(clean, id, owner).run();
  if (!done.meta.changes) throw new CoreError(404, 'not_found', 'No such passkey');
}

/**
 * Remove one of the owner's passkeys, for a lost or replaced device. It takes a fresh touch of any of the owner's
 * passkeys (`PASSKEY_PURPOSE`), not only the session. The sessions that passkey signed in and the installed-app tokens it
 * issued end with it. The last passkey stays (409): with none, only the setup secret gets back in.
 */
export async function removePasskey(env: Env, owner: Owner, id: string, assertion: FreshAssertion) {
  const proof = await auth.verifyAssertion(env, assertion?.challengeId, PASSKEY_PURPOSE, assertion?.response, assertion?.origin);
  if (proof.owner !== owner) throw new CoreError(403, 'forbidden', 'That passkey belongs to someone else');
  await dropPasskey(env, owner, id);
}

/**
 * Removes one of the owner's passkeys and what it signed in: their sessions, the codes that open an app, the tokens of
 * their own apps, the tokens it made in apps of others they are a member of, their home screen widgets and the codes for
 * more, and the notifications of all these. The last one stays (409).
 */
export async function dropPasskey(env: Env, owner: Owner, id: string) {
  // One transaction: the count is read as the row goes, and what it signed in ends only if it really went.
  const gone = 'NOT EXISTS (SELECT 1 FROM passkeys WHERE id = ?)';
  const db = directory(env);
  const [removed] = await db.batch([
    db.prepare('DELETE FROM passkeys WHERE id = ? AND owner = ? AND (SELECT COUNT(*) FROM passkeys WHERE owner = ?) > 1').bind(id, owner, owner),
    db.prepare(`DELETE FROM grant_codes WHERE actor_id = ? AND ${gone}`).bind(id, id),
    db
      .prepare(
        `UPDATE app_tokens SET revoked = ?1 WHERE (owner = ?2 OR member = ?2) AND type IN ('installed', 'widget', 'widget_link') AND actor_id = ?3 AND revoked IS NULL
         AND NOT EXISTS (SELECT 1 FROM passkeys WHERE id = ?3)`,
      )
      .bind(Date.now(), owner, id),
    db.prepare(`DELETE FROM sessions WHERE owner = ? AND passkey_id = ? AND ${gone}`).bind(owner, id, id),
    dropUnsigned(db, '((owner = ?1 AND member IS NULL) OR member = ?1) AND NOT EXISTS (SELECT 1 FROM passkeys WHERE id = ?2)', owner, id),
  ]);
  // The repo tokens the owner made name no session, so all of them end: another is one tap away.
  if (removed!.meta.changes) return auth.endGitTokens(env, owner, owner);
  if (await db.prepare('SELECT 1 FROM passkeys WHERE id = ? AND owner = ?').bind(id, owner).first()) {
    throw new CoreError(409, 'conflict', 'This is your only passkey, so removing it would lock you out. Add another passkey first, then remove this one.');
  }
  throw new CoreError(404, 'not_found', 'No such passkey');
}

/** The stored hash of this request's session cookie, or null without one. */
export const sessionHash = async (env: Env, req: Request) => {
  const token = cookie(req, SESSION_COOKIE);
  return token ? storedSessionHash(env, token) : null;
};

/**
 * A raw app token (cookie value, or `?t=` on a preview host) → its actor, if it is live and for this app. Using an
 * installed app's token starts its life again. That is written, with `last_used`, at most once a day per token, so most
 * requests cost no write. A use in the day after a written one therefore leaves no trace, so the end written is one day
 * longer than the token's life: it covers the latest such use. A used token is refused between 90 and 91 days after its
 * last use, never sooner.
 */
export async function appTokenActor(env: Env, token: string, appId: string, platform: Platform) {
  const hash = await sha256Hex(token);
  // The token is how the owner is found, and the app it is for is an owned row: a crossing.
  const row = await crossing(env, 'auth.token')
    .prepare(
      `SELECT t.owner, t.app_id, t.type, t.actor_id, t.actor_name, t.last_used, t.member FROM app_tokens t JOIN apps a ON a.id = t.app_id AND a.owner = t.owner AND a.deleted IS NULL
     WHERE t.token_hash = ? AND t.app_id = ? AND ${memberIn('t')} AND ${agentIn('t')} AND t.revoked IS NULL AND (t.expires IS NULL OR t.expires > ?)`,
    )
    .bind(hash, appId, Date.now())
    .first<AppTokenRow>();
  return row ? usedAppToken(env, hash, appId, row, platform) : null;
}

/**
 * The condition on a row `t` that names an app, its owner and a `member` (a token or a device) that its holder is let
 * in: the owner's own (`member` null), or a member who is in the app now and whose account is neither suspended nor
 * removed. It is read with the row every time, so leaving, being removed from the app, a suspension or a closed account
 * ends what the member holds at once, revoked or not.
 */
export const memberIn = (t: string) => `(${t}.member IS NULL OR EXISTS (SELECT 1 FROM members m JOIN users mu ON mu.id = m.member
  WHERE m.app_id = ${t}.app_id AND m.owner = ${t}.owner AND m.member = ${t}.member AND m.ended IS NULL AND mu.suspended IS NULL AND mu.removed IS NULL))`;

/**
 * Runs an owner's batch for `member`, or for the owner's side when there is none. A member's rolls back, with a 401,
 * unless they are in the app as it runs: one who was let out after the request read their token writes nothing.
 */
export async function batchAs<T = unknown>(env: Env, owner: string, appId: string, member: string | undefined, statements: Batchable<'owned'>[]) {
  if (!member) return owned(env, owner).batch<T>(statements);
  const db = crossing(env, 'auth.member');
  const still = db
    .prepare(`SELECT CASE WHEN ${memberIn('t')} THEN 1 ELSE json_extract('{}', '${MEMBER_OUT}') END FROM (SELECT ?1 AS app_id, ?2 AS owner, ?3 AS member) t`)
    .bind(appId, owner, member);
  try {
    return (await db.batch<T>([still, ...statements])).slice(1);
  } catch (error) {
    throw asCoreError(error) ?? error;
  }
}

/** The condition on a token `t` that the agent it was made for, if one was, is still connected and reaches the app: a preview ends with its agent. */
const agentIn = (t: string) =>
  `(${t}.type <> 'preview' OR NOT EXISTS (SELECT 1 FROM agents g WHERE g.id = ${t}.actor_id AND (g.revoked IS NOT NULL OR g.paused IS NOT NULL OR NOT ${inReachSql('g', `${t}.app_id`)})))`;

/** What an app token's statements read: who the token is, for which app, and when it was last used. `member` is its holder when that is not the owner. */
export interface AppTokenRow {
  owner: string;
  app_id: string;
  type: 'installed' | 'preview';
  actor_id: string;
  actor_name: string;
  last_used: number | null;
  member: string | null;
}

/**
 * The statement that finds a live token of the app at this address, for a caller that runs it in a batch with others.
 * It is `appTokenActor`'s rule keyed by the app's slug and its owner's username instead of the app's id: the app must
 * be the token's own and its owner's and not in the trash, and the token neither revoked nor expired. `usedAppToken`
 * reads its first row.
 */
export const appTokenBySlug = (env: Env, hash: string, slug: string, username: string) =>
  crossing(env, 'auth.token-by-slug')
    .prepare(
      `SELECT t.owner, t.app_id, t.type, t.actor_id, t.actor_name, t.last_used, t.member FROM app_tokens t
     JOIN apps a ON a.id = t.app_id AND a.owner = t.owner AND a.deleted IS NULL JOIN users u ON u.id = a.owner
     WHERE t.token_hash = ? AND a.slug = ? AND u.username = ? AND u.suspended IS NULL AND u.removed IS NULL AND ${memberIn('t')} AND ${agentIn('t')} AND t.revoked IS NULL
       AND (t.expires IS NULL OR t.expires > ?)`,
    )
    .bind(hash, slug, username, Date.now());

/**
 * The live token's row, for the app `appId`, to its actor. An installed token's first use of each UTC day is written
 * here. A use is any request, also one the browser makes with nobody there, so it never counts the app as opened: that
 * is `auth.opened`. `platform` is the device the request came from, for the product counters.
 */
export async function usedAppToken(env: Env, hash: string, appId: string, row: AppTokenRow, platform: Platform) {
  const now = Date.now();
  const today = Math.floor(now / DAY_MS) * DAY_MS;
  // The product counters name the person who used the app: the member when there is one.
  if (row.type === 'installed') active(env, row.member ?? row.owner, platform, now);
  if (row.type === 'installed' && (row.last_used === null || row.last_used < today)) {
    // The day is checked again in the statement, so requests arriving together write once between them.
    await directory(env)
      .prepare('UPDATE app_tokens SET last_used = ?1, expires = ?2 WHERE token_hash = ?3 AND (last_used IS NULL OR last_used < ?4)')
      .bind(now, now + INSTALLED_TTL_MS + DAY_MS, hash, today)
      .run();
  }
  // A member acts under their account's id, which the owner knows them by in the app: the history and the export show the
  // actor's id to the owner, and the passkey that signed a member in is not theirs to see.
  const actor = { owner: row.owner, id: row.member ?? row.actor_id, name: row.actor_name, appId };
  if (row.type === 'preview') return { type: 'preview' as const, ...actor };
  return { type: 'app' as const, ...actor, ...(row.member !== null && { member: row.member }) };
}

/**
 * The installed tokens and the widgets' keys that still work on one of the session owner's apps, newest use first, each
 * with the id the owner names it by. 404 for an app that is not theirs. The id is a hash of the stored token hash: it
 * tells the rows apart without handing out their key, and it is only ever matched within the owner's own app. A device is
 * named as its owner named the passkey that signed it in, and by the token's actor where no passkey did. A member's
 * sign-in is theirs, not the owner's to list or end.
 */
async function appDevices(env: Env, session: Extract<Actor, { type: 'session' }>, appId: string) {
  if (!(await owned(env, session.owner).prepare('SELECT 1 FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL').bind(appId, session.owner).first()))
    throw new CoreError(404, 'not_found', 'No such app');
  const { results } = await directory(env)
    .prepare(
      `SELECT t.token_hash, CASE t.type WHEN 'widget' THEN 'widget' ELSE 'browser' END AS kind, COALESCE(p.name, t.actor_name) AS name, t.created, t.last_used FROM app_tokens t
     LEFT JOIN passkeys p ON p.id = t.actor_id AND p.owner = t.owner
     WHERE t.app_id = ? AND t.owner = ? AND t.member IS NULL AND t.type IN ('installed', 'widget') AND t.revoked IS NULL AND (t.expires IS NULL OR t.expires > ?)
     ORDER BY COALESCE(t.last_used, t.created) DESC, t.created DESC`,
    )
    .bind(appId, session.owner, Date.now())
    .all<{ token_hash: string } & Omit<DeviceView, 'id'>>();
  return Promise.all(
    results.map(async ({ token_hash, ...device }) => ({
      hash: token_hash,
      view: { id: await sha256Hex(token_hash), ...device } satisfies DeviceView,
    })),
  );
}

/**
 * A preview link's `?t=` opens the draft once. The first open spends it and mints the cookie's own token, which ends
 * when the link would have; the link, which sits in logs, browser history and tool transcripts, is then worth nothing.
 * One statement spends it, and finds the app by the host's slug and username inside that statement, so two opens racing
 * get one cookie between them and a bogus token costs the same one statement on every host. Null if it was spent,
 * expired or is not a live preview token for the app at this address.
 */
export async function exchangePreviewToken(env: Env, token: string, slug: string, username: string) {
  const now = Date.now();
  const spent = await crossing(env, 'auth.token')
    .prepare(
      `UPDATE app_tokens SET revoked = ? WHERE token_hash = ? AND type = 'preview' AND revoked IS NULL AND expires > ? AND ${agentIn('app_tokens')}
       AND EXISTS (SELECT 1 FROM apps a JOIN users u ON u.id = a.owner WHERE a.id = app_tokens.app_id AND a.owner = app_tokens.owner
         AND a.slug = ? AND u.username = ? AND a.deleted IS NULL AND u.suspended IS NULL AND u.removed IS NULL)
     RETURNING owner, app_id, actor_id, actor_name, expires`,
    )
    .bind(now, await sha256Hex(token), now, slug, username)
    .first<{ owner: string; app_id: string; actor_id: string; actor_name: string; expires: number }>();
  if (!spent) return null;
  const ttlMs = spent.expires - now;
  const cookie = await auth.issueAppToken(env, {
    owner: spent.owner,
    appId: spent.app_id,
    type: 'preview',
    actorId: spent.actor_id,
    actorName: spent.actor_name,
    ttlMs,
  });
  return { token: cookie, ttlMs };
}

/** Ends the repo tokens a limited agent holds for apps out of its reach, after the batch that took them away. */
async function endOutside(env: Env, owner: Owner, agentId: string) {
  const reach = await agentReach(env, owner, agentId);
  if (reach) await auth.endGitTokens(env, owner, agentId, reach);
}

export const auth: AuthCore = {
  async session(env, req) {
    const token = cookie(req, SESSION_COOKIE);
    if (!token) return null;
    const row = await directory(env)
      .prepare(
        'SELECT s.owner, u.username FROM sessions s JOIN users u ON u.id = s.owner WHERE s.token_hash = ? AND s.expires > ? AND u.suspended IS NULL AND u.removed IS NULL',
      )
      .bind(await storedSessionHash(env, token), Date.now())
      .first<{ owner: string; username: string | null }>();
    // One owner, one person: events read "You", and the id is the owner so it survives signing in again. A suspended
    // owner has no session until the admin lifts it, and a removed one has none at all, even from a token read before
    // the removal deleted it.
    if (!row) return null;
    active(env, row.owner, platformOf(req));
    return { type: 'session', owner: row.owner, id: row.owner, name: 'You', username: row.username ?? '' };
  },

  async appToken(env, req, appId) {
    const token = appCookie(req);
    return token ? appTokenActor(env, token, appId, platformOf(req)) : null;
  },

  async opened(env, token, appId) {
    const now = Date.now();
    // The day is checked in the statement, so pages that say it together count once between them. The token is the
    // directory's and the count the app's: a crossing. The count is the owner's own use, which their tips and `get_app`
    // read, so a member's token is marked after the count, by a statement of its own that the count never follows.
    const db = crossing(env, 'auth.opened');
    const hash = await sha256Hex(token);
    const mark = (holder: string) =>
      db
        .prepare(
          `UPDATE app_tokens SET opened = ?1 WHERE token_hash = ?2 AND app_id = ?3 AND type = 'installed' AND revoked IS NULL
           AND (opened IS NULL OR opened < ?4) AND ${holder}`,
        )
        .bind(now, hash, appId, Math.floor(now / DAY_MS) * DAY_MS);
    await db.batch([mark('member IS NULL'), openedStatement(db, appId, now), mark('member IS NOT NULL')]);
  },

  async issueAppToken(env, t) {
    const token = randomToken();
    const now = Date.now();
    if (t.type === 'preview') await newcomers.charge(env, t.owner, TOKEN_ROW);
    // Only an absent ttl takes the default: 90 days for an installed app, no end for a preview. 0 is already expired.
    const ttlMs = t.ttlMs ?? (t.type === 'installed' ? INSTALLED_TTL_MS : undefined);
    await directory(env)
      .prepare('INSERT INTO app_tokens (token_hash, owner, app_id, type, actor_id, actor_name, created, expires, member) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(
        await sha256Hex(token),
        t.owner,
        t.appId,
        t.type,
        t.actorId,
        t.actorName,
        now,
        ttlMs === undefined ? null : now + Math.max(0, ttlMs || 0),
        t.member ?? null,
      )
      .run();
    return token;
  },

  async revokeAppToken(env, owner, token) {
    const hash = await sha256Hex(token);
    const db = directory(env);
    await db.batch([
      db.prepare('UPDATE app_tokens SET revoked = ? WHERE token_hash = ? AND owner = ? AND revoked IS NULL').bind(Date.now(), hash, owner),
      db.prepare('DELETE FROM push_subscriptions WHERE owner = ? AND signin = ?').bind(owner, hash),
    ]);
  },

  async assertionOptions(env, purpose, owner) {
    // Sign-in knows no owner yet, so it names no passkey and the browser offers every one it holds for the RP.
    // That can include passkeys this Handroll cannot verify: one removed in Settings, or another environment's.
    // Where the owner is known, the browser is told their passkeys and offers only those.
    const known = owner
      ? (await directory(env).prepare('SELECT id, transports FROM passkeys WHERE owner = ?').bind(owner).all<{ id: string; transports: string | null }>())
          .results
      : [];
    const options = await generateAuthenticationOptions({
      rpID: rpId(env),
      userVerification: 'required',
      allowCredentials: known.map((p) => ({ id: p.id, transports: JSON.parse(p.transports ?? '[]') as WebAuthnCredential['transports'] })),
    });
    return { challengeId: await saveChallenge(env, options.challenge, purpose), options };
  },

  async verifyAssertion(env, challengeId, purpose, response, expectedOrigin) {
    const challenge = await takeChallenge(env, challengeId);
    const refused = new CoreError(401, 'unauthenticated', 'The passkey could not be verified');
    const assertion = response as AuthenticationResponseJSON;
    if (challenge.purpose !== purpose || typeof assertion?.id !== 'string') throw refused;
    const passkey = await directory(env)
      .prepare('SELECT id, owner, public_key, counter, transports FROM passkeys WHERE id = ?')
      .bind(assertion.id)
      .first<{ id: string; owner: string; public_key: ArrayBuffer | number[]; counter: number; transports: string | null }>();
    // The browser offered a passkey that is not in this Handroll: say so, since trying the same one again cannot work.
    if (!passkey) {
      const message = 'This Handroll does not know that passkey. Try again and choose a different one.';
      throw new CoreError(401, 'unauthenticated', message, { reason: 'unknown_passkey' });
    }
    const result = await verifyAuthenticationResponse({
      response: assertion,
      expectedChallenge: challenge.challenge,
      expectedOrigin,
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
    await directory(env)
      .prepare('UPDATE passkeys SET counter = ?, last_used = ? WHERE id = ?')
      .bind(result.authenticationInfo.newCounter, Date.now(), passkey.id)
      .run();
    return { owner: passkey.owner, passkeyId: passkey.id };
  },

  async registerAgent(env, a) {
    const id = crypto.randomUUID();
    const redirectUri = a.redirectUri ?? null;
    // Authorizing again replaced the earlier grant, so its row is dead too. The library replaces the grants of the same
    // owner and client, and for a client whose id every installation shares only those made from the same redirect
    // URI: this owner's other installations of it stay connected, and so do their rows. A row the owner revoked is not
    // one of these, so a revoked agent's routines and requests stay where the revoke left them.
    const replaced = `SELECT g.id FROM agents g WHERE g.revoked IS NULL AND ${sameAgentSql('g', { id: '?1', owner: '?2', client: '?3', shared: '?4', redirect: '?5' })}`;
    const params = [id, a.owner, a.clientId, +!!a.shared, redirectUri];
    const limited = a.reach ? JSON.stringify(a.reach) : null;
    const now = Date.now();
    // One batch, in this order, so an owner at the most agents they may have can authorize again a client they already
    // have, and is never one over.
    const db = crossing(env, 'auth.registerAgent');
    await db
      .batch([
        // The repo tokens and previews of the rows it replaces are the new row's, so that disconnecting it ends them.
        db
          .prepare(
            `UPDATE app_tokens SET actor_id = ?1 WHERE app_id IN (SELECT id FROM apps WHERE owner = ?2) AND type IN ('git', 'preview') AND actor_id IN (${replaced})`,
          )
          .bind(...params),
        // The same agent connecting again keeps what it did and what it asked for: the routines the rows it replaces hold,
        // and their approvals that still wait, are the new row's before those rows end. Nothing is left without a holder
        // in between, and an addition approved later goes to the connection that is live.
        db.prepare(`UPDATE routines SET agent_id = ?1 WHERE owner = ?2 AND agent_id IN (${replaced})`).bind(...params),
        db
          .prepare(`UPDATE approvals SET agent_id = ?1, agent_name = ?6 WHERE owner = ?2 AND status = 'pending' AND agent_id IN (${replaced})`)
          .bind(...params, a.name),
        // The apps ticked at consent. One that is not the owner's when this runs is left out: a demo's app that could not
        // be added, or one deleted since. One in the trash was not there to tick, so it stays if the agent had it.
        db
          .prepare(
            `INSERT INTO agent_apps (agent_id, app_id, owner) SELECT ?1, a.id, a.owner FROM apps a WHERE ?6 IS NOT NULL AND a.owner = ?2
               AND (a.id IN (SELECT value FROM json_each(?6))
                 OR (a.deleted IS NOT NULL AND a.id IN (SELECT app_id FROM agent_apps WHERE agent_id IN (${replaced}))))`,
          )
          .bind(...params, limited),
        db.prepare(`UPDATE agents SET revoked = ?6 WHERE id IN (${replaced})`).bind(...params, now),
        // A pause (src/core/reads.ts) outlasts connecting again, whatever name the agent comes back under.
        db
          .prepare(
            `INSERT INTO agents (id, owner, name, client_id, grant_id, redirect_uri, opens, created, limited, paused)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?10, (SELECT MAX(paused) FROM agents WHERE owner = ?2 AND client_id = ?4 AND revoked = ?8 AND (?9 = 0 OR redirect_uri = ?6)))`,
          )
          .bind(id, a.owner, a.name, a.clientId, a.grantId, redirectUri, a.opens ?? null, now, +!!a.shared, +(limited !== null)),
        // What the rows it replaces held of an app this one does not reach.
        ...letGo(env, a.owner, id, now),
        // After the insert, as every quota guard counts what its batch has written.
        ...(await quota.agentGuard(env, a.owner)),
      ])
      .catch((error: unknown) => {
        throw quotaRefused(error) ?? asCoreError(error) ?? error;
      });
    if (limited !== null) {
      await endOutside(env, a.owner, id);
      await endRefused(env, a.owner);
    }
    return { id };
  },

  async replacedReach(env, a) {
    const row = await owned(env, a.owner)
      .prepare(
        `SELECT ${reachSql('g')} AS reach FROM agents g WHERE g.owner = ?1 AND g.revoked IS NULL AND g.client_id = ?2 AND (?3 = 0 OR g.redirect_uri IS ?4)
         ORDER BY g.created DESC LIMIT 1`,
      )
      .bind(a.owner, a.clientId, +a.shared, a.redirectUri)
      .first<{ reach: string | null }>();
    return row ? reachOf(row.reach) : null;
  },

  async setReach(env, session, agentId, { seen, chosen }, assertion) {
    if (session.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can choose which apps an agent reaches');
    const db = owned(env, session.owner);
    const { results } = await db.prepare('SELECT id, deleted FROM apps WHERE owner = ?').bind(session.owner).all<{ id: string; deleted: number | null }>();
    const live = new Set(results.filter((a) => a.deleted === null).map((a) => a.id));
    if (chosen?.some((id) => !live.has(id)))
      throw new CoreError(422, 'invalid', 'One of those apps is not there any more. Load this page again.', { field: 'apps' });
    // An app in the trash is not there to tick or untick, so it stays in the list for when it is restored.
    const trashed = results.filter((a) => a.deleted !== null && seen?.includes(a.id)).map((a) => a.id);
    const next = chosen && [...new Set([...chosen, ...trashed])];
    if (widens(seen, next)) await freshTouch(env, session.owner, assertion);
    const now = Date.now();
    const list = JSON.stringify(next ?? []);
    try {
      await db.batch([
        // What the owner chose from is still what the agent has. So whether this widens was decided on the truth, and a page
        // left open brings nothing back.
        guard(
          db,
          `EXISTS (SELECT 1 FROM agents WHERE id = ?1 AND owner = ?2 AND revoked IS NULL AND limited = ?3)
           AND (SELECT COUNT(*) FROM agent_apps WHERE agent_id = ?1) = json_array_length(?4)
           AND (SELECT COUNT(*) FROM agent_apps WHERE agent_id = ?1 AND app_id IN (SELECT value FROM json_each(?4))) = json_array_length(?4)`,
          agentId,
          session.owner,
          +(seen !== null),
          JSON.stringify([...new Set(seen ?? [])]),
        ),
        db.prepare('UPDATE agents SET limited = ? WHERE id = ? AND owner = ?').bind(+(next !== null), agentId, session.owner),
        db.prepare('DELETE FROM agent_apps WHERE agent_id = ?1 AND app_id NOT IN (SELECT value FROM json_each(?2))').bind(agentId, list),
        db.prepare('INSERT OR IGNORE INTO agent_apps (agent_id, app_id, owner) SELECT ?1, value, ?3 FROM json_each(?2)').bind(agentId, list, session.owner),
        ...letGo(env, session.owner, agentId, now),
      ]);
    } catch (error) {
      if (!String(error).includes('malformed JSON')) throw asCoreError(error) ?? error;
      if (!(await db.prepare('SELECT 1 FROM agents WHERE id = ? AND owner = ? AND revoked IS NULL').bind(agentId, session.owner).first()))
        throw new CoreError(404, 'not_found', 'No such agent');
      throw new CoreError(409, 'conflict', 'What this agent can reach changed since you opened this page. Load it again.');
    }
    if (next) {
      await endOutside(env, session.owner, agentId);
      await endRefused(env, session.owner);
    }
  },

  async agentsFull(env, a) {
    // The agents that would stay: all but the ones `registerAgent` replaces.
    const staying = await owned(env, a.owner)
      .prepare('SELECT COUNT(*) AS n FROM agents WHERE owner = ?1 AND revoked IS NULL AND NOT (client_id = ?2 AND (?3 = 0 OR redirect_uri IS ?4))')
      .bind(a.owner, a.clientId, +a.shared, a.redirectUri)
      .first<number>('n');
    return staying! >= LIMITS.user_agents;
  },

  async keepGitToken(env, actor, appId, token) {
    // Checked and written in one statement, so a disconnect, a pause or a suspension either finds this row or stops it from being
    // made. The row is found by who holds it, never by a value someone presents: `git:<id>` is no sha-256.
    const done = await crossing(env, 'auth.keepGitToken')
      .prepare(
        `INSERT INTO app_tokens (token_hash, owner, app_id, type, actor_id, actor_name, created, expires)
         SELECT ?1, id, ?2, 'git', ?6, ?3, ?4, ?5 FROM users WHERE id = ?7 AND suspended IS NULL AND removed IS NULL
           AND (?8 = 0 OR EXISTS (SELECT 1 FROM agents WHERE id = ?6 AND owner = ?7 AND revoked IS NULL AND paused IS NULL AND ${inReachSql('agents', '?2')}))`,
      )
      .bind(`git:${token.id}`, appId, actor.name, Date.now(), token.expires, actor.id, actor.owner, +(actor.type === 'agent'))
      .run();
    return done.meta.changes > 0;
  },

  async endGitTokens(env, owner, agentId, kept = []) {
    try {
      const held = [...(await auth.gitTokens(env, owner, agentId))].filter(([appId]) => !kept.includes(appId));
      await Promise.all(held.map(([appId, ids]) => repos.endTokens(env, owner, appId, ids)));
    } catch (error) {
      console.error('auth.endGitTokens failed', error);
    }
  },

  async gitTokens(env, owner, agentId) {
    const { results } = await crossing(env, 'auth.gitTokens')
      .prepare(
        `SELECT app_id, substr(token_hash, 5) AS id FROM app_tokens
         WHERE app_id IN (SELECT id FROM apps WHERE owner = ?1) AND type = 'git' AND (?2 IS NULL OR actor_id = ?2) AND expires > ?3`,
      )
      .bind(owner, agentId ?? null, Date.now())
      .all<{ app_id: string; id: string }>();
    const byApp = new Map<string, string[]>();
    for (const { app_id, id } of results) byApp.set(app_id, [...(byApp.get(app_id) ?? []), id]);
    return byApp;
  },

  async purgeTokens(env, now) {
    // A preview or repo token and a widget's one-time code go as soon as their time is up: more are made all the time, and
    // none can be used again.
    const done = await directory(env)
      .prepare("DELETE FROM app_tokens WHERE expires < ?1 OR revoked < ?1 OR (type IN ('preview', 'git', 'widget_link') AND expires <= ?2)")
      .bind(now - PURGE_AFTER_MS, now)
      .run();
    return done.meta.changes;
  },

  async devices(env, session, appId) {
    return (await appDevices(env, session, appId)).map((d) => d.view);
  },

  async endDevice(env, session, appId, deviceId) {
    const device = (await appDevices(env, session, appId)).find((d) => d.view.id === deviceId);
    if (!device) throw new CoreError(404, 'not_found', 'No such device. It may have been signed out already.');
    const db = directory(env);
    await db.batch([
      db.prepare('UPDATE app_tokens SET revoked = ? WHERE token_hash = ? AND revoked IS NULL').bind(Date.now(), device.hash),
      dropUnsigned(db, 'owner = ? AND app_id = ? AND member IS NULL', session.owner, appId),
    ]);
  },
};

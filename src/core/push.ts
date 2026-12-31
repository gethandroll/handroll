// Web Push (RFC 8030) with VAPID (RFC 8292) and aes128gcm payload encryption (RFC 8291), on WebCrypto alone.
// One mechanism, two uses: the super app's subscriptions (app_id NULL) hear that an approval waits; an app's
// subscriptions hear what an agent sends from it. All SQL for it is here.
import * as Effect from 'effect/Effect';
import {
  CoreError,
  LIMITS,
  type Actor,
  type CheckedNotification,
  type NotificationInput,
  type PushCore,
  type PushDevice,
  type PushResult,
  type PushSubscriptionInput,
} from '../contract';
import { approvalHeadline } from '../headline';
import { notifyUnreached } from './counters';
import { memberIn, originOf, sha256Hex } from './auth';
import { apns } from './apns';
import { b64url } from './base64';
import { mustBeRunning, storedGrants } from './scripts';
import { appHost, superHost, vapidSubject } from '../host';
import { call, run } from './effect';
import { crossing, directory, owned, type Batchable, type Handle } from './db';
import { appNotFound, reaches } from './reach';

const MAX_DEVICES = 10; // per app and person: a runaway page cannot grow the fan-out
const MAX_TTL = 86_400; // seconds: the longest a push service holds a message for a device that is off, and the default
const URGENCIES = ['very-low', 'low', 'normal', 'high'];
const DEFAULT_URGENCY = 'high';
const SEND_TIMEOUT_MS = 10_000; // one device; its fetch is aborted then
const LIMIT = 20; // notifications per app in any WINDOW_MS
const WINDOW_MS = 86_400_000;
// A notification's event. The first half says nothing the second does not: it is the condition of the index
// `events_notify`, word for word, without which SQLite reads every event of the app to count these.
const NOTIFIED = "action IN ('app.notify', 'app.notify_unreached') AND action = 'app.notify'";
const MAX_TITLE = 80;
const MAX_BODY = 240;
const MAX_URL = 200;
const MAX_BADGE = 9999;
const REASON_CHARS = 140;
/**
 * The push services browsers actually use, by host. A subscription naming any other host is refused, so an app's
 * code cannot turn the Worker into a signed POST to an address of its choosing. `.test` names (RFC 6761) never
 * resolve on the internet; they are the tests' stand-in push service.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge on Android, Samsung Internet, Opera, Brave
  /^jmt17\.google\.com$/, // Chromium: its subscriptions name this host, with the same /fcm/send path
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, // Firefox
  /^([a-z0-9-]+\.)*push\.apple\.com$/, // Safari and installed web apps on iPhone and Mac
  /^([a-z0-9-]+\.)*notify\.windows\.com$/, // Edge on Windows
  /^([a-z0-9-]+\.)+test$/,
];
export const isPushHost = (hostname: string) => PUSH_HOSTS.some((re) => re.test(hostname));

type Row = { id: string; endpoint: string; p256dh: string; auth: string };
type DeviceRow = { endpoint: string; created: number; last_ok: number | null; failed: number | null };

type Bytes = Uint8Array<ArrayBuffer>;

const invalid = (field: string, message: string) => new CoreError(422, 'invalid', message, { field });
const text = (s: string) => new TextEncoder().encode(s);
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const join = (...parts: Bytes[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
};

/** A path of the super app (`appId` null) or of an app, as the address the iOS app opens on a tap. */
async function absolute(env: Env, appId: string | null, path: string) {
  if (!appId) return `${originOf(superHost(env))}${path}`;
  const app = await crossing(env, 'push.address')
    .prepare('SELECT a.slug, u.username FROM apps a JOIN users u ON u.id = a.owner WHERE a.id = ?')
    .bind(appId)
    .first<{ slug: string; username: string }>();
  return app ? `${originOf(appHost(env, app.slug, app.username))}${path}` : `${originOf(superHost(env))}/`;
}

// ---- scope -------------------------------------------------------------------

/** The session manages the super app (`appId` null); an installed app manages itself. Another owner's app does not exist,
 * and to an installed app nor does any app but its own. */
async function scoped(env: Env, actor: Actor, appId: string | null) {
  if (appId !== null && actor.type !== 'session' && 'appId' in actor && actor.appId !== appId) throw new CoreError(404, 'not_found', 'No such app');
  if (
    appId !== null &&
    (!reaches(actor, appId) ||
      !(await owned(env, actor.owner).prepare('SELECT 1 FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL').bind(appId, actor.owner).first()))
  )
    throw appNotFound(actor, 'No such app');
  const ok = actor.type === 'session' ? appId === null : actor.type === 'app' && actor.appId === appId;
  if (!ok)
    throw new CoreError(
      403,
      'forbidden',
      actor.type === 'session'
        ? 'The owner manages notifications for the super app only'
        : 'Only the owner, or the installed app itself, can manage its notifications',
    );
}

/**
 * Whose devices an actor manages: a member's own (their `users.id`), or the owner's (null). Only an installed app's
 * token held by a member names one; a member subscribes on the app's host alone.
 */
const holderOf = (actor: Actor) => (actor.type === 'app' ? (actor.member ?? null) : null);

/**
 * Drops the subscriptions that `whose` picks and whose sign-in is gone: for the end of a batch that ended sign-ins. One
 * whose sign-in ran out or was never written down goes too, since nothing says it was not one of those ended. A browser
 * that is still signed in subscribes again the next time it opens.
 */
export const dropUnsigned = <S extends 'directory' | 'crossing'>(db: Handle<S>, whose: string, ...binds: string[]) =>
  db
    .prepare(
      `DELETE FROM push_subscriptions WHERE ${whose} AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.token_hash = push_subscriptions.signin)
       AND NOT EXISTS (SELECT 1 FROM app_tokens t WHERE t.token_hash = push_subscriptions.signin AND t.revoked IS NULL)`,
    )
    .bind(...binds);

/**
 * The devices that hear a notification, while the owner is not suspended: the owner's, and those of members who are in the app now. Built when it is
 * asked for, as src/core/auth.ts, which this module and its own imports need, is still loading when this one is.
 */
const listening = () => `SELECT s.id, s.endpoint, s.p256dh, s.auth FROM push_subscriptions s JOIN users u ON u.id = s.owner AND u.suspended IS NULL
  WHERE s.owner = ? AND s.app_id IS ? AND ${memberIn('s')}`;

// ---- encryption: RFC 8291 -----------------------------------------------------

const hkdf = async (salt: Bytes, ikm: ArrayBuffer | Bytes, info: Bytes, bits: number) =>
  crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), bits);

/** One aes128gcm record: salt, record size, our one-time public key, then the sealed payload. */
async function encrypt(payload: Bytes, p256dh: Bytes, auth: Bytes) {
  const ours = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])) as CryptoKeyPair;
  const ourPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ours.publicKey));
  const theirs = await crypto.subtle.importKey('raw', p256dh, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, ours.privateKey, 256);
  const ikm = await hkdf(auth, shared, join(text('WebPush: info\0'), p256dh, ourPublic), 256);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, text('Content-Encoding: aes128gcm\0'), 128), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, ikm, text('Content-Encoding: nonce\0'), 96);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(payload, new Uint8Array([2]))); // 0x02: the last record, no padding
  return join(salt, new Uint8Array([0, 0, 16, 0, ourPublic.length]), ourPublic, new Uint8Array(sealed)); // record size 4096
}

// ---- VAPID: RFC 8292 -----------------------------------------------------------

/** Signs `Authorization` headers, one token per push service. */
async function vapid(env: Env) {
  const pub = unb64url(env.VAPID_PUBLIC_KEY);
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', d: env.VAPID_PRIVATE_KEY, x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33, 65)) },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const tokens = new Map<string, string>();
  return async (endpoint: string) => {
    const aud = new URL(endpoint).origin;
    if (!tokens.has(aud)) {
      const claims = `${b64url(text(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))}.${b64url(text(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: vapidSubject(env) })))}`;
      tokens.set(aud, `${claims}.${b64url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(claims)))}`);
    }
    return `vapid t=${tokens.get(aud)}, k=${env.VAPID_PUBLIC_KEY}`;
  };
}

// ---- the core ------------------------------------------------------------------

const device = async (r: DeviceRow): Promise<PushDevice> => ({
  endpoint_hash: await sha256Hex(r.endpoint),
  created: r.created,
  last_ok: r.last_ok,
  failed: r.failed,
});

/** A path on the app's own origin, returned in its plain form: a notification's `url` and a shortcut's. */
export function appPath(url: unknown, field = 'url') {
  const bad = invalid(field, `${field} is a path within the app, like "/" or "/recipes/3"`);
  if (typeof url !== 'string' || url.length > MAX_URL || !url.startsWith('/') || url.startsWith('//') || url.includes('\\')) throw bad;
  const base = new URL('https://app.invalid');
  const parsed = new URL(url, base);
  if (parsed.origin !== base.origin) throw bad; // the parser drops control characters, so "/\t/host" is another site
  const path = parsed.pathname + parsed.search + parsed.hash;
  if (path.startsWith('//')) throw bad; // dot segments resolve: "/.//host" and "/%2e//host" become "//host", another site
  return path;
}

const decode = (field: string, value: unknown, length: number) => {
  try {
    const bytes = unb64url(String(value));
    if (bytes.length === length) return bytes;
  } catch {}
  throw invalid(field, `${field} is ${length} bytes, base64url`);
};

/** What a notification asks for, checked: the same rules for an agent, a script and a script's dry run. */
export function checkNotification(input: unknown): CheckedNotification {
  const { title, body, url, ttl, urgency, badge } = (input ?? {}) as Partial<NotificationInput>;
  if (typeof title !== 'string' || !title.trim() || title.length > MAX_TITLE) throw invalid('title', `title is required, at most ${MAX_TITLE} characters`);
  if (typeof body !== 'string' || body.length > MAX_BODY) throw invalid('body', `body is text, at most ${MAX_BODY} characters`);
  if (ttl !== undefined && (!Number.isInteger(ttl) || ttl < 0 || ttl > MAX_TTL)) throw invalid('ttl', `ttl is whole seconds, 0 to ${MAX_TTL}`);
  if (urgency !== undefined && !URGENCIES.includes(urgency)) throw invalid('urgency', `urgency is one of ${URGENCIES.map((u) => `"${u}"`).join(', ')}`);
  if (badge !== undefined && (!Number.isInteger(badge) || badge < 0 || badge > MAX_BADGE)) throw invalid('badge', `badge is a whole number, 0 to ${MAX_BADGE}`);
  return {
    title: title.trim(),
    body,
    url: appPath(url ?? '/'),
    ttl: ttl ?? MAX_TTL,
    urgency: urgency ?? DEFAULT_URGENCY,
    ...(badge !== undefined && { badge }),
  };
}

export const push: PushCore = {
  async subscribe(env, actor, appId, sub, signin = null) {
    await scoped(env, actor, appId);
    const { endpoint, keys } = (sub ?? {}) as Partial<PushSubscriptionInput>;
    let url: URL | null = null;
    try {
      url = new URL(String(endpoint));
    } catch {}
    if (typeof endpoint !== 'string' || endpoint.length > 2048 || url?.protocol !== 'https:')
      throw invalid('endpoint', "endpoint is the https URL of the browser's push service");
    if (url.port || url.username || url.password || !isPushHost(url.hostname))
      throw invalid('endpoint', 'endpoint is not the address of a browser push service (Google, Mozilla, Apple or Microsoft)');
    if (decode('keys.p256dh', keys?.p256dh, 65)[0] !== 4) throw invalid('keys.p256dh', 'keys.p256dh is an uncompressed P-256 key');
    decode('keys.auth', keys?.auth, 16);
    const people = directory(env);
    const member = holderOf(actor);
    const holder = await people
      .prepare('SELECT owner, app_id, member FROM push_subscriptions WHERE endpoint = ?')
      .bind(endpoint)
      .first<{ owner: string; app_id: string | null; member: string | null }>();
    // A browser makes a new endpoint for each origin, so one held by another app or owner was not this device's to give.
    // Within one app it was: a device handed from one person to another moves to whoever turns notifications on now.
    if (holder && (holder.owner !== actor.owner || holder.app_id !== appId))
      throw new CoreError(409, 'conflict', 'That push subscription belongs to another app. Subscribe again from this app.');
    const known = holder?.member === member;
    const count = await people
      .prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE owner = ? AND app_id IS ? AND member IS ?')
      .bind(actor.owner, appId, member)
      .first<number>('n');
    if (!known && count! >= MAX_DEVICES)
      throw new CoreError(409, 'conflict', `At most ${MAX_DEVICES} devices can get notifications. Turn them off on one you no longer use first.`);
    // An upsert, never an UPDATE: the database checks on insert that a member named is in the app, and refuses it
    // ('not a member') for someone who has left. One whose sign-in ended since the request began writes nothing.
    const row = await people
      .prepare(
        `INSERT INTO push_subscriptions (id, owner, app_id, endpoint, p256dh, auth, created, member, signin)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE ?9 IS NULL OR EXISTS (SELECT 1 FROM sessions WHERE token_hash = ?9)
         OR EXISTS (SELECT 1 FROM app_tokens WHERE token_hash = ?9 AND revoked IS NULL)
       ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, failed = NULL, failure = NULL, member = excluded.member,
         signin = excluded.signin
       WHERE push_subscriptions.owner = excluded.owner AND push_subscriptions.app_id IS excluded.app_id
       RETURNING endpoint, created, last_ok, failed`,
      )
      .bind(crypto.randomUUID(), actor.owner, appId, endpoint, keys!.p256dh, keys!.auth, Date.now(), member, signin)
      .first<DeviceRow>();
    if (!row) {
      // Taken by another app between the check and the write, which kept the row as it was; or the sign-in ended.
      const taken = await people
        .prepare('SELECT 1 FROM push_subscriptions WHERE endpoint = ? AND NOT (owner = ? AND app_id IS ?)')
        .bind(endpoint, actor.owner, appId)
        .first();
      if (taken) throw new CoreError(409, 'conflict', 'That push subscription belongs to another app. Subscribe again from this app.');
      throw new CoreError(401, 'unauthenticated', 'Sign in first');
    }
    return device(row);
  },

  async unsubscribe(env, actor, appId, endpoint) {
    await scoped(env, actor, appId);
    await directory(env)
      .prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND owner = ? AND app_id IS ? AND member IS ?')
      .bind(String(endpoint), actor.owner, appId, holderOf(actor))
      .run();
  },

  async list(env, actor, appId) {
    await scoped(env, actor, appId);
    const { results } = await directory(env)
      .prepare('SELECT endpoint, created, last_ok, failed FROM push_subscriptions WHERE owner = ? AND app_id IS ? AND member IS ? ORDER BY created')
      .bind(actor.owner, appId, holderOf(actor))
      .all<DeviceRow>();
    return Promise.all(results.map(device));
  },

  async send(env, owner, appId, payload, { ttl = MAX_TTL, urgency = DEFAULT_URGENCY } = {}) {
    // The iOS app's devices get every notification of their owner's, the super app's and each app's alike, so they are
    // sent to whether or not a browser is subscribed. Their tap opens an address, so the path is made absolute here.
    const native = await apns.send(env, owner, { ...payload, url: await absolute(env, appId, payload.url) }, { ttl, urgency });
    const people = directory(env);
    const { results } = await people.prepare(listening()).bind(owner, appId).all<Row>();
    const result: PushResult = {
      devices: results.length + native.devices,
      sent: native.sent,
      failed: native.failed,
      removed: native.removed,
    };
    if (!results.length) return result;
    const body = text(JSON.stringify(payload));
    const authorize = await vapid(env);
    const now = Date.now();
    // Every device at once (at most MAX_DEVICES), each cut off at SEND_TIMEOUT_MS. A device's failure is its own
    // outcome, never an error, so one device that is down never stops the others.
    const outcomes = await run(
      Effect.forEach(
        results,
        (sub) =>
          call(async (signal) => {
            const res = await fetch(sub.endpoint, {
              method: 'POST',
              headers: {
                authorization: await authorize(sub.endpoint),
                'content-encoding': 'aes128gcm',
                'content-type': 'application/octet-stream',
                ttl: String(ttl),
                urgency,
              },
              body: await encrypt(body, unb64url(sub.p256dh), unb64url(sub.auth)),
              signal,
            });
            await res.body?.cancel();
            return res.ok ? ('sent' as const) : res.status === 404 || res.status === 410 ? ('removed' as const) : `The push service answered ${res.status}`;
          }).pipe(
            // The words fetch gives when its signal times out, as AbortSignal.timeout made it say.
            Effect.timeoutOrElse({ duration: SEND_TIMEOUT_MS, orElse: () => Effect.succeed('The operation was aborted due to timeout') }),
            Effect.catch(({ cause }) => Effect.succeed(cause instanceof Error ? cause.message.slice(0, 200) : 'The push service could not be reached')),
            Effect.map((outcome) => ({ sub, outcome })),
          ),
        { concurrency: 'unbounded' },
      ),
    );
    const statements: Batchable<'directory'>[] = outcomes.map(({ sub, outcome }) => {
      if (outcome === 'sent') {
        result.sent++;
        return people.prepare('UPDATE push_subscriptions SET last_ok = ?, failed = NULL, failure = NULL WHERE id = ?').bind(now, sub.id);
      }
      if (outcome === 'removed') {
        result.removed++;
        return people.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(sub.id);
      }
      result.failed++;
      return people.prepare('UPDATE push_subscriptions SET failed = ?, failure = ? WHERE id = ?').bind(now, outcome, sub.id);
    });
    await people.batch(statements);
    return result;
  },

  async notify(env, actor, appId, input) {
    if (actor.type !== 'agent' && actor.type !== 'script')
      throw new CoreError(403, 'forbidden', "Only a connected agent or the app's script sends notifications from an app");
    // A script speaks for its own app only, and only if the owner granted it: the stored grants decide, not the caller.
    // To a script, any app but its own does not exist.
    if (actor.type === 'script' && actor.appId !== appId) throw new CoreError(404, 'not_found', 'No such app');
    if (actor.type === 'script' && !(await storedGrants(env, actor.owner, appId)).notify)
      throw new CoreError(403, 'forbidden', 'this script may not send notifications');
    const { title, body, url, ttl, urgency, badge } = checkNotification(input);
    const db = owned(env, actor.owner);
    if (!reaches(actor, appId) || !(await db.prepare('SELECT 1 FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL').bind(appId, actor.owner).first()))
      throw appNotFound(actor, 'No such app');
    if (actor.type === 'script') await mustBeRunning(env, actor);

    // Nobody subscribed: nothing to send, so nothing is taken from either limit. That it reached nobody is noted once, until a
    // notification is sent again, so the app's attention can tell its owner and agents (src/core/attention.ts). The
    // counter is written only when that note is, so a run of unreached notifications counts once.
    if (!(await directory(env).prepare(`${listening()} LIMIT 1`).bind(actor.owner, appId).first()) && !(await apns.count(env, actor.owner))) {
      const noted = await db
        .prepare(
          `INSERT INTO events (owner, app_id, actor_type, actor_id, actor_name, action, after, created, run_id)
         SELECT ?1, ?2, ?3, ?4, ?5, 'app.notify_unreached', ?6, ?7, NULL
         WHERE (SELECT action FROM events WHERE app_id = ?2 AND action IN ('app.notify', 'app.notify_unreached') ORDER BY id DESC LIMIT 1)
           IS NOT 'app.notify_unreached'`,
        )
        .bind(actor.owner, appId, actor.type, actor.id, actor.name, JSON.stringify({ title }), Date.now())
        .run();
      if (noted.meta.changes === 1) notifyUnreached(env, actor.owner, appId);
      return { devices: 0, sent: 0, failed: 0, removed: 0 };
    }

    // Each limit is checked and counted in one statement, and both in one batch: two calls at once cannot both take
    // the last place, and a notification one limit refuses takes nothing from the other. The app's limit is the
    // `app.notify` events of the last 24 hours; the owner's is the `usage` row keyed `owner:<owner id>` for the UTC day.
    const now = Date.now();
    const since = now - WINDOW_MS;
    const took = (whose: 'app' | 'owner') => db.prepare(`SELECT CASE changes() WHEN 1 THEN 1 ELSE json_extract('{}', 'spent:${whose}') END`);
    const refused = await db
      .batch([
        db
          .prepare(
            `INSERT INTO events (owner, app_id, actor_type, actor_id, actor_name, action, after, created, run_id)
         SELECT ?1, ?2, ?3, ?4, ?5, 'app.notify', ?6, ?7, ?10
         WHERE (SELECT COUNT(*) FROM events WHERE app_id = ?2 AND ${NOTIFIED} AND created > ?8) < ?9`,
          )
          .bind(actor.owner, appId, actor.type, actor.id, actor.name, JSON.stringify({ title }), now, since, LIMIT, actor.type === 'script' ? actor.run : null),
        took('app'),
        db
          .prepare(
            "INSERT INTO usage (app_id, day, counter, n) VALUES (?, ?, 'notify', 1) ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + 1 WHERE n < ?",
          )
          .bind(`owner:${actor.owner}`, new Date(now).toISOString().slice(0, 10), LIMITS.user_notifications_per_day),
        took('owner'),
      ])
      .then(
        () => null,
        (error: unknown) => {
          const whose = /spent:(app|owner)/.exec(String(error))?.[1];
          if (!whose) throw error;
          return whose;
        },
      );
    if (refused === 'owner') {
      const day = 86_400_000;
      throw new CoreError(
        409,
        'conflict', // as at the app's own limit, so a script catches one code
        `This account's apps have sent the ${LIMITS.user_notifications_per_day} notifications one account may send in a day. The count starts again at 00:00 UTC. Do not retry sooner.`,
        { limit: LIMITS.user_notifications_per_day, used: LIMITS.user_notifications_per_day, resets: Math.floor(now / day) * day + day },
      );
    }
    if (refused === 'app') {
      const oldest = (await db
        .prepare(`SELECT MIN(created) AS at FROM events WHERE app_id = ? AND ${NOTIFIED} AND created > ?`)
        .bind(appId, since)
        .first<number>('at'))!;
      const again = oldest + WINDOW_MS;
      throw new CoreError(
        409,
        'conflict',
        `This app has used its ${LIMIT} notifications for the last 24 hours. It can send again from ${new Date(again).toISOString()} (in about ${Math.max(1, Math.ceil((again - Date.now()) / 60_000))} minutes). Do not retry sooner.`,
      );
    }
    return push.send(env, actor.owner, appId, { title, body, url, ...(badge !== undefined && { badge }) }, { ttl, urgency });
  },

  async notifyApproval(env, owner, approval) {
    try {
      const name = approval.app_id ? await owned(env, owner).prepare('SELECT name FROM apps WHERE id = ?').bind(approval.app_id).first<string>('name') : null;
      const reason = approval.reason.replace(/\s+/g, ' ').trim();
      await push.send(env, owner, null, {
        title: approvalHeadline(approval.agent_name, approval.payload, name ?? undefined),
        body: reason.length > REASON_CHARS ? `${reason.slice(0, REASON_CHARS - 1)}…` : reason || 'Tap to see what it wants to do.',
        url: `/approvals/${approval.id}`,
      });
    } catch (error) {
      console.error('approval push failed', error);
    }
  },

  async notifyLive(env, owner, { id, slug, name }) {
    try {
      await push.send(env, owner, null, {
        title: `${name} is live`,
        body: 'Open it, or add it to your phone.',
        url: `/apps/${slug}`,
        icon: `/s/apps/${id}/icon.png`,
      });
    } catch (error) {
      console.error('first version push failed', error);
    }
  },
};

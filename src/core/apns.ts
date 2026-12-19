// The iOS app's notifications, through Apple's push service (APNs). All SQL for `native_push_devices` is here.
import * as Effect from 'effect/Effect';
import { CoreError, type ApnsCore, type NativeDeviceInput, type PushResult } from '../contract';
import { directory } from './db';
import { call, run } from './effect';

const MAX_DEVICES = 10; // per owner, counting only devices whose session lives
const DAY_SECONDS = 86_400; // how long Apple holds a notification for an unreachable device, when the caller names no lifetime
const SEND_TIMEOUT_MS = 10_000; // one device; its fetch is aborted then
const MAX_FAILURE = 200;
const TOKEN_REFRESH_MS = 30 * 60_000; // Apple refuses a new provider token within 20 minutes of the last and an old one after 60
const TOKEN = /^[0-9a-f]{1,200}$/;
const ENVIRONMENTS = ['production', 'sandbox'];

type DeviceRow = { id: string; token: string; bundle_id: string; environment: string };

const invalid = (field: string, message: string) => new CoreError(422, 'invalid', message, { field });
const text = (s: string) => new TextEncoder().encode(s);
const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** The bundle IDs `IOS_APP_IDS` names: each entry is `<team ID>.<bundle ID>`, and a team ID has no dot. */
const bundleIds = (env: Env) =>
  env.IOS_APP_IDS.split(',')
    .map((id) => id.trim())
    .filter((id) => id.includes('.'))
    .map((id) => id.slice(id.indexOf('.') + 1));

const configured = (env: Env) => !!(env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID);

/** The provider token, kept for the isolate's life: Apple limits how often a new one may be made. */
let cached: { key: string; iat: number; jwt: string } | undefined;

async function providerToken(env: Env) {
  const key = `${env.APNS_TEAM_ID}\n${env.APNS_KEY_ID}\n${env.APNS_KEY}`;
  const now = Date.now();
  if (cached?.key === key && now - cached.iat < TOKEN_REFRESH_MS) return cached.jwt;
  // The .p8 file's PEM, which a secret may hold with its line breaks written as `\n`.
  const der = Uint8Array.from(atob(env.APNS_KEY!.replace(/-----[^-]+-----/g, '').replace(/\\n|\s/g, '')), (c) => c.charCodeAt(0));
  const signing = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const claims = `${b64url(text(JSON.stringify({ alg: 'ES256', kid: env.APNS_KEY_ID })))}.${b64url(text(JSON.stringify({ iss: env.APNS_TEAM_ID, iat: Math.floor(now / 1000) })))}`;
  const jwt = `${claims}.${b64url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signing, text(claims)))}`;
  cached = { key, iat: now, jwt };
  return jwt;
}

/** The reasons of a 400 that name a device token Apple will not deliver to, as `reasonOf` writes them. */
const GONE = [': BadDeviceToken', ': DeviceTokenNotForTopic'];

/** What Apple said was wrong, from its `{"reason": ...}` body. */
async function reasonOf(res: Response) {
  const reason = await res.json<{ reason?: unknown }>().then(
    (body) => body?.reason,
    () => undefined,
  );
  return typeof reason === 'string' ? `: ${reason.slice(0, MAX_FAILURE)}` : '';
}

const live = 'JOIN sessions s ON s.token_hash = d.session WHERE d.owner = ? AND s.expires > ?';

export const apns: ApnsCore = {
  async register(env, session, input) {
    const { token, bundle_id, environment } = (input ?? {}) as Partial<NativeDeviceInput>;
    if (typeof bundle_id !== 'string' || !bundleIds(env).includes(bundle_id)) throw invalid('bundle_id', 'bundle_id is not an app this Handroll serves');
    if (typeof token !== 'string' || !TOKEN.test(token)) throw invalid('token', 'token is the device token as lowercase hex');
    if (typeof environment !== 'string' || !ENVIRONMENTS.includes(environment)) throw invalid('environment', 'environment is "production" or "sandbox"');
    const db = directory(env);
    // The count and the write are one statement: two registrations at once cannot both take the last place. A device
    // already held is left out of the count, so it can always be registered again.
    const row = await db
      .prepare(
        `INSERT INTO native_push_devices (id, owner, session, token, bundle_id, environment, created)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
         WHERE (SELECT COUNT(*) FROM native_push_devices d JOIN sessions s ON s.token_hash = d.session
                WHERE d.owner = ?2 AND d.token != ?4 AND s.expires > ?7) < ?8
         ON CONFLICT (token) DO UPDATE SET owner = excluded.owner, session = excluded.session, bundle_id = excluded.bundle_id,
           environment = excluded.environment, failed = NULL, failure = NULL
         RETURNING id`,
      )
      .bind(crypto.randomUUID(), session.owner, session.hash, token, bundle_id, environment, Date.now(), MAX_DEVICES)
      .first<string>('id');
    if (!row) throw new CoreError(409, 'conflict', `At most ${MAX_DEVICES} devices can get notifications. Sign out on one you no longer use first.`);
    return { id: row };
  },

  async remove(env, session, token, registeredUnder = session.hash) {
    await directory(env).prepare('DELETE FROM native_push_devices WHERE token = ? AND session = ?').bind(String(token), registeredUnder).run();
  },

  async count(env, owner) {
    return (await directory(env).prepare(`SELECT COUNT(*) AS n FROM native_push_devices d ${live}`).bind(owner, Date.now()).first<number>('n')) ?? 0;
  },

  async send(env, owner, payload, { ttl = DAY_SECONDS, urgency } = {}) {
    const result: PushResult = { devices: 0, sent: 0, failed: 0, removed: 0 };
    if (!configured(env)) return result;
    const db = directory(env);
    const { results } = await db
      .prepare(`SELECT d.id, d.token, d.bundle_id, d.environment FROM native_push_devices d ${live}`)
      .bind(owner, Date.now())
      .all<DeviceRow>();
    if (!results.length) return result;
    result.devices = results.length;
    const body = JSON.stringify({
      aps: { alert: { title: payload.title, body: payload.body }, sound: 'default', ...(payload.badge !== undefined && { badge: payload.badge }) },
      url: payload.url,
    });
    const expiration = ttl === 0 ? 0 : Math.floor(Date.now() / 1000) + ttl;
    const now = Date.now();
    // One provider token for the whole send, made before any device is tried: Apple refuses a token that changes more
    // often than every 20 minutes. Each device's call awaits it, so a bad key fails each device and throws nothing.
    const token = providerToken(env);
    token.catch(() => {});
    // Every device at once, each cut off at SEND_TIMEOUT_MS. A device's failure is its own outcome, never an error.
    const outcomes = await run(
      Effect.forEach(
        results,
        (device) =>
          call(async (signal) => {
            const res = await fetch(
              `https://${device.environment === 'sandbox' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com'}/3/device/${device.token}`,
              {
                method: 'POST',
                headers: {
                  authorization: `bearer ${await token}`,
                  'apns-topic': device.bundle_id,
                  'apns-push-type': 'alert',
                  'apns-expiration': String(expiration),
                  'apns-priority': urgency === 'high' ? '10' : '5',
                  'content-type': 'application/json',
                },
                body,
                signal,
              },
            );
            if (res.ok) {
              await res.body?.cancel();
              return 'sent' as const;
            }
            if (res.status === 410) {
              await res.body?.cancel();
              return 'removed' as const;
            }
            const reason = await reasonOf(res);
            // A token Apple will never deliver to again is removed, as a 410 is.
            if (res.status === 400 && GONE.includes(reason)) return 'removed' as const;
            // A provider token Apple refuses is made again on the next send.
            if (res.status === 403 && reason.endsWith('ProviderToken')) cached = undefined;
            return `APNs answered ${res.status}${reason}`;
          }).pipe(
            Effect.timeoutOrElse({ duration: SEND_TIMEOUT_MS, orElse: () => Effect.succeed('The operation was aborted due to timeout') }),
            Effect.catch(({ cause }) => Effect.succeed(cause instanceof Error ? cause.message.slice(0, MAX_FAILURE) : 'APNs could not be reached')),
            Effect.map((outcome) => ({ device, outcome })),
          ),
        { concurrency: 'unbounded' },
      ),
    );
    const statements = outcomes.map(({ device, outcome }) => {
      if (outcome === 'sent') {
        result.sent++;
        return db.prepare('UPDATE native_push_devices SET last_ok = ?, failed = NULL, failure = NULL WHERE id = ?').bind(now, device.id);
      }
      if (outcome === 'removed') {
        result.removed++;
        return db.prepare('DELETE FROM native_push_devices WHERE id = ?').bind(device.id);
      }
      result.failed++;
      return db.prepare('UPDATE native_push_devices SET failed = ?, failure = ? WHERE id = ?').bind(now, outcome, device.id);
    });
    await db.batch(statements);
    return result;
  },
};

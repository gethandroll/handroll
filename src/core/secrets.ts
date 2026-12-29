// Connector keys: what the owner saved for one host each, encrypted under the platform secret SECRETS_KEY.
// A connection is a key whose value is an OAuth access token that `reveal` keeps fresh (src/core/oauth.ts speaks to
// the service). A key may instead be traded for a short-lived token at a grant's `token_path`, which `token` buys,
// keeps sealed on the key's row and sends in its place. All SQL on `connector_keys` and `oauth_flows` lives here, but
// for the one read of names and hosts in `checkScriptGrants` (src/core/apps.ts). A value leaves this file only through
// `reveal` and `token`, which `Egress` calls and nothing else does.
import { waitUntil } from 'cloudflare:workers';
import { CoreError, type Actor, type ConnectorKeyView, type LeftAccess, type Owner, type SecretsCore } from '../contract';
import { isOutsideHost, isTokenPath } from '../host';
import { freshTouch, sha256Hex } from './auth';
import { randomText } from './base64';
import {
  CLIENT_ID,
  CLIENT_SECRET,
  authorizationUrl,
  challengeOf,
  isClientAuth,
  outsideUrl,
  redirectUrl,
  requestTokens,
  revocationUrl,
  revokeTokens,
  scopeList,
  tradeKey,
  type OAuthSettings,
  type Tokens,
} from './oauth';
import { crossing, directory, owned } from './db';
import { jsonBytes } from './history';
import { newcomers } from './newcomers';
import { push } from './push';

const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,38}[A-Za-z0-9._-])?$/; // 1 to 40, never ending in a space
const HEADER = /^[a-z0-9!#$%&'*+.^_`|~-]{1,64}$/; // an HTTP token, lowercase
const SCHEME = /^[A-Za-z]{1,20}$/;
const VALUE = /^[\x20-\x7e]{1,4096}$/; // printable ASCII: nothing that could start a new header line

/**
 * Headers a key may never ride in: the three the contract names, the hop-by-hop ones, and those that say where a
 * request is going, where it came from or how its body is framed. A key is a credential, not a way to rewrite the request.
 */
const NO_HEADER = new Set([
  'host',
  'cookie',
  'content-length', // the contract's
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade', // hop by hop
  'set-cookie',
  'content-type',
  'content-encoding',
  'expect',
  'origin',
  'referer',
  'user-agent',
  'forwarded',
  'via',
  'accept-encoding',
]);
const NO_HEADER_PREFIX = /^(cf-|x-forwarded-|sec-|proxy-)/;

const invalid = (field: string, message: string) => new CoreError(422, 'invalid', message, { field });

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** The stored parts of a connection that are sealed, each under its own name so one never decrypts as another. */
type Field = 'access_token' | 'refresh_token' | 'client_secret' | 'token';
/** What a sealed value is bound to. A key's value has no field. */
type Bound = { owner: Owner; name: string; host: string; field?: Field };
const aad = ({ owner, name, host, field }: Bound) => new TextEncoder().encode(`${owner}\n${name}\n${host}${field ? `\n${field}` : ''}`);

// Imported once for each platform key this isolate has seen (one, outside tests).
const imported = new Map<string, Promise<CryptoKey>>();

/** The AES-256 key behind every saved value. No key, or one that is not 32 bytes of base64: an error, never a weaker way to store. */
function platformKey(env: Env) {
  const text: unknown = env.SECRETS_KEY;
  let bytes: Uint8Array | null = null;
  try {
    if (typeof text === 'string') bytes = unb64(text.trim());
  } catch {}
  if (bytes?.length !== 32)
    throw new Error('SECRETS_KEY is missing or is not 32 bytes of base64 (openssl rand -base64 32): connector keys cannot be saved or used until it is set');
  let key = imported.get(text as string);
  if (!key) imported.set(text as string, (key = crypto.subtle.importKey('raw', bytes as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt'])));
  return key;
}

/** AES-GCM under the platform key, with a fresh random 96-bit IV. Both parts in base64. */
async function seal(env: Env, to: Bound, value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(to) }, await platformKey(env), new TextEncoder().encode(value));
  return { iv: b64(iv), ciphertext: b64(new Uint8Array(sealed)) };
}
/** Null when it was moved from another owner, name, host or field, tampered with, or sealed under another platform key. */
async function open(env: Env, to: Bound, iv: string, ciphertext: string) {
  try {
    return new TextDecoder().decode(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: aad(to) }, await platformKey(env), unb64(ciphertext)),
    );
  } catch {
    return null;
  }
}
// A sealed value kept in one column: "<iv>.<ciphertext>".
const sealText = async (env: Env, to: Bound, value: string) => Object.values(await seal(env, to, value)).join('.');
const openText = (env: Env, to: Bound, text: string) => open(env, to, ...(text.split('.') as [string, string]));

const VIEW = 'name, host, header, scheme, created, last_used, oauth, expires, refreshed, broken';
type ViewRow = Omit<ConnectorKeyView, 'connection'> & { oauth: string | null; expires: number | null; refreshed: number | null; broken: number | null };
const view = ({ oauth, expires, refreshed, broken, ...key }: ViewRow): ConnectorKeyView =>
  oauth === null
    ? key
    : { ...key, connection: { scopes: (JSON.parse(oauth) as OAuthSettings).scopes, connected: broken === null, expires, refreshed: refreshed! } };

const NAME_RULE = '1 to 40 letters, digits, spaces, dots, dashes or underscores, and starts with a letter or digit';
const HOST_RULE =
  'Give the exact address of the service, like "api.example.com": lowercase, with no "https://", port, path, wildcard or IP address, and not a private or Handroll address';

// ---- connections ---------------------------------------------------------------

const FLOW_TTL_MS = 10 * 60_000; // long enough to sign in to the service, short enough that a forgotten tab is dead
const SKEW_MS = 60_000; // a token this close to running out is renewed first
const LEASE_MS = 30_000; // well past the token endpoint's 10 s: a live renewal never loses its lease
const WAIT_MS = 12_000;
const END_MS = 3_000; // the longest a person waits while the service is asked to end a connection's tokens
const FAILED_TRADE_MS = 60_000; // a trade that failed is not tried again for this long, so a script that keeps asking does not send the key each time

type Session = Extract<Actor, { type: 'session' }>;
const SESSION = /^[0-9a-f]{64}$/;

function ownerSession(actor: Actor, session: unknown, doing: string): asserts actor is Session {
  if (actor.type !== 'session') throw new CoreError(403, 'forbidden', `Only the owner, signed in with a passkey, can ${doing}`);
  if (typeof session !== 'string' || !SESSION.test(session)) throw new CoreError(401, 'unauthenticated', 'Sign in first');
}

/** Keep the flow and answer where to send the browser. One flow at a time for each name: starting again ends the last. */
async function startFlow(env: Env, actor: Session, session: string, name: string, host: string, settings: OAuthSettings, clientSecret: string | null) {
  const state = randomText();
  const verifier = randomText();
  const now = Date.now();
  const db = directory(env);
  await db.batch([
    db.prepare('DELETE FROM oauth_flows WHERE expires < ? OR (owner = ? AND name = ?)').bind(now, actor.owner, name),
    db
      .prepare('INSERT INTO oauth_flows (state, owner, session, name, host, oauth, client_secret, verifier, expires) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(await sha256Hex(state), actor.owner, session, name, host, JSON.stringify(settings), clientSecret, verifier, now + FLOW_TTL_MS),
  ]);
  return { redirect: authorizationUrl(settings, redirectUrl(env), state, await challengeOf(verifier)) };
}

type TokenRow = {
  iv: string;
  ciphertext: string;
  oauth: string;
  client_secret: string | null;
  refresh_token: string | null;
  expires: number | null;
  refreshing_until: number | null;
  broken: number | null;
};
type At = { owner: Owner; name: string; host: string };
const WHERE = 'owner = ? AND name = ? AND host = ?';
const at = ({ owner, name, host }: At) => [owner, name, host] as const;

/** The columns of a connection's row that `endStored` reads. */
export const STORED = 'name, host, iv, ciphertext, oauth, client_secret, refresh_token, broken';
export type Stored = Omit<At, 'owner'> & Pick<TokenRow, 'iv' | 'ciphertext' | 'client_secret' | 'refresh_token' | 'broken'> & { oauth: string | null };

/** What ends a connection: its client secret and its tokens, open. */
type Held = { clientSecret: string | null; tokens: Pick<Tokens, 'access_token' | 'refresh_token'> };

/**
 * Whether two connections are by one client at one service, which may have a host to sign in at and another for tokens,
 * and more than one of either: one that is the same is enough.
 */
const sameClient = (a: OAuthSettings, b: OAuthSettings) =>
  a.client_id === b.client_id && (['token_url', 'authorization_url'] as const).some((url) => new URL(a[url]).host === new URL(b[url]).host);

/**
 * Ask a service to end tokens Handroll no longer keeps, and say what is left of the access: null when it is ended.
 * Called once the row is gone, so nothing here can hold up or undo a removal, and kept alive with `waitUntil` should the
 * person leave. Never asked while another connection of the owner's is by the same client at the same service: many
 * services keep one permission for each person and client, so ending these tokens would end that connection's too.
 */
function endAccess(env: Env, owner: Owner, settings: OAuthSettings, opened: Held | Promise<Held | null>, ms = END_MS) {
  const ending = (async (): Promise<LeftAccess | null> => {
    const at = new URL(settings.authorization_url).hostname;
    try {
      const shared = async () => {
        const all = await owned(env, owner)
          .prepare('SELECT oauth FROM connector_keys WHERE owner = ? AND oauth IS NOT NULL')
          .bind(owner)
          .all<{ oauth: string }>();
        return all.results.some((other) => sameClient(JSON.parse(other.oauth) as OAuthSettings, settings));
      };
      if (await shared()) return { at, shared: true };
      const held = await opened;
      if (!held) return { at, shared: false }; // what does not decrypt cannot be sent, so it cannot be ended
      const signal = AbortSignal.timeout(ms);
      const url = await revocationUrl(env, settings, signal);
      if (!url) return { at, shared: false };
      if (await shared()) return { at, shared: true }; // one made while the service was looked up
      return (await revokeTokens(env, url, settings, held.clientSecret, held.tokens, signal)) ? null : { at, shared: false };
    } catch (e) {
      console.error('a connection could not be ended at its service', e instanceof Error ? e.name : 'error');
      return { at, shared: false };
    }
  })();
  waitUntil(ending);
  return ending;
}

/** `endAccess` for a row that was deleted or replaced. Null for a key, which has no sign-in to end. */
export async function endStored(env: Env, owner: Owner, row: Stored | undefined, ms?: number): Promise<LeftAccess | null> {
  if (!row || row.oauth === null) return null;
  const to = { owner, name: row.name, host: row.host };
  const opened = async () => {
    const access_token = await open(env, { ...to, field: 'access_token' }, row.iv, row.ciphertext);
    const refresh_token = row.refresh_token === null ? null : await openText(env, { ...to, field: 'refresh_token' }, row.refresh_token);
    const clientSecret = row.client_secret === null ? null : await openText(env, { ...to, field: 'client_secret' }, row.client_secret);
    if (access_token === null || (row.refresh_token !== null && refresh_token === null) || (row.client_secret !== null && clientSecret === null)) return null;
    return { clientSecret, tokens: { access_token, refresh_token } };
  };
  return endAccess(env, owner, JSON.parse(row.oauth) as OAuthSettings, opened(), ms);
}

/**
 * The service will not renew it: mark it, once, and tell the owner, once. Only the holder of the lease marks, and only
 * while `seen`, the token that could not be renewed, is still the stored one: a holder whose lease ran out says nothing
 * about a row that a newer holder is renewing or has renewed (a service that rotates refuses the token it saw twice).
 */
async function needsOwner(env: Env, to: At, seen: string, lease: number) {
  const marked = await owned(env, to.owner)
    .prepare(`UPDATE connector_keys SET broken = ?, refreshing_until = NULL WHERE ${WHERE} AND iv = ? AND refreshing_until = ? AND broken IS NULL`)
    .bind(Date.now(), ...at(to), seen, lease)
    .run();
  if (!marked.meta.changes) return;
  try {
    // The tap opens Keys & connected services with this connection's Reconnect button picked out and focused.
    await push.send(env, to.owner, null, {
      title: `${to.name} needs reconnecting`,
      body: `Handroll could not renew its connection to ${to.host}. Your apps cannot use it until you reconnect it in Settings, under Keys & connected services.`,
      url: `/settings/services?reconnect=${encodeURIComponent(to.name)}`,
    });
  } catch (e) {
    console.error('reconnect push failed', e instanceof Error ? e.name : 'error');
  }
}

/**
 * Renew the access token as the one holder of the row's lease. Only the holder writes, and only while it still holds:
 * a renewal that lost its lease (it ran out, or the row was reconnected or removed meanwhile) stores nothing over
 * what is there and marks nothing.
 */
async function renew(env: Env, to: At, row: TokenRow, lease: number): Promise<string | null> {
  const db = owned(env, to.owner);
  const release = () =>
    db
      .prepare(`UPDATE connector_keys SET refreshing_until = NULL WHERE ${WHERE} AND refreshing_until = ?`)
      .bind(...at(to), lease)
      .run();
  const refresh = row.refresh_token === null ? null : await openText(env, { ...to, field: 'refresh_token' }, row.refresh_token);
  const clientSecret = row.client_secret === null ? null : await openText(env, { ...to, field: 'client_secret' }, row.client_secret);
  if (refresh === null || (row.client_secret !== null && clientSecret === null)) {
    await needsOwner(env, to, row.iv, lease); // nothing to renew it with
    return null;
  }
  const answer = await requestTokens(env, JSON.parse(row.oauth) as OAuthSettings, clientSecret, { grant_type: 'refresh_token', refresh_token: refresh });
  if (!answer.ok) {
    if (answer.refused) await needsOwner(env, to, row.iv, lease);
    else await release();
    return null;
  }
  const { access_token, refresh_token, expires } = answer.tokens;
  const access = await seal(env, { ...to, field: 'access_token' }, access_token);
  // A service that rotates sends a new refresh token, and the old one is spent; one that does not keeps the old.
  const next = refresh_token === null ? row.refresh_token : await sealText(env, { ...to, field: 'refresh_token' }, refresh_token);
  const now = Date.now();
  const stored = await db
    .prepare(
      `UPDATE connector_keys SET iv = ?, ciphertext = ?, refresh_token = ?, expires = ?, refreshed = ?, last_used = ?, refreshing_until = NULL WHERE ${WHERE} AND refreshing_until = ?`,
    )
    .bind(access.iv, access.ciphertext, next, expires, now, now, ...at(to), lease)
    .run();
  if (stored.meta.changes) return access_token;
  // Removed or replaced while the service was answering: these tokens are kept nowhere, so they are ended too.
  void endAccess(env, to.owner, JSON.parse(row.oauth) as OAuthSettings, { clientSecret, tokens: { access_token, refresh_token } });
  return null;
}

/** A connection's access token, renewed first when it has run out or is about to. Null when there is none to give. */
async function accessToken(env: Env, to: At): Promise<string | null> {
  const db = owned(env, to.owner);
  const read = () =>
    db
      .prepare(
        `SELECT iv, ciphertext, oauth, client_secret, refresh_token, expires, refreshing_until, broken FROM connector_keys WHERE ${WHERE} AND oauth IS NOT NULL`,
      )
      .bind(...at(to))
      .first<TokenRow>();
  const deadline = Date.now() + WAIT_MS;
  for (let waited = 0; ; waited = Math.min(waited * 2 || 100, 1000)) {
    if (waited) await new Promise((done) => setTimeout(done, waited));
    const row = await read();
    if (!row || row.broken !== null) return null;
    const now = Date.now();
    if (row.expires === null || row.expires - SKEW_MS > now) {
      const token = await open(env, { ...to, field: 'access_token' }, row.iv, row.ciphertext);
      if (token !== null)
        await db
          .prepare(`UPDATE connector_keys SET last_used = ? WHERE ${WHERE}`)
          .bind(now, ...at(to))
          .run();
      return token;
    }
    if (!waited) {
      // Compare-and-set on the token that was read (its IV is new with every token) and on a free or run-out lease.
      const lease = now + LEASE_MS;
      const claimed = await db
        .prepare(
          `UPDATE connector_keys SET refreshing_until = ? WHERE ${WHERE} AND iv = ? AND broken IS NULL AND (refreshing_until IS NULL OR refreshing_until < ?)`,
        )
        .bind(lease, ...at(to), row.iv, now)
        .run();
      if (claimed.meta.changes) return renew(env, to, row, lease);
    } else if (row.refreshing_until === null || row.refreshing_until < now || now > deadline) {
      return null; // the one that was renewing it did not manage: this request goes without, and the next one tries
    }
  }
}

/** Failed trades of this isolate, by key (its IV included, so a key saved again is traded at once) and path. */
const failedTrades = new Map<string, { until: number; why: 'refused' | 'unreachable' }>();

export const secrets: SecretsCore = {
  async list(env, actor) {
    if (actor.type !== 'session' && actor.type !== 'agent') throw new CoreError(403, 'forbidden', 'Only the owner and their agents can list connector keys');
    return (
      await owned(env, actor.owner).prepare(`SELECT ${VIEW} FROM connector_keys WHERE owner = ? ORDER BY name`).bind(actor.owner).all<ViewRow>()
    ).results.map(view);
  },

  /**
   * A save is always a whole key: its value comes with it. Saving a name again replaces that key (or connection),
   * host included, and starts it afresh (`created` now, never used); there is no way to move a stored value to another host.
   */
  async save(env, actor, input, assertion) {
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner, signed in with a passkey, can save a connector key');
    const { name, host, value } = input ?? {};
    const header = input?.header ?? 'authorization';
    const scheme = input?.scheme === undefined ? 'Bearer' : input.scheme;
    if (typeof name !== 'string' || !NAME.test(name)) throw invalid('name', `A key's name is ${NAME_RULE}`);
    if (!isOutsideHost(host, env)) throw invalid('host', HOST_RULE);
    if (typeof header !== 'string' || !HEADER.test(header))
      throw invalid('header', 'header is a lowercase HTTP header name, like "authorization" or "x-api-key"');
    if (NO_HEADER.has(header) || NO_HEADER_PREFIX.test(header))
      throw invalid('header', `A key cannot be sent as "${header}". Use "authorization", or the header the service names for its key, like "x-api-key".`);
    if (scheme !== null && (typeof scheme !== 'string' || !SCHEME.test(scheme)))
      throw invalid('scheme', 'scheme is one word of letters put before the key, like "Bearer", or null to send the key alone');
    if (typeof value !== 'string' || !VALUE.test(value)) throw invalid('value', 'The key is 1 to 4096 plain characters, with no line breaks');

    // Only now is the passkey spent: the challenge is single use, so a second save needs a second touch.
    await freshTouch(env, actor.owner, assertion);

    // A key is sealed and kept in base64.
    await newcomers.charge(env, actor.owner, 500 + 1.4 * value.length);
    const sealed = await seal(env, { owner: actor.owner, name, host }, value);
    return replace(
      env,
      { owner: actor.owner, name, host },
      owned(env, actor.owner)
        .prepare(
          `INSERT OR REPLACE INTO connector_keys (owner, name, host, header, scheme, iv, ciphertext, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${VIEW}`,
        )
        .bind(actor.owner, name, host, header, scheme, sealed.iv, sealed.ciphertext, Date.now()),
    );
  },

  async remove(env, actor, name) {
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner, signed in with a passkey, can remove a connector key');
    const db = crossing(env, 'secrets.remove');
    const [done] = await db.batch<Stored>([
      db.prepare(`DELETE FROM connector_keys WHERE owner = ? AND name = ? RETURNING ${STORED}`).bind(actor.owner, String(name)),
      db.prepare('DELETE FROM oauth_flows WHERE owner = ? AND name = ?').bind(actor.owner, String(name)),
    ]);
    const [row] = done.results;
    if (!row) throw new CoreError(404, 'not_found', 'No such key');
    return { connection: row.oauth !== null, left: await endStored(env, actor.owner, row) };
  },

  async reveal(env, owner, name, host) {
    await platformKey(env); // a missing platform key is an error here, not "no such key"
    const db = owned(env, owner);
    const row = await db
      .prepare(`SELECT header, scheme, iv, ciphertext, oauth IS NOT NULL AS connection FROM connector_keys WHERE ${WHERE}`)
      .bind(owner, name, host)
      .first<{ header: string; scheme: string | null; iv: string; ciphertext: string; connection: number }>();
    if (!row) return null;
    if (row.connection) {
      const token = await accessToken(env, { owner, name, host });
      return token === null ? null : { header: 'authorization', value: `Bearer ${token}` };
    }
    const value = await open(env, { owner, name, host }, row.iv, row.ciphertext);
    if (value === null) return null;
    await db.prepare(`UPDATE connector_keys SET last_used = ? WHERE ${WHERE}`).bind(Date.now(), owner, name, host).run();
    return { header: row.header, value: row.scheme === null ? value : `${row.scheme} ${value}` };
  },

  async token(env, owner, name, host, path, stale) {
    await platformKey(env);
    if (!isTokenPath(path, host)) return { ok: false, why: 'unreachable', trade: null }; // checked again here: the key goes nowhere else
    const to = { owner, name, host };
    const db = owned(env, owner);
    const row = await db
      .prepare(`SELECT header, scheme, iv, ciphertext, oauth IS NOT NULL AS connection, token, token_path, token_expires FROM connector_keys WHERE ${WHERE}`)
      .bind(...at(to))
      .first<{
        header: string;
        scheme: string | null;
        iv: string;
        ciphertext: string;
        connection: number;
        token: string | null;
        token_path: string | null;
        token_expires: number | null;
      }>();
    if (!row || row.connection) return { ok: false, why: 'gone', trade: null };
    const now = Date.now();
    // The token kept for this key and this path, unless it has run out, is about to, or is the one the service just turned down.
    if (row.token !== null && row.token_path === path && row.token_expires !== null && row.token_expires - SKEW_MS > now) {
      const kept = await openText(env, { ...to, field: 'token' }, row.token);
      if (kept !== null && `Bearer ${kept}` !== stale) {
        await db
          .prepare(`UPDATE connector_keys SET last_used = ? WHERE ${WHERE}`)
          .bind(now, ...at(to))
          .run();
        return { ok: true, value: `Bearer ${kept}`, trade: null };
      }
    }
    const failure = `${owner}\n${name}\n${host}\n${path}\n${row.iv}`;
    const failed = failedTrades.get(failure);
    if (failed && failed.until > now) return { ok: false, why: failed.why, trade: null };
    failedTrades.delete(failure);
    const key = await open(env, to, row.iv, row.ciphertext);
    if (key === null) return { ok: false, why: 'gone', trade: null };
    const traded = await tradeKey(env, `https://${host}${path}`, row.header, row.scheme === null ? key : `${row.scheme} ${key}`);
    const trade = { status: traded.status };
    // Written only onto the key that was traded: a key replaced meanwhile has a new IV, and its row is left alone.
    // One statement, so two runs that trade at once each leave a whole token, and the last one stays.
    if (!traded.ok) {
      const why = traded.refused ? 'refused' : 'unreachable';
      failedTrades.set(failure, { until: Date.now() + FAILED_TRADE_MS, why });
      await db
        .prepare(`UPDATE connector_keys SET token = NULL, token_path = NULL, token_expires = NULL WHERE ${WHERE} AND iv = ? AND token IS ?`)
        .bind(...at(to), row.iv, row.token)
        .run();
      return { ok: false, why, trade };
    }
    const sealed = await sealText(env, { ...to, field: 'token' }, traded.token);
    await db
      .prepare(`UPDATE connector_keys SET token = ?, token_path = ?, token_expires = ?, last_used = ? WHERE ${WHERE} AND iv = ?`)
      .bind(sealed, path, traded.expires, Date.now(), ...at(to), row.iv)
      .run();
    return { ok: true, value: `Bearer ${traded.token}`, trade };
  },

  async connect(env, actor, input, assertion, session) {
    ownerSession(actor, session, 'connect a service');
    const { name, host, client_id, client_secret } = input ?? {};
    const client_auth = input?.client_auth ?? 'client_secret_post';
    const authorization_url = outsideUrl(input?.authorization_url, env);
    const token_url = outsideUrl(input?.token_url, env);
    const scopes = scopeList(input?.scopes);
    const address = (what: string) =>
      `Give the ${what} as the service's developer page shows it: a full "https://" address, with no port, and not a private or Handroll address`;
    if (typeof name !== 'string' || !NAME.test(name)) throw invalid('name', `A connection's name is ${NAME_RULE}`);
    if (!isOutsideHost(host, env)) throw invalid('host', HOST_RULE);
    if (!authorization_url) throw invalid('authorization_url', address('authorization URL'));
    if (!token_url) throw invalid('token_url', address('token URL'));
    if (typeof client_id !== 'string' || !CLIENT_ID.test(client_id))
      throw invalid('client_id', 'The client ID is 1 to 500 plain characters, with no line breaks');
    if (client_secret !== undefined && (typeof client_secret !== 'string' || !CLIENT_SECRET.test(client_secret)))
      throw invalid('client_secret', 'The client secret is 1 to 4096 plain characters, with no line breaks; leave it out if the service gave none');
    if (scopes === null) throw invalid('scopes', 'Scopes are words separated by spaces, as the service names them, at most 1000 characters in all');
    if (!isClientAuth(client_auth)) throw invalid('client_auth', 'client_auth is "client_secret_post" or "client_secret_basic"');

    await platformKey(env); // before the touch is spent and the owner is sent to the service: nothing could be kept at the end
    await freshTouch(env, actor.owner, assertion);
    const sealed = client_secret === undefined ? null : await sealText(env, { owner: actor.owner, name, host, field: 'client_secret' }, client_secret);
    return startFlow(env, actor, session, name, host, { authorization_url, token_url, client_id, scopes, client_auth }, sealed);
  },

  async reconnect(env, actor, name, assertion, session) {
    ownerSession(actor, session, 'reconnect a service');
    const row = await owned(env, actor.owner)
      .prepare('SELECT host, oauth, client_secret FROM connector_keys WHERE owner = ? AND name = ? AND oauth IS NOT NULL')
      .bind(actor.owner, String(name))
      .first<{ host: string; oauth: string; client_secret: string | null }>();
    if (!row) throw new CoreError(404, 'not_found', 'No such connection');
    await platformKey(env);
    await freshTouch(env, actor.owner, assertion);
    return startFlow(env, actor, session, name, row.host, JSON.parse(row.oauth) as OAuthSettings, row.client_secret);
  },

  async finishConnection(env, actor, session, answer) {
    ownerSession(actor, session, 'connect a service');
    // Taken only by the owner and session it was made for, and gone whatever follows.
    const flow = await directory(env)
      .prepare('DELETE FROM oauth_flows WHERE state = ? AND owner = ? AND session = ? RETURNING name, host, oauth, client_secret, verifier, expires')
      .bind(await sha256Hex(typeof answer?.state === 'string' ? answer.state : ''), actor.owner, session)
      .first<{ name: string; host: string; oauth: string; client_secret: string | null; verifier: string; expires: number }>();
    if (!flow || flow.expires < Date.now()) throw new CoreError(400, 'bad_request', 'That took too long, or was started somewhere else. Start again.');
    const { code } = answer;
    if (typeof code !== 'string' || !code || code.length > 4096) throw new CoreError(403, 'forbidden', 'The service did not let Handroll in');
    const to = { owner: actor.owner, name: flow.name, host: flow.host };
    const settings = JSON.parse(flow.oauth) as OAuthSettings;
    const failed = new CoreError(502, 'upstream', 'The service did not finish the connection');
    const clientSecret = flow.client_secret === null ? null : await openText(env, { ...to, field: 'client_secret' }, flow.client_secret);
    if (flow.client_secret !== null && clientSecret === null) throw failed;
    const exchanged = await requestTokens(env, settings, clientSecret, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUrl(env),
      code_verifier: flow.verifier,
    });
    if (!exchanged.ok) throw failed;
    try {
      return await store(env, to, flow.oauth, flow.client_secret, exchanged.tokens);
    } catch (error) {
      void endAccess(env, actor.owner, settings, { clientSecret, tokens: exchanged.tokens }); // kept nowhere: the account was removed meanwhile, say
      throw error;
    }
  },
};

/**
 * Put a whole new row in place of any key or connection of that name, and end the access of a connection it replaced.
 * Signing in again to the same service as the same client (`settings`) leaves the old tokens to run out: ending them
 * could end the new ones. It may have been as another account there, which Handroll cannot see, so what still worked
 * is told as left. What the service had refused to renew is not, when it has now let in the very client secret that it
 * refused then (sealed anew by every save but `reconnect`): so it was the old sign-in that it refused, not the client.
 */
async function replace(
  env: Env,
  to: At,
  insert: ReturnType<ReturnType<typeof owned>['prepare']>,
  settings?: OAuthSettings,
  clientSecret: string | null = null,
) {
  const [before, now] = await owned(env, to.owner).batch([
    owned(env, to.owner).prepare(`SELECT ${STORED} FROM connector_keys WHERE owner = ? AND name = ?`).bind(to.owner, to.name),
    insert,
  ]);
  const old = before.results[0] as Stored | undefined;
  const was = old?.oauth ? (JSON.parse(old.oauth) as OAuthSettings) : null;
  const left =
    settings && was && sameClient(was, settings)
      ? old!.broken !== null && old!.client_secret === clientSecret
        ? null
        : { at: new URL(was.authorization_url).hostname, shared: true }
      : await endStored(env, to.owner, old);
  return { key: view(now.results[0] as ViewRow), left };
}

/** A connection as a whole new row. */
async function store(env: Env, to: At, oauth: string, clientSecret: string | null, tokens: Tokens) {
  const access = await seal(env, { ...to, field: 'access_token' }, tokens.access_token);
  const refresh = tokens.refresh_token === null ? null : await sealText(env, { ...to, field: 'refresh_token' }, tokens.refresh_token);
  const now = Date.now();
  // In here, so that a new account's refusal ends the tokens at the service, as any failure to keep them does.
  await newcomers.charge(env, to.owner, 500 + jsonBytes(oauth) + access.ciphertext.length + (clientSecret?.length ?? 0) + (refresh?.length ?? 0));
  const insert = owned(env, to.owner)
    .prepare(
      `INSERT OR REPLACE INTO connector_keys (owner, name, host, header, scheme, iv, ciphertext, created, oauth, client_secret, refresh_token, expires, refreshed)
     VALUES (?, ?, ?, 'authorization', 'Bearer', ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${VIEW}`,
    )
    .bind(...at(to), access.iv, access.ciphertext, now, oauth, clientSecret, refresh, tokens.expires, now);
  return replace(env, to, insert, JSON.parse(oauth) as OAuthSettings, clientSecret);
}

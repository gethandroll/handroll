// The OAuth 2.0 client behind a connection: the authorization code flow with PKCE (RFC 6749, RFC 7636) and the
// refresh grant. No SQL and nothing stored: `src/core/secrets.ts` keeps what this makes and reads.
// Both addresses are the owner's to type, so the token endpoint is held to the rule of a script's hosts, is never
// followed through a redirect, and its answer is read strictly and never passed on, logged or put in an error.
import { CLIENT_AUTH, type ClientAuth } from '../contract';
import { isOutsideHost, superHost } from '../host';
import { originOf } from './auth';

/** The non-secret half of a connection, stored in the clear. */
export interface OAuthSettings {
  authorization_url: string;
  token_url: string;
  client_id: string;
  scopes: string;
  client_auth: ClientAuth;
}

export interface Tokens {
  access_token: string;
  refresh_token: string | null;
  /** Unix ms; null when the service did not say. */
  expires: number | null;
}

/** `refused` is the service saying no (400 or 401): asking again will not help. Anything else may pass. */
export type TokenAnswer = { ok: true; tokens: Tokens } | { ok: false; refused: boolean };

const MAX_URL_CHARS = 2000;
const MAX_ANSWER_BYTES = 64_000;
const MAX_LIFETIME_S = 10 * 365 * 86_400;
const TIMEOUT_MS = 10_000;
const ACCESS_TOKEN = /^[\x21-\x7e]{1,8192}$/; // no space: it is sent as "Bearer <token>"
const REFRESH_TOKEN = /^[\x20-\x7e]{1,8192}$/;
export const CLIENT_ID = /^[\x20-\x7e]{1,500}$/;
export const CLIENT_SECRET = /^[\x20-\x7e]{1,4096}$/;
const SCOPE = /^[\x21\x23-\x5b\x5d-\x7e]+$/; // RFC 6749 section 3.3

/** The one address a service sends the owner back to. The owner registers exactly this with the service. */
export const redirectUrl = (env: Pick<Env, 'BASE_HOST' | 'SUPER_HOST'>) => `${originOf(superHost(env))}/s/connections/callback`;

/** An https address on a host a script could be granted, with no port, user, password or fragment; else null. */
export function outsideUrl(value: unknown, env: Pick<Env, 'BASE_HOST'>): string | null {
  if (typeof value !== 'string' || value.length > MAX_URL_CHARS) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || value.includes('#')) return null;
  return isOutsideHost(url.hostname, env) ? url.href : null;
}

/** Scopes as one string with single spaces, or null when one is not a scope or they run past 1000 characters. */
export function scopeList(value: unknown): string | null {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > 1000) return null;
  const scopes = value.split(/\s+/).filter(Boolean);
  return scopes.every((scope) => SCOPE.test(scope)) ? scopes.join(' ') : null;
}

export const isClientAuth = (value: unknown): value is ClientAuth => CLIENT_AUTH.includes(value as ClientAuth);

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** 256 random bits, as text that needs no escaping in a URL. */
export const randomText = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
/** The S256 challenge of a PKCE verifier. */
export const challengeOf = async (verifier: string) => b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));

/** Where to send the owner's browser. The address's own query is kept (some services want `access_type=offline` there); ours win. */
export function authorizationUrl(settings: OAuthSettings, redirect: string, state: string, challenge: string) {
  const url = new URL(settings.authorization_url);
  const set = { response_type: 'code', client_id: settings.client_id, redirect_uri: redirect, state, code_challenge: challenge, code_challenge_method: 'S256', ...(settings.scopes && { scope: settings.scopes }) };
  for (const [name, value] of Object.entries(set)) url.searchParams.set(name, value);
  return url.href;
}

/** The body as text, or null when it is larger than `max`. */
async function readText(response: Response, max: number) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** A token endpoint's answer, held to RFC 6749 section 5.1: a JSON object with a bearer `access_token`. Anything else is null. */
function parseTokens(text: string | null, now: number): Tokens | null {
  let body: unknown;
  try {
    body = JSON.parse(text ?? '');
  } catch {
    return null;
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const { access_token, token_type, refresh_token, expires_in } = body as Record<string, unknown>;
  if (typeof access_token !== 'string' || !ACCESS_TOKEN.test(access_token)) return null;
  if (typeof token_type !== 'string' || token_type.toLowerCase() !== 'bearer') return null;
  if (refresh_token !== undefined && refresh_token !== null && (typeof refresh_token !== 'string' || !REFRESH_TOKEN.test(refresh_token))) return null;
  if (expires_in !== undefined && expires_in !== null && (typeof expires_in !== 'number' || !Number.isFinite(expires_in) || expires_in <= 0 || expires_in > MAX_LIFETIME_S)) return null;
  return { access_token, refresh_token: refresh_token ?? null, expires: typeof expires_in === 'number' ? now + Math.floor(expires_in * 1000) : null };
}

const formEncoded = (text: string) => new URLSearchParams({ v: text }).toString().slice(2);

/**
 * One POST to the token endpoint: `grant` is the grant's own fields (`grant_type` and what goes with it). The client
 * is named in the form, or with its secret in a Basic header when the connection says so. Never throws.
 */
export async function requestTokens(env: Pick<Env, 'BASE_HOST'>, settings: OAuthSettings, clientSecret: string | null, grant: Record<string, string>): Promise<TokenAnswer> {
  const passing: TokenAnswer = { ok: false, refused: false };
  // Checked again on every use: what is stored is not trusted to still be an outside address.
  const url = outsideUrl(settings.token_url, env);
  if (!url) return passing;
  const form = new URLSearchParams(grant);
  const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
  if (clientSecret !== null && settings.client_auth === 'client_secret_basic') {
    headers.authorization = `Basic ${btoa(`${formEncoded(settings.client_id)}:${formEncoded(clientSecret)}`)}`;
  } else {
    form.set('client_id', settings.client_id);
    if (clientSecret !== null) form.set('client_secret', clientSecret);
  }
  try {
    const now = Date.now();
    const response = await fetch(url, { method: 'POST', headers, body: form.toString(), redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return { ok: false, refused: response.status === 400 || response.status === 401 };
    }
    const tokens = parseTokens(await readText(response, MAX_ANSWER_BYTES), now);
    return tokens ? { ok: true, tokens } : passing;
  } catch {
    return passing;
  }
}

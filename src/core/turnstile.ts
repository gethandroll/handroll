import { superHost } from '../host';
import { TURNSTILE_TEST_SECRETS } from './signup';

// Cloudflare Turnstile's server-side check of the token the sign-up page's widget gave the browser
// (developers.cloudflare.com/turnstile/get-started/server-side-validation).

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

type Siteverify = { success?: boolean; hostname?: string; action?: string; 'error-codes'?: string[] };

/** Why `token` does not pass, as Turnstile's error codes or our own; null when it passes. */
async function refusal(env: Env, token: unknown, ip: string | undefined): Promise<string[] | null> {
  const secret = env.TURNSTILE_SECRET;
  if (!secret) return ['missing-secret'];
  if (typeof token !== 'string' || !token) return ['missing-input-response'];
  // The published test secrets answer the same way every time, so they are answered here, with no network.
  if (secret === TURNSTILE_TEST_SECRETS.pass) return null;
  if (secret === TURNSTILE_TEST_SECRETS.fail) return ['test-secret-fail'];
  if (secret === TURNSTILE_TEST_SECRETS.spent) return ['test-secret-spent'];
  const form = new URLSearchParams({ secret, response: token });
  if (ip) form.set('remoteip', ip);
  let answer: Siteverify;
  try {
    answer = await (await fetch(SITEVERIFY, { method: 'POST', body: form })).json<Siteverify>();
  } catch {
    return ['siteverify-unreachable'];
  }
  if (answer.success !== true) return Array.isArray(answer['error-codes']) ? answer['error-codes'] : ['not-success'];
  // A token is good only for the page it was made on, and only for the widget that joins.
  if (answer.hostname !== superHost(env).split(':')[0]) return ['wrong-hostname'];
  if (answer.action !== 'join') return ['wrong-action'];
  return null;
}

/**
 * Whether the browser's Turnstile `token` passes for a sign-up on this super host. `ip` is sent to Cloudflare with the
 * token and is neither logged nor stored. A refusal logs one line with its error codes.
 */
export async function verifyTurnstile(env: Env, token: unknown, ip?: string): Promise<boolean> {
  const codes = await refusal(env, token, ip);
  if (codes) console.warn('turnstile refused', codes);
  return !codes;
}

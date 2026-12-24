// Per-address limits on the unauthenticated endpoints that write: each passkey challenge, OAuth client and waitlist
// entry is a row someone could otherwise mint without end. Per-owner limits on record writes and MCP requests, so one
// owner's loop cannot crowd out another. Workers Rate Limiting counts per Cloudflare location and is eventually
// consistent, so these are brakes on floods, not exact quotas.
import { CoreError, type Actor, type Owner } from '../contract';
import { superHost } from '../host';
import { owned } from './db';

/**
 * `auth`: passkey challenges (sign-in on the super host, the phone grant), and on app hosts the preview links and grant
 * codes, each a guess that costs a statement. `signup`: OAuth client registration and the waitlist. `join`: an invited
 * join's start, recovery and the reviewer's sign-in, which take a code that can be guessed at. `open`: an open
 * sign-up's start, which takes no code. `token`: token requests by a client named by a URL whose metadata document the
 * Worker would have to fetch. `open` and `token` have `auth`'s allowance, each counted under its own key, so neither
 * costs sign-ins from the same address anything.
 */
export type LimitName = 'auth' | 'signup' | 'join' | 'open' | 'token';

const BINDINGS = { auth: 'RATE_AUTH', signup: 'RATE_SIGNUP', join: 'RATE_JOIN', open: 'RATE_AUTH', token: 'RATE_AUTH' } as const;

/**
 * The part of an address a limit counts: an IPv4 address whole, an IPv6 address by its /64. One subscriber is usually
 * given a /64 or more, so counting whole IPv6 addresses would hand each of them billions of allowances.
 */
export function addressKey(ip: string) {
  if (!ip.includes(':')) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  const [head = '', tail] = ip.split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const after = tail ? tail.split(':') : [];
    groups.push(...Array<string>(Math.max(0, 8 - groups.length - after.length)).fill('0'), ...after);
  }
  return `${groups
    .slice(0, 4)
    .map((g) => parseInt(g, 16).toString(16))
    .join(':')}::/64`;
}

export const TOO_MANY = 'Too many requests from this address. Try again in a minute.';

/**
 * Whether this Worker is a local run (`pnpm dev` and the tests), the one place a request can arrive without passing
 * Cloudflare's edge. It is read from the deployment's own host, never from the request.
 */
const isLocal = (env: Env) => /(^|\.)localhost$/.test(superHost(env).split(':')[0]!);

/**
 * The key of the address a request came from: `CF-Connecting-IP`, which the edge sets on every request and a client
 * cannot supply, by `addressKey`. Null only in a local run without one, which is not limited. A deployed Worker that
 * meets a request without it counts every such request under one key, so a missing header is never a way around a limit.
 */
function addressOf(env: Env, req: Request) {
  const ip = req.headers.get('cf-connecting-ip');
  if (ip) return addressKey(ip);
  return isLocal(env) ? null : 'unknown';
}

/** True when this address has used up `name`'s allowance. */
export async function overLimit(env: Env, req: Request, name: LimitName) {
  const address = addressOf(env, req);
  if (address === null) return false;
  const { success } = await env[BINDINGS[name]].limit({ key: `${name}:${address}` });
  return !success;
}

/**
 * True when an owner's connected agents have used up their allowance of MCP requests (RATE_MCP: every tool call, list
 * and task poll counts as one). Unlike the limits above this one is on a signed-in caller, so its key is the owner,
 * wherever the requests come from: all of one owner's agents share it, so connecting another agent buys no more. As
 * above, only a local run without an address is not limited.
 */
export async function ownerOverMcpLimit(env: Env, req: Request, owner: Owner) {
  if (addressOf(env, req) === null) return false;
  const { success } = await env.RATE_MCP.limit({ key: `mcp:${owner}` });
  return !success;
}

/** The seconds every allowance here covers, as wrangler.jsonc sets each binding's period. */
const PERIOD = 60;

/**
 * Counts a call's `records` against the owner's RATE_WRITE allowance, one unit each, and refuses the call with 429
 * `rate_limited` once the allowance is used up. The binding lets through a call that starts under the limit even when
 * its units take it past, so one call of 100 records can follow 119 others; the next is refused. Only the callers that
 * a loop elsewhere could drive are counted: an installed app, a preview and a connected agent. A script has its own
 * limits, and the owner's own clicks in the super app are not a flood. Core does not see the request, so unlike the
 * limits above this one holds wherever the write comes from.
 */
export async function countWrite(env: Env, actor: Actor, records = 1) {
  if (actor.type !== 'app' && actor.type !== 'preview' && actor.type !== 'agent') return;
  const { success } = await env.RATE_WRITE.limit({ key: `write:${actor.owner}`, delta: records });
  if (!success) throw new CoreError(429, 'rate_limited', 'Too many record writes for this account. Try again in a minute.', { retry_after: PERIOD });
}

/**
 * Counts a request to pay for or manage a plan, each of which calls Stripe several times: 10 a minute for an owner, with
 * RATE_SIGNUP's allowance under a key of its own.
 */
export async function countBilling(env: Env, owner: Owner) {
  const { success } = await env.RATE_SIGNUP.limit({ key: `billing:${owner}` });
  if (!success) throw new CoreError(429, 'rate_limited', 'Too many tries. Try again in a minute.', { retry_after: PERIOD });
}

/** How often an owner may start an export of the whole account, which reads every row and file they have. */
export const EXPORT_EVERY_MS = 5 * 60_000;

/**
 * Starts the owner's export window and answers 0, or answers the milliseconds until the next export may start. The
 * window is taken in one statement, so two exports started together get one window between them. The counter is per UTC day, so an export
 * just before midnight does not hold back one just after.
 */
export async function exportWait(env: Env, owner: Owner, now = Date.now()) {
  const db = owned(env, owner);
  const key = [`owner:${owner}`, new Date(now).toISOString().slice(0, 10)];
  const started = await db
    .prepare(
      `INSERT INTO usage (app_id, day, counter, n) VALUES (?1, ?2, 'export_started', ?3)
       ON CONFLICT (app_id, day, counter) DO UPDATE SET n = excluded.n WHERE n <= excluded.n - ?4
       RETURNING n`,
    )
    .bind(...key, now, EXPORT_EVERY_MS)
    .first();
  if (started) return 0;
  const last = await db
    .prepare(`SELECT n FROM usage WHERE app_id = ?1 AND day = ?2 AND counter = 'export_started'`)
    .bind(...key)
    .first<number>('n');
  return Math.max(1, (last ?? now) + EXPORT_EVERY_MS - now);
}

export const tooManyHeaders = { 'Retry-After': String(PERIOD), 'Cache-Control': 'no-store' };

/** The 429 answer, in the shape CoreError gives every other refusal. */
export const tooMany = () => Response.json({ error: { code: 'rate_limited', message: TOO_MANY } }, { status: 429, headers: tooManyHeaders });

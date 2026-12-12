// Per-address limits on the unauthenticated endpoints that write: each passkey challenge, OAuth client and waitlist
// entry is a row someone could otherwise mint without end. Per-owner limits on record writes and MCP requests, so one
// owner's loop cannot crowd out another. Workers Rate Limiting counts per Cloudflare location and is eventually
// consistent, so these are brakes on floods, not exact quotas.
import { CoreError, type Actor, type Owner } from '../contract';

/** `auth`: passkey challenges (sign-in on the super host, the phone grant on app hosts). `signup`: OAuth client registration and the waitlist. */
export type LimitName = 'auth' | 'signup';

const binding = (env: Env, name: LimitName) => (name === 'auth' ? env.RATE_AUTH : env.RATE_SIGNUP);

export const TOO_MANY = 'Too many requests from this address. Try again in a minute.';

/**
 * True when this address has used up `name`'s allowance. The key is the address Cloudflare saw
 * (`CF-Connecting-IP`, which the edge sets on every request and a client cannot supply), so a request without it
 * never came through the edge: a local run, which is not limited.
 */
export async function overLimit(env: Env, req: Request, name: LimitName) {
  const ip = req.headers.get('cf-connecting-ip');
  if (!ip) return false;
  const { success } = await binding(env, name).limit({ key: `${name}:${ip}` });
  return !success;
}

/**
 * True when an owner's connected agents have used up their allowance of MCP requests (RATE_MCP: every tool call, list
 * and task poll counts as one). Unlike the limits above this one is on a signed-in caller, so its key is the owner,
 * wherever the requests come from: all of one owner's agents share it, so connecting another agent buys no more. As
 * above, a request that never came through the edge is a local run and is not limited.
 */
export async function ownerOverMcpLimit(env: Env, req: Request, owner: Owner) {
  if (!req.headers.get('cf-connecting-ip')) return false;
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

export const tooManyHeaders = { 'Retry-After': String(PERIOD), 'Cache-Control': 'no-store' };

/** The 429 answer, in the shape CoreError gives every other refusal. */
export const tooMany = () => Response.json({ error: { code: 'rate_limited', message: TOO_MANY } }, { status: 429, headers: tooManyHeaders });

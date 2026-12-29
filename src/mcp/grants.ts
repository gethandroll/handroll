// A seam between agent access and the super app. The super app's "revoke" calls this.
//
// The `agents` row is what Handroll trusts; the OAuth grant in KV is the library's. This file keeps the two in step.
// It imports routes.ts and routes.ts imports it: keep everything here inside functions.
import type { Reach } from '../contract';
import { auth } from '../core/auth';
import { agentConnected, type AgentClient } from '../core/counters';
import { crossing, owned } from '../core/db';
import { SHARED_CLIENT, reachOf, reachSql } from '../core/reach';
import type { Limit } from '../core/reads';
import { reviewMark } from '../core/review';
import { oauthApi } from './routes';

/** What a grant carries to every MCP call. `agentId` is added when the client redeems its code. */
export interface AgentProps {
  owner: string;
  agentName: string;
  /** Where consent sent the browser back: what tells two installations of one client apart (see `registerGrant`). */
  redirectUri?: string;
  /** The web app that opens with a first message typed, from where consent sent the browser back. */
  opens?: 'claude' | 'chatgpt' | null;
  /** The kind of agent, for the product counters: a label of four, from where consent sent the browser back and the client's name. */
  client: AgentClient;
  agentId?: string;
  /** The apps ticked at consent, null for every app. Only `registerGrant` reads it: from then on the agent's row says. */
  chosen?: Reach;
  /**
   * The review mark (`reviewMark`) when Allow was given with the review code. The agent ends when the mark changes. Never
   * returned from a tool or route, and never logged.
   */
  review?: string;
}

/** The props of one request: the grant's, with the apps its agent may reach as its row says now. Never stored. */
export type CallProps = AgentProps & { reach: Reach };

/** Mark the agent revoked, let go of the routines it held, and end its OAuth grant and the git tokens it holds, so none of its tokens work. */
export async function revokeAgent(env: Env, owner: string, agentId: string): Promise<void> {
  // The row first: every MCP call checks it, so the agent is cut off even while KV still serves its token. Its
  // routines are let go in the same batch, so no routine is ever held by an agent that can no longer do it: the app
  // shows it has nobody, and another agent can take it on.
  const db = owned(env, owner);
  const [revoked] = await db.batch<{ grant_id: string }>([
    db.prepare('UPDATE agents SET revoked = COALESCE(revoked, ?) WHERE id = ? AND owner = ? RETURNING grant_id').bind(Date.now(), agentId, owner),
    db.prepare('UPDATE routines SET agent_id = NULL WHERE agent_id = ? AND owner = ?').bind(agentId, owner),
  ]);
  const row = revoked!.results[0];
  if (!row) return;
  const ending = auth.endGitTokens(env, owner, agentId);
  try {
    await oauthApi(env).revokeGrant(row.grant_id, owner);
  } finally {
    await ending;
  }
}

/**
 * Disconnect every agent of the owner: their rows and routines first, as in `revokeAgent`, then their repo tokens and
 * their grants. If ending the grants fails, this throws with the agents already refused, and running it again completes.
 */
export async function revokeAllAgents(env: Env, owner: string): Promise<void> {
  const db = owned(env, owner);
  await db.batch([
    db.prepare('UPDATE agents SET revoked = ? WHERE owner = ? AND revoked IS NULL').bind(Date.now(), owner),
    db.prepare('UPDATE routines SET agent_id = NULL WHERE owner = ?').bind(owner),
  ]);
  await auth.endGitTokens(env, owner);
  await revokeAllGrants(env, owner);
}

/**
 * Revoke every OAuth grant the owner holds in KV, once their `agents` rows are gone or revoked. One whose code was never
 * redeemed has no row and ends only here. KV's list can lag by about a minute, so one allowed moments ago, in another
 * place, may be missed until this runs again.
 */
export async function revokeAllGrants(env: Env, owner: string): Promise<void> {
  const api = oauthApi(env);
  let cursor: string | undefined;
  do {
    const page = await api.listUserGrants(owner, cursor ? { cursor } : undefined);
    for (const grant of page.items) await api.revokeGrant(grant.id, owner);
    cursor = page.cursor;
  } while (cursor);
}

/**
 * A client that names itself with a metadata document: its client_id is the https URL of that document, the same for
 * every installation of the client. A registered client's id is a random string of the library's own making.
 */
export const isSharedClient = (clientId: string) => clientId.startsWith(SHARED_CLIENT);

/**
 * At the code exchange, where the library first tells us the grant's id: create the agents row. 409 `quota` when the
 * owner has as many agents as an account may.
 */
export async function registerGrant(env: Env, { chosen, ...props }: AgentProps, clientId: string, grantId: string): Promise<AgentProps> {
  // The same call ends the rows of the grants this one replaced (see `registerAgent`).
  const { id } = await auth.registerAgent(env, {
    owner: props.owner,
    name: props.agentName,
    clientId,
    grantId,
    redirectUri: props.redirectUri ?? null,
    opens: props.opens,
    shared: isSharedClient(clientId),
    reach: chosen,
  });
  agentConnected(env, props.owner, props.client);
  return { ...props, agentId: id };
}

/** What an agent is told once it may no longer call. */
export const DISCONNECTED = 'This agent was disconnected from Handroll. Connect again to continue.';

/**
 * Whether this grant's agent may still call: null once it is disconnected, its owner is suspended, or the review code or
 * account that allowed it changed. A limit: that paused it, and it may do nothing until its owner lets it (src/core/reads.ts).
 * With it, the apps the agent may reach: one read on every request, so a change of either holds from the next call.
 */
export async function agentState(env: Env, props: AgentProps | undefined): Promise<{ state: 'active' | Limit; reach: Reach } | null> {
  if (!props?.agentId) return null;
  if (props.review && props.review !== (await reviewMark(env))) return null;
  const row = await crossing(env, 'grants.active')
    .prepare(
      `SELECT COALESCE(g.paused, 'active') AS state, ${reachSql('g')} AS reach FROM agents g JOIN users u ON u.id = g.owner WHERE g.id = ? AND g.owner = ? AND g.revoked IS NULL AND u.suspended IS NULL`,
    )
    .bind(props.agentId, props.owner)
    .first<{ state: 'active' | Limit; reach: string | null }>();
  return row && { state: row.state, reach: reachOf(row.reach) };
}

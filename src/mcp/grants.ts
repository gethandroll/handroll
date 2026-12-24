// A seam between agent access and the super app. The super app's "revoke" calls this.
//
// The `agents` row is what Handroll trusts; the OAuth grant in KV is the library's. This file keeps the two in step.
// It imports routes.ts and routes.ts imports it: keep everything here inside functions.
import { auth } from '../core/auth';
import { agentConnected, type AgentClient } from '../core/counters';
import { crossing, owned } from '../core/db';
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
  /**
   * The review mark (`reviewMark`) when Allow was given with the review code. The agent ends when the mark changes. Never
   * returned from a tool or route, and never logged.
   */
  review?: string;
}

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

/** Revoke every OAuth grant the owner holds in KV, after the account and its `agents` rows are gone. */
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
export const isSharedClient = (clientId: string) => clientId.startsWith('https://');

/**
 * At the code exchange, where the library first tells us the grant's id: create the agents row. 409 `quota` when the
 * owner has as many agents as an account may.
 */
export async function registerGrant(env: Env, props: AgentProps, clientId: string, grantId: string): Promise<AgentProps> {
  // The same call ends the rows of the grants this one replaced (see `registerAgent`).
  const { id } = await auth.registerAgent(env, {
    owner: props.owner,
    name: props.agentName,
    clientId,
    grantId,
    redirectUri: props.redirectUri ?? null,
    opens: props.opens,
    shared: isSharedClient(clientId),
  });
  agentConnected(env, props.owner, props.client);
  return { ...props, agentId: id };
}

/**
 * Whether this grant's agent may still call: null once it is disconnected, its owner is suspended, or the review code or
 * account that allowed it changed. A limit: that paused it, and it may do nothing until its owner lets it (src/core/reads.ts).
 */
export async function agentState(env: Env, props: AgentProps | undefined): Promise<'active' | Limit | null> {
  if (!props?.agentId) return null;
  if (props.review && props.review !== (await reviewMark(env))) return null;
  return crossing(env, 'grants.active')
    .prepare(
      "SELECT COALESCE(g.paused, 'active') AS state FROM agents g JOIN users u ON u.id = g.owner WHERE g.id = ? AND g.owner = ? AND g.revoked IS NULL AND u.suspended IS NULL",
    )
    .bind(props.agentId, props.owner)
    .first<'active' | Limit>('state');
}

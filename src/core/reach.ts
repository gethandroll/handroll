import { CoreError, type Actor, type Batchable, type Owner, type Reach } from '../contract';
import { owned } from './db';

// Which apps an agent may reach. Its owner lets it into every app or only into some, which are its rows in `agent_apps`.
// The agent actor carries the answer as `reach`, read with its agents row on every request, and every place that looks an
// app up for an actor asks here. To a limited agent an app out of reach does not exist: it gets the words an app that was
// never there gets.

/** Whether `actor` may know of this app. Only an agent is limited here: an app's own tokens are held to it by `appId`. */
export const reaches = (actor: Actor, appId: string) => actor.type !== 'agent' || actor.reach === null || actor.reach.includes(appId);

/** The 404 for an app that is not there. A limited agent gets one sentence, the same whether or not the app exists; anyone else gets `message`. */
export const appNotFound = (actor: Actor, message: string) =>
  new CoreError(
    404,
    'not_found',
    actor.type === 'agent' && actor.reach ? 'No app by that name that this agent can reach. Its owner can add one in Handroll, under Settings.' : message,
  );

/** `reach` as a statement binds it: null for every app, else the ids as JSON, for `(?1 IS NULL OR app_id IN (SELECT value FROM json_each(?1)))`. */
export const reachParam = (actor: Actor) => (actor.type === 'agent' && actor.reach ? JSON.stringify(actor.reach) : null);

/** The reach of the agents row `g`, in SQL: null, or a JSON array of app ids. `reachOf` reads it back. */
export const reachSql = (g: string) =>
  `CASE ${g}.limited WHEN 1 THEN (SELECT json_group_array(x.app_id) FROM agent_apps x WHERE x.agent_id = ${g}.id AND x.owner = ${g}.owner) END`;
export const reachOf = (stored: string | null): Reach => (stored === null ? null : (JSON.parse(stored) as string[]));

/** The condition that the agents row `g` may reach `app`, both SQL: for a write that must not outlast a change of the reach. */
export const inReachSql = (g: string, app: string) =>
  `(${g}.limited = 0 OR EXISTS (SELECT 1 FROM agent_apps x WHERE x.agent_id = ${g}.id AND x.app_id = ${app}))`;

/** How the id of a client that every installation of it shares begins: the https address of its metadata document. */
export const SHARED_CLIENT = 'https://';

/**
 * The rule for the agents row `g` being the same agent as `by`, which connects again, all SQL: the same owner and client,
 * and for a client whose id is shared the same redirect URI too. `auth.registerAgent` replaces the rows this names.
 */
export const sameAgentSql = (g: string, by: { id: string; owner: string; client: string; shared: string; redirect: string }) =>
  `${g}.owner = ${by.owner} AND ${g}.client_id = ${by.client} AND ${g}.id != ${by.id} AND (${by.shared} = 0 OR ${g}.redirect_uri = ${by.redirect})`;

/**
 * The ids the agent with this id (SQL) has had: its own, and those of the rows it replaced by connecting again, each ended
 * at the moment the next was made. A row the owner ended was not replaced.
 */
export const idsOfSql = (id: string) =>
  `WITH RECURSIVE had(id) AS (SELECT ${id} UNION SELECT g.id FROM had JOIN agents n ON n.id = had.id JOIN agents g ON g.revoked = n.created
     AND ${sameAgentSql('g', { id: 'n.id', owner: 'n.owner', client: 'n.client_id', shared: `(instr(n.client_id, '${SHARED_CLIENT}') = 1)`, redirect: 'n.redirect_uri' })}) SELECT id FROM had`;

/** The reach of an agent named by its id, connected or not. One that is gone reaches nothing. */
export async function agentReach(env: Env, owner: Owner, agentId: string): Promise<Reach> {
  const row = await owned(env, owner)
    .prepare(`SELECT ${reachSql('g')} AS reach FROM agents g WHERE g.id = ? AND g.owner = ?`)
    .bind(agentId, owner)
    .first<{ reach: string | null }>();
  return row ? reachOf(row.reach) : [];
}

/** An app a limited agent makes joins its list, in the batch that makes the app. Nothing for an agent with every app. */
export const joinReach = (env: Env, owner: Owner, agentId: string, appId: string): Batchable<'owned'> =>
  owned(env, owner)
    .prepare('INSERT OR IGNORE INTO agent_apps (agent_id, app_id, owner) SELECT id, ?1, owner FROM agents WHERE id = ?2 AND owner = ?3 AND limited = 1')
    .bind(appId, agentId, owner);

/** What Settings says of an agent, from how many apps it may reach; null for every app. */
export const reachWords = (n: number | null) =>
  n === null ? 'Can reach every app.' : n === 0 ? 'Can reach none of your apps.' : `Can reach ${n} ${n === 1 ? 'app' : 'apps'}.`;

/** The owner's apps to choose from, by name. */
export const ownApps = async (env: Env, owner: Owner) =>
  (
    await owned(env, owner)
      .prepare('SELECT id, name FROM apps WHERE owner = ? AND deleted IS NULL ORDER BY name')
      .bind(owner)
      .all<{ id: string; name: string }>()
  ).results;

/** Whether going from `seen` to `chosen` lets the agent into anything it was kept out of. */
export const widens = (seen: Reach, chosen: Reach) => seen !== null && (chosen === null || chosen.some((id) => !seen.includes(id)));

/**
 * The statements that end what a limited agent still holds of apps out of its reach, for the end of a batch that wrote its
 * row and its list: they read both as the batch leaves them, and do nothing for an agent with every app. Its routines are
 * let go, each with the event an owner taking it writes, and its waiting requests are denied, also those to copy such an
 * app. Its previews need nothing: each is refused by `agentIn` (src/core/auth.ts). Its repo tokens are ended after,
 * and `endRefused` (src/core/apps.ts) then ends another agent's version that holds its pages.
 */
export function letGo(env: Env, owner: Owner, agentId: string, now: number): Batchable<'owned'>[] {
  const db = owned(env, owner);
  const outside = (app: string) => `(${app} IS NOT NULL AND EXISTS (SELECT 1 FROM agents g WHERE g.id = ?1 AND g.owner = ?2 AND NOT ${inReachSql('g', app)}))`;
  return [
    db
      .prepare(
        `INSERT INTO events (owner, app_id, actor_type, actor_id, actor_name, action, after, created)
         SELECT r.owner, r.app_id, 'session', r.owner, 'You', 'routine.release', json_object('routine', r.name, 'agent', h.name), ?3
         FROM routines r JOIN agents h ON h.id = r.agent_id WHERE r.agent_id = ?1 AND r.owner = ?2 AND ${outside('r.app_id')}`,
      )
      .bind(agentId, owner, now),
    db.prepare(`UPDATE routines SET agent_id = NULL, seen = NULL WHERE agent_id = ?1 AND owner = ?2 AND ${outside('routines.app_id')}`).bind(agentId, owner),
    db
      .prepare(
        `UPDATE approvals SET status = 'denied', result = ?3, decided = ?4 WHERE agent_id = ?1 AND owner = ?2 AND status = 'pending'
         AND (${outside('approvals.app_id')} OR ${outside("(approvals.payload ->> '$.from.app_id')")})`,
      )
      .bind(agentId, owner, JSON.stringify({ code: 'out_of_reach', message: 'The app was taken from this agent before the request was decided' }), now),
  ];
}

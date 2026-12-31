// The reads and the one write the super app's routes need that core does not offer: the account's agents, passkeys,
// feedback, egress log, keys in use and trashed records' delete events. Every query is scoped by owner.
import { CoreError, type EgressLogView } from '../contract';
import { crossing, directory, owned } from '../core/db';
import { reachOf, reachSql } from '../core/reach';
import type { Limit } from '../core/reads';

/** `reaches` is how many of the owner's apps a limited agent may reach, null for every app. */
export type AgentRow = { id: string; name: string; created: number; opens: 'claude' | 'chatgpt' | null; paused: Limit | null; reaches: number | null };
export type PasskeyRow = { id: string; name: string; created: number; last_used: number | null };
export type FeedbackRow = {
  id: string;
  type: string;
  message: string;
  status: 'new' | 'triaged';
  created: number;
  agent_name: string;
  app_id: string | null;
  app_name: string | null;
};

export const hasUser = async (env: Env) => !!(await directory(env).prepare('SELECT 1 FROM users LIMIT 1').first());

export async function agents(env: Env, owner: string) {
  return (
    await owned(env, owner)
      .prepare(
        `SELECT id, name, created, opens, paused, CASE limited WHEN 1 THEN
           (SELECT COUNT(*) FROM agent_apps x JOIN apps a ON a.id = x.app_id AND a.deleted IS NULL WHERE x.agent_id = agents.id) END AS reaches
         FROM agents WHERE owner = ? AND revoked IS NULL ORDER BY created DESC`,
      )
      .bind(owner)
      .all<AgentRow>()
  ).results;
}

/**
 * The agent that last worked on an app, and when: made it, or changed its files, look, brief, kinds, grants, script or
 * routines. Null when none did. What an agent keeps in the app's records is no work on the app.
 */
export async function lastAgent(env: Env, owner: string, ref: string) {
  return owned(env, owner)
    .prepare(
      `SELECT actor_name AS name, created AS at FROM events
       WHERE owner = ?1 AND app_id = (SELECT id FROM apps WHERE owner = ?1 AND deleted IS NULL AND (id = ?2 OR slug = ?2)) AND actor_type = 'agent'
         AND action IN ('app.create', 'app.update', 'app.publish', 'identity.change', 'brief.change', 'kind.change', 'grants.change', 'script.change', 'routine.change')
       ORDER BY id DESC LIMIT 1`,
    )
    .bind(owner, ref)
    .first<{ name: string; at: number }>();
}

/** The last Android app the owner made of an app: its version, and when. Null for none, and once it has ended. */
export async function phoneApp(env: Env, owner: string, ref: string) {
  return owned(env, owner)
    .prepare(
      `SELECT version, made FROM exported_apps
       WHERE owner = ?1 AND ended IS NULL AND app_id = (SELECT id FROM apps WHERE owner = ?1 AND deleted IS NULL AND (id = ?2 OR slug = ?2))`,
    )
    .bind(owner, ref)
    .first<{ version: number; made: number }>();
}

/** What the owner's page for one agent shows (src/super/reach.ts): what it may reach, and the apps to tick, or null when it is not a connected agent of theirs. */
export async function reachPage(env: Env, owner: string, id: string) {
  const db = owned(env, owner);
  const [found, apps] = await db.batch([
    db.prepare(`SELECT g.name, ${reachSql('g')} AS reach FROM agents g WHERE g.id = ? AND g.owner = ? AND g.revoked IS NULL`).bind(id, owner),
    db
      .prepare(
        `SELECT a.id, a.name, (SELECT json_group_array(r.name) FROM routines r WHERE r.app_id = a.id AND r.agent_id = ?1) AS routines,
           (SELECT COUNT(*) FROM approvals p WHERE p.owner = ?2 AND p.status = 'pending' AND p.agent_id = ?1
              AND (p.app_id = a.id OR p.payload ->> '$.from.app_id' = a.id)) AS waiting
         FROM apps a WHERE a.owner = ?2 AND a.deleted IS NULL ORDER BY a.name`,
      )
      .bind(id, owner),
  ]);
  const agent = found!.results[0] as { name: string; reach: string | null } | undefined;
  if (!agent) return null;
  const reach = reachOf(agent.reach);
  return {
    name: agent.name,
    reach,
    apps: (
      apps!.results as {
        id: string;
        name: string;
        routines: string;
        waiting: number;
      }[]
    ).map((a) => ({ id: a.id, name: a.name, stops: stops(a) })),
  };
}

/** What taking an app from an agent stops, or nothing: the routines it does for the app and its requests that wait for the owner. */
function stops({ routines, waiting }: { routines: string; waiting: number }) {
  const held = [
    ...(JSON.parse(routines) as string[]).map((name) => `its routine “${name}”`),
    ...(waiting ? [waiting === 1 ? 'its request that waits for you' : `its ${waiting} requests that wait for you`] : []),
  ];
  return held.length ? `Unticking this stops ${new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(held)}.` : undefined;
}

/** The names of the owner's apps by id, without those removed. */
export async function appNames(env: Env, owner: string) {
  const { results } = await owned(env, owner)
    .prepare('SELECT id, name FROM apps WHERE owner = ? AND deleted IS NULL')
    .bind(owner)
    .all<{ id: string; name: string }>();
  return new Map(results.map((a) => [a.id, a.name]));
}

export async function agentExists(env: Env, owner: string, id: string) {
  if (!(await owned(env, owner).prepare('SELECT 1 FROM agents WHERE id = ? AND owner = ? AND revoked IS NULL').bind(id, owner).first()))
    throw new CoreError(404, 'not_found', 'No such agent');
}

export async function passkeys(env: Env, owner: string) {
  return (await directory(env).prepare('SELECT id, name, created, last_used FROM passkeys WHERE owner = ? ORDER BY created').bind(owner).all<PasskeyRow>())
    .results;
}

/** What the owner's agents noted, those not triaged yet first, so a new one is never past the limit behind old ones. */
export async function feedback(env: Env, owner: string) {
  return (
    await crossing(env, 'queries.feedback')
      .prepare(
        `SELECT f.id, f.type, f.message, f.status, f.created, f.agent_name, f.app_id, a.name AS app_name
         FROM feedback f LEFT JOIN apps a ON a.id = f.app_id WHERE f.owner = ? ORDER BY f.status = 'triaged', f.created DESC LIMIT 200`,
      )
      .bind(owner)
      .all<FeedbackRow>()
  ).results;
}

export async function triage(env: Env, owner: string, id: string) {
  const done = await directory(env).prepare("UPDATE feedback SET status = 'triaged' WHERE id = ? AND owner = ?").bind(id, owner).run();
  if (!done.meta.changes) throw new CoreError(404, 'not_found', 'No such feedback');
}

/** For each trashed record, the delete event that "Restore" undoes. The ids are one JSON value: D1 binds at most 100. */
export async function deleteEvents(env: Env, owner: string, appId: string, recordIds: string[]) {
  if (!recordIds.length) return new Map<string, number>();
  const { results } = await owned(env, owner)
    .prepare(
      `SELECT record_id, MAX(id) AS id FROM events WHERE owner = ? AND app_id = ? AND action = 'record.delete' AND undone_by IS NULL AND record_id IN (SELECT value FROM json_each(?)) GROUP BY record_id`,
    )
    .bind(owner, appId, JSON.stringify(recordIds))
    .all<{ record_id: string; id: number }>();
  return new Map(results.map((r) => [r.record_id, r.id]));
}

/** For each of the owner's agents' calls named by its `run_id`: how many changes it made, and how many are not undone. */
export async function calls(env: Env, owner: string, runIds: string[]) {
  if (!runIds.length) return new Map<string, { changes: number; left: number }>();
  const { results } = await owned(env, owner)
    .prepare(
      `SELECT e.run_id, COUNT(*) AS changes, SUM(e.undone_by IS NULL) AS left FROM json_each(?) j CROSS JOIN events e ON e.run_id = j.value
       WHERE e.owner = ? AND e.actor_type = 'agent' GROUP BY e.run_id`,
    )
    .bind(JSON.stringify(runIds), owner)
    .all<{ run_id: string; changes: number; left: number }>();
  return new Map(results.map(({ run_id, ...n }) => [run_id, n]));
}

export async function icon(env: Env, owner: string, appId: string) {
  return owned(env, owner)
    .prepare('SELECT icon, accent FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL')
    .bind(appId, owner)
    .first<{ icon: string; accent: string }>();
}

/** The last 100 requests an app's script made or tried, newest first. `egress_log` is written by `Egress` and read only here. */
export async function egress(env: Env, owner: string, appId: string): Promise<EgressLogView[]> {
  const db = owned(env, owner);
  const [app, log] = await db.batch<Omit<EgressLogView, 'allowed'> & { allowed: number }>([
    db.prepare('SELECT 1 FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL').bind(appId, owner),
    db
      .prepare(
        'SELECT id, method, host, path, allowed, status, created FROM egress_log WHERE owner = ? AND app_id = ? ORDER BY created DESC, id DESC LIMIT 100',
      )
      .bind(owner, appId),
  ]);
  if (!app.results.length) throw new CoreError(404, 'not_found', 'No such app');
  return log.results.map((r) => ({ ...r, allowed: !!r.allowed }));
}

/** For each connector key name, the apps whose script grants name it. */
export async function keyUsers(env: Env, owner: string) {
  const { results } = await owned(env, owner)
    .prepare(
      `SELECT DISTINCT json_extract(h.value, '$.secret') AS key, a.name AS app
       FROM scripts s JOIN apps a ON a.id = s.app_id AND a.deleted IS NULL, json_each(s.grants, '$.hosts') h
      WHERE s.owner = ? AND json_extract(h.value, '$.secret') IS NOT NULL ORDER BY a.name`,
    )
    .bind(owner)
    .all<{ key: string; app: string }>();
  const users = new Map<string, string[]>();
  for (const r of results) users.set(r.key, [...(users.get(r.key) ?? []), r.app]);
  return users;
}

// The reads and the one write the super app's routes need that core does not offer: the account's agents, passkeys,
// feedback, egress log, keys in use and trashed records' delete events. Every query is scoped by owner.
import { CoreError, type EgressLogView } from '../contract';
import { crossing, directory, owned } from '../core/db';
import type { Limit } from '../core/reads';

export type AgentRow = { id: string; name: string; created: number; opens: 'claude' | 'chatgpt' | null; paused: Limit | null };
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

export const isAdmin = async (env: Env, owner: string) =>
  !!(await directory(env).prepare('SELECT 1 FROM users WHERE id = ? AND admin = 1').bind(owner).first());

export async function agents(env: Env, owner: string) {
  return (
    await owned(env, owner)
      .prepare('SELECT id, name, created, opens, paused FROM agents WHERE owner = ? AND revoked IS NULL ORDER BY created DESC')
      .bind(owner)
      .all<AgentRow>()
  ).results;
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

export async function icon(env: Env, owner: string, appId: string) {
  return owned(env, owner).prepare('SELECT icon FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL').bind(appId, owner).first<string>('icon');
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

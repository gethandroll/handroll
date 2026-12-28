import { CoreError, type Actor, type ApprovalsCore } from '../contract';
import { isWithdrawn, scriptGrantsOf } from '../headline';
import { approvalView, apps, commit, endRefused, gatesOf, guard, plan, type ApprovalRow, type Author } from './apps';
import { DEFAULT_GATES, freshTouch } from './auth';
import { historyGuard, jsonBytes } from './history';
import { NEVER_REFUSED, newcomerGuard } from './newcomers';
import { agentReach, reaches } from './reach';
import { users } from './users';
import { owned } from './db';

/** The rows an actor may see: the owner's session all of them, an agent only what it asked for. */
function mine(actor: Actor) {
  if (actor.type !== 'session' && actor.type !== 'agent') throw new CoreError(403, 'forbidden', 'App tokens cannot see approvals');
  return { owner: actor.owner, agent: actor.type === 'agent' ? actor.id : null };
}

/**
 * Whether the actor reaches what the request is about: its app, and the app it asked to copy. A request to copy one names
 * no app of its own until it is approved, and carries the source's kinds, grants and routines.
 */
function shown(actor: Actor, row: ApprovalRow) {
  if (actor.type !== 'agent' || actor.reach === null) return true;
  const { from } = JSON.parse(row.payload) as { from?: { app_id?: string } };
  return [row.app_id, from?.app_id].every((id) => !id || reaches(actor, id));
}

async function load(env: Env, actor: Actor, id: string) {
  const { owner, agent } = mine(actor);
  const row = await owned(env, owner)
    .prepare('SELECT * FROM approvals WHERE id = ?1 AND owner = ?2 AND (?3 IS NULL OR agent_id = ?3)')
    .bind(id, owner, agent)
    .first<ApprovalRow>();
  if (!row || !shown(actor, row)) throw new CoreError(404, 'not_found', `No approval "${id}"`);
  return row;
}

export const approvals: ApprovalsCore = {
  async get(env, actor, id) {
    return approvalView(env, await load(env, actor, id), await users.usernameOf(env, actor.owner));
  },

  async list(env, actor, status) {
    const { owner, agent } = mine(actor);
    const rows = await owned(env, owner)
      .prepare('SELECT * FROM approvals WHERE owner = ?1 AND (?2 IS NULL OR agent_id = ?2) AND (?3 IS NULL OR status = ?3) ORDER BY created DESC')
      .bind(owner, agent, status ?? null)
      .all<ApprovalRow>();
    const username = await users.usernameOf(env, owner);
    const views = await Promise.all(rows.results.filter((row) => shown(actor, row)).map((row) => approvalView(env, row, username)));
    return views.sort((a, b) => Number(!!a.after) - Number(!!b.after)); // what must be decided first comes first
  },

  async decide(env, actor, id, approve, assertion) {
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner, signed in with a passkey, can decide an approval');
    const db = owned(env, actor.owner);
    const row = await load(env, actor, id);
    // Letting a script send a saved key takes a fresh touch of a passkey, not only the session.
    if (approve && row.status === 'pending' && scriptGrantsOf(JSON.parse(row.payload))?.hosts?.some((h) => h.secret !== undefined))
      await freshTouch(env, actor.owner, assertion);
    const decided = async () => {
      const now = await load(env, actor, id);
      if (now.status === 'pending') return null;
      return new CoreError(
        409,
        'conflict',
        isWithdrawn({ result: now.result && JSON.parse(now.result) })
          ? `${now.agent_name} withdrew this request, so nothing changed.`
          : `This approval was already ${now.status}`,
      );
    };
    if (row.status !== 'pending') throw (await decided())!;
    // Settling comes first in each batch, guarded on 'pending': of two decisions racing, exactly one commits, so the change applies at most once.
    const settle = (status: 'approved' | 'denied', result: unknown, appId: string | null) => [
      db
        .prepare("UPDATE approvals SET status = ?, result = ?, app_id = COALESCE(app_id, ?), decided = ? WHERE id = ? AND owner = ? AND status = 'pending'")
        .bind(status, result === null ? null : JSON.stringify(result), appId, Date.now(), id, actor.owner),
      guard(db, 'changes() = 1'),
    ];
    const deny = async (result: unknown) => {
      try {
        await commit(db, settle('denied', result, null));
      } catch (error) {
        throw (await decided()) ?? error;
      }
      if (row.type === 'change_kinds') await endRefused(env, actor.owner);
    };

    if (!approve) {
      await deny(null);
      return approvals.get(env, actor, id);
    }
    // Its pages may save what a waiting change of kinds adds. Not a denial: the version waits on.
    if ((await approvals.get(env, actor, id)).after) throw new CoreError(409, 'conflict', 'Decide first what this app keeps. This version waits for that.');
    if (row.type === 'publish' && (await endRefused(env, actor.owner)).includes(id)) throw (await decided())!;
    // The change is the agent's: its events carry the agent who asked, not the session that said yes.
    // Its reach is the one it has now, so an app taken from it since is not there to change.
    const reach = await agentReach(env, row.owner, row.agent_id);
    const agent: Author = { type: 'agent', owner: row.owner, id: row.agent_id, name: row.agent_name, reach };
    const payload = JSON.parse(row.payload);
    let appId: string;
    try {
      const change = await plan(env, agent, payload, row.app_id); // validated again: the world may have moved since it was asked
      try {
        await commit(db, [...settle('approved', null, change.appId), ...change.statements], payload.app?.slug);
      } catch (error) {
        const lost = await decided();
        if (lost) throw lost;
        // Something moved between planning and the batch: planning again says what, if it can.
        throw await plan(env, agent, payload, row.app_id).then(
          () => error,
          (why) => why,
        );
      }
      appId = change.appId;
      change.after?.(); // starts what the change does outside D1: the repo of a copy
    } catch (error) {
      // Past the day's history nothing is wrong with the change: it keeps waiting, and can be approved tomorrow.
      if (!(error instanceof CoreError) || error.code === 'rate_limited') throw error;
      await deny(error.toJSON()); // throws "already decided" instead when another decision won
      throw error;
    }
    // The app's other requests are not part of what this one did, and each may be large.
    const result = JSON.stringify({ ...(await apps.get(env, actor, appId)), pending_approvals: [] });
    await db.batch([
      db.prepare('UPDATE approvals SET result = ? WHERE id = ? AND owner = ?').bind(result, id, actor.owner),
      // Counted, never refused: the change is made.
      historyGuard(env, actor.owner, jsonBytes(result), Date.now(), false),
      newcomerGuard(env, actor.owner, jsonBytes(result), Date.now(), NEVER_REFUSED),
    ]);
    return approvals.get(env, actor, id);
  },

  async withdraw(env, actor, id) {
    if (actor.type !== 'agent') throw new CoreError(403, 'forbidden', 'Only the agent that asked can withdraw a request');
    const row = await load(env, actor, id);
    // Guarded on 'pending' as a decision is: of a withdrawal and a decision racing, exactly one holds.
    await owned(env, actor.owner)
      .prepare("UPDATE approvals SET status = 'denied', result = ?, decided = ? WHERE id = ? AND owner = ? AND agent_id = ? AND status = 'pending'")
      .bind(JSON.stringify({ code: 'withdrawn', message: 'The agent withdrew this request before it was decided' }), Date.now(), id, actor.owner, actor.id)
      .run();
    if (row.type === 'change_kinds') await endRefused(env, actor.owner);
  },

  gates: gatesOf,

  async setGate(env, actor, gate, on, assertion) {
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can change what needs approval');
    // A screen from before a release may send a rule this one does not know, or name none.
    if (!Object.keys(DEFAULT_GATES).includes(gate))
      throw new CoreError(422, 'invalid', 'Handroll does not know that approval rule, so nothing was changed. Reload this page and try again.', {
        field: 'gate',
      });
    if (typeof on !== 'boolean') throw new CoreError(422, 'invalid', 'on must be true or false', { field: 'on' });
    // Turning a gate off takes a fresh touch of a passkey, not only the session, also when it is off already: another
    // device may turn it on before the write.
    if (!on) await freshTouch(env, actor.owner, assertion);
    // One statement that writes one key, so a change to another gate at the same moment holds too.
    const stored = await owned(env, actor.owner)
      .prepare(
        'INSERT INTO settings (owner, gates) VALUES (?1, json_set(?2, ?3, json(?4))) ON CONFLICT (owner) DO UPDATE SET gates = json_set(settings.gates, ?3, json(?4)) RETURNING gates',
      )
      .bind(actor.owner, JSON.stringify(DEFAULT_GATES), `$.${gate}`, String(on))
      .first<string>('gates');
    return { ...DEFAULT_GATES, ...JSON.parse(stored!) };
  },
};

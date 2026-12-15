import { CoreError, type Actor, type ApprovalsCore, type Gates } from '../contract';
import { scriptGrantsOf } from '../headline';
import { approvalView, apps, commit, gatesOf, guard, plan, type ApprovalRow, type Author } from './apps';
import { DEFAULT_GATES, freshTouch } from './auth';
import { users } from './users';
import { owned } from './db';

/** The rows an actor may see: the owner's session all of them, an agent only what it asked for. */
function mine(actor: Actor) {
  if (actor.type !== 'session' && actor.type !== 'agent') throw new CoreError(403, 'forbidden', 'App tokens cannot see approvals');
  return { owner: actor.owner, agent: actor.type === 'agent' ? actor.id : null };
}

async function load(env: Env, actor: Actor, id: string) {
  const { owner, agent } = mine(actor);
  const row = await env.DB.prepare('SELECT * FROM approvals WHERE id = ?1 AND owner = ?2 AND (?3 IS NULL OR agent_id = ?3)')
    .bind(id, owner, agent)
    .first<ApprovalRow>();
  if (!row) throw new CoreError(404, 'not_found', `No approval "${id}"`);
  return row;
}

export const approvals: ApprovalsCore = {
  async get(env, actor, id) {
    return approvalView(env, await load(env, actor, id), await users.usernameOf(env, actor.owner));
  },

  async list(env, actor, status) {
    const { owner, agent } = mine(actor);
    const rows = await env.DB.prepare(
      'SELECT * FROM approvals WHERE owner = ?1 AND (?2 IS NULL OR agent_id = ?2) AND (?3 IS NULL OR status = ?3) ORDER BY created DESC',
    )
      .bind(owner, agent, status ?? null)
      .all<ApprovalRow>();
    const username = await users.usernameOf(env, owner);
    return Promise.all(rows.results.map((row) => approvalView(env, row, username)));
  },

  async decide(env, actor, id, approve, assertion) {
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner, signed in with a passkey, can decide an approval');
    const row = await load(env, actor, id);
    // Letting a script send a saved key takes a fresh touch of a passkey, not only the session.
    if (approve && row.status === 'pending' && scriptGrantsOf(JSON.parse(row.payload))?.hosts?.some((h) => h.secret !== undefined))
      await freshTouch(env, actor.owner, assertion);
    const decided = async () => {
      const now = await load(env, actor, id);
      return now.status === 'pending' ? null : new CoreError(409, 'conflict', `This approval was already ${now.status}`);
    };
    if (row.status !== 'pending') throw (await decided())!;
    // Settling comes first in each batch, guarded on 'pending': of two decisions racing, exactly one commits, so the change applies at most once.
    const settle = (status: 'approved' | 'denied', result: unknown, appId: string | null) => [
      env.DB.prepare(
        "UPDATE approvals SET status = ?, result = ?, app_id = COALESCE(app_id, ?), decided = ? WHERE id = ? AND owner = ? AND status = 'pending'",
      ).bind(status, result === null ? null : JSON.stringify(result), appId, Date.now(), id, actor.owner),
      guard(owned(env, actor.owner), 'changes() = 1'),
    ];
    const deny = async (result: unknown) => {
      try {
        await commit(owned(env, actor.owner), settle('denied', result, null));
      } catch (error) {
        throw (await decided()) ?? error;
      }
    };

    if (!approve) {
      await deny(null);
      return approvals.get(env, actor, id);
    }
    // The change is the agent's: its events carry the agent who asked, not the session that said yes.
    const agent: Author = { type: 'agent', owner: row.owner, id: row.agent_id, name: row.agent_name };
    const payload = JSON.parse(row.payload);
    let appId: string;
    try {
      const change = await plan(env, agent, payload, row.app_id); // validated again: the world may have moved since it was asked
      try {
        await commit(owned(env, actor.owner), [...settle('approved', null, change.appId), ...change.statements]);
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
      await change.after?.(); // what the change does outside D1: the repo of a copy. It never rejects.
    } catch (error) {
      if (!(error instanceof CoreError)) throw error;
      await deny(error.toJSON()); // throws "already decided" instead when another decision won
      throw error;
    }
    await env.DB.prepare('UPDATE approvals SET result = ? WHERE id = ? AND owner = ?')
      .bind(JSON.stringify(await apps.get(env, actor, appId)), id, actor.owner)
      .run();
    return approvals.get(env, actor, id);
  },

  gates: gatesOf,

  async setGates(env, actor, gates, assertion) {
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can change what needs approval');
    const next = {} as Gates;
    for (const key of Object.keys(DEFAULT_GATES) as (keyof Gates)[]) {
      if (typeof gates?.[key] !== 'boolean') throw new CoreError(422, 'invalid', `${key} must be true or false`, { field: key });
      next[key] = gates[key];
    }
    // Turning any gate off takes a fresh touch of a passkey, not only the session. Every key of `Gates` counts.
    const stored = await env.DB.prepare('SELECT gates FROM settings WHERE owner = ?').bind(actor.owner).first<string>('gates');
    const now = { ...DEFAULT_GATES, ...JSON.parse(stored ?? '{}') } as Gates;
    if ((Object.keys(next) as (keyof Gates)[]).some((key) => now[key] && !next[key])) await freshTouch(env, actor.owner, assertion);
    // Written only over the gates just compared, so a change made meanwhile cannot be turned off without the touch.
    const done = await env.DB.prepare(
      'INSERT INTO settings (owner, gates) VALUES (?1, ?2) ON CONFLICT (owner) DO UPDATE SET gates = excluded.gates WHERE settings.gates IS ?3',
    )
      .bind(actor.owner, JSON.stringify(next), stored)
      .run();
    if (!done.meta.changes) throw new CoreError(409, 'conflict', 'The approval rules changed just now. Look again and try once more.');
    return next;
  },
};

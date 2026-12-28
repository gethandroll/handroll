import type { Actor } from '../contract';
import { crossing } from '../core/db';
import { addDaily } from '../core/quota';

export const FEEDBACK_TYPES = ['blocker', 'pitfall', 'dead_end', 'idea'] as const;

/** An agent's note to the platform, read in the super app. */
export async function submitFeedback(env: Env, actor: Actor, f: { type: (typeof FEEDBACK_TYPES)[number]; message: string; appId: string | null }) {
  const id = crypto.randomUUID();
  const db = crossing(env, 'feedback.agent');
  const note = db
    .prepare('INSERT INTO feedback (id, owner, agent_id, agent_name, app_id, type, message, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, actor.owner, actor.id, actor.name, f.appId, f.type, f.message, Date.now());
  await addDaily(env, db, actor.owner, 'agent_feedback', note, f.message);
  return { id };
}

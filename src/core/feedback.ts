import { CoreError, FEEDBACK_DEVICES, type AdminFeedback, type FeedbackCore } from '../contract';
import { crossing, directory } from './db';
import { addDaily } from './quota';

// What people type in the super app's feedback box, and the admin's list of everyone's feedback: people's notes
// (`tester_feedback`) and the notes agents sent (`feedback`).

export const FEEDBACK_MAX = 2000;
/** The admin's list is the newest this many. */
const LIST_MAX = 500;

export const feedback: FeedbackCore = {
  async send(env, session, { text, app_id, device }) {
    if (typeof text !== 'string' || !text.trim()) throw new CoreError(422, 'invalid', 'Say what you would like to tell us', { field: 'text' });
    if (text.trim().length > FEEDBACK_MAX) throw new CoreError(422, 'invalid', `Keep it under ${FEEDBACK_MAX} characters`, { field: 'text' });
    if (!FEEDBACK_DEVICES.some((d) => d === device))
      throw new CoreError(422, 'invalid', `device must be one of ${FEEDBACK_DEVICES.join(', ')}`, { field: 'device' });
    if (app_id !== undefined && app_id !== null && typeof app_id !== 'string')
      throw new CoreError(422, 'invalid', 'app_id must be a string', { field: 'app_id' });
    // The app is checked and the note stored in one statement, so a note never names an app that is not the sender's.
    const db = crossing(env, 'feedback.send');
    const note = db
      .prepare(
        `INSERT INTO tester_feedback (id, owner, app_id, text, device, created)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE ?3 IS NULL OR EXISTS (SELECT 1 FROM apps WHERE id = ?3 AND owner = ?2 AND deleted IS NULL)`,
      )
      .bind(crypto.randomUUID(), session.owner, app_id ?? null, text.trim(), device, Date.now());
    if (!(await addDaily(db, session.owner, 'feedback', note))) throw new CoreError(404, 'not_found', 'No such app');
  },

  async all(env, admin) {
    const db = directory(env);
    if (!(await db.prepare('SELECT 1 FROM users WHERE id = ? AND admin = 1 AND removed IS NULL').bind(admin.owner).first()))
      throw new CoreError(404, 'not_found', 'No such page');
    const { results } = await db
      .prepare(
        `SELECT * FROM (
         SELECT 'person' AS source, f.id, COALESCE(u.username, '') AS username, f.app_id, f.text, f.device, NULL AS agent_name, NULL AS type, f.created, f.status
           FROM tester_feedback f JOIN users u ON u.id = f.owner
         UNION ALL
         SELECT 'agent', f.id, COALESCE(u.username, ''), f.app_id, f.message, NULL, f.agent_name, f.type, f.created, f.status
           FROM feedback f JOIN users u ON u.id = f.owner
       ) ORDER BY created DESC, id DESC LIMIT ?`,
      )
      .bind(LIST_MAX)
      .all<AdminFeedback>();
    return results;
  },
};

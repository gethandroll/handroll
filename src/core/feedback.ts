import { CoreError, FEEDBACK_DEVICES, type AdminFeedback, type FeedbackCore } from '../contract';
import { crossing, directory } from './db';
import { PAGE, asked } from './find';
import { addDaily } from './quota';
import { asAdmin } from './users';

// What people type in the super app's feedback box, and the admin's list of everyone's feedback: people's notes
// (`tester_feedback`) and the notes agents sent (`feedback`).

export const FEEDBACK_MAX = 2000;

/** Everyone's notes, people's and agents', as one table. */
export const NOTES = `SELECT 'person' AS source, f.id, COALESCE(u.username, '') AS username, f.app_id, f.text, f.device AS "from", f.created, f.status = 'triaged' AS done
    FROM tester_feedback f JOIN users u ON u.id = f.owner
  UNION ALL
  SELECT 'agent', f.id, COALESCE(u.username, ''), f.app_id, f.message, f.agent_name || ', ' || CASE f.type
      WHEN 'blocker' THEN 'Blocked' WHEN 'pitfall' THEN 'Pitfall' WHEN 'dead_end' THEN 'Dead end' WHEN 'idea' THEN 'Idea' ELSE f.type END, f.created, f.status = 'triaged'
    FROM feedback f JOIN users u ON u.id = f.owner`;

/** The admin's filters. A note is done once it is `triaged`, by the admin or, for an agent's, by its owner. */
const SHOWN = { open: 'NOT done', done: 'done' };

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
    if (!(await addDaily(env, db, session.owner, 'feedback', note, text))) throw new CoreError(404, 'not_found', 'No such app');
  },

  async find(env, admin, { q, show, cursor }) {
    await asAdmin(env, admin);
    const { q: words, where } = asked({ q, show }, SHOWN);
    // Two tables share no rowid, so the cursor is the time and the id of the page's last note.
    const [, at, id] = /^(\d{1,15})-([\w-]{1,80})$/.exec(String(cursor)) ?? [];
    if (cursor && !at) throw new CoreError(400, 'bad_request', 'bad cursor');
    const { results } = await directory(env)
      .prepare(
        `SELECT * FROM (${NOTES}) WHERE ${where} AND (instr(lower(text), ?1) > 0 OR instr(username, ?1) > 0) AND (?2 IS NULL OR (created, id) < (?2, ?3))
         ORDER BY created DESC, id DESC LIMIT ?4`,
      )
      .bind(words, at ? Number(at) : null, id ?? null, PAGE + 1)
      .all<AdminFeedback>();
    const items = results.slice(0, PAGE).map((f) => ({ ...f, done: !!f.done }));
    const last = items.at(-1);
    return { items, cursor: results.length > PAGE ? `${last!.created}-${last!.id}` : null };
  },

  async mark(env, admin, id, done) {
    await asAdmin(env, admin);
    if (typeof done !== 'boolean') throw new CoreError(422, 'invalid', 'done must be true or false', { field: 'done' });
    const db = directory(env);
    const marked = await db.batch(
      ['tester_feedback', 'feedback'].map((table) => db.prepare(`UPDATE ${table} SET status = ? WHERE id = ?`).bind(done ? 'triaged' : 'new', id)),
    );
    if (!marked.some((m) => m.meta.changes)) throw new CoreError(404, 'not_found', 'No such feedback');
  },
};

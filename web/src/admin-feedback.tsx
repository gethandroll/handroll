import type { AdminFeedback } from '../../src/contract';
import { call } from './api';
import { Failed, Loading, useLoad } from './ui';
import { FEEDBACK_TYPE, when } from './words';

/** Admin: feedback from people and their agents, newest first. */
export function FeedbackInbox() {
  const { data, error } = useLoad(() => call<{ feedback: AdminFeedback[] }>('/s/admin/feedback'));
  return (
    <section aria-labelledby="s-feedback">
      <h2 id="s-feedback">Feedback</h2>
      {error ? (
        <Failed error={error} />
      ) : !data ? (
        <Loading />
      ) : !data.feedback.length ? (
        <p class="muted">No feedback yet.</p>
      ) : (
        <ul class="cards">
          {data.feedback.map((f) => (
            <li key={`${f.source}-${f.id}`} class={f.status === 'triaged' ? 'done' : ''}>
              <div>
                <strong>{f.username || 'A removed account'}</strong>{' '}
                <span class="muted">{f.source === 'agent' ? `${f.agent_name}, ${FEEDBACK_TYPE[f.type ?? ''] ?? f.type}` : f.device}</span>
                <p>{f.text}</p>
                <div class="muted">{when(f.created)}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

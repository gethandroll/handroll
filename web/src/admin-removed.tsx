import { api, send } from './api';
import { Failed, Loading, Problem, useAction, useLoad } from './ui';
import { day, when } from './words';

/** How long a removed account's username stays taken: the same 90 days the server holds it for. */
const HOLD_MS = 90 * 24 * 60 * 60 * 1000;

/** Admin: removed accounts. A removed account's username stays taken for 90 days, then until "Release name" lets someone else join with it. */
export function RemovedAccounts() {
  const { data, error, reload } = useLoad(() => send(api.admin.users.removed.$get()));
  const act = useAction();
  const release = (id: string) =>
    act.run(async () => {
      await send(api.admin.users[':id']['release-username'].$post({ param: { id } }));
      reload();
    });
  return (
    <section aria-labelledby="s-removed">
      <h2 id="s-removed">Removed accounts</h2>
      {error ? (
        <Failed error={error} />
      ) : !data ? (
        <Loading />
      ) : !data.users.length ? (
        <p class="muted">No removed accounts.</p>
      ) : (
        <ul class="cards">
          {data.users.map((u) => (
            <li key={u.id}>
              <div>
                <strong>{u.username || 'Name released'}</strong>
                <div class="muted">Removed {when(u.removed)}</div>
              </div>
              {u.username && u.removed + HOLD_MS > Date.now() && <div class="muted">Can be released on {day(u.removed + HOLD_MS)}</div>}
              {u.username && u.removed + HOLD_MS <= Date.now() && (
                <div class="row">
                  <button class="plain" disabled={act.busy} aria-label={`Release name ${u.username}`} onClick={() => void release(u.id)}>
                    Release name
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Problem>{act.error}</Problem>
    </section>
  );
}

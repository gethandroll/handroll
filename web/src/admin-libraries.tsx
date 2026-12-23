import { api, send } from './api';
import { filesWaiting, liveApps, noticeReached } from './admin-words';
import { Failed, Loading, useLoad } from './ui';

/** Admin: how many live apps name each version of a library Handroll serves. Counts alone, but for a version with a known problem: then each app's address, and whether a notification went out. */
export function Libraries() {
  const { data, error } = useLoad(() => send(api.admin.libraries.$get()));
  return (
    <section aria-labelledby="s-libraries">
      <h2 id="s-libraries">Libraries</h2>
      {error ? (
        <Failed error={error} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <p class="muted">{filesWaiting(data.waiting)}</p>
          <ul class="cards">
            {data.libraries.map(({ id, apps, affected }) => (
              <li key={id}>
                <div>
                  <strong>{id}</strong>
                  <div class="muted">
                    {liveApps(apps)}
                    {affected && '. It has a known problem.'}
                  </div>
                  {affected && (
                    <ul class="plainlist">
                      {affected.map(({ address, reached }) => (
                        <li key={address}>
                          {address} <span class="muted">{noticeReached(reached)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

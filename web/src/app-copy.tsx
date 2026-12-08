import { useRef, useState } from 'preact/hooks';
import type { AppDetail, CopyLink } from '../../src/contract';
import { call } from './api';
import { CopyBox, Failed, Loading, Problem, useAction, useLoad } from './ui';
import { when } from './words';

/** "Give a copy" on an app's page: making single-use copy links and cancelling the open ones. */
export function GiveCopy({ app }: { app: AppDetail }) {
  const path = `/s/apps/${app.id}/copies`;
  const { data, error, reload } = useLoad(() => call<{ links: CopyLink[] }>(path));
  const act = useAction();
  // A link's address is known only as it is made: the list holds no addresses, so the new one is shown once.
  const [made, setMade] = useState<{ url: string; id: string } | null>(null);
  const [note, setNote] = useState('');
  const noteRef = useRef<HTMLParagraphElement>(null);
  const give = () =>
    void act.run(async () => {
      const r = await call<{ url: string; link: CopyLink }>(path, 'POST');
      setMade({ url: r.url, id: r.link.id });
      setNote('');
      reload();
    });
  const cancel = (link: CopyLink) =>
    void act
      .run(async () => {
        await call(`${path}/${link.id}`, 'DELETE');
        if (made?.id === link.id) setMade(null);
        setNote('Cancelled the link.');
        reload();
      })
      .then((ok) => ok && requestAnimationFrame(() => noteRef.current?.focus()));
  return (
    <section aria-labelledby="give-copy">
      <h2 id="give-copy">Give a copy</h2>
      <p class="muted">
        A link that gives one person their own copy of {app.name}: its live pages and code. Nothing you saved in it goes along. It works once and expires in two
        weeks.
      </p>
      {app.live_version === null ? (
        <p class="muted">You can give a copy once {app.name} is live.</p>
      ) : (
        <p>
          <button type="button" disabled={act.busy} onClick={give}>
            Give a copy
          </button>
        </p>
      )}
      {made && <CopyBox value={made.url} label="Copy link" buttonLabel="Copy link" />}
      <Problem>{act.error}</Problem>
      {error ? (
        <Failed error={error} />
      ) : !data ? (
        <Loading />
      ) : (
        data.links.length > 0 && (
          <ul class="cards" aria-label="Open copy links">
            {data.links.map((l) => (
              <li key={l.id}>
                <div>
                  Made {when(l.created)}
                  <div class="muted">Expires {when(l.expires)}</div>
                </div>
                <button type="button" class="danger" disabled={act.busy} aria-label={`Cancel the link made ${when(l.created)}`} onClick={() => cancel(l)}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        )
      )}
      <p class="muted" role="status" tabIndex={-1} ref={noteRef}>
        {note}
      </p>
    </section>
  );
}

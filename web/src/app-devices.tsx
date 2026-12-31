import { useRef, useState } from 'preact/hooks';
import type { AppDetail, DeviceView } from '../../src/contract';
import { call } from './api';
import { AppScreen, Confirm, Failed, Loading, Problem, useAction, useLoad } from './ui';
import { dated, when } from './words';

/** The devices signed in to one app, each with a way to sign it out, and its widgets on the owner's home screens, each with a way to turn it off. */
export const Devices = ({ slug }: { slug: string }) => (
  <AppScreen slug={slug} title="Signed-in devices" tab={(name) => `Devices signed in to ${name}`}>
    {(app) => <List app={app} />}
  </AppScreen>
);

function List({ app }: { app: AppDetail }) {
  const path = `/s/apps/${app.id}/devices`;
  const { data, error, reload } = useLoad(() => call<{ devices: DeviceView[] }>(path));
  const act = useAction();
  const [ending, setEnding] = useState<DeviceView | null>(null);
  const [note, setNote] = useState('');
  const noteRef = useRef<HTMLParagraphElement>(null);
  // The card goes, so focus goes to the note that says so; when nothing changed, it is back on the button (useAction).
  const end = (d: DeviceView) => {
    setNote('');
    void act
      .run(async () => {
        await call(`${path}/${d.id}`, 'DELETE');
        setNote(d.kind === 'widget' ? 'Turned off the widget.' : `Signed out ${d.name}.`);
        reload();
      })
      .then((ok) => ok && requestAnimationFrame(() => noteRef.current?.focus()));
  };
  const cards = (kind: DeviceView['kind']) => {
    const of = data!.devices.filter((d) => d.kind === kind);
    const widget = kind === 'widget';
    const stop = widget ? 'Turn off' : 'Sign out';
    return (
      of.length > 0 && (
        <ul class="cards">
          {of.map((d) => (
            <li key={d.id}>
              <div>
                <strong>{d.name}</strong>
                <div class="muted">
                  {/* A phone refreshes its widget by itself, many times a day, and the first of each day is kept: so a day, and no "used". */}
                  {widget
                    ? `Added ${when(d.created)}${d.last_used ? ` · last refreshed ${dated(d.last_used, true)}` : ' · not refreshed yet'}`
                    : `Signed in ${when(d.created)}${d.last_used ? ` · last used ${when(d.last_used)}` : ' · not used yet'}`}
                </div>
              </div>
              <button
                class="danger"
                disabled={act.busy}
                aria-label={`${stop} ${widget ? `widget, ${d.name}, added` : `${d.name}, signed in`} ${when(d.created)}`}
                onClick={() => setEnding(d)}
              >
                {stop}
              </button>
            </li>
          ))}
        </ul>
      )
    );
  };
  const widgets = data && cards('widget');
  return (
    <>
      {error ? (
        <Failed error={error} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          {cards('browser') || <p class="muted">No device is signed in to {app.name}.</p>}
          {widgets && (
            <>
              <h2>Home screen widgets</h2>
              {widgets}
            </>
          )}
        </>
      )}
      <p class="muted" role="status" tabIndex={-1} ref={noteRef}>
        {note}
      </p>
      <Problem>{act.error}</Problem>
      {ending &&
        (ending.kind === 'widget' ? (
          <Confirm title="Turn off this widget?" yes="Turn off" onYes={() => end(ending)} onNo={() => setEnding(null)}>
            It clears at its next refresh.
          </Confirm>
        ) : (
          <Confirm title={`Sign out ${ending.name}?`} yes="Sign out" onYes={() => end(ending)} onNo={() => setEnding(null)}>
            {app.name} stops working there until it is signed in again. For a lost device, also remove its passkey in Settings: a device still signed in to
            Handroll can sign itself back in.
          </Confirm>
        ))}
    </>
  );
}

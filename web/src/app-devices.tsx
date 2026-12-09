import { useRef, useState } from 'preact/hooks';
import type { AppDetail, DeviceView } from '../../src/contract';
import { call } from './api';
import { AppScreen, Confirm, Failed, Loading, Problem, useAction, useLoad } from './ui';
import { when } from './words';

/** The devices signed in to one app, each with a way to sign it out. */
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
    setEnding(null);
    setNote('');
    void act
      .run(async () => {
        await call(`${path}/${d.id}`, 'DELETE');
        setNote(`Signed out ${d.name}.`);
        reload();
      })
      .then((ok) => ok && requestAnimationFrame(() => noteRef.current?.focus()));
  };
  return (
    <>
      {error ? (
        <Failed error={error} />
      ) : !data ? (
        <Loading />
      ) : data.devices.length === 0 ? (
        <p class="muted">No device is signed in to {app.name}.</p>
      ) : (
        <ul class="cards">
          {data.devices.map((d) => (
            <li key={d.id}>
              <div>
                <strong>{d.name}</strong>
                <div class="muted">
                  Signed in {when(d.created)}
                  {d.last_used ? ` · last used ${when(d.last_used)}` : ' · not used yet'}
                </div>
              </div>
              <button class="danger" disabled={act.busy} aria-label={`Sign out ${d.name}, signed in ${when(d.created)}`} onClick={() => setEnding(d)}>
                Sign out
              </button>
            </li>
          ))}
        </ul>
      )}
      <p class="muted" role="status" tabIndex={-1} ref={noteRef}>
        {note}
      </p>
      <Problem>{act.error}</Problem>
      {ending && (
        <Confirm title={`Sign out ${ending.name}?`} yes="Sign out" onYes={() => end(ending)} onNo={() => setEnding(null)}>
          {app.name} stops working there until it is signed in again. For a lost device, also remove its passkey in Settings: a device still signed in to
          Handroll can sign itself back in.
        </Confirm>
      )}
    </>
  );
}

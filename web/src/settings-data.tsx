import { useState } from 'preact/hooks';
import { FEEDBACK_DEVICES } from '../../src/contract';
import { api, get, send } from './api';
import { RemoveAccount } from './settings-remove';
import { RemovedApps } from './settings-removed-apps';
import { touch } from './signin';
import { Tell, thisDevice } from './tell';
import { Back, Heading, Problem, useAction, useLoad } from './ui';

/** Everything the account keeps, in a file: the passkey first, then the browser goes to the address it is saved from. */
function Export() {
  const act = useAction();
  const [note, setNote] = useState('');
  const save = () => {
    setNote('');
    void act.run(async () => {
      const { url } = await send(api.export.$post({ json: await touch('nothing was exported') }));
      location.assign(url);
      setNote('Your file is on its way.');
    });
  };
  return (
    <>
      <p class="muted">One file with your apps and their files, records, activity and settings. It leaves out every key, token and secret.</p>
      <p>
        <button type="button" disabled={act.busy} onClick={save}>
          Export my data
        </button>
      </p>
      <p class="muted" role="status">
        {note}
      </p>
      <Problem>{act.error}</Problem>
    </>
  );
}

/** What the account keeps: a download of it, the removed apps, then the way to delete the account, which says to export first. */
export const Data = () => (
  <>
    <Back to="/settings" name="Settings" />
    <Heading title="Your data" />
    <Export />
    <RemovedApps />
    <RemoveAccount />
  </>
);

/** A note to the people who run this Handroll, about it or about one app. */
export function Feedback() {
  const { data: apps } = useLoad(get.apps);
  // Set to the device this most likely is, which the person can change.
  const [device, setDevice] = useState(thisDevice);
  const [app, setApp] = useState('');
  return (
    <>
      <Back to="/settings" name="Settings" />
      <Heading title="Send feedback" />
      <Tell label="What would you like us to know?" button="Send feedback" device={device} about={app || undefined}>
        <label for="feedback-device">Device</label>
        <select id="feedback-device" value={device} onChange={(e) => setDevice(e.currentTarget.value as typeof device)}>
          {FEEDBACK_DEVICES.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        {!!apps?.length && (
          <>
            <label for="feedback-app">About</label>
            <select id="feedback-app" value={app} onChange={(e) => setApp(e.currentTarget.value)}>
              <option value="">Handroll in general</option>
              {apps.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </>
        )}
      </Tell>
    </>
  );
}

import { useState } from 'preact/hooks';
import { FEEDBACK_DEVICES } from '../../src/contract';
import { call, get } from './api';
import { RemoveAccount } from './settings-remove';
import { RemovedApps } from './settings-removed-apps';
import { Back, Heading, Problem, useAction, useLoad } from './ui';

// The device this browser most likely is, which the person can change.
const guess = () =>
  /android/i.test(navigator.userAgent) ? 'Android' : /ipad/i.test(navigator.userAgent) ? 'iPad' : /iphone/i.test(navigator.userAgent) ? 'iPhone' : 'computer';

/** Everything the account keeps: a download of it, then the way to delete the account, which says to export first. */
export const Data = () => (
  <>
    <Back to="/settings" name="Settings" />
    <Heading title="Your data" />
    <p class="muted">One file with your apps and their files, records, activity and settings. It leaves out every key, token and secret.</p>
    <p>
      <a class="button" href="/s/export" download>
        Export my data
      </a>
    </p>
    <RemovedApps />
    <RemoveAccount />
  </>
);

/** A note to the people who run this Handroll, about it or about one app. */
export function Feedback() {
  const { data: apps } = useLoad(get.apps);
  const act = useAction();
  const [text, setText] = useState('');
  const [device, setDevice] = useState(guess);
  const [app, setApp] = useState('');
  const [sent, setSent] = useState(false);
  const send = (e: Event) => {
    e.preventDefault();
    setSent(false);
    void act
      .run(() => call('/s/feedback', 'POST', { text, device, ...(app && { app_id: app }) }))
      .then((ok) => {
        if (!ok) return;
        setText('');
        setSent(true);
      });
  };
  return (
    <>
      <Back to="/settings" name="Settings" />
      <Heading title="Send feedback" />
      <form onSubmit={send}>
        <label for="feedback-text">What would you like us to know?</label>
        <textarea id="feedback-text" rows={4} required maxLength={2000} value={text} onInput={(e) => setText(e.currentTarget.value)} />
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
        <div class="row">
          <button type="submit" disabled={act.busy}>
            Send feedback
          </button>
        </div>
      </form>
      <Problem>{act.error}</Problem>
      <p class="muted" role="status">
        {sent ? 'Sent. Thank you.' : ''}
      </p>
    </>
  );
}

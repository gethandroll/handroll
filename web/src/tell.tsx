import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { TesterFeedback } from '../../src/contract';
import { call } from './api';
import { inApp } from './native';
import { Problem, useAction } from './ui';

type Device = TesterFeedback['device'];

/**
 * The device this most likely is. An iPad's browser can call itself a computer, but inside the iOS app what is not an
 * iPhone is an iPad.
 */
export const thisDevice = (): Device => {
  const agent = navigator.userAgent;
  if (/iphone/i.test(agent)) return 'iPhone';
  if (inApp() || /ipad/i.test(agent)) return 'iPad';
  return /android/i.test(agent) ? 'Android' : 'computer';
};

/** A note to the people who run this Handroll, about it or, with `about`, one app. `children` are the form's other fields. */
export function Tell({
  label,
  button,
  device,
  about,
  children,
}: {
  label: string;
  button: string;
  device: Device;
  about: string | undefined;
  children?: ComponentChildren;
}) {
  const act = useAction();
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const send = (e: Event) => {
    e.preventDefault();
    setSent(false);
    void act
      .run(() => call('/s/feedback', 'POST', { text, device, app_id: about }))
      .then((ok) => {
        if (!ok) return;
        setText('');
        setSent(true);
      });
  };
  return (
    <>
      <form onSubmit={send}>
        <label for="feedback-text">{label}</label>
        <textarea id="feedback-text" rows={4} required maxLength={2000} value={text} onInput={(e) => setText(e.currentTarget.value)} />
        {children}
        <div class="row">
          <button type="submit" disabled={act.busy}>
            {button}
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

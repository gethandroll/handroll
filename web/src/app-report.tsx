import { useState } from 'preact/hooks';
import type { AppDetail, TesterFeedback } from '../../src/contract';
import { call } from './api';
import { inApp } from './native';
import { Problem, useAction } from './ui';

// "Report" on an app page: feedback that names the app.

// The device this most likely is. An iPad's browser can call itself a computer, but inside the iOS app what is not an
// iPhone is an iPad.
const device = (): TesterFeedback['device'] => {
  const agent = navigator.userAgent;
  if (/iphone/i.test(agent)) return 'iPhone';
  if (inApp() || /ipad/i.test(agent)) return 'iPad';
  return /android/i.test(agent) ? 'Android' : 'computer';
};

export function AppReport({ app }: { app: AppDetail }) {
  const act = useAction();
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const send = (e: Event) => {
    e.preventDefault();
    setSent(false);
    void act
      .run(() => call('/s/feedback', 'POST', { text, device: device(), app_id: app.id }))
      .then((ok) => {
        if (!ok) return;
        setText('');
        setSent(true);
      });
  };
  return (
    <section aria-labelledby="report">
      <h2 id="report">Report</h2>
      <form onSubmit={send}>
        <label for="report-text">What would you like us to know about {app.name}?</label>
        <textarea id="report-text" rows={4} required maxLength={2000} value={text} onInput={(e) => setText(e.currentTarget.value)} />
        <div class="row">
          <button type="submit" disabled={act.busy}>
            Send report
          </button>
        </div>
      </form>
      <Problem>{act.error}</Problem>
      <p class="muted" role="status">
        {sent ? 'Sent. Thank you.' : ''}
      </p>
    </section>
  );
}

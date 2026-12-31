import { useEffect, useState } from 'preact/hooks';
import type { Me } from './api';
import { TIPS_PUSH, chooseTips, timeZone, usePush } from './push';
import { Dialog, Problem } from './ui';

// This device's answer. The name is older than the dialog: whoever said "Not now" to the card it replaced is not asked.
const ASKED = 'handroll.notify-offer';
/** Whether this device was asked. Where storage is blocked nothing could remember the answer, so it is never asked. */
export function wasAsked() {
  try {
    return localStorage.getItem(ASKED) === '1';
  } catch {
    return true;
  }
}
const keepAsked = () => {
  try {
    localStorage.setItem(ASKED, '1');
  } catch {
    // Storage is full: it asks again next time.
  }
};

/**
 * Handroll asks for notifications by itself, once on each device where they are possible and not on. Apps draws it on
 * the first visit with an app or an agent, in the iPhone app the first of all, with nothing else to ask. "Allow
 * notifications" opens the phone's or browser's own question in the same tap: a page cannot open that without one
 * everywhere, and one refused for want of a reason is refused for good. Any answer, and Escape, ends it here (`done`);
 * the switch stays in Settings. With nothing to ask, or an approval that came meanwhile (`waits`), it draws nothing and
 * says so (`skip`).
 */
export function NotifyAsk({ me, waits, skip, done }: { me: Me; waits: boolean; skip: () => void; done: () => void }) {
  const { state, turnOn, act } = usePush();
  const [open, setOpen] = useState(false);
  const [tips, setTips] = useState(false);
  useEffect(() => {
    if (open || (state === 'checking' && !act.error)) return;
    if (state === 'off' && !act.error && !waits) return setOpen(true);
    // On already: that device needs no question, also after its switch is turned off.
    if (state === 'on') keepAsked();
    skip();
  }, [state, act.error]);
  if (!open) return null;
  const close = () => {
    keepAsked();
    done();
  };
  const allow = async () => {
    const chosen =
      tips &&
      (async () => {
        await chooseTips(true, timeZone());
        me.tips = { on: true, push: true };
      });
    if (await turnOn(chosen || undefined)) close();
  };
  return (
    <Dialog title="Know when Handroll needs you" closedby="closerequest" onClose={close}>
      <p>Get a notification on this device when an AI you connect needs your yes, when a new app is live, or when a routine may have stopped.</p>
      {me.tips?.on && (
        <label class="check">
          <input type="checkbox" checked={tips} onChange={(e) => setTips(e.currentTarget.checked)} />
          {TIPS_PUSH}
        </label>
      )}
      <div class="row">
        <button type="button" disabled={act.busy} onClick={allow}>
          Allow notifications
        </button>
        <button type="button" class="link" onClick={close}>
          Not now
        </button>
      </div>
      <Problem>{act.error}</Problem>
    </Dialog>
  );
}

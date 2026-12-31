import { useState } from 'preact/hooks';
import { call } from './api';
import { androidApp } from './install';
import { Dialog, Loading, Problem, useAction } from './ui';

/**
 * "Add widget", for a live app that has a home screen widget, which whoever places this has checked: only inside
 * Handroll's Android app, which can ask the phone to place one. Any Android app that opens a link here is named as
 * androidApp(), so the name is read.
 *
 * The button in the dialog is a link that holds a one-time code, for the reason installLink() gives, so the code is asked
 * for as the dialog opens. It is asked for here, so that opening the dialog again before it has come asks for no other.
 */
export function AddWidget({ app }: { app: { id: string; name: string } }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const act = useAction();
  const phone = androidApp();
  if (!phone?.startsWith('app.handroll')) return null;
  const close = () => setOpen(false);
  const show = () => {
    setOpen(true);
    if (act.busy) return;
    setCode('');
    void act.run(async () => setCode((await call<{ code: string }>(`/s/apps/${app.id}/widget`, 'POST')).code));
  };
  return (
    <>
      <button type="button" class="plain" aria-label={`Add widget for ${app.name}`} onClick={show}>
        Add widget
      </button>
      {open && (
        <Dialog title={`Add a widget for ${app.name}`} onClose={close}>
          <p>It goes on your home screen, where anyone who sees this phone can read it.</p>
          {act.busy && <Loading />}
          <Problem>{act.error}</Problem>
          <div class="row">
            {code && (
              // The code is good once, so the button goes with the tap.
              <a class="button" href={`intent://widget?code=${code}#Intent;scheme=handroll;package=${phone};end`} onClick={close}>
                Add to home screen
              </a>
            )}
            <button type="button" class="plain" onClick={close}>
              Close
            </button>
          </div>
          {code && (
            <p class="muted">
              The button works once, for 10 minutes. If nothing happens, tap “Add widget” again. If it still does not work, update the Handroll app.
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}

import { useState } from 'preact/hooks';
import { api, send } from './api';
import { touch } from './signin';
import { Problem, useAction, useBeside, useLoad } from './ui';
import { when } from './words';

/** On Home: a recovery link that an admin made for this account and that still works or will, and the way to refuse it. */
export function RecoveryNotice() {
  const { data, refresh } = useLoad(() => send(api.recovery.$get()));
  useBeside(refresh);
  const act = useAction();
  const [refused, setRefused] = useState(false);
  const opens = data?.recovery?.opens;
  // What came of refusing stays once the link is gone.
  if (!opens && !refused && !act.error) return null;
  const refuse = async () => {
    await act.run(async () => {
      await send(api.recovery.refuse.$post({ json: await touch('nothing was refused') }));
      setRefused(true);
    });
    // After a failure too: the link may have been used or have ended since the card was drawn.
    await refresh();
  };
  return (
    <section class="banner" aria-labelledby="recovery-notice">
      <h2 id="recovery-notice">A recovery link for your account</h2>
      {!!opens && (
        <>
          <p>
            Handroll’s admin made a link that adds a passkey to your account and signs in.{' '}
            {opens > Date.now() ? `It starts to work ${when(opens)}.` : 'It works now.'} If you did not ask for it, refuse it.
          </p>
          <button type="button" disabled={act.busy} onClick={() => void refuse()}>
            Refuse it
          </button>
        </>
      )}
      <p role="status">{refused && !opens && 'Refused. The link no longer works.'}</p>
      <Problem>{act.error}</Problem>
    </section>
  );
}

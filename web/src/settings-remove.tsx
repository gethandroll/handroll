import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { useState } from 'preact/hooks';
import { SIGNED_OUT, api, call, send } from './api';
import { Problem, useAction } from './ui';

/**
 * Settings: "Delete my account". It takes the username typed and a passkey touch; once the server answers, the
 * session is gone and the shell shows the sign-in screen.
 */
export function RemoveAccount() {
  const [open, setOpen] = useState(false);
  const act = useAction();
  const remove = (e: Event) => {
    e.preventDefault();
    const username = (new FormData(e.currentTarget as HTMLFormElement).get('username') as string).trim();
    void act.run(async () => {
      const { challenge_id, options } = await send(api.account.remove.options.$post());
      const assertion = await startAuthentication({ optionsJSON: options as PublicKeyCredentialRequestOptionsJSON }).catch(() => {
        throw new Error('That was cancelled, so nothing was deleted.');
      });
      await call('/s/account/remove', 'POST', { assert_challenge_id: challenge_id, assertion, username });
      dispatchEvent(new Event(SIGNED_OUT));
    });
  };
  return (
    <section aria-labelledby="s-remove">
      <h2 id="s-remove">Delete my account</h2>
      <p class="muted">
        Deletes your apps and everything they keep, your agents, your passkeys and your history. Commits pushed to an app’s repository and never synced are
        deleted with it. This cannot be undone: export first to keep a copy.
      </p>
      {open ? (
        <form onSubmit={remove}>
          <label for="remove-username">Type your username to confirm</label>
          <input id="remove-username" name="username" type="text" required autocomplete="off" autocapitalize="none" spellcheck={false} />
          <Problem>{act.error}</Problem>
          <div class="row">
            <button type="submit" class="danger" disabled={act.busy}>
              Delete my account forever
            </button>
            <button type="button" class="plain" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button class="danger wide" onClick={() => setOpen(true)}>
          Delete my account
        </button>
      )}
    </section>
  );
}

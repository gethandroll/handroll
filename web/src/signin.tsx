import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { useState } from 'preact/hooks';
import { ApiError, call } from './api';
import { Heading, Link, Problem, useAction } from './ui';
import { Mark } from './mark';

// Handroll's own refusals, and a request that never reached it (see `call`), already say what to do. The browser's
// wording, for a cancelled prompt or a passkey it could not use, is not for us to show. A SecurityError is the address:
// the page is open somewhere other than where this Handroll's passkeys belong, so another browser would not help.
// A browser inside another app (the sheet an agent's app opens a link in) often may not use passkeys at all. It
// refuses with the same NotAllowedError as a cancelled prompt, only at once: no one reads a prompt and dismisses
// it within a second, so a refusal that fast is taken to mean no prompt was shown.
const NO_PROMPT_MS = 1000;
const friendly = (e: unknown) =>
  e instanceof ApiError ? e.message
  : e instanceof Error && e.name === 'NotAllowedError' ? ((e as { ms?: number }).ms! < NO_PROMPT_MS ? 'No passkey prompt opened. If this page is inside another app, open it in Safari or Chrome and try again.' : 'That was cancelled. Try again when you are ready.')
  : e instanceof Error && e.name === 'SecurityError' ? 'Passkeys do not work at this address. Open Handroll at the address it was set up on.'
  : 'Your passkey could not be used here. Try again, or open this page in another browser.';

async function ceremony<T>(kind: 'login' | 'enroll', extra: Record<string, unknown>, ask: (options: any) => Promise<T>) {
  const { challenge_id, options } = await call<{ challenge_id: string; options: any }>(`/auth/${kind}/options`, 'POST', extra);
  const asked = Date.now();
  const response = await ask(options).catch((e) => {
    throw Object.assign(e, { ms: Date.now() - asked }); // how long the prompt was up, for `friendly`
  });
  await call(`/auth/${kind}/verify`, 'POST', { ...extra, challenge_id, response });
}

/** Add a passkey while signed in (Settings). */
export const addPasskey = (name: string) => ceremony('enroll', { name }, (optionsJSON) => startRegistration({ optionsJSON }));

export function SignIn({ firstRun, onDone }: { firstRun: boolean; onDone: () => void }) {
  const { busy, error, run } = useAction();
  const [show, setShow] = useState(false);
  const submit = (e: Event) => {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const setup_secret = firstRun ? (new FormData(form).get('code') as string).trim() : undefined;
    void run(async () => {
      try {
        await (firstRun ? ceremony('enroll', { setup_secret }, (optionsJSON) => startRegistration({ optionsJSON })) : ceremony('login', {}, (optionsJSON) => startAuthentication({ optionsJSON })));
      } catch (e) {
        throw new Error(friendly(e));
      }
      onDone();
    });
  };
  return (
    <main class="center">
      <a href="/" aria-label="Handroll home"><Mark big /></a>
      {/* The tab reads "Set up · Handroll", not Handroll twice. */}
      {firstRun ? <Heading title="Set up">Set up Handroll</Heading> : <Heading title="Welcome back" />}
      <form onSubmit={submit}>
        {firstRun ? (
          <>
            <p>Enter the setup code you were given. Then your phone or computer will ask you to create a passkey, which replaces a password.</p>
            <label for="code">Setup code</label>
            <div class="field-wrap">
              {/* The code is case-sensitive, so a shown code must not be capitalised or corrected as it is typed.
                  autoCorrect is spelt so that Preact sets the attribute: the autocorrect property is a boolean where
                  it exists, and "off" would turn it on. Preact's types refuse a type that switches between text and
                  password, hence the cast. */}
              <input id="code" name="code" type={(show ? 'text' : 'password') as 'text'} autocomplete="off" autocapitalize="off" autoCorrect="off" spellcheck={false} required />
              <button type="button" class="plain" aria-controls="code" onClick={() => setShow((s) => !s)}>{show ? 'Hide code' : 'Show code'}</button>
            </div>
          </>
        ) : (
          <p>Sign in with the passkey on this phone or computer.</p>
        )}
        <Problem>{error}</Problem>
        <button type="submit" class="action" disabled={busy}>{firstRun ? 'Create my passkey' : 'Sign in with your passkey'}</button>
      </form>
      {!firstRun && (
        <details>
          <summary>Need help signing in?</summary>
          <p class="muted">Signing in on a new device? Choose your phone or another device when the passkey prompt appears, or add a passkey from Settings on a device already signed in. Lost every passkey? Whoever set up your Handroll can clear the old passkeys. Then this page asks for your setup code so you can make a new one, and your apps and records stay.</p>
        </details>
      )}
      <p class="center-link"><Link to="/explore">Browse ideas first</Link></p>
    </main>
  );
}

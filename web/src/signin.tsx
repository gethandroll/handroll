import { startAuthentication, startRegistration, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { useEffect, useState } from 'preact/hooks';
import { ALL_TAKEN, type SignupDoor } from '../../src/contract';
import {
  CANNOT,
  COPY_HEADING,
  COPY_OPEN,
  CREATE_BUTTON,
  INVITE_ONLY_LEAD,
  MADE_HEADING,
  MAKE_ACCOUNT_BUTTON,
  NEW_HERE,
  ON_WAITLIST,
  OPEN_BUTTON,
  SETUP_LEAD,
  SIGN_IN_BUTTON,
  SIGN_IN_LEAD,
  USERNAME_RULE,
  usernameProblem,
  WAITLIST_BUTTON,
  WELCOME,
} from './account-words';
import { api, ApiError, call, send, type Passkey } from './api';
import { Heading, Link, Problem, useAction } from './ui';
import { Mark } from './mark';
import { inSheet } from './native';
import { ReviewSignIn } from './signin-review';
import { when } from './words';

// Handroll's own refusals, and a request that never reached it (see `call`), already say what to do. The browser's
// wording, for a cancelled prompt or a passkey it could not use, is not for us to show. A SecurityError is the address:
// the page is open somewhere other than where this Handroll's passkeys belong, so another browser would not help.
// A browser inside another app (the sheet an agent's app opens a link in) often may not use passkeys at all. It
// refuses with the same NotAllowedError as a cancelled prompt, only at once: no one reads a prompt and dismisses
// it within a second, so a refusal that fast is taken to mean no prompt was shown.
const NO_PROMPT_MS = 1000;
const friendly = (e: unknown) =>
  e instanceof ApiError
    ? e.message
    : e instanceof Error && e.name === 'NotAllowedError'
      ? (e as { ms?: number }).ms! < NO_PROMPT_MS
        ? 'No passkey prompt opened. If this page is inside another app, open it in Safari or Chrome and try again.'
        : 'That was cancelled. Try again when you are ready.'
      : e instanceof Error && e.name === 'SecurityError'
        ? 'Passkeys do not work at this address. Open Handroll at the address it was set up on.'
        : 'Your passkey could not be used here. Try again, or open this page in another browser.';

/** Both requests carry `body`; `only` adds what goes with one of them. `options` may still be on its way. */
async function ceremony<T>(
  kind: 'login' | 'enroll' | 'join' | 'recover',
  body: Record<string, unknown>,
  ask: (options: any) => Promise<unknown>,
  only: { options?: object | Promise<object>; verify?: object } = {},
) {
  // A browser with no passkeys at all is told so before anything is asked of the server. One that has them may still have
  // no way to ask that it knows of, and a security key plugged in: it goes on.
  if (!globalThis.PublicKeyCredential) throw new ApiError(0, CANNOT, null);
  const { challenge_id, options, signal_unknown } = await call<{ challenge_id: string; options: any; signal_unknown?: boolean }>(
    `/auth/${kind}/options`,
    'POST',
    { ...body, ...(await only.options) },
  );
  const asked = Date.now();
  const response = await ask(options).catch((e) => {
    throw Object.assign(e, { ms: Date.now() - asked }); // how long the prompt was up, for `friendly`
  });
  try {
    return await call<T>(`/auth/${kind}/verify`, 'POST', { ...body, ...only.verify, challenge_id, response });
  } catch (e) {
    // Where the server allows it, the device is told to stop offering a passkey this Handroll does not hold.
    if (signal_unknown && e instanceof ApiError && e.body?.error?.reason === 'unknown_passkey')
      await (globalThis.PublicKeyCredential as any)
        ?.signalUnknownCredential?.({ rpId: options.rpId, credentialId: (response as { id: string }).id })
        ?.catch(() => {});
    throw e;
  }
}

/** The label of the link someone arrived by (`?ref=producthunt`), carried in the address to the sign-up that counts it. */
export const arrivedBy = () => new URLSearchParams(location.search).get('ref');
/**
 * What someone without an account came for: the address in `?to=`, or else the page's own. Only a copy, an idea or the
 * steps to connect an agent, so no link sends a new account anywhere else; '' for any other.
 */
export const wanted = () => {
  const to = new URLSearchParams(location.search).get('to') ?? location.pathname + location.hash;
  return /^\/(copy\/\w{32}|explore\/\w+(#add)?|settings#connect)$/.test(to) ? to : '';
};
const joinPath = (ref: string | null) => {
  const to = wanted();
  return `/join?${new URLSearchParams({ ...(ref !== null && { ref }), ...(to && { to }) })}`.replace(/\?$/, '');
};

/** A ceremony that makes a passkey. */
export const register = <T,>(
  kind: 'enroll' | 'join' | 'recover',
  body: Record<string, unknown>,
  only?: { options?: object | Promise<object>; verify?: object },
) => ceremony<T>(kind, body, (optionsJSON) => startRegistration({ optionsJSON }), only);

/**
 * Add a passkey while signed in (Settings). A passkey the account already has is asked for first, and that answer goes
 * with the options request, which spends it. `cancelled` words a prompt that was dismissed. `elsewhere` steers the
 * browser to offer a phone or a security key rather than this device.
 */
export async function addPasskey(name: string, cancelled: (e: unknown) => never, elsewhere?: boolean) {
  const { challenge_id, options } = await call<{ challenge_id: string; options: any }>('/auth/enroll/step-up', 'POST');
  const assertion = await startAuthentication({ optionsJSON: options }).catch(cancelled);
  await register('enroll', { name }, { options: { assert_challenge_id: challenge_id, assertion, elsewhere } }).catch(cancelled);
}

/** A cancelled passkey prompt, told in our words, not the browser's. `what` finishes "…, so …". */
export const cancelled =
  (what: string) =>
  (e: unknown): never => {
    throw e instanceof Error && e.name === 'NotAllowedError' ? new Error(`That was cancelled, so ${what}. Try again when you are ready.`) : e;
  };

export type Proof = { challengeId: string; response: unknown };

/**
 * The server's assertion options as they arrive. Its type allows binary extension inputs that JSON cannot carry, so
 * the answer's type cannot say they arrived; the server sets no extensions.
 */
const requestOptions = (options: unknown) => options as PublicKeyCredentialRequestOptionsJSON;

/** The passkey touch that saving a key, connecting a service, and loosening what needs approval each take. `what` finishes "…, so …". */
export async function touch(what: string): Promise<Proof> {
  const { challengeId, options } = await send(api.secrets.options.$post());
  try {
    return { challengeId, response: await startAuthentication({ optionsJSON: requestOptions(options) }) };
  } catch {
    throw new Error(`That was cancelled, so ${what}. Try again when you are ready.`);
  }
}

/**
 * Removes a passkey of the account, after a touch of any of them, the one going included. What it signed in is signed out.
 */
export async function removePasskey(id: string) {
  const { challengeId, options } = await send(api.passkeys.options.$post());
  const response = await startAuthentication({ optionsJSON: requestOptions(options) }).catch(cancelled('nothing was removed'));
  await send(api.passkeys[':id'].$delete({ param: { id }, json: { challengeId, response } }));
  // The password manager still holds the removed passkey and would go on offering it at sign-in, where it can
  // only fail. Where the browser can pass the word on, tell it that this one is gone.
  void (PublicKeyCredential as any).signalUnknownCredential?.({ rpId: options.rpId, credentialId: id }).catch(() => {});
}

/** When a passkey was added and last used, for its card. */
export const passkeyDates = (p: Passkey) => `Added ${when(p.created)}${p.last_used ? ` · last used ${when(p.last_used)}` : ''}`;

/**
 * The state of a form that runs a passkey ceremony. A refusal of the username is told under its field; a 404 is
 * `notFound`, where a form has one answer for it.
 */
export function usePasskey(notFound?: string) {
  const act = useAction();
  const [fieldError, setFieldError] = useState('');
  const run = (fn: () => Promise<unknown>) => {
    setFieldError('');
    return act.run(async () => {
      try {
        await fn();
      } catch (e) {
        if (e instanceof ApiError && e.body?.error?.field === 'username') return setFieldError(e.message);
        throw new Error(notFound && e instanceof ApiError && e.status === 404 ? notFound : friendly(e));
      }
    });
  };
  return { ...act, run, fieldError };
}

/** The field a username is picked in: the rule, what is wrong as it is typed, and the server's refusal under it. */
export function UsernameField({ error }: { error: string }) {
  const [name, setName] = useState('');
  const problem = usernameProblem(name);
  return (
    <>
      <label for="username">Username</label>
      <input
        id="username"
        name="username"
        type="text"
        required
        autocomplete="username"
        autocapitalize="none"
        autoCorrect="off"
        spellcheck={false}
        aria-describedby="username-rule"
        aria-invalid={!!(problem || error)}
        value={name}
        onInput={(e) => setName(e.currentTarget.value)}
      />
      <p class="muted" id="username-rule">
        {USERNAME_RULE}
      </p>
      <p class="muted" role="status">
        {problem}
      </p>
      <Problem>{error}</Problem>
    </>
  );
}

/** The frame of the screens that stand alone, signed out: the mark, which leads home, and what the screen says. */
export const Screen = ({ children }: { children: preact.ComponentChildren }) => (
  <main class="center">
    {/* No way out of the iOS app's sheet here, which has Cancel: a stray tap would close it on a recovery code not yet read. */}
    {inSheet ? (
      <Mark big />
    ) : (
      <a href="/" aria-label="Handroll home">
        <Mark big />
      </a>
    )}
    {children}
  </main>
);

/** Where the browser keeps the id of whoever was last signed in here: see `load` in app.tsx. The iOS app forgets it at sign-out. */
export const OWNER = 'handroll:owner';
const seenHere = () => {
  try {
    return localStorage.getItem(OWNER) !== null;
  } catch {
    return false;
  }
};

/** How many taps on the heading show the reviewer's link. */
const REVIEW_TAPS = 5;

/**
 * `review`: this Handroll has the reviewer's sign-in, a username and a code. Its link is not on the screen until the
 * heading has been tapped `REVIEW_TAPS` times: only an app store's reviewer has a use for it, and their notes say how.
 * `signup`: unless it is `invite`, a stranger may make an account without one, so a button beside Sign in leads to `/join`,
 * which has the waitlist while all the spots are taken. While it is `open`, and nobody is known to have signed in here, that
 * button comes first: new people press the first big one they see.
 * `opens`: the name in the address of the app that sent the browser here, at /grant. Whoever arrives has a device that is
 * new to Handroll, so the screen says which app comes next.
 * `made`: the iOS app's sheet has just closed on a new or recovered account. The passkey is asked for at once, and the
 * button is there for when iOS shows no prompt.
 * `listed`: that sheet has just closed on someone who joined the waitlist.
 */
export function SignIn({
  firstRun,
  review,
  signup,
  opens,
  made: justMade,
  listed,
  onDone,
}: {
  firstRun: boolean;
  review: boolean;
  signup: SignupDoor;
  opens?: string | null | false;
  made: boolean;
  listed: boolean;
  onDone: () => void;
}) {
  const { busy, error, fieldError, run } = usePasskey();
  const [show, setShow] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [taps, setTaps] = useState(0);
  const [made] = useState(justMade);
  const invite = signup !== 'open';
  // At a copy link the screen says what the link is, and what a friend with no account can do: make one, else join the waitlist.
  const copy = !made && wanted().startsWith('/copy/');
  const signIn = () => ceremony('login', {}, (optionsJSON) => startAuthentication({ optionsJSON }));
  const submit = (e: Event) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget as HTMLFormElement);
    void run(async () => {
      await (firstRun ? register('enroll', { setup_secret: (data.get('code') as string).trim(), username: data.get('username') as string }) : signIn());
      onDone();
    });
  };
  useEffect(() => {
    if (!made) return;
    // Out of the address first, so a reload does not ask again. What they came for stays in it, and signing in opens that.
    history.replaceState(history.state, '', wanted() || '/signin');
    signIn().then(onDone, () => {}); // not asked for, so a prompt that was closed or never came is no error
  }, []);
  // Making an account comes first for whoever is new. A copy link says so of itself; else nobody was seen signed in here,
  // and the address is not one that the iOS app opens for somebody signed in there (add-to-home, app.tsx), which has no
  // `ref`, as a demo's has (src/super/demo.ts).
  const fromApp = ['#add', '#connect'].includes(location.hash) && arrivedBy() === null;
  const newcomer = !invite && !firstRun && !made && (copy || (!opens && !fromApp && !seenHere()));
  const title = opens ? `Sign in to open ${opens}` : made ? MADE_HEADING : newcomer ? WELCOME : 'Welcome back';
  const door = !firstRun && !made && (copy || signup !== 'invite') && (
    <Link to={joinPath(copy ? 'copy' : arrivedBy())} class={newcomer ? 'button action' : 'button plain'}>
      {invite ? WAITLIST_BUTTON : copy ? MAKE_ACCOUNT_BUTTON : OPEN_BUTTON}
    </Link>
  );
  // The reviewer's form takes the screen's place, so its fields are on the page only once it is asked for.
  if (reviewing)
    return (
      <Screen>
        <ReviewSignIn onDone={onDone} />
      </Screen>
    );
  return (
    <Screen>
      {/* The tab reads "Set up · Handroll", not Handroll twice. */}
      {firstRun ? (
        <Heading title="Set up">Set up Handroll</Heading>
      ) : copy ? (
        <Heading title={COPY_HEADING} />
      ) : (
        <Heading title={title}>
          {/* No role and no key handler: the taps are a door for a reviewer who was told of it, not a control. */}
          <span onClick={() => setTaps((n) => n + 1)}>{title}</span>
        </Heading>
      )}
      <form onSubmit={submit}>
        {firstRun ? (
          <>
            <p>{SETUP_LEAD}</p>
            <label for="code">Setup code</label>
            <div class="field-wrap">
              {/* The code is case-sensitive, so a shown code must not be capitalised or corrected as it is typed.
                  autoCorrect is spelt so that Preact sets the attribute: the autocorrect property is a boolean where
                  it exists, and "off" would turn it on. Preact's types refuse a type that switches between text and
                  password, hence the cast. */}
              <input
                id="code"
                name="code"
                type={(show ? 'text' : 'password') as 'text'}
                autocomplete="off"
                autocapitalize="off"
                autoCorrect="off"
                spellcheck={false}
                required
              />
              <button type="button" class="plain" aria-controls="code" onClick={() => setShow((s) => !s)}>
                {show ? 'Hide code' : 'Show code'}
              </button>
            </div>
            <UsernameField error={fieldError} />
          </>
        ) : (
          <p>{copy ? (signup === 'full' ? ALL_TAKEN : invite ? INVITE_ONLY_LEAD : COPY_OPEN) : newcomer ? NEW_HERE : SIGN_IN_LEAD}</p>
        )}
        {listed && <p role="status">{ON_WAITLIST}</p>}
        <Problem>{error}</Problem>
        <div class="doors">
          {newcomer && door}
          <button type="submit" class={newcomer ? 'plain' : 'action'} disabled={busy}>
            {firstRun ? CREATE_BUTTON : SIGN_IN_BUTTON}
          </button>
          {!newcomer && door}
        </div>
      </form>
      {!firstRun && (
        <>
          <p class="muted">No passkey here? Add one from Settings on a device already signed in.</p>
          <p class="center-link">
            <Link to={`/recover${location.search}`}>Use a recovery code</Link>
          </p>
        </>
      )}
      {review && !firstRun && taps >= REVIEW_TAPS && (
        <p class="center-link">
          <button type="button" class="link" onClick={() => setReviewing(true)}>
            Reviewer sign-in
          </button>
        </p>
      )}
      <p class="center-link">
        <Link to="/explore">Browse ideas first</Link>
      </p>
    </Screen>
  );
}

// The screens that make or recover an account: join by invite, recover, and picking a username.
import { useEffect, useRef, useState } from 'preact/hooks';
import { TERMS_VERSION, type SignupDoor } from '../../src/contract';
import {
  CHECK_FAILED,
  codeGroups,
  CREATE_BUTTON,
  FULL_LEAD,
  INVITE_ONLY_LEAD,
  INVITE_RECOVER_LEAD,
  JOIN_LEAD,
  PASSKEY_KEPT,
  RECOVER_LEAD,
  SECOND_PASSKEY_BUTTON,
  SECOND_PASSKEY_HINT,
  WAITLIST_BUTTON,
} from './account-words';
import { api, ApiError, send } from './api';
import { addPasskey, arrivedBy, register, Screen, usePasskey, UsernameField } from './signin';
import { copyText, Heading, Link, Problem, useAction } from './ui';

const BAD_INVITE = 'This invite does not work. Ask the person who sent it for a new one.';

/**
 * The recovery code, shown this once, and the way on. `joined`: the account is new, so its passkey is told of and a
 * second one, on another device, is offered. After a recovery the screen's job is the new code.
 */
function Recovery({ code, joined, onDone }: { code: string; joined?: boolean; onDone: () => void }) {
  const [note, setNote] = useState('');
  const second = usePasskey();
  const shown = codeGroups(code).join(' ');
  useEffect(() => document.querySelector('h1')?.focus(), []);
  return (
    <Screen>
      <Heading title="Your recovery code" />
      <p>If you ever lose your passkey, this code and your username get you back in, so keep it somewhere safe: it is not shown again.</p>
      <p class="recovery">
        <code>{shown}</code>
      </p>
      <button
        type="button"
        class="plain"
        onClick={() =>
          void copyText(code).then(
            () => setNote('Copied.'),
            () => setNote('Could not copy. Select the code and copy it.'),
          )
        }
      >
        Copy code
      </button>
      <p class="muted" role="status">
        {note}
      </p>
      {joined && (
        <>
          <p>{PASSKEY_KEPT}</p>
          <button
            type="button"
            class="plain"
            disabled={second.busy}
            onClick={() =>
              void second.run(async () => {
                await addPasskey(
                  '',
                  (e) => {
                    throw e;
                  },
                  true,
                );
                setNote('Second passkey added.');
              })
            }
          >
            {SECOND_PASSKEY_BUTTON}
          </button>
          <p class="muted">{SECOND_PASSKEY_HINT}</p>
          <Problem>{second.error}</Problem>
        </>
      )}
      <button type="button" class="action" onClick={onDone}>
        Continue to your apps
      </button>
    </Screen>
  );
}

const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
const widget = () => (window as unknown as { turnstile: { render(el: HTMLElement, options: object): string; reset(id: string): void } }).turnstile;

/**
 * Cloudflare's browser check, for a join without an invite. Its script is loaded here and nowhere else. `onToken` hears
 * the token, '' while there is none. A token is good for one use, so each rise of `tries` has the widget make another.
 * With no token, because the script was blocked say, the server refuses the join and the screen says so.
 */
function Check({ siteKey, tries, onToken }: { siteKey: string; tries: number; onToken: (token: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useRef('');
  useEffect(() => {
    const script = document.createElement('script');
    script.src = TURNSTILE;
    script.onload = () => {
      id.current = widget().render(box.current!, { sitekey: siteKey, action: 'join', callback: onToken });
    };
    document.head.append(script);
    return () => script.remove();
  }, []);
  useEffect(() => {
    if (!id.current) return;
    onToken('');
    widget().reset(id.current);
  }, [tries]);
  return <div ref={box} />;
}

/** Someone who may not join now leaves an email, as on the landing page. */
function Waitlist({ full }: { full: boolean }) {
  return (
    <Screen>
      <Heading title="Join Handroll" />
      <form method="post" action="/waitlist">
        <p>{full ? FULL_LEAD : INVITE_ONLY_LEAD}</p>
        <label for="email">Email</label>
        <input id="email" name="email" type="email" required autocomplete="email" />
        <button type="submit" class="action">
          {WAITLIST_BUTTON}
        </button>
      </form>
    </Screen>
  );
}

/**
 * Joining. With an `invite`, its code opens the way. Without one, `door` is what the signed-out `/s/me` says: while it is
 * `open`, the browser check (with the widget's `siteKey`) stands in for the invite; otherwise the waitlist is offered.
 * `policies`: this Handroll has a privacy note and terms for a new person to accept.
 */
export function Join({
  invite,
  door: first,
  siteKey,
  policies,
  onDone,
}: {
  invite?: string;
  door?: SignupDoor;
  siteKey?: string;
  policies: boolean;
  onDone: () => void;
}) {
  const form = usePasskey(invite ? BAD_INVITE : undefined);
  const [code, setCode] = useState('');
  const [door, setDoor] = useState(first);
  const [token, setToken] = useState<string>();
  const [tries, setTries] = useState(0);
  const submit = (e: Event) => {
    e.preventDefault();
    const username = new FormData(e.currentTarget as HTMLFormElement).get('username') as string;
    void form.run(async () => {
      try {
        const joined = await register<{ recovery_code: string }>(
          'join',
          { code: invite, username },
          { options: { turnstile: token }, verify: { terms: TERMS_VERSION, ref: arrivedBy() ?? undefined } },
        );
        setCode(joined.recovery_code);
      } catch (e) {
        if (invite) throw e;
        // The token is spent, or was refused, so the next try waits for a fresh one.
        setTries((n) => n + 1);
        if (e instanceof ApiError) {
          const refusal = e.body?.error?.code;
          if (refusal === 'signup_full') return setDoor('full');
          if (e.status === 404) return setDoor('invite'); // closed since the page loaded
          if (refusal === 'turnstile') throw new ApiError(e.status, CHECK_FAILED, e.body);
        }
        throw e;
      }
    });
  };
  if (code) return <Recovery code={code} joined onDone={onDone} />;
  if (!invite && door !== 'open') return <Waitlist full={door === 'full'} />;
  return (
    <Screen>
      <Heading title="Join Handroll" />
      <form onSubmit={submit}>
        <p>{JOIN_LEAD}</p>
        <UsernameField error={form.fieldError} />
        {!invite && <Check siteKey={siteKey!} tries={tries} onToken={setToken} />}
        {policies && (
          // `required` has the browser hold the form back until the box is ticked. The two texts open in a tab of
          // their own, so reading them does not lose what was typed here.
          <label class="check">
            <input type="checkbox" required />
            <span>
              I am 18 or older, accept the{' '}
              <a href="/terms" target="_blank">
                terms
              </a>{' '}
              and have read the{' '}
              <a href="/privacy" target="_blank">
                privacy note
              </a>
              .
            </span>
          </label>
        )}
        <Problem>{form.error}</Problem>
        <button type="submit" class="action" disabled={form.busy}>
          {CREATE_BUTTON}
        </button>
      </form>
    </Screen>
  );
}

/** A new passkey for an account that exists: with its username and recovery code, or with a recovery invite. */
export function Recover({ invite, onDone }: { invite: string | null; onDone: () => void }) {
  const form = usePasskey(invite ? BAD_INVITE : 'That username and recovery code do not match.');
  const [code, setCode] = useState('');
  const submit = (e: Event) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget as HTMLFormElement);
    const who = invite ? { invite } : { username: (data.get('username') as string).trim(), code: (data.get('code') as string).trim() };
    void form.run(async () => setCode((await register<{ recovery_code: string }>('recover', who)).recovery_code));
  };
  if (code) return <Recovery code={code} onDone={onDone} />;
  return (
    <Screen>
      <Heading title="Get back in" />
      <form onSubmit={submit}>
        {invite ? (
          <p>{INVITE_RECOVER_LEAD}</p>
        ) : (
          <>
            <p>{RECOVER_LEAD}</p>
            <label for="username">Username</label>
            <input id="username" name="username" type="text" required autocomplete="username" autocapitalize="none" autoCorrect="off" spellcheck={false} />
            <label for="recovery">Recovery code</label>
            <input id="recovery" name="code" type="text" required autocomplete="off" autocapitalize="none" autoCorrect="off" spellcheck={false} />
          </>
        )}
        <Problem>{form.error}</Problem>
        <button type="submit" class="action" disabled={form.busy}>
          {CREATE_BUTTON}
        </button>
      </form>
      <p class="center-link">
        <Link to="/">Back to sign in</Link>
      </p>
    </Screen>
  );
}

/** An account with no username yet is asked for one before anything else: its apps have no address until then. */
export function PickUsername({ onDone }: { onDone: () => void }) {
  const act = useAction();
  const [fieldError, setFieldError] = useState('');
  const submit = (e: Event) => {
    e.preventDefault();
    const username = new FormData(e.currentTarget as HTMLFormElement).get('username') as string;
    setFieldError('');
    void act.run(async () => {
      try {
        await send(api.username.$post({ json: { username } }));
      } catch (e) {
        if ((e as { body?: any }).body?.error?.field !== 'username') throw e;
        return setFieldError((e as Error).message);
      }
      onDone();
    });
  };
  return (
    <Screen>
      <Heading title="Pick your username" />
      <form onSubmit={submit}>
        <p>Your apps need it for their web addresses.</p>
        <UsernameField error={fieldError} />
        <Problem>{act.error}</Problem>
        <button type="submit" class="action" disabled={act.busy}>
          Save
        </button>
      </form>
    </Screen>
  );
}

// The screens that make or recover an account: join by invite, recover, and picking a username.
import { useEffect, useRef, useState } from 'preact/hooks';
import { ALL_TAKEN, TERMS_VERSION, type SignupDoor } from '../../src/contract';
import {
  codeGroups,
  CONTINUE_BUTTON,
  CREATE_BUTTON,
  INVITE_ONLY_LEAD,
  INVITE_RECOVER_LEAD,
  JOIN_LEAD,
  OLDER_HEADING,
  OLDER_KEEP,
  OLDER_KEPT,
  OLDER_LATER,
  OLDER_LEAD,
  OLDER_REMOVE,
  PASSKEY_KEPT,
  RECOVER_LEAD,
  RECOVERY_LEAD,
  SECOND_PASSKEY_BUTTON,
  SECOND_PASSKEY_HINT,
  WAITLIST_BUTTON,
  linkOpens,
} from './account-words';
import { api, ApiError, get, send, type Passkey } from './api';
import { inSheet } from './native';
import { addPasskey, arrivedBy, passkeyDates, register, removePasskey, Screen, usePasskey, UsernameField } from './signin';
import { copyText, Failed, Heading, Loading, Problem, useAction, useLoad } from './ui';
import { when } from './words';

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
      <p>{RECOVERY_LEAD}</p>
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
        {CONTINUE_BUTTON}
      </button>
    </Screen>
  );
}

/**
 * After a recovery: each passkey the account had before, with the question whether its device is still here. Each takes
 * an answer before the way on works. With none, or once a list that did not load has said so, nothing is asked.
 */
function OlderPasskeys({ onDone }: { onDone: () => void }) {
  const { data, error } = useLoad(() => get.passkeys().then((all) => all.filter((p) => !p.current)));
  const act = useAction();
  const [kept, setKept] = useState<string[]>([]);
  const [gone, setGone] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const noteRef = useRef<HTMLParagraphElement>(null);
  const asked = !!data?.length || !!error;
  useEffect(() => {
    if (data && !data.length) onDone();
    else if (asked) document.querySelector('h1')?.focus();
  }, [data, asked]);
  if (!asked) return <Loading />;
  const left = (data ?? []).filter((p) => !gone.includes(p.id));
  // Its card goes, so focus goes to the note that says so.
  const remove = (p: Passkey) =>
    void act
      .run(async () => {
        setNote('');
        await removePasskey(p.id);
        setGone((ids) => [...ids, p.id]);
        setNote(`Removed ${p.name}.`);
      })
      .then((ok) => ok && requestAnimationFrame(() => noteRef.current?.focus()));
  return (
    <Screen>
      <Heading title={OLDER_HEADING} />
      {error ? (
        <>
          <Failed error={error} />
          <p>{OLDER_LATER}</p>
        </>
      ) : (
        <p>{OLDER_LEAD}</p>
      )}
      {left.length > 0 && (
        <ul class="cards">
          {left.map((p) => (
            <li key={p.id}>
              <div>
                <strong>{p.name}</strong>
                <div class="muted">{passkeyDates(p)}</div>
                {kept.includes(p.id) && <div class="muted">{OLDER_KEPT}</div>}
              </div>
              <div class="row">
                <button
                  type="button"
                  class="plain"
                  aria-label={`${OLDER_KEEP}: ${p.name}`}
                  aria-pressed={kept.includes(p.id)}
                  onClick={() => setKept((ids) => [...ids, p.id])}
                >
                  {OLDER_KEEP}
                </button>
                <button type="button" class="danger" aria-label={`${OLDER_REMOVE}: ${p.name}`} disabled={act.busy} onClick={() => remove(p)}>
                  {OLDER_REMOVE}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p class="muted" role="status" tabIndex={-1} ref={noteRef}>
        {note}
      </p>
      <Problem>{act.error}</Problem>
      <button type="button" class="action" disabled={act.busy || left.some((p) => !kept.includes(p.id))} onClick={onDone}>
        {CONTINUE_BUTTON}
      </button>
    </Screen>
  );
}

const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
const widget = () => (window as unknown as { turnstile: { render(el: HTMLElement, options: object): string; reset(id: string): void } }).turnstile;
/** How long the script may take to load before the check counts as failed. */
const SCRIPT_MS = 20_000;

/**
 * Cloudflare's browser check in `box`, for a join without an invite. Its script is loaded here and nowhere else. `take`
 * waits for what a request for options sends: the token, or '' when the check could not run, which the server refuses.
 * A token is good for one use, so `start` asks for another. A check that failed or ran out is started again by `take`.
 */
function browserCheck(box: HTMLElement, sitekey: string) {
  let token: string | Promise<string>;
  let answer: (token: string) => void;
  let id: string | undefined;
  let src = TURNSTILE;
  const told = (made: string) => answer((token = made));
  const none = () => told('');
  const start = () => {
    let mine: typeof answer;
    token = new Promise((resolve) => (answer = mine = resolve));
    if (id) return widget().reset(id);
    const script = document.createElement('script');
    // Only for this load: another may have begun since, or the script have come.
    const failed = () => void (id || answer !== mine || none());
    setTimeout(failed, SCRIPT_MS);
    script.src = src;
    // A browser joins a second request for an address to one that still hangs. This one gives the same script.
    src = `${TURNSTILE}?render=explicit`;
    script.onerror = failed;
    script.onload = () => {
      // One given up on as slow may still arrive, beside the one loaded after it.
      id ??= widget().render(box, {
        sitekey,
        action: 'join',
        callback: told,
        'error-callback': none,
        'expired-callback': none,
        'timeout-callback': none,
        'unsupported-callback': none,
      });
    };
    document.head.append(script);
  };
  start();
  return {
    start,
    take: async () => {
      if (!token) start();
      return { turnstile: await token };
    },
  };
}

/** Someone who may not join now leaves an email, as on the landing page. */
function Waitlist({ full }: { full: boolean }) {
  return (
    <Screen>
      <Heading title="Join Handroll" />
      <form method="post" action="/waitlist">
        {/* From the iOS app's sheet, which has no way back from the front page and may show no price, the answer leads to the app. */}
        {inSheet && <input type="hidden" name="from" value="app" />}
        <p>{full ? ALL_TAKEN : INVITE_ONLY_LEAD}</p>
        <label for="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autocomplete="email"
          maxlength={254}
          pattern="[^\s@]+@[^\s@]+\.[^\s@]+"
          title="An email address, like you@example.com"
        />
        <div class="row">
          <button type="submit" class="action">
            {WAITLIST_BUTTON}
          </button>
        </div>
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
  const box = useRef<HTMLDivElement>(null);
  const check = useRef<ReturnType<typeof browserCheck>>(null);
  useEffect(() => {
    if (box.current) check.current = browserCheck(box.current, siteKey!);
  }, []);
  const submit = (e: Event) => {
    e.preventDefault();
    const username = new FormData(e.currentTarget as HTMLFormElement).get('username') as string;
    void form.run(async () => {
      try {
        const joined = await register<{ recovery_code: string }>(
          'join',
          { code: invite, username },
          { options: check.current?.take(), verify: { terms: TERMS_VERSION, ref: arrivedBy() ?? undefined } },
        );
        setCode(joined.recovery_code);
      } catch (e) {
        if (invite) throw e;
        // The token is spent, or was refused, so the next try waits for a fresh one.
        check.current!.start();
        if (e instanceof ApiError) {
          const refusal = e.body?.error?.code;
          if (refusal === 'signup_full') return setDoor('full');
          if (e.status === 404) return setDoor('invite'); // closed since the page loaded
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
        {!invite && <div ref={box} />}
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
  const [read, setRead] = useState(false);
  const submit = (e: Event) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget as HTMLFormElement);
    const who = invite ? { invite } : { username: (data.get('username') as string).trim(), code: (data.get('code') as string).trim() };
    void form.run(async () => {
      try {
        setCode((await register<{ recovery_code: string }>('recover', who)).recovery_code);
      } catch (e) {
        const opens = e instanceof ApiError && e.body?.error?.opens;
        throw opens ? new ApiError(409, linkOpens(when(opens)), null) : e;
      }
    });
  };
  // The code comes first, as it is shown only this once.
  if (code) return read ? <OlderPasskeys onDone={onDone} /> : <Recovery code={code} onDone={() => setRead(true)} />;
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
        {/* A load, which closes the iOS app's sheet. */}
        <a href={`/signin${location.search}`}>Back to sign in</a>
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

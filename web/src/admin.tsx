// The admin's screen: invites, and the people who have accounts. Loaded only for the admin.
import { useState } from 'preact/hooks';
import type { InviteView, PersonView, SignupState } from '../../src/contract';
import { FeedbackInbox } from './admin-feedback';
import { Libraries } from './admin-libraries';
import { PlanLine } from './admin-plan';
import { RemovedAccounts } from './admin-removed';
import { CAP_HINT, CAP_LABEL, DOOR_CLOSED, DOOR_LABEL, DOOR_OPEN, howJoined, inviteState, joinedToday, ofCap } from './admin-words';
import { ApiError, api, send, type Me } from './api';
import { touch, type Proof } from './settings';
import { Back, Confirm, CopyBox, Failed, Heading, Loading, Problem, useAction, useLoad } from './ui';
import { fileSize, when } from './words';

// The body type of this route asks for both fields; the server takes either alone, and a change to one must not
// send the other's old value.
const put = (change: Partial<Pick<SignupState, 'open' | 'daily_cap'> & Proof>) => send(api.admin.signup.$put({ json: change }));

/** The door: whether a stranger may join without an invite, how many a UTC day may take, and how many have today. */
function Door() {
  const { data, error } = useLoad(() => send(api.admin.signup.$get()));
  const [shown, setShown] = useState<SignupState | null>(null);
  const [cap, setCap] = useState<string | null>(null);
  const [capError, setCapError] = useState('');
  const act = useAction();
  const state = shown ?? data;
  if (error) return <Failed error={error} />;
  if (!state) return <Loading />;
  // The switch moves at once; it moves back if the server refuses, and says why.
  const toggle = async (open: boolean) => {
    setShown({ ...state, open });
    // Opening takes the passkey again, as saving a key does.
    if (!(await act.run(async () => setShown(await put({ open, ...(open && (await touch('sign-up stayed closed'))) }))))) setShown(state);
  };
  const saveCap = (e: Event) => {
    e.preventDefault();
    setCapError('');
    void act.run(async () => {
      try {
        setShown(await put({ daily_cap: Number(cap ?? state.daily_cap) }));
        setCap(null);
      } catch (e) {
        // The refusal of the number itself goes by the field; anything else is the screen's.
        if (e instanceof ApiError && e.body?.error?.field === 'daily_cap') return setCapError(e.message);
        throw e;
      }
    });
  };
  return (
    <>
      <label class="check">
        <input type="checkbox" checked={state.open} disabled={act.busy} onChange={(e) => void toggle(e.currentTarget.checked)} />
        {DOOR_LABEL}
      </label>
      <p class="muted" role="status">
        {state.open ? DOOR_OPEN : DOOR_CLOSED}
      </p>
      <Problem>{act.error}</Problem>
      <form onSubmit={saveCap}>
        <label for="signup-cap">{CAP_LABEL}</label>
        <input
          id="signup-cap"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          value={cap ?? String(state.daily_cap)}
          aria-describedby="signup-cap-hint"
          aria-invalid={!!capError}
          onInput={(e) => {
            setCap(e.currentTarget.value);
            setCapError('');
          }}
        />
        <p class="muted" id="signup-cap-hint">
          {CAP_HINT}
        </p>
        <Problem>{capError}</Problem>
        <div class="row">
          <button type="submit" class="action" disabled={act.busy}>
            Save the cap
          </button>
        </div>
      </form>
      <p>
        {joinedToday(state.joined_today)}
        <span class="muted"> {ofCap(state.daily_cap)}</span>
      </p>
    </>
  );
}

function Invites({ made: count }: { made: number }) {
  const { data, error, reload } = useLoad(() => send(api.admin.invites.$get()), [count]);
  const act = useAction();
  const [link, setLink] = useState('');
  const [revoking, setRevoking] = useState<InviteView | null>(null);
  const make = (e: Event) => {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const note = (new FormData(form).get('note') as string).trim();
    setLink('');
    void act.run(async () => {
      const made = await send(api.admin.invites.$post({ json: { kind: 'join', note, ...(await touch('no invite was made')) } }));
      setLink(new URL(made.url, location.origin).href);
      form.reset();
      reload();
    });
  };
  const revoke = (id: string) =>
    act.run(async () => {
      await send(api.admin.invites[':id'].$delete({ param: { id } }));
      setLink('');
      reload();
    });
  return (
    <>
      <form onSubmit={make}>
        <label for="invite-note">Who it is for</label>
        <input id="invite-note" name="note" type="text" required maxLength={80} autocomplete="off" />
        <div class="row">
          <button type="submit" class="action" disabled={act.busy}>
            Make an invite
          </button>
        </div>
      </form>
      {link && (
        <div class="notice">
          <p>Send this link. It works once and is not shown again.</p>
          <CopyBox value={link} label="Invite link" buttonLabel="Copy link" />
        </div>
      )}
      <Problem>{act.error}</Problem>
      {error ? (
        <Failed error={error} />
      ) : !data ? (
        <Loading />
      ) : !data.invites.length ? (
        <p class="muted">No invites yet.</p>
      ) : (
        <ul class="cards">
          {data.invites.map((i) => {
            const state = inviteState(i);
            const name = i.note || 'No note';
            return (
              <li key={i.id}>
                <div>
                  <strong>{name}</strong>
                  <div>{state}</div>
                  <div class="muted">
                    {i.kind === 'recover' ? 'Recovery · ' : ''}Made {when(i.created)}
                    {state === 'Open' ? ` · expires ${when(i.expires)}` : ''}
                  </div>
                </div>
                {state === 'Open' && (
                  <button class="danger" disabled={act.busy} aria-label={`Revoke the invite for ${name}`} onClick={() => setRevoking(i)}>
                    Revoke
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {revoking && (
        <Confirm
          title="Revoke this invite?"
          yes="Revoke"
          onYes={() => {
            setRevoking(null);
            void revoke(revoking.id);
          }}
          onNo={() => setRevoking(null)}
        >
          The link stops working at once.
        </Confirm>
      )}
    </>
  );
}

function People({ billing, onInvite }: { billing: boolean; onInvite: () => void }) {
  const { data, error, reload } = useLoad(() => send(api.admin.users.$get()));
  const act = useAction();
  const [recovery, setRecovery] = useState<{ username: string; url: string } | null>(null);
  const recover = (p: PersonView) => {
    setRecovery(null);
    void act.run(async () => {
      const made = await send(
        api.admin.invites.$post({ json: { kind: 'recover', note: `Recovery for ${p.username}`, owner: p.id, ...(await touch('no recovery link was made')) } }),
      );
      setRecovery({ username: p.username, url: new URL(made.url, location.origin).href });
      onInvite();
    });
  };
  const [suspending, setSuspending] = useState<PersonView | null>(null);
  const suspend = (p: PersonView, on: boolean) =>
    act.run(async () => {
      await send(api.admin.users[':id'].suspend.$post({ param: { id: p.id }, json: { on } }));
      reload();
    });
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  return (
    <>
      <ul class="cards">
        {data.users.map((p) => {
          const name = p.username || 'No username yet';
          return (
            <li key={p.id}>
              <div>
                <strong>{name}</strong>
                {p.removed ? <span class="tag">Removed</span> : p.suspended && <span class="tag">Suspended</span>}
                <div class="muted">
                  Joined {when(p.created)}
                  {howJoined(p) && ` · ${howJoined(p)}`}
                </div>
                <div class="muted">
                  {p.apps} {p.apps === 1 ? 'app' : 'apps'} · {fileSize(p.storage_bytes)} stored
                </div>
                {billing && !p.removed && <PlanLine person={p} onChange={reload} />}
              </div>
              {!p.removed && (
                <div class="row">
                  {p.username && (
                    <button class="plain" disabled={act.busy} onClick={() => recover(p)}>
                      Recovery link for {p.username}
                    </button>
                  )}
                  {!p.admin &&
                    (p.suspended ? (
                      <button class="plain" disabled={act.busy} aria-label={`Unsuspend ${name}`} onClick={() => void suspend(p, false)}>
                        Unsuspend
                      </button>
                    ) : (
                      <button class="danger" disabled={act.busy} aria-label={`Suspend ${name}`} onClick={() => setSuspending(p)}>
                        Suspend
                      </button>
                    ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {recovery && (
        <div class="notice">
          <p>Send this link to {recovery.username}. It adds a passkey to their account, works once and is not shown again.</p>
          <CopyBox value={recovery.url} label="Recovery link" buttonLabel="Copy link" />
        </div>
      )}
      <Problem>{act.error}</Problem>
      {suspending && (
        <Confirm
          title={`Suspend ${suspending.username}?`}
          yes="Suspend"
          onYes={() => {
            setSuspending(null);
            void suspend(suspending, true);
          }}
          onNo={() => setSuspending(null)}
        >
          They are signed out, and their apps and agents stop until you unsuspend them.
        </Confirm>
      )}
    </>
  );
}

export function Admin({ me }: { me: Me }) {
  // Counts the recovery links made under People, so the invites above are read again.
  const [made, setMade] = useState(0);
  return (
    <>
      <Back to="/settings" name="Settings" />
      <Heading title="Admin" />
      <section aria-labelledby="s-door">
        <h2 id="s-door">Sign-up without an invite</h2>
        <Door />
      </section>
      <section aria-labelledby="s-invites">
        <h2 id="s-invites">Invites</h2>
        <Invites made={made} />
      </section>
      <section aria-labelledby="s-people">
        <h2 id="s-people">People</h2>
        <People billing={!!me.plan} onInvite={() => setMade((n) => n + 1)} />
      </section>
      <FeedbackInbox />
      <Libraries />
      <RemovedAccounts />
    </>
  );
}

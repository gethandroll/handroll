import type { FunctionComponent } from 'preact';
import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { LIMITS, type ClientAuth, type Gates } from '../../src/contract';
import { GATE_LABELS, scriptGrantsOf } from '../../src/headline';
import { api, call, get, send, type Agent, type Me, type Passkey, type SavedKey } from './api';
import { useInstall } from './install';
import { BLOCKED, BLOCKED_IOS, TIPS_PUSH, chooseTips, timeZone, usePush } from './push';
import { inApp, pushAvailable } from './native';
import { PlanSection } from './settings-plan';
import { addPasskey } from './signin';
import { Back, Confirm, ConnectCard, CopyBox, Failed, Heading, Link, Loading, Problem, Row, go, stepsShow, useAction, useBeside, useLoad } from './ui';
import { EMPTY, hint, nextStep, settle, type Facts, type Form, type Moment, type Need, type Note } from './keys-step';
import { FEEDBACK_TYPE, bareAddress, list, when } from './words';

function AskBefore() {
  const { data, error } = useLoad(get.gates);
  const [shown, setShown] = useState<Gates>();
  const act = useAction();
  const gates = shown ?? data;
  if (error) return <Failed error={error} />;
  if (!gates) return <Loading />;
  // The switch moves at once; it moves back if the change could not be saved. The answer is every rule as it is now, so
  // a screen open since before another device's change puts itself right.
  const toggle = async (gate: keyof Gates, on: boolean) => {
    setShown({ ...gates, [gate]: on });
    // Turning one off takes the passkey again, as saving a key does.
    const put = async () => setShown(await send(api.settings.gates.$put({ json: { gate, on, ...(!on && (await touch('nothing was changed'))) } })));
    if (!(await act.run(put))) setShown(gates);
  };
  return (
    <fieldset>
      <legend>Ask me before an agent does any of these</legend>
      {GATE_LABELS.map(([key, label]) => (
        <label class="check" key={key}>
          {/* Each answer sets every switch, so the next change waits for it. `disabled` would drop the keyboard's place. */}
          <input type="checkbox" checked={gates[key]} aria-disabled={act.busy} onClick={(e) => (act.busy ? e.preventDefault() : toggle(key, !gates[key]))} />
          {label}
        </label>
      ))}
      <p class="muted">
        Your browser asks before an app first uses your camera, microphone or location, whatever you choose here. With the switch for those off, an agent may be
        able to let an app send what you keep to another service or use your account there, without asking you first.
      </p>
      <Problem>{act.error}</Problem>
    </fieldset>
  );
}

/**
 * Tips in a new person's first four weeks, under the device's switch, while `me.tips` says they are in them: whether to
 * show them on Home, and, only while those are on and this device's notifications are too, whether to send them as
 * notifications as well. Each box moves at once and moves back if it could not be saved; `me.tips` follows what was.
 */
function TipsChoice({ me, deviceOn }: { me: Me; deviceOn: boolean }) {
  const [shown, setShown] = useState(me.tips);
  const act = useAction();
  if (!shown) return null;
  const save = async (next: { on: boolean; push: boolean }) => {
    setShown(next);
    if (await act.run(() => chooseTips(next.on, next.push ? timeZone() : null))) me.tips = next;
    else setShown(shown);
  };
  return (
    <>
      <label class="check">
        <input type="checkbox" checked={shown.on} disabled={act.busy} onChange={(e) => void save({ on: e.currentTarget.checked, push: false })} />
        Show me tips in my first four weeks
      </label>
      {shown.on && deviceOn && (
        <>
          <label class="check">
            <input type="checkbox" checked={shown.push} disabled={act.busy} onChange={(e) => void save({ on: true, push: e.currentTarget.checked })} />
            {TIPS_PUSH}
          </label>
          <p class="muted">Between 10 in the morning and 6 in the evening, your time.</p>
        </>
      )}
      <Problem>{act.error}</Problem>
    </>
  );
}

function Notifications({ me }: { me: Me }) {
  const { state, turnOn, turnOff, act } = usePush();
  return (
    <>
      {state === 'unsupported' && (
        <p>
          {inApp()
            ? 'Update Handroll to get notifications on this device.'
            : 'This browser cannot show notifications. On an iPhone, add Handroll to your Home Screen and open it from there.'}
        </p>
      )}
      {state === 'blocked' && <p>{inApp() ? BLOCKED_IOS : BLOCKED}</p>}
      {(state === 'off' || state === 'on' || state === 'checking') && (
        <label class="check">
          <input
            type="checkbox"
            checked={state === 'on'}
            disabled={state === 'checking' || act.busy}
            onChange={(e) => (e.currentTarget.checked ? turnOn() : turnOff())}
          />
          Tell me when an agent needs my approval
        </label>
      )}
      {!act.busy && (state === 'off' || state === 'on') && (
        <p class="muted" role="status">
          {state === 'on' ? 'On for this device.' : 'Off for this device. Each of your devices has its own switch.'}
        </p>
      )}
      <Problem>{act.error}</Problem>
      <TipsChoice me={me} deviceOn={state === 'on'} />
    </>
  );
}

// Hidden when Handroll is already an app here, or the browser has not offered to install it. A computer's browser
// offers it too, so it names this device, not a phone or a home screen. Once the browser's dialog is answered, either
// way, the section goes with the Install that had focus, so focus goes on to the next section's heading.
function InstallHere() {
  const install = useInstall();
  if (!install) return null;
  const ask = () =>
    void install().then(() => requestAnimationFrame(() => document.activeElement === document.body && document.getElementById('s-notify')?.focus()));
  return (
    <section aria-labelledby="s-install">
      <h2 id="s-install">Install on this device</h2>
      <p>Install Handroll to open it like your other apps.</p>
      <button type="button" onClick={ask}>
        Install
      </button>
    </section>
  );
}

/** What stops when an agent is disconnected: the routines it holds, grouped by app. Two apps of one name are two groups. */
function goesQuiet({ name, routines }: Agent) {
  const apps = new Map<string, Agent['routines']>();
  for (const r of routines) apps.set(r.app_id, [...(apps.get(r.app_id) ?? []), r]);
  const groups = [...apps.values()].map((held) => `${list(held.map((r) => r.routine))} in ${held[0]!.app}`);
  const last = groups.pop()!;
  const named = groups.length ? `${groups.join(', ')}, and ${last}` : last;
  const one = routines.length === 1;
  const until = one ? 'It stops until another agent takes it.' : 'They stop until another agent takes them.';
  return `${name} does ${routines.length} ${one ? 'thing' : 'things'} for your apps: ${named}. ${until} ${apps.size === 1 ? 'The' : 'Each'} app’s page will offer that.`;
}

/**
 * The connected agents, and how to connect one. The steps fold away under "Connect another agent" only once the list
 * shows one; while it loads, or when it fails, nobody knows whether any is connected, so they stay open. With no room for
 * another, that is said in the open too.
 * `/settings#connect`, where other screens send someone to connect an agent, opens the steps and brings them into view
 * with focus on their heading, once the list above them is in; the address is then made plain again. Until then the
 * screen's own heading leaves focus where it was (Heading), so focus moves once, to the steps.
 */
function Agents() {
  const { data, error, reload, refresh } = useLoad(get.agents);
  useBeside(refresh, stepsShow);
  // An agent that was not in the list before this one connected while the page was open.
  const before = useRef<string[]>(undefined);
  const [news, setNews] = useState<string>();
  useLayoutEffect(() => {
    const came = before.current && data?.find((a) => !before.current!.includes(a.id));
    if (came) setNews(came.id);
    if (data) before.current = data.map((a) => a.id);
  }, [data]);
  const card = {
    joined: data?.find((a) => a.id === news),
    again: () => {
      setNews(undefined);
      document.getElementById('connect-title')!.focus();
    },
    full: !!data && data.length >= LIMITS.user_agents,
  };
  const act = useAction();
  const [revoking, setRevoking] = useState<Agent | null>(null);
  const revoke = (id: string) =>
    act.run(async () => {
      await send(api.agents[':id'].$delete({ param: { id } }));
      reload();
    });
  const resume = (a: Agent) =>
    act.run(async () => {
      await send(api.agents[':id'].resume.$post({ param: { id: a.id }, json: await touch(a.paused!.cancelled) }));
      reload();
    });
  useEffect(() => {
    if (location.hash !== '#connect' || !(data || error)) return;
    history.replaceState(history.state, '', location.pathname);
    const card = document.getElementById('connect')!;
    card.closest('details')?.setAttribute('open', '');
    // Focus moves only while it is where go() or the first load left it: someone who tabbed on while the list loaded
    // keeps their place.
    const at = document.activeElement;
    if (at && at !== document.body && at.id !== 'main') return;
    card.scrollIntoView();
    document.getElementById('connect-title')?.focus({ preventScroll: true });
  }, [data, error]);
  return (
    <>
      {error ? (
        <Failed error={error} />
      ) : !data ? (
        <Loading />
      ) : data.length === 0 ? (
        <p>No agents are connected.</p>
      ) : (
        <ul class="cards">
          {data.map((a) => (
            <li key={a.id}>
              <div>
                <strong>{a.name}</strong>
                <div class="muted">Connected {when(a.created)}</div>
                {a.paused && <p>{a.paused.card}</p>}
              </div>
              {a.paused && (
                <button disabled={act.busy} onClick={() => resume(a)}>
                  {a.paused.yes}
                </button>
              )}
              <button class="danger" disabled={act.busy} aria-label={`Disconnect ${a.name}`} onClick={() => setRevoking(a)}>
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      )}
      {revoking && (
        <Confirm title={`Disconnect ${revoking.name}?`} yes="Disconnect" onYes={() => void revoke(revoking.id)} onNo={() => setRevoking(null)}>
          {revoking.routines.length ? goesQuiet(revoking) : 'It loses access at once. To use it again you connect it again.'}
        </Confirm>
      )}
      <Problem>{act.error}</Problem>
      <p class="hidden" role="status">
        {card.joined && `${card.joined.name} is connected`}
      </p>
      {data?.length && !card.full ? (
        <details>
          <summary>Connect another agent</summary>
          <ConnectCard {...card} />
        </details>
      ) : (
        <ConnectCard {...card} />
      )}
    </>
  );
}

// A cancelled passkey prompt is told in our words, not the browser's. `what` finishes "…, so …".
const cancelled =
  (what: string) =>
  (e: unknown): never => {
    throw e instanceof Error && e.name === 'NotAllowedError' ? new Error(`That was cancelled, so ${what}. Try again when you are ready.`) : e;
  };

function PasskeyList() {
  const { data, error, reload } = useLoad(get.passkeys);
  const act = useAction();
  const [renaming, setRenaming] = useState<Passkey | null>(null);
  const [removing, setRemoving] = useState<Passkey | null>(null);
  const [note, setNote] = useState('');
  const noteRef = useRef<HTMLParagraphElement>(null);
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  // Focus was in the form that has gone, so it goes to the passkey's Rename once the card is back.
  const toCard = (p: Passkey) => requestAnimationFrame(() => document.getElementById(`rename-${p.id}`)?.focus());
  const stopRenaming = (p: Passkey) => {
    setRenaming(null);
    toCard(p);
  };
  // A name left empty on adding is filled in by the server, from the date.
  const save = (e: Event) => {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const name = (new FormData(form).get('name') as string).trim();
    setNote('');
    void act.run(async () => {
      if (renaming) {
        await send(api.passkeys[':id'].$patch({ param: { id: renaming.id }, json: { name } }));
        setNote(`Renamed to ${name}.`);
        stopRenaming(renaming);
      } else await addPasskey(name, cancelled('no passkey was added'));
      form.reset();
      reload();
    });
  };
  // Its card goes, so focus goes to the note that says so; when nothing was removed, it is back on Remove (useAction).
  const remove = (p: Passkey) => {
    setNote('');
    void act
      .run(async () => {
        // Any of the owner's passkeys will do for the touch, the one going included.
        const { challengeId, options } = await send(api.passkeys.options.$post());
        const response = await startAuthentication({ optionsJSON: requestOptions(options) }).catch(cancelled('nothing was removed'));
        await send(api.passkeys[':id'].$delete({ param: { id: p.id }, json: { challengeId, response } }));
        // The password manager still holds the removed passkey and would go on offering it at sign-in, where it can
        // only fail. Where the browser can pass the word on, tell it that this one is gone.
        void (PublicKeyCredential as any).signalUnknownCredential?.({ rpId: options.rpId, credentialId: p.id }).catch(() => {});
        setNote(`Removed ${p.name}.`);
        // After removing the passkey this browser signed in with, this reload is refused and the sign-in screen shows.
        reload();
      })
      .then((ok) => ok && requestAnimationFrame(() => noteRef.current?.focus()));
  };
  // One form names passkeys: a new one, below the list, or the one being renamed, in place of its card.
  const form = (
    <form onSubmit={save}>
      <label for="passkey-name">{renaming ? 'Name' : 'Device name (optional)'}</label>
      <input
        ref={(el) => void (renaming && el?.focus())}
        id="passkey-name"
        name="name"
        type="text"
        maxLength={60}
        autocomplete="off"
        defaultValue={renaming?.name}
      />
      <div class="row">
        <button type="submit" class="plain" disabled={act.busy}>
          {renaming ? 'Save' : 'Add a passkey'}
        </button>
        {renaming && (
          <button type="button" class="plain" onClick={() => stopRenaming(renaming)}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
  return (
    <>
      <ul class="cards">
        {data.map((p) => (
          <li key={p.id}>
            {renaming?.id === p.id ? (
              <div>{form}</div>
            ) : (
              <>
                <div>
                  <strong>{p.name}</strong>
                  <div class="muted">
                    Added {when(p.created)}
                    {p.last_used ? ` · last used ${when(p.last_used)}` : ''}
                  </div>
                  {p.current && <div class="muted">You signed in here with it.</div>}
                </div>
                <div class="row">
                  <button id={`rename-${p.id}`} class="plain" disabled={act.busy} aria-label={`Rename ${p.name}`} onClick={() => setRenaming(p)}>
                    Rename
                  </button>
                  {data.length > 1 && (
                    <button class="danger" disabled={act.busy} aria-label={`Remove ${p.name}`} onClick={() => setRemoving(p)}>
                      Remove
                    </button>
                  )}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {data.length === 1 && <p class="muted">Add another passkey before removing this one.</p>}
      <p class="muted" role="status" tabIndex={-1} ref={noteRef}>
        {note}
      </p>
      <Problem>{act.error}</Problem>
      {removing && (
        <Confirm title={`Remove ${removing.name}?`} yes="Remove with your passkey" onYes={() => remove(removing)} onNo={() => setRemoving(null)}>
          It can no longer sign in or open your apps, and anywhere it signed in is signed out.
        </Confirm>
      )}
      {!renaming && form}
      {!renaming && <p class="muted">To add one, you are first asked for a passkey you already have.</p>}
    </>
  );
}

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

const noun = (k: SavedKey) => (k.connection ? 'connection' : 'key');

// A waiting approval or an app that needs a key or a connection links here with `returnTo`, its own address. The trip
// out to a service and back is a new page load, so the visit rides along in this tab's session storage: the way back,
// the connection the trip is for, and the names the visit may need that are connections though the list may not show them.
const TRIP_KEY = 'handroll:trip';
type Trip = { returnTo: string; name: string; connections: string[] };
const SAFE_RETURN_TO = /^\/(approvals\/[a-zA-Z0-9_-]+|apps\/[a-z][a-z0-9]{1,30})$/;
const safeReturnTo = (value: unknown) => (typeof value === 'string' && SAFE_RETURN_TO.test(value) ? value : null);

/**
 * Puts `trip` in place of the one saved for this tab, or clears it, and answers what was there. Every trip out to a
 * service sets it or clears it, so one left unfinished is never offered later; coming back reads it once.
 */
function swapTrip(trip: Trip | null): Partial<Trip> {
  try {
    const saved = sessionStorage.getItem(TRIP_KEY);
    if (trip) sessionStorage.setItem(TRIP_KEY, JSON.stringify(trip));
    else sessionStorage.removeItem(TRIP_KEY);
    return (saved && JSON.parse(saved)) || {};
  } catch {
    return {};
  }
}

/** What the address asked for, read once; the page then makes it plain again. None of it is believed until checked. */
function arrival() {
  const params = new URLSearchParams(location.search);
  const connected = params.get('connected');
  const connection = params.get('connection');
  const back = connected !== null || connection !== null;
  const trip = back ? swapTrip(null) : {};
  const addKey = params.get('addKey')?.trim();
  const named = !back && addKey ? { name: addKey, host: params.get('host')?.trim() ?? '' } : null;
  const moment = back ? { back: { connected, connection } } : { addKey: named };
  return {
    moment,
    named,
    returnTo: safeReturnTo(params.get('returnTo')) ?? safeReturnTo(trip.returnTo),
    cameFor: params.get('reconnect')?.trim() || trip.name || '',
    connections: Array.isArray(trip.connections) ? trip.connections : [],
  };
}

/**
 * What the visit is for, read from the server: an app that has a script, or an approval that still waits on a change
 * to a script or on a new app with one. Either gives what the script reaches, or would, and the app's name; anything else is no visit.
 */
async function visitTo(returnTo: string) {
  const [, kind, ref] = returnTo.split('/');
  if (kind === 'apps') {
    const app = await get.app(ref);
    return app.script && { hosts: app.script.grants.hosts ?? [], appName: app.name, approval: false };
  }
  const a = await get.approval(ref);
  const grants = scriptGrantsOf(a.payload);
  if (a.status !== 'pending' || !grants) return null;
  // A new app has no page yet: its name is the one it asks for.
  const appName = a.payload.type === 'create_app' ? a.payload.app.name : (await get.app(a.app_id!)).name;
  return { hosts: grants.hosts ?? [], appName, approval: true };
}

/**
 * Keys for other services: what an app's script uses to reach a service for you. A key is typed in here and never
 * shown again, to anyone; saving one takes the passkey, so being signed in is not enough to plant or swap one.
 * A connection is the same thing for a service you sign in to: Handroll keeps that sign-in fresh.
 *
 * Arriving from an app or an approval, the way back is offered, for an approval only while it waits. What is left to do
 * there, and so the hint, the one vermilion control, what the forms are filled in with and where focus goes, all come
 * from keys-step.ts.
 */
function Keys({ onChange }: { onChange?: () => void }) {
  const [initial] = useState(arrival);
  // What the next list to come in follows. It comes in with that list, so what a save or a removal says shows with the
  // list that shows it.
  const moment = useRef<Moment>(initial.moment);
  // The keys, and what the visit is for. Each reload asks again, so an approval decided meanwhile is no longer
  // offered; what cannot be read is not offered at all.
  const page = useLoad(async () => {
    const after = moment.current;
    const [list, waiting] = await Promise.all([get.services(), initial.returnTo ? visitTo(initial.returnTo).catch(() => null) : null]);
    return { ...list, waiting, moment: after };
  });
  const act = useAction();
  // Where the last action started: a form, or the list for a Reconnect or a Remove. What went wrong is said there, next
  // to the button pressed, as the forms are long: a message above them would be out of sight.
  const [at, setAt] = useState<'list' | 'save' | 'connect'>('list');
  const run = (here: typeof at, fn: () => Promise<unknown>) => (setAt(here), act.run(fn));
  const problem = (here: typeof at) => at === here && <Problem>{act.error}</Problem>;
  const [removing, setRemoving] = useState<SavedKey | null>(null);
  const [keyForm, setKeyForm] = useState(EMPTY);
  const [linkForm, setLinkForm] = useState(EMPTY);
  const [connections, setConnections] = useState(initial.connections);
  const [note, setNote] = useState<Note | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);

  const loaded = page.data;
  const waiting = loaded?.waiting;
  const data = loaded?.keys ?? [];
  const { named, cameFor } = initial;
  const facts: Facts = { waiting: waiting?.hosts ?? null, named, keys: data, cameFor, connections, key: keyForm, link: linkForm };
  const next = nextStep(facts);
  const done = !!waiting && !next;

  useEffect(() => {
    if (location.search || location.pathname !== '/settings/services') go('/settings/services', true, false);
  }, []);

  // Each time the list comes in, first and after each save or removal (the only reloads), settle() says what that does:
  // the note (set after the first paint, so the live region below announces it), what the forms take, and where focus
  // goes. A note kept in view (a refusal is the alert right after the live region) stays there as focus moves: the step
  // comes into view too when it can, clear of the tab bar, and when it cannot, the page stays at the top, heading and all.
  useEffect(() => {
    if (!loaded) return;
    const s = settle(facts, loaded.moment);
    // A trip that connected a service can settle what an app needed, as a save or a removal can.
    if ('back' in loaded.moment && s.note && !s.note.error) onChange?.();
    setNote(s.note);
    setKeyForm((f) => ({ ...f, ...s.key }));
    setLinkForm((f) => ({ ...f, ...s.link }));
    const raf = requestAnimationFrame(() => {
      const status = noticeRef.current!;
      // The note takes focus only when the button pressed lost it: a Remove goes with its card, and a Save is disabled
      // while the passkey is asked for.
      const to = s.focus === 'note' ? (document.activeElement === document.body ? status : null) : s.focus && document.getElementById(s.focus);
      const kept = s.keep && (s.note?.error ? status.nextElementSibling : status);
      to?.focus({ preventScroll: !!kept });
      if (kept) {
        to?.scrollIntoView({ block: 'nearest' });
        kept.scrollIntoView({ block: 'nearest' });
        if (to && to.getBoundingClientRect().bottom > (document.querySelector('nav')?.getBoundingClientRect().top ?? innerHeight)) scrollTo(0, 0);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [loaded]);

  if (page.error) return <Failed error={page.error} />;
  if (!loaded) return <Loading />;
  const reload = page.reload;
  const replaces = data.some((k) => k.name === keyForm.name.trim());
  const banner = note && !note.error ? note : null;
  // The one vermilion action is the step. With none, and no visit to go back to, each form's own submit is.
  const vermilion = (by: Need['by'], name?: string) => (next ? next.by === by && (!name || next.name === name) : !waiting && !name);
  // The name and address in each form, and whether it is open, are kept here, so the page can fill a form in for the
  // step; the rest of each form is the browser's, read when it is sent.
  const typed = (form: Form, set: typeof setKeyForm, field: 'name' | 'host') => ({
    value: form[field],
    onInput: (e: Event) => {
      const value = (e.currentTarget as HTMLInputElement).value;
      set((f) => ({ ...f, [field]: value }));
    },
  });
  const fold = (form: Form, set: typeof setKeyForm) => ({
    open: form.open,
    onToggle: (e: Event) => {
      const open = (e.currentTarget as HTMLDetailsElement).open;
      set((f) => ({ ...f, open }));
    },
  });
  // Each form's fields are named as the request names them, so the body is the form itself, trimmed, its address bare.
  const fields = (e: Event) => {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    setNote(null);
    const body: Record<string, string> = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, (v as string).trim()]));
    body.host = bareAddress(body.host);
    return { form, body };
  };
  const save = (e: Event) => {
    const { form, body } = fields(e);
    void run('save', async () => {
      const saved = await send(
        api.secrets.$post({
          json: {
            name: body.name,
            host: body.host,
            value: body.value,
            header: body.header.toLowerCase() || undefined,
            scheme: body.scheme || null,
            ...(await touch('the key was not saved')),
          },
        }),
      );
      onChange?.();
      form.reset();
      setKeyForm((f) => ({ ...f, name: '', host: '' }));
      moment.current = { saved: saved.name };
      reload();
    });
  };
  // The answer is the service's own sign-in page; it sends you back here when you are done. `name` is the connection
  // the trip is for: the one to reconnect, or the one a new connection sets up.
  const leave = (here: typeof at, request: (proof: Proof) => Promise<{ redirect: string }>, name: string) =>
    run(here, async () => {
      const { redirect } = await request(await touch('nothing was connected'));
      swapTrip(waiting ? { returnTo: initial.returnTo!, name, connections: [...connections, name] } : null);
      location.assign(redirect);
    });
  const connect = (e: Event) => {
    const { body } = fields(e);
    const { name, host, authorization_url, token_url, client_id, client_secret, scopes, client_auth } = body;
    const connection = { name, host, authorization_url, token_url, client_id, client_secret: client_secret || undefined, scopes };
    // The form's choices are the ClientAuth values; the server refuses anything else.
    void leave('connect', (proof) => send(api.connections.$post({ json: { ...connection, client_auth: client_auth as ClientAuth, ...proof } })), name);
  };
  const remove = (key: SavedKey) =>
    run('list', async () => {
      await send(api.secrets[':name'].$delete({ param: { name: encodeURIComponent(key.name) } }));
      onChange?.();
      // Nothing in the list will say it was a connection.
      if (key.connection) setConnections((c) => [...c, key.name]);
      moment.current = { removed: key.name, connection: !!key.connection };
      reload();
    });
  return (
    <>
      {/* One live region, always on the page, so each new note is announced; the way back is outside it. */}
      <p class={banner ? 'notice' : 'muted'} role="status" tabIndex={-1} ref={noticeRef}>
        {banner?.text}
      </p>
      <Problem>{note?.error && note.text}</Problem>
      {waiting && (
        <div class={done ? undefined : 'notice'}>
          {next && (
            <p>
              {hint(next)} below, then {waiting.approval ? 'come back to approve' : `go back to ${waiting.appName}`}.
            </p>
          )}
          <p>
            <Link
              to={initial.returnTo!}
              id={done ? 'step' : undefined}
              class={done ? 'button action' : undefined}
            >{`${waiting.approval ? 'Return to approve' : 'Back to'} ${waiting.appName}`}</Link>
          </p>
        </div>
      )}
      <p>
        Some apps fetch things for you from another service, like the weather or your fitness data. A key is what lets them in. Handroll sends each key only to
        the address you save it for, and nobody can read it back: not you, not your apps, not your agents.
      </p>
      {data.length === 0 ? (
        <p class="muted">You have not saved any keys.</p>
      ) : (
        <ul class="cards">
          {data.map((k) => (
            <li key={k.name}>
              <div>
                <strong>{k.name}</strong>
                <div class="muted">
                  {k.host} · {k.last_used ? `last used ${when(k.last_used)}` : 'not used yet'}
                </div>
                {k.connection &&
                  (k.connection.connected ? (
                    <div class="muted">Connected · kept fresh {when(k.connection.refreshed)}</div>
                  ) : (
                    <div>
                      <strong>Needs reconnecting.</strong> The service stopped accepting it.
                    </div>
                  ))}
                <div class="muted">{k.used_by.length ? `Used by ${list(k.used_by)}` : 'No app uses it'}</div>
              </div>
              {k.connection && (
                <button
                  id={vermilion('reconnect', k.name) ? 'step' : undefined}
                  class={vermilion('reconnect', k.name) ? 'action' : 'plain'}
                  disabled={act.busy}
                  aria-label={`Reconnect ${k.name}`}
                  onClick={() =>
                    void leave(
                      'list',
                      (proof) => send(api.connections[':name'].reconnect.$post({ param: { name: encodeURIComponent(k.name) }, json: proof })),
                      k.name,
                    )
                  }
                >
                  Reconnect
                </button>
              )}
              <button class="danger" disabled={act.busy} aria-label={`Remove the ${k.name} ${noun(k)}`} onClick={() => setRemoving(k)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {problem('list')}
      <details {...fold(keyForm, setKeyForm)}>
        <summary>Add a key</summary>
        <form onSubmit={save}>
          <label for="key-name">What to call it</label>
          <input
            id="key-name"
            name="name"
            type="text"
            required
            maxLength={40}
            autocomplete="off"
            placeholder="Garmin"
            {...typed(keyForm, setKeyForm, 'name')}
          />
          {replaces && <p class="muted">You already have a key called {keyForm.name.trim()}. Saving replaces it.</p>}
          <label for="key-host">The service’s address</label>
          <input
            id="key-host"
            name="host"
            type="text"
            required
            autocomplete="off"
            autocapitalize="none"
            spellcheck={false}
            placeholder="api.example.com"
            {...typed(keyForm, setKeyForm, 'host')}
          />
          <label for="key-value">The key</label>
          <input id="key-value" name="value" type="password" required autocomplete="off" />
          <details>
            <summary>Advanced</summary>
            <p class="muted">How the key is sent. Leave these alone unless the service says otherwise.</p>
            <label for="key-header">Header name</label>
            <input id="key-header" name="header" type="text" autocomplete="off" autocapitalize="none" spellcheck={false} defaultValue="authorization" />
            <label for="key-scheme">Word before the key (empty for none)</label>
            <input id="key-scheme" name="scheme" type="text" autocomplete="off" spellcheck={false} defaultValue="Bearer" />
          </details>
          {problem('save')}
          <button type="submit" class={vermilion('save') ? 'action' : 'plain'} disabled={act.busy}>
            Save with your passkey
          </button>
        </form>
      </details>
      <details {...fold(linkForm, setLinkForm)}>
        <summary>Connect a service</summary>
        <p>
          Some services have no key to copy: you sign in to them and say yes, and Handroll keeps that sign-in fresh for your apps. It takes a few details from
          the service’s developer page, where you set Handroll up as an app of your own. Your agent can tell you where that page is and what to copy.
        </p>
        <p>When the service asks where to send you back (it may say “redirect” or “callback” address), give it this:</p>
        <CopyBox value={loaded.redirect_url} label="Callback address" buttonLabel="Copy address" />
        <form onSubmit={connect}>
          <label for="link-name">What to call this connection</label>
          <input
            id="link-name"
            name="name"
            type="text"
            required
            maxLength={40}
            autocomplete="off"
            placeholder="Strava"
            {...typed(linkForm, setLinkForm, 'name')}
          />
          <label for="link-host">Where your apps will reach it</label>
          <input
            id="link-host"
            name="host"
            type="text"
            required
            autocomplete="off"
            autocapitalize="none"
            spellcheck={false}
            placeholder="api.example.com"
            {...typed(linkForm, setLinkForm, 'host')}
          />
          <fieldset>
            <legend>Copy these from the service’s developer page</legend>
            <label for="link-authorize">Authorization URL</label>
            <input
              id="link-authorize"
              name="authorization_url"
              type="text"
              inputmode="url"
              required
              autocomplete="off"
              autocapitalize="none"
              spellcheck={false}
              placeholder="https://example.com/oauth/authorize"
            />
            <label for="link-token">Token URL</label>
            <input
              id="link-token"
              name="token_url"
              type="text"
              inputmode="url"
              required
              autocomplete="off"
              autocapitalize="none"
              spellcheck={false}
              placeholder="https://example.com/oauth/token"
            />
            <label for="link-id">Client ID</label>
            <input id="link-id" name="client_id" type="text" required autocomplete="off" autocapitalize="none" spellcheck={false} />
            <label for="link-secret">Client secret (leave empty if the service gave none)</label>
            <input id="link-secret" name="client_secret" type="password" autocomplete="off" />
            <label for="link-scopes">Scopes: what to ask the service for, separated by spaces</label>
            <input id="link-scopes" name="scopes" type="text" autocomplete="off" autocapitalize="none" spellcheck={false} />
          </fieldset>
          <details>
            <summary>Advanced</summary>
            <p class="muted">How the client secret is sent. Leave this alone unless the service says otherwise.</p>
            <label for="link-auth">Send the client secret</label>
            <select id="link-auth" name="client_auth">
              <option value="client_secret_post">In the form (client_secret_post)</option>
              <option value="client_secret_basic">In a header (client_secret_basic)</option>
            </select>
          </details>
          <p class="muted">Next you go to the service to sign in, and it sends you back here.</p>
          {problem('connect')}
          <button type="submit" class={vermilion('connect') ? 'action' : 'plain'} disabled={act.busy}>
            Connect with your passkey
          </button>
        </form>
      </details>
      {removing && (
        <Confirm title={`Remove the ${removing.name} ${noun(removing)}?`} yes="Remove" onYes={() => void remove(removing)} onNo={() => setRemoving(null)}>
          {removing.used_by.length
            ? `${list(removing.used_by)} ${removing.used_by.length === 1 ? 'uses' : 'use'} it. Without it, what ${removing.used_by.length === 1 ? 'it asks' : 'they ask'} of ${removing.host} will be refused until you ${removing.connection ? 'connect a service' : 'save a key'} with this name again.`
            : `No app uses it. Handroll forgets it for good.`}
        </Confirm>
      )}
    </>
  );
}

function FeedbackList() {
  const { data, error, reload } = useLoad(get.feedback);
  const act = useAction();
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  if (!data.length) return <p>Your agents have not left any notes yet.</p>;
  const triage = (id: string) =>
    act.run(async () => {
      await send(api.feedback[':id'].triage.$post({ param: { id } }));
      reload();
    });
  return (
    <>
      <ul class="cards">
        {data.map((f) => (
          <li key={f.id} class={f.status === 'triaged' ? 'done' : ''}>
            <div>
              <strong>{FEEDBACK_TYPE[f.type] ?? f.type}</strong>
              <p>{f.message}</p>
              <div class="muted">
                {f.agent_name}
                {f.app_name ? ` · ${f.app_name}` : ''} · {when(f.created)}
              </div>
            </div>
            {f.status === 'new' ? (
              <button class="plain" disabled={act.busy} onClick={() => triage(f.id)}>
                Mark as triaged
              </button>
            ) : (
              <span class="tag">Triaged</span>
            )}
          </li>
        ))}
      </ul>
      <Problem>{act.error}</Problem>
    </>
  );
}

/** Ends every session but this one, for a browser that is lost or was left signed in. */
function SignOutEverywhere() {
  const act = useAction();
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const end = () => {
    setNote('');
    void act.run(async () => {
      await send(api.sessions['end-all'].$post());
      setNote('Signed out everywhere else.');
    });
  };
  return (
    <>
      <button type="button" class="plain wide" disabled={act.busy} onClick={() => setAsking(true)}>
        Sign out everywhere
      </button>
      <p class="muted" role="status">
        {note}
      </p>
      <Problem>{act.error}</Problem>
      {asking && (
        <Confirm title="Sign out everywhere?" yes="Sign out everywhere" onYes={end} onNo={() => setAsking(false)}>
          Every other browser signed in to your Handroll is signed out. This one stays signed in.
        </Confirm>
      )}
    </>
  );
}

export function Settings({ me, onSignOut, onPlan }: { me: Me; onSignOut: () => void; onPlan: () => Promise<void> }) {
  const act = useAction();
  const keys = useLoad(get.keys);
  const brokenCount = (keys.data ?? []).filter((k) => k.connection?.connected === false).length;
  return (
    <>
      <Heading title="Settings" />
      <section aria-labelledby="s-agents">
        <h2 id="s-agents">Who builds your apps</h2>
        <Agents />
      </section>
      <InstallHere />
      <section aria-labelledby="s-notify">
        <h2 id="s-notify" tabIndex={-1}>
          Notifications
        </h2>
        <Notifications me={me} />
      </section>
      <PlanSection me={me} onPlan={onPlan} />
      <section aria-labelledby="s-yours">
        <h2 id="s-yours">Your stuff</h2>
        <ul class="rows">
          <Row to="/settings/passkeys" label="Passkeys and sign-in" hint="Your passkeys, and signing out everywhere" />
          <Row
            to="/settings/services"
            label="Keys & connected services"
            hint="Keys and sign-ins your apps use for other services"
            badge={brokenCount ? `${brokenCount} ${brokenCount === 1 ? 'needs' : 'need'} reconnecting` : undefined}
          />
          <Row to="/settings/preferences" label="How I like my apps" hint="A note every agent you connect reads" />
          <Row to="/settings/history" label="Everything that changed" hint="Activity log and undo" />
          <Row to="/settings/builders" label="For builders" hint="Approval rules, connection address and notes from your agents" />
          {me.admin && <Row to="/admin" label="Admin" hint="Invites and people" />}
          <Row to="/settings/data" label="Your data" hint="Export my data, or delete my account" />
          <Row to="/settings/feedback" label="Send feedback" />
        </ul>
      </section>
      <section aria-label="Signing out">
        <Problem>{act.error}</Problem>
        <button
          class="danger wide"
          disabled={act.busy}
          onClick={() =>
            act.run(async () => {
              // The device's notifications stop with the session anyway, so a failure here does not hold up signing out.
              try {
                if (pushAvailable()) await (await import('./native-push')).beforeSignOut();
              } catch {}
              await call('/auth/logout', 'POST');
              await self.caches?.delete('apps');
              onSignOut();
            })
          }
        >
          Sign out
        </button>
        {inApp() && <p class="muted">Your browser stays signed in to Handroll and your apps.</p>}
      </section>
      {me.policies && (
        <p class="muted">
          <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a>
        </p>
      )}
    </>
  );
}

/** The account's ways in, and the way to end every other session: what someone reaches for after losing a device. */
export const Passkeys = () => (
  <>
    <Back to="/settings" name="Settings" />
    <Heading title="Passkeys and sign-in" />
    <section aria-labelledby="s-keys">
      <h2 id="s-keys">Passkeys</h2>
      <PasskeyList />
    </section>
    <section aria-labelledby="s-everywhere">
      <h2 id="s-everywhere">Other browsers</h2>
      <SignOutEverywhere />
    </section>
  </>
);

/** `onChange` is called after a change here that can settle something an app needed its owner for. */
export const Services: FunctionComponent<{ onChange?: () => void }> = ({ onChange }) => {
  return (
    <>
      <Back to="/settings" name="Settings" />
      <Heading title="Keys & connected services" />
      <section aria-label="Keys for other services">
        <Keys onChange={onChange} />
      </section>
    </>
  );
};

export function Builders({ me }: { me: Me }) {
  return (
    <>
      <Back to="/settings" name="Settings" />
      <Heading title="For builders" />
      <section aria-labelledby="s-address">
        <h2 id="s-address">Connection address</h2>
        <p>Agents connect to Handroll over MCP at this address.</p>
        <CopyBox value={me.mcp_url} label="MCP connection address" buttonLabel="Copy address" />
      </section>
      <section aria-labelledby="s-ask">
        <h2 id="s-ask">Approval rules</h2>
        <AskBefore />
      </section>
      <section aria-labelledby="s-notes">
        <h2 id="s-notes">Notes from your agents</h2>
        <FeedbackList />
      </section>
    </>
  );
}

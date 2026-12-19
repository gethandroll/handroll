import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { LIMITS, type AppDetail, type ApprovalView, type AttentionReason } from '../../src/contract';
import { approvalHeadline } from '../../src/headline';
import { routineAsk } from '../../src/mcp/instructions';
import { Examples } from './explore';
import { api, send, get, removeRoutine, type Agent, type Me } from './api';
import { Ask, CHANGE, NEW_APP, choices, useHandOff } from './ask';
import { installLink } from './install';
import { appsChanged, inApp } from './native';
import { usePush } from './push';
import { WeekOne } from './week-one';
import {
  AgentsUnknown,
  AppIcon,
  Back,
  BriefView,
  Confirm,
  ConnectCard,
  Failed,
  Heading,
  Link,
  Loading,
  Problem,
  Row,
  Unavailable,
  go,
  useAction,
  useAgents,
  useLoad,
} from './ui';
import { ATTENTION_SHORT, attentionWords, cap, firstLine, insideHint, list, recordTitle, scriptOf, when, singular } from './words';

function Waiting({ pending, name }: { pending: ApprovalView[]; name: (id: string | null) => string | undefined }) {
  if (!pending.length) return null;
  return (
    <section class="banner" aria-label="Waiting for you">
      <h2>Waiting for you</h2>
      <ul>
        {pending.map((a) => (
          <li key={a.id}>
            <Link to={`/approvals/${a.id}`}>{approvalHeadline(a.agent_name, a.payload, name(a.app_id))}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const scrollFocus = (id: string) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  el.focus({ preventScroll: true });
};

/** The first run's steps once an agent is connected; before that, the first run leads with apps to add as they are. */
const STEPS = [
  ['Ask.', 'Say it in your own words.'],
  ['Approve.', 'One tap when it’s ready.'],
  ['Install.', 'It goes on your home screen.'],
];

/**
 * No apps yet. Before an agent is connected: apps to add as they are come first, so a person has one on their phone
 * before they meet connectors, and connecting the agent follows as the way to change it. Once one is connected: the
 * three steps and the first ask, with the examples after. What waits for the owner comes under the heading, as on the
 * list of apps, so it is read next once the heading has focus (go()).
 */
function FirstRun({
  me,
  agents,
  ask,
  check,
  joined,
  waiting,
}: {
  me: Me;
  agents: Agent[] | null;
  ask: string;
  check: () => Promise<boolean>;
  joined: string;
  waiting: ComponentChildren;
}) {
  const connected = !!agents?.length;
  return (
    <>
      <Heading class="hero" title="Software made just for you">
        Software made <span class="red">just for you</span>.
      </Heading>
      <p class="lede">
        {connected
          ? 'Say what you wish existed. Your agent builds it, and it lands right here.'
          : 'Start with an app as it is, and it’s on your home screen in a minute. Then connect your agent to change it, or to make one of your own.'}
      </p>
      {waiting}
      {connected ? (
        <>
          <ol class="steps">
            {STEPS.map(([step, says], i) => (
              <li key={step}>
                <span aria-hidden="true">{i + 1}</span>
                <p>
                  <strong>{step}</strong> <span class="muted">{says}</span>
                </p>
              </li>
            ))}
          </ol>
          <p class="muted" role="status">
            {joined}
          </p>
          <Ask id="first-ask" label="What your first app should do" phrases={NEW_APP} agents={agents!} initial={ask} wide />
          <p class="center-link">
            <Link to="/explore">Not sure yet? Browse ideas</Link>
          </p>
          <Examples title="Or start from an example" />
        </>
      ) : (
        <>
          <Examples title="Start with an app" />
          <p class="muted" role="status">
            {joined}
          </p>
          {!agents ? (
            <AgentsUnknown check={check} />
          ) : (
            <>
              <ConnectCard me={me} primary />
              <p class="muted center-link">Once it’s connected, ask it to change your app or to make a new one.</p>
            </>
          )}
          <p class="center-link">
            <Link to="/explore">Browse app ideas</Link>
          </p>
        </>
      )}
    </>
  );
}

const OFFER_DISMISSED = 'handroll.notify-offer';

/**
 * Once there is an app, an offer to turn on notifications for this device, so an approval an agent asks for while the
 * owner is away reaches them. It goes for good with "Not now", and it is not shown where notifications are on,
 * blocked or impossible, or inside the iPhone and iPad app, which has none yet. Settings keeps the switch.
 */
function NotifyOffer() {
  const { state, turnOn, act } = usePush();
  const [gone, setGone] = useState(() => {
    try {
      return localStorage.getItem(OFFER_DISMISSED) === '1';
    } catch {
      return false;
    }
  });
  if (gone || inApp() || state !== 'off') return null;
  const dismiss = () => {
    try {
      localStorage.setItem(OFFER_DISMISSED, '1');
    } catch {
      // Without storage the offer comes back next time; nothing else depends on it.
    }
    setGone(true);
  };
  return (
    <section class="card" aria-labelledby="notify-offer">
      <h2 id="notify-offer">Know when your agent needs a yes</h2>
      <p>Get a notification on this device when an agent asks for your approval, so a new app or a change never waits on you unseen.</p>
      <div class="row">
        <button type="button" class="plain" disabled={act.busy} onClick={turnOn}>
          Turn on notifications
        </button>
        <button type="button" class="plain" onClick={dismiss}>
          Not now
        </button>
      </div>
      <Problem>{act.error}</Problem>
    </section>
  );
}

export function Apps({ me, pending, ask }: { me: Me; pending: ApprovalView[]; ask: string }) {
  const { data: apps, error } = useLoad(get.apps);
  const { agents, check, joined } = useAgents(true);
  // The iOS app keeps the list for its offline screen; outside it this does nothing.
  useEffect(() => {
    if (apps) appsChanged(apps);
  }, [apps]);
  if (error) return <Failed error={error} />;
  if (!apps || agents === undefined) return <Loading />;
  const name = (id: string | null) => apps.find((a) => a.id === id)?.name;
  const hasAgent = !!agents?.length;
  return (
    <>
      {apps.length === 0 ? (
        <FirstRun
          me={me}
          agents={agents}
          ask={ask}
          check={check}
          joined={joined}
          waiting={
            <>
              <Waiting pending={pending} name={name} />
              <WeekOne me={me} />
            </>
          }
        />
      ) : (
        <>
          <Heading title="Your apps" />
          <Waiting pending={pending} name={name} />
          <WeekOne me={me} />
          <ul class="grid">
            {apps.map((a) => (
              <li key={a.id} class="app-tile">
                {a.live_version !== null ? (
                  <>
                    <a href={a.url} class="tile-open">
                      <AppIcon src={a.icon_url} accent={a.accent} size={56} />
                      <span>
                        <span class="hidden">Open </span>
                        {a.name}
                      </span>
                    </a>
                    <Link
                      to={`/apps/${a.slug}`}
                      {...(a.attention.length
                        ? {
                            class: 'tile-manage tile-alert',
                            'aria-label': `Needs attention: ${list(a.attention.map((r) => ATTENTION_SHORT[r.reason]))}`,
                            children: 'Needs attention',
                          }
                        : { class: 'tile-manage', 'aria-label': `Manage ${a.name}`, children: 'Manage' })}
                    />
                  </>
                ) : (
                  <Link to={`/apps/${a.slug}`} class="tile-open">
                    <AppIcon src={a.icon_url} accent={a.accent} size={56} />
                    <span>{a.name}</span>
                    <small>Not live yet</small>
                  </Link>
                )}
              </li>
            ))}
            {hasAgent && (
              <li class="app-tile add-tile">
                <a
                  href="#new-app"
                  class="tile-open"
                  onClick={(e) => {
                    e.preventDefault();
                    scrollFocus('new-app');
                  }}
                >
                  <span class="icon add-plus" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </span>
                  <span>Ask for one</span>
                </a>
              </li>
            )}
          </ul>
          <p class="muted" role="status">
            {joined}
          </p>
          <NotifyOffer />
          {!agents ? (
            <AgentsUnknown check={check} />
          ) : hasAgent ? (
            <Ask id="new-app" label="Your idea for a new app" phrases={NEW_APP} agents={agents} initial={ask} />
          ) : (
            <ConnectCard me={me} primary />
          )}
        </>
      )}
    </>
  );
}

/** The connected agents as the app's page loads them: no `data` while they load, and an `error` when they could not be. */
export type Agents = { data?: Agent[]; error?: unknown };

/** A routine nobody holds, at the top of the page: give it to a connected agent, or stop expecting it. */
function Unheld({
  app,
  reason,
  agents,
  busy,
  onStop,
}: {
  app: AppDetail;
  reason: Extract<AttentionReason, { reason: 'routine_unheld' }>;
  agents: Agents;
  busy: boolean;
  onStop: (routine: string) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const { note, problem, hand } = useHandOff(app);
  const give = useRef<HTMLButtonElement>(null);
  const who = useId();
  const { lead, rest } = attentionWords(reason, app);
  const noAgent = agents.data?.length === 0;
  return (
    <>
      <p>
        <strong>{lead}</strong> {rest}
      </p>
      <p>{app.routines.find((r) => r.name === reason.routine)?.does}</p>
      {noAgent && (
        <p>
          To give it to an agent, connect one in <Link to="/settings#connect">Settings</Link>.
        </p>
      )}
      <div class="row">
        {!noAgent && (
          <button type="button" ref={give} disabled={!agents.data && !agents.error} aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
            Give it to an agent
          </button>
        )}
        <button type="button" class="plain" disabled={busy} onClick={() => onStop(reason.routine)}>
          Stop expecting it
        </button>
      </div>
      {choosing && !noAgent && (
        <div role="group" aria-labelledby={who}>
          <p id={who}>Who should take it on?</p>
          <div class="row">
            {choices(agents.data).map((t) => (
              <button
                key={t.id}
                type="button"
                class="plain"
                onClick={() => {
                  // The list goes, so focus goes back to the button that opened it.
                  give.current?.focus();
                  setChoosing(false);
                  hand(t, routineAsk('take', app, reason.routine));
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {problem && <p role="alert">{problem}</p>}
      {note && <p>{note}</p>}
    </>
  );
}

/** What the app needs its owner for, each with what settles it. One reason reads on its own; more are counted and listed. */
function Needs({
  app,
  agents,
  busy,
  onAsk,
  onResume,
  onStop,
}: {
  app: AppDetail;
  agents: Agents;
  busy: boolean;
  onAsk: (text: string) => void;
  onResume: () => void;
  onStop: (routine: string) => void;
}) {
  const noAgent = agents.data?.length === 0;
  const script = app.script;
  const error = firstLine(script?.last_runs.find((r) => !r.ok && !r.dry_run)?.error);
  const one = (r: AttentionReason) => {
    if (r.reason === 'routine_unheld') return <Unheld app={app} reason={r} agents={agents} busy={busy} onStop={onStop} />;
    const stopped = r.reason === 'script_stopped';
    const { lead, rest, link, ask } = attentionWords(r, app, stopped ? { paused: script!.paused!, error } : undefined);
    return (
      <>
        <p>
          <strong>{lead}</strong> {rest}
        </p>
        {stopped && (
          <details>
            <summary>What went wrong</summary>
            <code>{error}</code>
          </details>
        )}
        {link && (
          <p>
            <Link to={link.to} class="need-link">
              {link.text}
            </Link>
          </p>
        )}
        {ask && noAgent && (
          <p>
            Connect an agent in <Link to="/settings#connect">Settings</Link> to get it {ask.done}.
          </p>
        )}
        {((ask && !noAgent) || stopped) && (
          <div class="row">
            {ask && !noAgent && (
              <button type="button" onClick={() => onAsk(ask.text)}>
                {ask.label}
              </button>
            )}
            {/* Without a fix to ask for, Resume is the one thing to do here. */}
            {stopped && (
              <button type="button" class={noAgent ? undefined : 'plain'} disabled={busy} onClick={onResume}>
                Resume {scriptOf(app.name)}
              </button>
            )}
          </div>
        )}
      </>
    );
  };
  const reasons = app.attention;
  return (
    <div class="problem" role="status" id="needs" tabIndex={-1}>
      <div>
        {reasons.length === 1 ? (
          one(reasons[0])
        ) : (
          <>
            <p>
              <strong>
                {app.name} needs you for {reasons.length} things.
              </strong>
            </p>
            <ul class="needs">
              {reasons.map((r) => (
                <li key={`${r.reason} ${'secret' in r ? `${r.secret} ${r.host}` : 'routine' in r ? r.routine : ''}`}>{one(r)}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

/** What a fix button on Inside left for the app's page: the words, and the app they are for. The page takes them once. */
let asked: { app: string; text: string } | null = null;

/** Opens the app's page with `text` in its ask box, and focus in the box. It is for that app and that visit only. */
export function seedAsk(app: Pick<AppDetail, 'id' | 'slug'>, text: string) {
  asked = { app: app.id, text };
  go(`/apps/${app.slug}`);
}

const takeAsked = () => {
  const seed = asked;
  asked = null;
  return seed;
};

/** `onChange` is called after a change here that can settle something the app needed its owner for. */
export function AppPage({ slug, onChange }: { slug: string; onChange?: () => void }) {
  const { data: app, error, reload } = useLoad(() => get.app(slug), [slug]);
  const agents = useLoad(get.agents);
  const [removing, setRemoving] = useState(false);
  // The routine the owner is being asked about before it is dropped.
  const [stopping, setStopping] = useState<string | null>(null);
  // What a fix button put in the ask box, and for which app: from Inside, read once as the page opens; from the block
  // at the top, set here. The page of another app never starts with it (the router makes a new page for each app), and
  // it is gone once the page moves on, so coming back starts empty too.
  const [seed, setSeed] = useState(takeAsked);
  const act = useAction();
  const rows = useRef<HTMLUListElement>(null);

  // Arriving with words from Inside, the box is where the owner goes next.
  useEffect(() => {
    if (app && seed?.app === app.id) scrollFocus('change');
  }, [app?.id]);

  if (error) return <Unavailable error={error} />;
  if (!app) return <Loading />;
  const live = app.live_version !== null;
  // Only a list known to be empty hides the ask box: while the agents load, or if they cannot, it can still copy the prompt.
  const noAgent = agents.data?.length === 0;
  const changed = () => {
    reload();
    onChange?.();
  };
  // The button that was pressed goes, so focus moves on: to what is still needed, or else to the row that leads Inside.
  const moveOn = () => {
    if (app.attention.length > 1) scrollFocus('needs');
    else rows.current?.querySelector('a')?.focus({ preventScroll: true });
  };
  const resumeScript = () =>
    act.run(async () => {
      await send(api.apps[':id'].script.resume.$post({ param: { id: app.id } }));
      changed();
      moveOn();
    });
  const stopExpecting = (routine: string) =>
    act.run(async () => {
      await removeRoutine(app.id, routine);
      changed();
      moveOn();
    });
  const remove = () =>
    act.run(async () => {
      await send(api.apps[':id'].$delete({ param: { id: app.id } }));
      onChange?.();
      go('/', true);
    });
  // Each tap is a new seed, so asking for the same fix again puts it back if it has left the box, below anything typed,
  // and changes nothing while it is still there.
  const askFix = (text: string) => {
    setSeed({ app: app.id, text });
    scrollFocus('change');
  };
  return (
    <>
      <Back to="/" name="Apps" />
      <div class="apphead">
        <AppIcon src={app.icon_url} accent={app.accent} size={64} />
        <Heading title={app.name} />
        {live ? (
          <div class="apphead-links">
            <a class="button action" href={app.url}>
              Open
            </a>
            <a class="button plain" href={installLink(`${app.url}/install`)}>
              Install
            </a>
          </div>
        ) : (
          <p class="muted apphead-links">Not live yet</p>
        )}
      </div>
      {app.about && <p>{app.about}</p>}
      {app.brief && (
        <details>
          <summary>What it’s for</summary>
          <BriefView brief={app.brief} H="h2" />
          <p class="muted">Your agent wrote this and reads it before every change. To correct it, ask in the box below.</p>
        </details>
      )}
      {live && (
        <p class="muted">
          <code>{new URL(app.url).host}</code>
        </p>
      )}
      <Problem>{act.error}</Problem>
      {!!app.attention.length && <Needs app={app} agents={agents} busy={act.busy} onAsk={askFix} onResume={resumeScript} onStop={setStopping} />}

      {noAgent ? (
        <p class="muted">
          Connect an agent in <Link to="/settings#connect">Settings</Link> to ask for changes.
        </p>
      ) : (
        <Ask
          key={app.id}
          id="change"
          label={`What you would like changed in ${app.name}`}
          phrases={CHANGE}
          app={app}
          agents={agents.data}
          initial={seed?.app === app.id ? seed : ''}
          tone="ink"
        />
      )}

      <nav aria-label={app.name}>
        <ul class="rows" ref={rows}>
          <Row to={`/apps/${app.slug}/inside`} label={`Inside ${app.name}`} hint={insideHint(app)} />
          <Row to={`/apps/${app.slug}/history`} label="History" hint={live ? `Version ${app.live_version} is live` : undefined} />
          <Row to={`/apps/${app.slug}/copies`} label="Copies" hint={app.git ? 'Make a copy, or give one to someone' : 'Give a copy to someone'} />
          <Row to={`/apps/${app.slug}/devices`} label="Signed-in devices" />
          <Row to={`/apps/${app.slug}/report`} label="Report a problem" />
        </ul>
      </nav>

      <section>
        <h2>Remove</h2>
        <p>
          Removing hides {app.name} from your phone. What you saved in it is kept for at least {LIMITS.removed_app_days} days, then deleted forever.{' '}
          <Link to="/settings/data">Your data</Link> shows the day, and can delete it sooner.
        </p>
        <button class="danger" onClick={() => setRemoving(true)}>
          Remove {app.name}
        </button>
      </section>
      {stopping !== null && (
        <Confirm
          title={`Stop expecting ${stopping}?`}
          yes="Stop expecting it"
          onYes={() => {
            setStopping(null);
            void stopExpecting(stopping);
          }}
          onNo={() => setStopping(null)}
        >
          It is taken off the list for {app.name}, and Handroll no longer expects any agent to do it.
        </Confirm>
      )}
      {removing && (
        <Confirm
          title={`Remove ${app.name}?`}
          yes="Remove"
          onYes={() => {
            setRemoving(false);
            void remove();
          }}
          onNo={() => setRemoving(false)}
        >
          It will disappear from your apps and stop opening on your phone. What you saved in it is deleted forever after {LIMITS.removed_app_days} days.
        </Confirm>
      )}
    </>
  );
}

export function Trash({ slug }: { slug: string }) {
  const app = useLoad(() => get.app(slug), [slug]);
  const trash = useLoad(() => (app.data ? get.trash(app.data.id) : Promise.resolve(null)), [app.data?.id]);
  const [forever, setForever] = useState<string | null>(null);
  const act = useAction();

  if (app.error) return <Unavailable error={app.error} />;
  if (trash.error) return <Failed error={trash.error} />;
  if (!app.data || !trash.data) return <Loading />;
  const id = app.data.id;
  const restore = (event: number) =>
    act.run(async () => {
      await send(api.apps[':id'].undo.$post({ param: { id }, json: { event_id: event } }));
      trash.reload();
    });
  const purge = (rid: string) =>
    act.run(async () => {
      await send(api.apps[':id'].records[':rid'].$delete({ param: { id, rid } }));
      setForever(null);
      trash.reload();
    });
  return (
    <>
      <Back to={`/apps/${slug}/inside`} name={`Inside ${app.data.name}`} />
      <Heading title={`Deleted items in ${app.data.name}`}>Deleted items</Heading>
      <Problem>{act.error}</Problem>
      {trash.data.length === 0 ? (
        <p>Nothing has been deleted from {app.data.name}.</p>
      ) : (
        <ul class="cards">
          {trash.data.map((r) => (
            <li key={r.id}>
              <div>
                <strong>{recordTitle(r.data)}</strong>
                <div class="muted">
                  {cap(singular(r.kind))} · deleted {when(r.deleted ?? r.updated)}
                </div>
              </div>
              <div class="row">
                {r.delete_event !== null && (
                  <button class="plain" disabled={act.busy} onClick={() => restore(r.delete_event!)}>
                    Restore
                  </button>
                )}
                <button class="danger" disabled={act.busy} onClick={() => setForever(r.id)}>
                  Delete forever
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {forever && (
        <Confirm title="Delete forever?" yes="Delete forever" onYes={() => purge(forever)} onNo={() => setForever(null)}>
          This cannot be undone.
        </Confirm>
      )}
    </>
  );
}

import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { LIMITS, type AppDetail, type ApprovalView, type AttentionReason, type RoutineView, type ScriptRunView } from '../../src/contract';
import { approvalHeadline } from '../../src/headline';
import { grantSentences } from '../../src/headline';
import { routineAsk } from '../../src/mcp/instructions';
import { UNDOABLE } from './activity';
import { Gallery } from './gallery';
import { api, send, get, removeRoutine, type Agent, type Me } from './api';
import { Ask, CHANGE, NEW_APP, choices, targetOf, useHandOff } from './ask';
import { androidApp } from './install';
import { appsChanged } from './native';
import {
  AgentsUnknown,
  AppIcon,
  Back,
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
import {
  ATTENTION_SHORT,
  attentionWords,
  cap,
  connectionNames,
  fields,
  firstLine,
  lines,
  list,
  youCan,
  plural,
  recordTitle,
  requestLine,
  requestOutcome,
  scriptOf,
  sentence,
  tally,
  when,
  singular,
} from './words';

/**
 * Inside the Android app, other sites open in an in-app browser, which never offers an install, and Chrome will not
 * hand a link to itself. The app's own activity opens the install page in the person's default browser instead. An
 * older app without that activity sends Chrome to the fallback, the same page in the in-app browser.
 */
const installUrl = (appUrl: string) => {
  const page = `${appUrl}/install`;
  const app = androidApp();
  return app
    ? `intent://open?url=${encodeURIComponent(page)}#Intent;scheme=handroll;package=${app};S.browser_fallback_url=${encodeURIComponent(page)};end`
    : page;
};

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

/** The first run's first two steps, before an agent is connected and after; "Install" is always the third. */
const STEPS = [
  [
    ['Connect.', 'Link Claude or another agent once.'],
    ['Ask & approve.', 'Say what you want; tap yes when it’s ready.'],
  ],
  [
    ['Ask.', 'Say it in your own words.'],
    ['Approve.', 'One tap when it’s ready.'],
  ],
];

/**
 * No apps yet: what Handroll is, in three steps, and either connecting an agent or the first ask. What waits for the
 * owner comes under the heading, as on the list of apps, so it is read next once the heading has focus (go()).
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
      <Heading class="hero" title="Easy as: ask + install">
        Easy as:{' '}
        <span class="nowrap">
          <span class="red">ask</span> + <span class="red">install</span>.
        </span>
      </Heading>
      <p class="lede">Say what you wish existed. Your agent builds it, and it lands right here.</p>
      {waiting}
      {!agents ? (
        <AgentsUnknown check={check} />
      ) : (
        <>
          <ol class="steps">
            {[...STEPS[+connected], ['Install.', 'It goes on your home screen.']].map(([step, says], i) => (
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
          {connected ? (
            <Ask id="first-ask" label="What your first app should do" phrases={NEW_APP} agents={agents} initial={ask} wide />
          ) : (
            <>
              <ConnectCard me={me} primary />
              <p class="muted center-link">Once it’s connected, come back here and ask for your first app.</p>
            </>
          )}
          <p class="center-link">
            <Link to="/explore">{connected ? 'Not sure yet? Browse ideas' : 'Browse app ideas while you set up'}</Link>
          </p>
        </>
      )}
      <Gallery />
    </>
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
        <FirstRun me={me} agents={agents} ask={ask} check={check} joined={joined} waiting={<Waiting pending={pending} name={name} />} />
      ) : (
        <>
          <Heading title="Your apps" />
          <Waiting pending={pending} name={name} />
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

/**
 * The last few changes to one app, with undo, and a way to the full history. For an app with a script, what the script
 * did, and its pauses and resumes, are left to the script's own section, so a run is listed once on the page.
 */
function Recent({ app }: { app: AppDetail }) {
  const { data, error, reload } = useLoad(() => get.events(app.id), [app.id]);
  const act = useAction();
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  const undo = (event: number) =>
    act.run(async () => {
      await send(api.apps[':id'].undo.$post({ param: { id: app.id }, json: { event_id: event } }));
      reload();
    });
  // A line with parts is a run (its `script.run` event, or what the run did when that event is older than the page).
  const shown = lines(data.events).filter((l) => !(app.script && (l.parts || /^script\.(pause|resume)$/.test(l.event.action))));
  const recent = shown.slice(0, 3).map((l) => ({ ...l.event, grouped: !!l.parts }));
  return (
    <section aria-labelledby="recent">
      <h2 id="recent">Recent changes</h2>
      {recent.length === 0 ? (
        <p class="muted">{data.events.length ? 'Nothing else has changed lately.' : 'Nothing has changed yet.'}</p>
      ) : (
        <ul class="lines">
          {recent.map((e) => (
            <li key={e.id}>
              <span>{sentence(e, app.name)}</span>
              {UNDOABLE.has(e.action) && !e.grouped && !e.undone_by && !e.undoes ? (
                <button class="link" disabled={act.busy} aria-label={`Undo: ${sentence(e, app.name)}`} onClick={() => undo(e.id)}>
                  Undo
                </button>
              ) : (
                <span class="muted nowrap">{when(e.created)}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <Problem>{act.error}</Problem>
      <p>
        <Link to={`/settings/history?app=${app.slug}`}>Everything that changed in {app.name}</Link>
      </p>
    </section>
  );
}

/** What the app's script lately asked of other services, and whether Handroll let it. */
function Requests({ appId }: { appId: string }) {
  const { data, error } = useLoad(() => get.requests(appId), [appId]);
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  return (
    <>
      <h3>What it contacted lately</h3>
      {data.length === 0 ? (
        <p class="muted">It has not contacted anything yet.</p>
      ) : (
        <ul class="lines requests">
          {data.slice(0, 10).map((r) => (
            <li key={r.id}>
              <span>{requestLine(r)}</span>
              <span class="muted">
                {requestOutcome(r)} · {when(r.created)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const STARTED = { scheduled: 'on schedule', records: 'after a change', manual: 'started by hand' };

/**
 * What the app's script may do, whether it is paused, how its last runs went, and Pause or Resume. A script that stopped
 * after failing is told at the top of the page, with the fix and Resume, so it is not repeated here.
 */
function Script({ app, onChange, onAskFix }: { app: AppDetail; onChange: () => void; onAskFix?: (message: string) => void }) {
  const act = useAction();
  const script = app.script!;
  const set = (to: 'pause' | 'resume') =>
    act.run(async () => {
      await send(api.apps[':id'].script[to].$post({ param: { id: app.id } }));
      onChange();
    });
  // The agent's practice runs changed nothing, so they are not listed.
  const real = script.last_runs.filter((r) => !r.dry_run);
  // Newest first, with failures in a row that failed the same way as one entry: the newest of them, and how many.
  const runs: { run: ScriptRunView; times: number }[] = [];
  for (const run of real) {
    const last = runs[runs.length - 1];
    if (last && !run.ok && !last.run.ok && firstLine(run.error) === firstLine(last.run.error)) last.times++;
    else runs.push({ run, times: 1 });
  }
  // A full list may not reach back to where its oldest entry began, so that one says "or more". (The server's count of
  // failures in a row starts again at each resume, so it cannot say how far back a streak goes either.)
  const open = script.last_runs.length < LIMITS.last_runs ? -1 : runs.length - 1;
  // Told at the top only while its code is live. With no live code, a pause after failures is told here.
  const stopped = app.attention.some((r) => r.reason === 'script_stopped');
  const toggle = stopped ? null : script.paused !== null ? 'resume' : Object.keys(script.grants).length ? 'pause' : null;
  // When the last run failed: whether paused by the owner or not, the fix is offered here.
  const fix = !stopped && onAskFix && real[0] && !real[0].ok ? real[0] : null;
  // Once a pause ends, from here or from the callout at the top, the section says so: the Resume that was tapped is gone.
  const was = useRef(script.paused);
  const [resumed, setResumed] = useState(false);
  useEffect(() => {
    setResumed(was.current !== null && script.paused === null);
    was.current = script.paused;
  }, [script.paused]);
  // Which of the names it uses are connections, so each service is worded as what it is.
  const named = !!script.grants.hosts?.some((h) => h.secret !== undefined);
  const keys = useLoad(() => (named ? get.keys() : Promise.resolve([])), [named]);
  return (
    <section aria-labelledby="script">
      <h2 id="script" tabIndex={-1}>
        What it does on its own
      </h2>
      <ul class="plainlist">
        {grantSentences(script.grants, app.name, connectionNames(keys.data), script.schedule_words).map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
      {/* Always there, so pausing is announced when the sentence arrives. */}
      <div role="status">
        {script.paused !== null && !stopped && (
          <p class="notice">
            <strong>Paused.</strong> {script.paused_reason === 'failures' ? 'It kept failing, so it was paused' : 'You paused it'} on {when(script.paused)}. It
            will not run again until you resume it.
          </p>
        )}
        {/* A missing key or a lapsed connection still holds it back, and the top of the page says so. */}
        {resumed && script.version !== null && !app.attention.length && <p class="muted">{scriptOf(app.name)} will run again.</p>}
      </div>
      {script.paused === null && script.version === null && <p class="muted">Its code is not live yet, so nothing runs for now.</p>}
      <h3>Last runs</h3>
      {runs.length === 0 ? (
        <p class="muted">It has not run yet.</p>
      ) : (
        <ul class="lines runs">
          {runs.slice(0, 5).map(({ run: r, times }, i) => (
            <li key={r.id}>
              {r.ok ? (
                <span>{['Worked', tally(r.usage.writes, r.usage.notifications)].filter(Boolean).join(': ')}</span>
              ) : (
                // The error is the script's own words, so it reads as detail under the plain line.
                <span class="failed">
                  {times > 1 ? `Failed ${times}${i === open ? ' or more' : ''} times in a row` : 'Failed'} <code>{firstLine(r.error)}</code>
                </span>
              )}
              <span class="muted">
                {times > 1 ? 'latest ' : ''}
                {when(r.started)}, {STARTED[r.trigger]}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!!script.grants.hosts?.length && <Requests appId={app.id} />}
      <Problem>{act.error}</Problem>
      {(toggle || fix) && (
        <div class="row">
          {toggle && (
            <button type="button" class="plain" disabled={act.busy} onClick={() => set(toggle)}>
              {cap(toggle)} {scriptOf(app.name)}
            </button>
          )}
          {fix && (
            <button type="button" class="plain" onClick={() => onAskFix!(`Fix ${scriptOf(app.name)} — the last run failed with: ${firstLine(fix.error)}`)}>
              Ask to fix the last error
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** The connected agents as the app's page loads them: no `data` while they load, and an `error` when they could not be. */
type Agents = { data?: Agent[]; error?: unknown };

/** One routine, who has it, and a way to ask that agent to do it now. */
function Routine({ app, routine, agents }: { app: AppDetail; routine: RoutineView; agents: Agents }) {
  const { note, problem, hand } = useHandOff(app);
  const name = useId();
  const holder = routine.agent;
  return (
    <li>
      <div>
        <strong id={name}>{routine.name}</strong>
        <p>{routine.does}</p>
        <div class="muted">
          {cap(routine.cadence_words ?? 'when you ask')} · {holder ? `${holder.name} has it` : 'No agent has it'}
        </div>
        {holder && (
          <div class="row">
            {/* Where the holder opens is known once the agents are listed; if they cannot be, the words are copied. */}
            <button
              type="button"
              class="plain"
              disabled={!agents.data && !agents.error}
              aria-describedby={name}
              onClick={() => hand(targetOf(agents.data?.find((a) => a.id === holder.id) ?? holder), routineAsk('do', app, routine.name))}
            >
              Ask {holder.name} to do it now
            </button>
          </div>
        )}
        <Problem>{problem}</Problem>
        <p class="muted" role="status">
          {note}
        </p>
      </div>
    </li>
  );
}

/** What agents keep doing for the app. One agent that holds it all is named in the heading. */
function Routines({ app, agents }: { app: AppDetail; agents: Agents }) {
  const first = app.routines[0].agent;
  const only = first && app.routines.every((r) => r.agent?.id === first.id) ? first.name : null;
  return (
    <section aria-labelledby="routines">
      <h2 id="routines" tabIndex={-1}>
        {only ? `What ${only} does for it` : 'What your agents do for it'}
      </h2>
      <ul class="cards">
        {app.routines.map((r) => (
          <Routine key={r.name} app={app} routine={r} agents={agents} />
        ))}
      </ul>
    </section>
  );
}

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

/** `onChange` is called after a change here that can settle something the app needed its owner for. */
export function AppPage({ slug, onChange }: { slug: string; onChange?: () => void }) {
  const { data: app, error, reload } = useLoad(() => get.app(slug), [slug]);
  const agents = useLoad(get.agents);
  const [removing, setRemoving] = useState(false);
  // The routine the owner is being asked about before it is dropped.
  const [stopping, setStopping] = useState<string | null>(null);
  // What a fix button put in the ask box, and for which app. The page of another app never starts with it, and it is
  // dropped once the page moves on, so coming back starts empty too.
  const [seed, setSeed] = useState<{ app: string; text: string } | null>(null);
  const act = useAction();

  useEffect(() => setSeed(null), [app?.id]);

  if (error) return <Unavailable error={error} />;
  if (!app) return <Loading />;
  const live = app.live_version !== null;
  // Only a list known to be empty hides the ask box: while the agents load, or if they cannot, it can still copy the prompt.
  const noAgent = agents.data?.length === 0;
  const changed = () => {
    reload();
    onChange?.();
  };
  // Resume goes once pressed, so focus moves on: to what is still needed, or else to the script's section.
  const resumeScript = () =>
    act.run(async () => {
      await send(api.apps[':id'].script.resume.$post({ param: { id: app.id } }));
      changed();
      scrollFocus(app.attention.length > 1 ? 'needs' : 'script');
    });
  // The button that was pressed goes, so focus moves on: to what is still needed, the routines left, or what it keeps.
  const stopExpecting = (routine: string) =>
    act.run(async () => {
      await removeRoutine(app.id, routine);
      changed();
      scrollFocus(app.attention.length > 1 ? 'needs' : app.routines.length > 1 ? 'routines' : 'keeps');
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
      </div>
      {live && (
        <p class="muted">
          <code>{new URL(app.url).host}</code>
        </p>
      )}
      <Problem>{act.error}</Problem>
      {live ? (
        <div class="row">
          <a class="button action" href={app.url}>
            Open
          </a>
          <a class="button plain" href={installUrl(app.url)}>
            Install
          </a>
        </div>
      ) : (
        <p class="muted">Not live yet. Your agent is still working on it.</p>
      )}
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

      <section aria-labelledby="keeps">
        <h2 id="keeps" tabIndex={-1}>
          What it keeps
        </h2>
        {app.kinds.length === 0 ? (
          <p>Nothing yet.</p>
        ) : (
          <ul class="plainlist">
            {app.kinds.map((k) => (
              <li key={k.name}>
                <strong>{cap(plural(k.name))}</strong>: {fields(k).join(', ')}
                <span class="muted"> · {k.record_count} saved</span>
              </li>
            ))}
          </ul>
        )}
        <p>{youCan(app.grants.records)}.</p>
        <p>
          <Link to={`/apps/${app.slug}/trash`}>Deleted items</Link>
        </p>
      </section>

      {app.script && <Script key={app.id} app={app} onChange={changed} onAskFix={noAgent ? undefined : askFix} />}

      {app.routines.length > 0 && <Routines key={app.id} app={app} agents={agents} />}

      <Recent app={app} />

      <section aria-labelledby="more">
        <h2 id="more">More</h2>
        <ul class="rows">
          <Row to={`/apps/${app.slug}/versions`} label="Versions" hint={live ? `Version ${app.live_version} is live` : undefined} />
          <Row to={`/apps/${app.slug}/copies`} label="Copies" hint={app.git ? 'Make a copy, or give one to someone' : 'Give a copy to someone'} />
          <Row to={`/apps/${app.slug}/devices`} label="Signed-in devices" />
          <Row to={`/apps/${app.slug}/report`} label="Report a problem" />
        </ul>
      </section>

      <section>
        <h2>Remove</h2>
        <p>Removing hides {app.name} from your phone. What you saved in it is kept.</p>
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
          It will disappear from your apps and stop opening on your phone.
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
      <Back to={`/apps/${slug}`} name={app.data.name} />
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

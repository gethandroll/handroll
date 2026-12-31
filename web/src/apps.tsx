import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { LIMITS, type AppDetail, type AppListItem, type ApprovalView, type AttentionReason, type JoinedApp, type TipView } from '../../src/contract';
import { approvalHeadline } from '../../src/headline';
import { routineAsk } from '../../src/mcp/instructions';
import { ReviewMode, Sent } from './app-report';
import { Examples } from './explore';
import { api, call, send, get, releaseRoutine, removeRoutine, type Agent, type Me } from './api';
import { Ask, AskWho, CHANGE, NEW_APP, choices, remembered, targetOf, useHandOff } from './ask';
import { AskThere } from './ask-there';
import { installLink } from './install';
import { appsChanged, inApp } from './native';
import { NotifyAsk, wasAsked } from './notify-ask';
import { RecoveryNotice } from './recovery-notice';
import { touch } from './signin';
import type { PlayCard, TipCard } from './tips';
import { WeekOne } from './week-one';
import { AddWidget } from './widget';
import {
  AgentsUnknown,
  AppIcon,
  Back,
  BriefView,
  Confirm,
  ConnectCard,
  CopyBox,
  Dialog,
  Failed,
  Heading,
  Joined,
  Link,
  Loading,
  Problem,
  Row,
  NotFound,
  appTab,
  go,
  installWords,
  listen,
  newcomerCode,
  useAction,
  useAgents,
  useBeside,
  useLoad,
  usePages,
} from './ui';
import { ATTENTION_SHORT, attentionWords, cap, dated, firstLine, insideHint, list, recordTitle, scriptOf, when, singular } from './words';

function Waiting({ pending, agents, name }: { pending: ApprovalView[]; agents: Agent[] | null; name: (id: string | null) => string | undefined }) {
  const paused = agents?.filter((a) => a.paused) ?? [];
  if (!pending.length && !paused.length) return null;
  return (
    <section class="banner" aria-label="Waiting for you">
      <h2>Waiting for you</h2>
      <ul>
        {paused.map((a) => (
          <li key={a.id}>
            <Link to="/settings">{a.paused!.home}</Link>
          </li>
        ))}
        {pending.map((a) => (
          <li key={a.id}>
            <Link to={`/approvals/${a.id}`}>{approvalHeadline(a.agent_name, a.payload, name(a.app_id))}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What changes in the terms and when, until the person puts it away. `/s/me` says it, and `me` forgets it here too. */
function TermsNotice({ me }: { me: Me }) {
  const act = useAction();
  const notice = me.terms_notice;
  if (!notice) return null;
  const gotIt = () =>
    act.run(async () => {
      await send(api.terms.$post({ json: { version: notice.version } }));
      me.terms_notice = null;
      // The button that had focus goes with the line.
      document.querySelector('h1')?.focus({ preventScroll: true });
    });
  return (
    <section class="banner" aria-label="Change to the terms">
      <p>
        {notice.says} <a href="/terms">Terms</a> · <a href="/privacy">Privacy note</a>
      </p>
      <button type="button" class="plain" disabled={act.busy} onClick={gotIt}>
        Got it
      </button>
      <Problem>{act.error}</Problem>
    </section>
  );
}

const scrollFocus = (id: string) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  el.focus({ preventScroll: true });
};

/** The first run's steps once an agent is connected; before that, the first run leads with connecting one. */
const STEPS = [
  ['Ask.', 'Say it in your own words.'],
  ['Approve.', 'One tap when it’s ready.'],
  ['Install.', 'It goes on your home screen.'],
];

/** The connect card's heading on Apps, for somebody who may not know what an agent is. */
const MAKE = 'Make your own app';

/**
 * No apps yet. Before an agent is connected: the way to make an app of one's own comes first, as what Handroll is for,
 * and apps to add as they are follow. The list of those is long, and the card was missed below it. Once one is
 * connected: the three steps and the first ask, with the examples after. The iOS app is the other way round, with a few
 * examples first: connecting an agent leaves the app, and somebody who uses none has only those. What waits for the
 * owner comes under the heading, as on the list of apps, so it is read next once the heading has focus (go()).
 */
function FirstRun({
  agents,
  ask,
  check,
  joined,
  waiting,
}: {
  agents: Agent[] | null;
  ask: string;
  check: () => Promise<boolean>;
  joined?: Agent;
  waiting: ComponentChildren;
}) {
  const app = inApp();
  const connected = !!agents?.length;
  const ready = <Examples few={app} />;
  return (
    <>
      <Heading class="hero" title="Your apps, made to order">
        Your apps, <span class="red">made to order</span>.
      </Heading>
      <p class="lede">
        {connected
          ? 'Say what you wish existed. Your agent builds it, and it lands right here.'
          : app
            ? 'Start with a ready-made app, or connect the AI you already use.'
            : 'Connect the AI you already use, then ask it for an app. It lands right here.'}
      </p>
      {waiting}
      {connected ? (
        <>
          {app ? (
            <AskThere>For your first app,</AskThere>
          ) : (
            <ol class="steps">
              {STEPS.map(([step, says]) => (
                <li key={step}>
                  <p>
                    <strong>{step}</strong> <span class="muted">{says}</span>
                  </p>
                </li>
              ))}
            </ol>
          )}
          <Joined agent={joined} />
          {!app && <Ask id="first-ask" label="What your first app should do" phrases={NEW_APP} agents={agents!} initial={ask} wide />}
        </>
      ) : (
        <>
          <Joined agent={joined} />
          {app && ready}
          {agents ? <ConnectCard title={MAKE} /> : <AgentsUnknown check={check} />}
        </>
      )}
      <p class="center-link">
        <Link to="/explore">Browse app ideas</Link>
      </p>
      {!app && ready}
    </>
  );
}

/**
 * Where to report an app someone shared: an email the person sends themselves, with the app named in it. Both
 * addresses stand as text too, because a link to an email does nothing on a device with no email app.
 */
const ReportApp = ({ app, onClose }: { app: JoinedApp; onClose: () => void }) => (
  <Dialog title={`Report ${app.name}`} onClose={onClose}>
    <p>
      Tell us by email what is wrong. Your email goes to Handroll, not to {app.owner_name}. We do not tell {app.owner_name} who sent it.
    </p>
    <div class="row">
      <a class="button" href={app.report!.link}>
        Write the email
      </a>
      <button type="button" class="plain" onClick={onClose}>
        Close
      </button>
    </div>
    <p>If no email opens, write to the address below, and put this in your email: {app.url}</p>
    <CopyBox value={app.report!.to} label="Email address" />
  </Dialog>
);

/**
 * The apps of other people the person is in, under their own heading, with Leave and, where this Handroll takes reports,
 * a way to report one. Nothing is drawn while they load, when they cannot be had or when there are none: Apps does not
 * wait for them.
 */
function Shared({ apps, reload }: { apps: JoinedApp[]; reload: () => void }) {
  const [leaving, setLeaving] = useState<JoinedApp | null>(null);
  const [reporting, setReporting] = useState<JoinedApp | null>(null);
  const act = useAction();
  if (!apps.length) return null;
  const leave = (a: JoinedApp) =>
    void act
      .run(async () => {
        await call(`/s/joined/${a.id}`, 'DELETE');
        reload();
      })
      // The button goes with the app.
      .then((ok) => ok && document.querySelector('h1')?.focus({ preventScroll: true }));
  return (
    <section aria-labelledby="shared-with-you">
      <h2 id="shared-with-you">Shared with you</h2>
      <Problem>{act.error}</Problem>
      <ul class="cards">
        {apps.map((a) => (
          <li key={a.id}>
            <div>
              <a href={a.url} onClick={appTab} class="shared-open">
                <AppIcon src={a.icon_url} accent={a.accent} size={44} />
                <span>
                  <span class="hidden">Open </span>
                  {a.name}
                  <small class="muted">From {a.owner_name}</small>
                </span>
              </a>
              {a.report && (
                <button type="button" class="link shared-report" aria-label={`Report this app: ${a.name}`} onClick={() => setReporting(a)}>
                  Report this app
                </button>
              )}
            </div>
            <a class="button plain" href={installLink(`${a.url}/install`)} aria-label={installWords(a.name)}>
              {installWords()}
            </a>
            {a.widget && <AddWidget app={a} />}
            <button type="button" class="plain" disabled={act.busy} aria-label={`Leave ${a.name}`} onClick={() => setLeaving(a)}>
              Leave
            </button>
          </li>
        ))}
      </ul>
      {leaving && (
        <Confirm title={`Leave ${leaving.name}?`} yes="Leave" onYes={() => leave(leaving)} onNo={() => setLeaving(null)}>
          You can no longer open it. What you added stays with {leaving.owner_name}.
        </Confirm>
      )}
      {reporting && <ReportApp app={reporting} onClose={() => setReporting(null)} />}
    </section>
  );
}

/**
 * An app's tile, which says what the app does once a mouse has rested on it, keyboard focus has stayed on it or a finger
 * has held it. A press or a key puts the words away; a finger that lifts does not, so they can be read.
 */
function Tile({ app, children }: { app: AppListItem; children: ComponentChildren }) {
  const [told, setTold] = useState(false);
  const timer = useRef<any>(null);
  const stop = () => clearTimeout(timer.current);
  // Sooner than Android opens its menu for a held link, at 400 ms.
  const tell = () => {
    stop();
    if (app.about) timer.current = setTimeout(setTold, 350, true);
  };
  const hush = () => {
    stop();
    setTold(false);
  };
  useEffect(() => listen({ pointerdown: hush, keydown: hush }), []);
  // Any press puts the words away first, so words that show as a finger lifts, or as Android opens its menu, are from this
  // hold: no click follows, and no menu opens. A click is never stopped itself, as a screen reader's comes with no press.
  const held = (e: Event) => told && e.preventDefault();
  return (
    <li
      class="app-tile"
      onPointerEnter={tell}
      // After the press that has just stopped the timer.
      onTouchStart={tell}
      onPointerLeave={(e) => (e.pointerType === 'touch' ? stop : hush)()}
      onFocusIn={(e) => (e.target as Element).matches(':focus-visible') && tell()}
      onFocusOut={hush}
      onContextMenu={held}
      onTouchEnd={held}
    >
      {children}
      {app.about && (
        <p
          id={app.id}
          class="tile-about"
          role="tooltip"
          hidden={!told}
          // A tap on the words puts them away as the finger lifts: gone at the press, the tap would open the tile under them.
          onPointerDown={(e) => e.stopPropagation()}
          onTouchEnd={(e) => {
            e.preventDefault();
            hush();
          }}
        >
          {app.about}
        </p>
      )}
    </li>
  );
}

export function Apps({ me, pending, ask }: { me: Me; pending: ApprovalView[] | null | undefined; ask: string }) {
  const { data: apps, error, refresh } = useLoad(get.apps);
  useBeside(refresh);
  const joinedApps = useLoad(() => call<{ apps: JoinedApp[] }>('/s/joined'));
  const sharedApps = joinedApps.data?.apps ?? [];
  const { agents, check, joined } = useAgents(true);
  // Home asks one thing at a time. First, once per device, whether to turn on notifications (`notify`), unless an approval
  // waits, or may, or there is no app yet and no agent to make one; then a tip or the week-one question (`lead`). The iPhone
  // app asks even so: its person connects an agent in the browser, and may not open the app again before the agent asks for
  // something. After an answer to the first, nothing takes its place until Home is opened again (`quiet`).
  const [turn, setTurn] = useState<'wait' | 'notify' | 'lead' | 'quiet'>(wasAsked() ? 'lead' : 'wait');
  useEffect(() => {
    if (turn === 'wait' && apps && agents !== undefined && pending !== undefined)
      setTurn((apps.length || agents?.length || inApp()) && pending?.length === 0 ? 'notify' : 'lead');
  }, [apps, agents, pending]);
  // The tip due now, asked for in its turn (asking records it as told) and drawn where the week-one question stands.
  // undefined while the answer is awaited, and then the question is not drawn; null when there is none or it could not be
  // had, and Home is as it is without tips. A tip put away leaves undefined, so nothing takes its place either. Its code
  // is loaded only for someone in their first four weeks. With no tip and no question, once an agent is connected and
  // nothing waits, an Android phone is offered Handroll's own app.
  const [tip, setTip] = useState<{ Card: typeof TipCard; Play: typeof PlayCard; view: TipView | null } | null | undefined>(me.tips?.on ? undefined : null);
  useEffect(() => {
    if (turn === 'lead' && tip === undefined)
      void (async () => {
        const tips = await newcomerCode();
        const { tip: view } = await send(api.tip.$post());
        return { Card: tips.TipCard, Play: tips.PlayCard, view };
      })()
        .catch(() => null)
        .then(setTip);
  }, [turn]);
  const [question] = useState(me.week_one); // as Home opened: nothing takes the place of one just answered
  // The iOS app keeps both lists as one, so it is told once both are in; outside it this does nothing.
  useEffect(() => {
    if (apps && joinedApps.data) appsChanged([...apps, ...sharedApps]);
  }, [apps, joinedApps.data]);
  // The first app can come while the person is still writing in the first run's box: the words, and the caret if it was
  // there, move to the box that takes its place.
  const moved = useRef<{ words: string; caret: number | null }>(null);
  const first = apps?.length ? document.querySelector<HTMLTextAreaElement>('#first-ask') : null;
  if (first) moved.current = { words: first.value, caret: first === document.activeElement ? first.selectionStart : null };
  useLayoutEffect(() => {
    const caret = moved.current?.caret;
    const box = document.querySelector<HTMLTextAreaElement>('#new-app');
    if (caret == null || !box) return;
    moved.current!.caret = null;
    box.focus();
    box.setSelectionRange(caret, caret);
  }, [apps]);
  if (error) return <Failed error={error} />;
  if (!apps || agents === undefined) return <Loading at="home" />;
  const name = (id: string | null) => apps.find((a) => a.id === id)?.name;
  const hasAgent = !!agents?.length;
  const tipGone = () => {
    setTip(undefined);
    // The button that had focus goes with the card.
    document.querySelector('h1')?.focus({ preventScroll: true });
  };
  const calm = pending?.length === 0 && apps.every((a) => !a.attention.length);
  const lead =
    turn === 'lead' &&
    tip !== undefined &&
    (tip?.view ? (
      <tip.Card tip={tip.view} done={tipGone} />
    ) : tip && !question && hasAgent && calm ? (
      <tip.Play href={me.phone_apps?.android} done={tipGone} />
    ) : (
      <WeekOne me={me} />
    ));
  const shared = <Shared apps={sharedApps} reload={joinedApps.reload} />;
  return (
    <>
      {turn === 'notify' && <NotifyAsk me={me} waits={!!pending?.length} skip={() => setTurn('lead')} done={() => setTurn('quiet')} />}
      {apps.length === 0 ? (
        <FirstRun
          agents={agents}
          ask={ask}
          check={check}
          joined={joined}
          waiting={
            <>
              <RecoveryNotice />
              <TermsNotice me={me} />
              <Waiting pending={pending ?? []} agents={agents} name={name} />
              {lead}
              {shared}
            </>
          }
        />
      ) : (
        <>
          <Heading title={sharedApps.length ? 'Apps' : 'Your apps'} />
          <RecoveryNotice />
          <TermsNotice me={me} />
          <Waiting pending={pending ?? []} agents={agents} name={name} />
          {lead}
          <div class="main-col">
            {shared}
            {!!sharedApps.length && <h2>Your apps</h2>}
            <ul class="grid">
              {apps.map((a) => (
                <Tile key={a.id} app={a}>
                  {a.live_version !== null ? (
                    <>
                      <a href={a.url} onClick={appTab} class="tile-open" aria-describedby={a.id}>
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
                    <Link to={`/apps/${a.slug}`} class="tile-open" aria-describedby={a.id}>
                      <AppIcon src={a.icon_url} accent={a.accent} size={56} />
                      <span>{a.name}</span>
                      <small>Not live yet</small>
                    </Link>
                  )}
                </Tile>
              ))}
              {hasAgent && !inApp() && (
                <li class="app-tile add-tile">
                  <a
                    href="#new-app"
                    class="tile-open"
                    onClick={(e) => {
                      e.preventDefault();
                      scrollFocus('new-app');
                    }}
                  >
                    <span>Ask for one</span>
                  </a>
                </li>
              )}
            </ul>
          </div>
          <Joined agent={joined} />
          {!agents ? (
            <AgentsUnknown check={check} />
          ) : hasAgent && inApp() ? (
            <AskThere>For a new app,</AskThere>
          ) : hasAgent ? (
            <Ask id="new-app" label="Your idea for a new app" phrases={NEW_APP} agents={agents} initial={moved.current?.words ?? ask} />
          ) : (
            <ConnectCard title={MAKE} />
          )}
        </>
      )}
    </>
  );
}

/** The connected agents as the app's page loads them: no `data` while they load, and an `error` when they could not be. */
export type Agents = { data?: Agent[]; error?: unknown };

/**
 * A routine at the top of the page that nobody does: one no agent holds, or one whose agent has stopped coming for it.
 * Ask a connected agent to do it, or remove it. For a routine that may have stopped, the agent that holds it is asked
 * first, to set it up again, which lets nothing go; asking another lets the routine go from the one that holds it.
 */
function Routine({
  app,
  reason,
  agents,
  busy,
  onStop,
  onRelease,
}: {
  app: AppDetail;
  reason: Extract<AttentionReason, { reason: 'routine_unheld' | 'routine_behind' }>;
  agents: Agents;
  busy: boolean;
  onStop: (routine: string) => void;
  onRelease: () => void;
}) {
  const [pick, setPick] = useState<{ id: string; behind: boolean } | null>(null);
  const released = useRef(false);
  const [letGo, setLetGo] = useState('');
  const { note, problem, hand, clear } = useHandOff(app);
  const { lead, rest } = attentionWords(reason, app);
  const { routine } = reason;
  const behind = reason.reason === 'routine_behind';
  const holder = behind ? app.routines.find((r) => r.name === routine)?.agent : null;
  // The agent that holds it leads. With the agents unknown it is asked alone: a copy to paste anywhere would let the
  // routine go without saying to whom. With the agents known and it not among them, it cannot be asked.
  const connected = agents.data ? agents.data.find((a) => a.id === holder?.id) : holder;
  const held = connected ? targetOf(connected) : null;
  const others = choices(agents.data).filter((t) => t.id !== held?.id);
  const list = held ? [held, ...(agents.data ? others : [])] : others;
  // A choice made here is for this routine, and the ask boxes do not learn it. One made while nobody held it does not
  // stand once an agent has it and falls behind.
  const chosen = pick && (pick.behind || !behind) ? pick.id : held ? held.id : remembered();
  const target = list.find((t) => t.id === chosen) ?? list[0];
  const moves = behind && target?.id !== held?.id;
  if (!behind) released.current = false;
  return (
    <>
      <p>
        <strong>{lead}</strong> {rest}
      </p>
      <p>{app.routines.find((r) => r.name === routine)?.does}</p>
      {!target && (
        <p>
          To give it to an agent, connect one in <Link to="/settings#connect">Settings</Link>.
        </p>
      )}
      {moves && target && (
        <p>
          {target.label} takes it over from {reason.agent}.
        </p>
      )}
      <div class="row">
        {target && (
          <AskWho
            // Two of one name are told apart: the one that has it says so.
            list={list.map((t) => (t === held && others.some((o) => o.label === t.label) ? { ...t, label: `${t.label} (has it now)` } : t))}
            target={target}
            heading="Who should do it?"
            about={behind && !moves ? `to set up ${routine} again` : `to take over ${routine}`}
            disabled={!agents.data && !agents.error}
            onAsk={() => {
              setLetGo('');
              // The hand-off opens a window, which a browser refuses after a wait: so the release is sent, not awaited, and the
              // words are handed over in this same tap. The release takes less time than an agent does to start.
              // It is sent once: a second, before the page has caught up, could take it back from the agent just asked.
              if (moves && !released.current) {
                released.current = true;
                releaseRoutine(app.id, routine).then(onRelease, (e: Error) => {
                  released.current = false;
                  setLetGo(`${e.message} ${routine} is still with ${reason.agent}.`);
                });
              }
              hand(target, routineAsk(behind && !moves ? 'again' : 'take', app, routine));
            }}
            onChoose={(t) => {
              setPick({ id: t.id, behind });
              // What the last tap did is not about the agent chosen now.
              setLetGo('');
              clear();
            }}
          />
        )}
        <button type="button" class="plain" aria-label={`Remove ${routine}`} disabled={busy} onClick={() => onStop(routine)}>
          Remove
        </button>
      </div>
      {letGo && <p role="alert">{letGo}</p>}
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
  onRelease,
}: {
  app: AppDetail;
  agents: Agents;
  busy: boolean;
  onAsk: (text: string) => void;
  onResume: () => void;
  onStop: (routine: string) => void;
  onRelease: () => void;
}) {
  const noAgent = agents.data?.length === 0;
  const script = app.script;
  const error = firstLine(script?.last_runs.find((r) => !r.ok && !r.dry_run)?.error);
  const one = (r: AttentionReason) => {
    if (r.reason === 'routine_unheld' || r.reason === 'routine_behind')
      return <Routine app={app} reason={r} agents={agents} busy={busy} onStop={onStop} onRelease={onRelease} />;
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
        {ask && !noAgent && inApp() && <p>Ask your agent, in its own app, to get it {ask.done}.</p>}
        {ask && noAgent && (
          <p>
            Connect an agent in <Link to="/settings#connect">Settings</Link> to get it {ask.done}.
          </p>
        )}
        {((ask && !noAgent && !inApp()) || stopped) && (
          <div class="row">
            {ask && !noAgent && !inApp() && (
              <button type="button" onClick={() => onAsk(ask.text)}>
                {ask.label}
              </button>
            )}
            {/* Without a fix to ask for, Resume is the one thing to do here. */}
            {stopped && (
              <button type="button" class={noAgent || inApp() ? undefined : 'plain'} disabled={busy} onClick={onResume}>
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
                <li key={'routine' in r ? `routine ${r.routine}` : `${r.reason} ${'secret' in r ? `${r.secret} ${r.host}` : ''}`}>{one(r)}</li>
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
  go(`/apps/${app.slug}`, false, true, true); // in the page: a load would drop the words
}

const takeAsked = () => {
  const seed = asked;
  asked = null;
  return seed;
};

/** `onChange` is called after a change here that can settle something the app needed its owner for. */
export function AppPage({ slug, onChange }: { slug: string; onChange: () => void }) {
  const { data: app, error, reload, refresh } = useLoad(() => get.app(slug), [slug]);
  useBeside(refresh);
  const agents = useLoad(get.agents);
  const [removing, setRemoving] = useState(false);
  // The routine the owner is being asked about before it is dropped.
  const [stopping, setStopping] = useState<string | null>(null);
  // What a fix button put in the ask box, and for which app: from Inside, read once as the page opens; from the block
  // at the top, set here. The page of another app never starts with it (the router makes a new page for each app), and
  // it is gone once the page moves on, so coming back starts empty too.
  const [seed, setSeed] = useState(takeAsked);
  // A tip's card or notification opens the page as `?tip=<tip>`, which app.tsx counts and takes off the address.
  const [tip] = useState(() => new URLSearchParams(location.search).get('tip'));
  const act = useAction();
  const rows = useRef<HTMLUListElement>(null);

  // Arriving with words from Inside, or for a tip that asks for a change or a routine, the box is where the owner goes
  // next, with the routine's sentence in it.
  useEffect(() => {
    if (!app) return;
    if (tip === 'routine') setSeed({ app: app.id, text: `Once a week, look in on ${app.name} and tell me what stands out.` });
    if (tip === 'change' || tip === 'routine' || seed?.app === app.id) scrollFocus('change');
  }, [app?.id]);

  if (error) return <NotFound error={error} />;
  if (!app) return <Loading at="app" />;
  const live = app.live_version !== null;
  // Only a list known to be empty hides the ask box: while the agents load, or if they cannot, it can still copy the prompt.
  const noAgent = agents.data?.length === 0;
  const changed = () => {
    reload();
    onChange();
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
      await send(api.apps[':id'].$delete({ param: { id: app.id }, json: await touch('nothing was removed') }));
      onChange();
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
      <div class={inApp() ? 'apphead links-under' : 'apphead'}>
        <AppIcon src={app.icon_url} accent={app.accent} size={64} />
        <Heading title={app.name} />
        {live ? (
          <div class="apphead-links">
            <a class="button action" href={app.url} onClick={appTab}>
              Open
            </a>
            <a class="button plain" href={installLink(`${app.url}/install`)}>
              {installWords()}
            </a>
            {app.grants.widget && <AddWidget app={app} />}
          </div>
        ) : (
          <p class="muted apphead-links">Not live yet</p>
        )}
      </div>
      {app.about && <p>{app.about}</p>}
      {app.last_agent && (
        <p class="muted">
          Last worked on by {app.last_agent.name}, {dated(app.last_agent.at)}
        </p>
      )}
      {app.brief && (
        <details>
          <summary>What it’s for</summary>
          <BriefView brief={app.brief} H="h2" />
          <p class="muted">Your agent wrote this and reads it before every change. To correct it, tell your agent.</p>
        </details>
      )}
      {live && (
        <p class="muted">
          <code>{new URL(app.url).host}</code>
        </p>
      )}
      <Problem>{act.error}</Problem>
      {!!app.attention.length && (
        <Needs app={app} agents={agents} busy={act.busy} onAsk={askFix} onResume={resumeScript} onStop={setStopping} onRelease={changed} />
      )}

      {noAgent ? (
        <p class="muted">
          Connect an agent in <Link to="/settings#connect">Settings</Link> to ask for changes.
        </p>
      ) : inApp() ? (
        <AskThere id="change">To change {app.name},</AskThere>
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

      {live && <ReviewMode app={app} refresh={refresh} />}
      <Sent app={app} />
      <div class="side-col">
        <nav aria-label={app.name}>
          <ul class="rows" ref={rows}>
            <Row to={`/apps/${app.slug}/inside`} label={`Inside ${app.name}`} hint={insideHint(app)} />
            <Row to={`/apps/${app.slug}/history`} label="History" hint={live && `Version ${app.live_version} is live`} />
            {live && <Row to={`/apps/${app.slug}/people`} label="Use it together" />}
            <Row to={`/apps/${app.slug}/copies`} label="Copies" hint={app.git && !inApp() ? 'Make a copy, or give one to someone' : 'Give a copy to someone'} />
            {live && !inApp() && (
              <li>
                <a href={`/phone-app?app=${app.id}`}>
                  <span>Android app{app.phone_app && <span class="muted">{`Version ${app.phone_app.version}, ${dated(app.phone_app.made)}`}</span>}</span>
                </a>
              </li>
            )}
            <Row to={`/apps/${app.slug}/devices`} label="Signed-in devices" />
            <Row to={`/apps/${app.slug}/report`} label="Tell the people who run Handroll" />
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
      </div>
      {stopping !== null && (
        <Confirm title={`Remove ${stopping}?`} yes="Remove" onYes={() => void stopExpecting(stopping)} onNo={() => setStopping(null)}>
          It is taken off the list for {app.name}, and Handroll no longer expects any agent to do it.
        </Confirm>
      )}
      {removing && (
        <Confirm title={`Remove ${app.name}?`} yes="Remove" onYes={() => void remove()} onNo={() => setRemoving(false)}>
          It will disappear from your apps and stop opening on your phone. What you saved in it is deleted forever after {LIMITS.removed_app_days} days.
          Handroll asks for your passkey first.
        </Confirm>
      )}
    </>
  );
}

type TrashRecord = Awaited<ReturnType<typeof get.trash>>['records'][number];

export function Trash({ slug }: { slug: string }) {
  const { data, error } = useLoad(() => get.app(slug), [slug]);
  return error ? <NotFound error={error} /> : data ? <Deleted app={data} /> : <Loading />;
}

function Deleted({ app: { id, slug, name } }: { app: AppDetail }) {
  const trash = usePages((cursor) => get.trash(id, cursor).then(({ records, cursor }) => ({ items: records, cursor })));
  const { items, busy } = trash;
  const [forever, setForever] = useState<TrashRecord | null>(null);

  if (trash.error) return <Failed error={trash.error} />;
  if (!items) return <Loading />;
  const restore = (r: TrashRecord) => trash.take(r, () => send(api.apps[':id'].undo.$post({ param: { id }, json: { event_id: r.delete_event! } })));
  const purge = (r: TrashRecord) =>
    trash.take(r, async () => send(api.apps[':id'].records[':rid'].$delete({ param: { id, rid: r.id }, json: await touch('nothing was deleted') })));
  return (
    <>
      <Back to={`/apps/${slug}/inside`} name={`Inside ${name}`} />
      <Heading title={`Deleted items in ${name}`}>Deleted items</Heading>
      {trash.problem}
      {trash.none ? (
        <p>Nothing has been deleted from {name}.</p>
      ) : (
        <ul class="cards">
          {items.map((r) => (
            <li key={r.id}>
              <div>
                <strong>{recordTitle(r.data)}</strong>
                <div class="muted">
                  {cap(singular(r.kind))} · deleted {when(r.deleted ?? r.updated)}
                </div>
              </div>
              <div class="row">
                {r.delete_event !== null && (
                  <button class="plain" disabled={busy} onClick={() => restore(r)}>
                    Restore
                  </button>
                )}
                <button class="danger" disabled={busy} onClick={() => setForever(r)}>
                  Delete forever
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {trash.more}
      {forever && (
        <Confirm title="Delete forever?" yes="Delete forever" onYes={() => void purge(forever)} onNo={() => setForever(null)}>
          This cannot be undone. Handroll asks for your passkey first.
        </Confirm>
      )}
    </>
  );
}

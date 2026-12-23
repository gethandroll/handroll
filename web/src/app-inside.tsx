import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { DEVICES, LIMITS, type AppDetail, type RoutineView, type ScriptRunView } from '../../src/contract';
import { grantSentences } from '../../src/headline';
import { routineAsk } from '../../src/mcp/instructions';
import { api, get, send } from './api';
import { seedAsk, type Agents } from './apps';
import { targetOf, useHandOff } from './ask';
import { devicesSaid } from './device-line';
import { inApp } from './native';
import { Back, Failed, Heading, Link, Loading, Problem, Text, Unavailable, useAction, useLoad } from './ui';
import { cap, connectionNames, fields, firstLine, plural, requestLine, requestOutcome, scriptOf, tally, when, youCan } from './words';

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
 * after failing is told at the top of the app's page, with the fix and Resume, so it is not repeated here.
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
  // Told at the top of the app's page only while its code is live. With no live code, a pause after failures is told here.
  const stopped = app.attention.some((r) => r.reason === 'script_stopped');
  const toggle = stopped ? null : script.paused !== null ? 'resume' : Object.keys(script.grants).length ? 'pause' : null;
  // When the last run failed: whether paused by the owner or not, the fix is offered here.
  const fix = !stopped && onAskFix && real[0] && !real[0].ok ? real[0] : null;
  // Once a pause ends, from here, the sentence says so: the Resume that was tapped is gone.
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
      <h2 id="script">What it does on its own</h2>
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
        {/* A missing key or a lapsed connection still holds it back, and the app's page says so. */}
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

/** One routine, who has it, its instructions, and a way to ask that agent to do it now. */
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
        {/* What the agent that holds it follows, so the owner can read what it was told. */}
        <details>
          <summary>Instructions</summary>
          <Text label={holder ? `What ${holder.name} follows` : 'What the agent that takes it on follows'} text={routine.instructions} />
        </details>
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
      <h2 id="routines">{only ? `What ${only} does for it` : 'What your agents do for it'}</h2>
      <ul class="cards">
        {app.routines.map((r) => (
          <Routine key={r.name} app={app} routine={r} agents={agents} />
        ))}
      </ul>
    </section>
  );
}

/** What the app can ask for, and that a change of it reaches an installed app only with its next update. */
function Devices({ app }: { app: AppDetail }) {
  const held = DEVICES.filter((d) => app.grants[d]);
  return held.length > 0 ? <p>It can ask for {devicesSaid(held)}. A change to this reaches an installed app with its next update.</p> : null;
}

/** What the app keeps, and what its owner may do with it. */
function Keeps({ app }: { app: AppDetail }) {
  return (
    <section aria-labelledby="keeps">
      <h2 id="keeps">What it keeps</h2>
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
      <Devices app={app} />
      <p>
        <Link to={`/apps/${app.slug}/trash`}>Deleted items</Link>
      </p>
    </section>
  );
}

/**
 * What an app keeps, what its script does on its own and what agents do for it, behind one row on the app's page.
 * `onChange` is called after a change here that can settle something the app needed its owner for.
 */
export function Inside({ slug, onChange }: { slug: string; onChange?: () => void }) {
  const { data: app, error, reload } = useLoad(() => get.app(slug), [slug]);
  const agents = useLoad(get.agents);
  if (error) return <Unavailable error={error} />;
  if (!app) return <Loading />;
  const changed = () => {
    reload();
    onChange?.();
  };
  // Only a list known to be empty hides the fix: while the agents load, or if they cannot, the ask box can still copy the prompt.
  const noAgent = agents.data?.length === 0;
  return (
    <>
      <Back to={`/apps/${slug}`} name={app.name} />
      <Heading title={`Inside ${app.name}`} />
      <Keeps app={app} />
      {app.script && <Script key={app.id} app={app} onChange={changed} onAskFix={noAgent || inApp() ? undefined : (text) => seedAsk(app, text)} />}
      {app.routines.length > 0 && <Routines key={app.id} app={app} agents={agents} />}
    </>
  );
}

import { useState } from 'preact/hooks';
import {
  DEVICES,
  type AppBrief,
  type AppDetail,
  type AppGrants,
  type ApprovalView,
  type KindDef,
  type RecordGrants,
  type RoutineChanges,
  type RoutineDef,
  type ScriptGrants,
  type VersionDiff,
} from '../../src/contract';
import { approvalHeadline, called, contacts, grantChanges, grantSentences, grantsKept, isWithdrawn, scriptGrantsOf } from '../../src/headline';
import { ApiError, api, send, get, type Me } from './api';
import { devicesSaid } from './device-line';
import { touch } from './signin';
import { AppIcon, Back, BriefView, CopyBox, Heading, Link, Loading, NotFound, Problem, go, useAction, useLoad } from './ui';
import { Unshown } from './unshown';
import { WidgetWords } from './widget-words';
import {
  cap,
  changeSummary,
  fields,
  fileChange,
  list,
  connectionNames,
  lapsedConnections,
  missingKeys,
  patchLines,
  youCan,
  plural,
  scriptChange,
  shortRef,
} from './words';

const keeps = (kinds: KindDef[]) => (
  <>
    <h2>It will keep</h2>
    <ul class="plainlist">
      {kinds.map((k) => (
        <li key={k.name}>
          <strong>{cap(plural(k.name))}</strong>: {fields(k).join(', ')}
        </li>
      ))}
    </ul>
  </>
);

/** When a routine is done, in the Worker's words for its cadence; one with none is done when the owner asks. */
const cadenceOf = (a: ApprovalView, r: RoutineDef) => cap((r.cadence && a.routine_words?.[r.name]) || 'when you ask');

/** Work an agent keeps doing for the app, each with what it does, when, and what it needs from outside the app. */
function Routines({ a, title, note, routines }: { a: ApprovalView; title: string; note?: string; routines: RoutineDef[] }) {
  return (
    <>
      <h2>{title}</h2>
      {note && <p>{note}</p>}
      <ul class="plainlist" aria-label={title} style={{ overflowWrap: 'anywhere' }}>
        {routines.map((r) => (
          <li key={r.name}>
            <strong>{r.name}</strong>
            <div>{r.does}</div>
            <div class="muted">{cadenceOf(a, r)}</div>
            {r.needs.length > 0 && <div class="muted">Needs {list(r.needs)}</div>}
          </li>
        ))}
      </ul>
    </>
  );
}

const BRIEF_PARTS = ['outcome', 'requirements', 'left_out', 'signals'] as const;
const said = (b: Partial<AppBrief> | null | undefined, part: (typeof BRIEF_PARTS)[number]) => [b?.[part] ?? ''].flat().join('\n');

/** The brief a request carries. While it waits, only the parts whose text differs from the app’s own; once decided, all of it. */
function BriefChange({ a, app, brief, name }: { a: ApprovalView; app: AppDetail | null; brief: AppBrief; name: string }) {
  const waiting = a.status === 'pending';
  const parts = waiting ? BRIEF_PARTS.filter((part) => said(brief, part) !== said(app?.brief, part)) : BRIEF_PARTS;
  const shown = Object.fromEntries(parts.map((part) => [part, brief[part]])) as Partial<AppBrief>;
  return parts.length ? (
    <>
      <h2>What {name} is for will change</h2>
      <BriefView brief={shown} />
      {waiting && parts.some((part) => !brief[part].length) && <p>A part left empty is taken out.</p>}
    </>
  ) : null;
}

const kindsSaid = (kinds: string[]) => (kinds.length ? list(kinds.map(plural)) : 'nothing');

/** One changed field of a routine, in its new words. */
const CHANGED: Record<RoutineChanges['changed'][number]['fields'][number], (a: ApprovalView, to: RoutineDef) => string> = {
  does: (_, to) => `What it does: ${to.does}`,
  cadence: (a, to) => `When: ${cadenceOf(a, to)}`,
  reads: (_, to) => `Reads: ${kindsSaid(to.reads)}`,
  writes: (_, to) => `Adds or changes: ${kindsSaid(to.writes)}`,
  needs: (_, to) => `Needs: ${to.needs.length ? list(to.needs) : 'nothing'}`,
  instructions: () => 'Its instructions are new: see Show details',
};

/** What a change of routines does to the app as it is now: what is new, what changes and what goes. */
function RoutineDiff({ a, changes, name }: { a: ApprovalView; changes: RoutineChanges; name: string }) {
  const { added, changed, removed } = changes;
  // The app may have been given these very routines since they were asked for.
  if (!added.length && !changed.length && !removed.length) return <p>Nothing would change: {name} already has these routines.</p>;
  return (
    <>
      {added.length > 0 && <Routines a={a} title="What is new" routines={added} />}
      {changed.length > 0 && (
        <>
          <h2>What changes</h2>
          <ul class="plainlist" aria-label="What changes" style={{ overflowWrap: 'anywhere' }}>
            {changed.map((c) => (
              <li key={c.name}>
                <strong>{c.name}</strong>
                {c.fields.map((f) => (
                  <div key={f}>{CHANGED[f](a, c.to)}</div>
                ))}
              </li>
            ))}
          </ul>
        </>
      )}
      {removed.length > 0 && (
        <>
          <h2>What goes</h2>
          <ul class="plainlist" aria-label="What goes" style={{ overflowWrap: 'anywhere' }}>
            {removed.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/** What a change adds to the app as it is now: new kinds, and new fields in old ones. */
function added(kinds: KindDef[], app: AppDetail) {
  return kinds.flatMap((k) => {
    const now = app.kinds.find((x) => x.name === k.name);
    if (!now) return [`New: ${plural(k.name)}`];
    const had = new Set(fields(now));
    const more = fields(k).filter((f) => !had.has(f));
    return more.length ? [`${cap(plural(k.name))}: new ${more.length === 1 ? 'field' : 'fields'} ${more.join(', ')}`] : [];
  });
}

function ScopeTable({ scope }: { scope: RecordGrants }) {
  const word = { read: 'read', write: 'read and write' };
  return (
    <table>
      <caption>What the phone may do, by kind of record</caption>
      <thead>
        <tr>
          <th scope="col">Kind</th>
          <th scope="col">Phone access</th>
        </tr>
      </thead>
      <tbody>
        {Object.entries(scope).map(([kind, level]) => (
          <tr key={kind}>
            <th scope="row">{kind}</th>
            <td>{word[level]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const MARK = { add: '+ ', del: '- ', same: '  ' };

/**
 * What making a version live would change: plain words first, then each file behind "Show what changed".
 * Every line is shown as text. Nothing an app's files hold (HTML, SVG) is ever put on this page as markup.
 */
function Changes({ diff, name, open, version, commit }: { diff: VersionDiff; name: string; open: boolean; version: number; commit?: string | null }) {
  const script = scriptChange(diff.files, name);
  return (
    <>
      <p>{changeSummary(diff)}</p>
      {script && (
        <p>
          <strong>{script}</strong>
        </p>
      )}
      {diff.files.length > 0 && (
        <details open={open}>
          <summary>Show what changed</summary>
          <ul class="changes">
            {diff.files.map((f) => (
              <li key={f.path}>
                <strong>{f.path}</strong>
                <div class="muted">{fileChange(f)}</div>
                {f.patch !== null && (
                  <pre class="patch">
                    {patchLines(f.patch).map((l, i) =>
                      l.type === 'at' ? (
                        <span key={i} class="at">
                          {l.text}
                        </span>
                      ) : (
                        <span key={i} class={l.type}>
                          {MARK[l.type]}
                          {l.text}
                          {'\n'}
                        </span>
                      ),
                    )}
                  </pre>
                )}
              </li>
            ))}
          </ul>
          <p class="muted">
            Lines marked + are new; lines marked - are taken out.
            {diff.files.some((f) => f.patch === null) ? ' A file with no lines here is not text, or is too large to show line by line.' : ''}
          </p>
          <p class="muted">
            Version {version}
            {commit ? `, commit ${shortRef(commit)}` : ''}.
          </p>
        </details>
      )}
    </>
  );
}

/** A heading over a plain list of sentences; nothing when there are none. */
const titled = (title: string, lines: string[]) =>
  lines[0] && (
    <>
      <h2>{title}</h2>
      <ul class="plainlist">
        {lines.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </>
  );

/**
 * What a script would be allowed to do. A request carries the whole set, not only what it adds. When it adds to
 * grants already given (`before`), what is new comes first and what was already allowed follows, each said once.
 */
function Script({
  a,
  grants,
  name,
  connections,
  before,
}: {
  a: ApprovalView;
  grants: ScriptGrants;
  name: string;
  connections: string[];
  before?: ScriptGrants | null;
}) {
  const more = before ? grantChanges(before, grants, name, connections, a.schedule_words) : [];
  const kept = more.length ? grantsKept(before!, grants, name, connections, a.schedule_words) : [];
  return (
    <>
      {more.length ? titled('What is new', more) : titled(`What ${name} will be allowed to do`, grantSentences(grants, name, connections, a.schedule_words))}
      {titled('Already allowed', kept)}
      {!!grants.hosts?.length && (
        <p>
          It can contact only the {grants.hosts.length === 1 ? 'address' : 'addresses'} listed here
          {grants.hosts.some((h) => h.secret) ? ', and it never sees your key: Handroll adds it on the way out' : ''}. Everything it sends is listed on the
          app’s Inside screen.
        </p>
      )}
      <p>It runs with nobody watching. You can pause it from the app’s Inside screen, and undo what a run changed from its History.</p>
    </>
  );
}

const SHARE_SHOWS = 'show up when you share a page, a photo or a file from your phone';

/** What a change of grants adds and takes away of the camera, microphone and location, worked out from the app as it is. */
function DeviceMoves({ after, app, name }: { after: Partial<AppGrants>; app: AppDetail | null; name: string }) {
  const gained = DEVICES.filter((d) => after[d] && !app?.grants[d]);
  const gone = DEVICES.filter((d) => !after[d] && app?.grants[d]);
  return (
    <>
      {gained.length > 0 && <p>It will be able to ask for {devicesSaid(gained)}.</p>}
      {gone.length > 0 && (
        <p>
          {name} gives up its {gone.join(' and ')} permission.
        </p>
      )}
    </>
  );
}

function Facts({
  a,
  app,
  connections,
  diff,
  technical,
}: {
  a: ApprovalView;
  app: AppDetail | null;
  connections: string[];
  diff?: VersionDiff | null;
  technical: boolean;
}) {
  const p = a.payload;
  const name = app?.name ?? 'the app';
  if (p.type === 'create_app') {
    // The address comes from the server, which knows the host apps live under; the super app's own host can differ.
    return (
      <>
        <div class="apphead" style={{ marginBottom: '0.75rem' }}>
          <AppIcon src={`/s/approvals/${a.id}/icon.svg`} accent={p.app.accent} />
          <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            <strong>{p.app.name}</strong>
            {p.app.about && <div>{p.app.about}</div>}
            {a.app_url && <div class="muted">{new URL(a.app_url).host}</div>}
          </div>
        </div>
        {p.from && (
          <p>
            It starts as a copy of {p.from.name}
            {'example' in p.from
              ? `, one of Handroll’s examples${p.app.kinds.length ? ', with nothing saved in it' : ''}.`
              : `, version ${p.from.version}.${p.app.kinds.length ? ` What you saved in ${p.from.name} is not copied.` : ''}`}
          </p>
        )}
        {p.app.brief && (
          <>
            <h2>What {p.app.name} is for</h2>
            <BriefView brief={p.app.brief} />
          </>
        )}
        {p.app.kinds.length > 0 && keeps(p.app.kinds)}
        <p>{youCan(p.app.kinds, p.app.grants.records, true)}</p>
        {p.app.grants.share_target && <p>It will {SHARE_SHOWS}.</p>}
        <DeviceMoves after={p.app.grants} app={null} name={p.app.name} />
        <WidgetWords after={p.app.grants.widget ?? null} app={null} name={p.app.name} />
        {!!p.app.shortcuts?.length && <p>Long-press its icon for: {p.app.shortcuts.map((s) => s.name).join(', ')}</p>}
        {a.status === 'pending' && (
          <p>
            {p.app.script_grants?.hosts?.length ? (
              <>
                Once {a.agent_name} has built it, you are asked again each time before new code that can contact the sites below goes live. Later versions wait
                for you too, unless you turned that off in Settings.
              </>
            ) : (
              <>
                {p.from ? 'If it starts,' : `Once ${a.agent_name} has built it and it starts,`} its first version goes live without asking you again. Changes
                after that wait for you, as they do now.
              </>
            )}
          </p>
        )}
        {!!p.app.routines?.length &&
          // A copy brings its source's routines with nobody to do them, whoever asked for the copy.
          (p.from ? (
            <Routines
              a={a}
              title="Work that needs an agent"
              note="No agent does this work yet. Once the app is made, you can give it to one on the app’s page."
              routines={p.app.routines}
            />
          ) : (
            <Routines a={a} title={`What ${a.agent_name} will keep doing`} routines={p.app.routines} />
          ))}
        {p.app.script_grants && <Script a={a} grants={p.app.script_grants} name={p.app.name} connections={connections} />}
      </>
    );
  }
  if (p.type === 'change_kinds') {
    const more = app && a.status === 'pending' ? added(p.kinds, app) : [];
    return (
      <>
        {titled('What is new', more)}
        {keeps(p.kinds)}
        {p.grants && <p>{youCan(p.kinds, p.grants.records, true)}</p>}
      </>
    );
  }
  if (p.type === 'change_grants') {
    return (
      <>
        <p>{youCan(app?.kinds, p.grants.records, true)}</p>
        {p.grants.share_target ? (
          <p>
            {name} will {SHARE_SHOWS}.
          </p>
        ) : (
          app?.grants.share_target && a.status === 'pending' && <p>{name} will no longer show up when you share a page, a photo or a file.</p>
        )}
        <DeviceMoves after={p.grants} app={a.status === 'pending' ? app : null} name={name} />
        <WidgetWords after={p.grants.widget ?? null} app={a.status === 'pending' ? app : null} name={name} />
      </>
    );
  }
  if (p.type === 'change_identity') {
    const accent = p.accent ?? app?.accent;
    return (
      <>
        {p.name !== undefined && (
          <p>
            It will be called <strong>{p.name}</strong>
            {app && app.name !== p.name ? `, not ${app.name}` : ''}.
          </p>
        )}
        {p.about !== undefined && (
          <p>
            {p.about ? (
              <>
                It will be described as: <q>{p.about}</q>
              </>
            ) : (
              'It will have no description.'
            )}
          </p>
        )}
        {p.accent !== undefined && (
          <p>
            Its colour will be <span class="icon" style={{ background: p.accent, width: '1em', height: '1em', verticalAlign: 'middle' }} /> {p.accent}.
          </p>
        )}
        {p.icon !== undefined && (
          <p>
            It will get this icon:{' '}
            <span class="icon" style={{ background: accent, width: '72px', height: '72px', verticalAlign: 'middle' }}>
              <img src={`/s/approvals/${a.id}/icon.svg`} alt="The new icon" width={43} height={43} />
            </span>
          </p>
        )}
        {p.shortcuts !== undefined && (
          <p>{p.shortcuts.length ? `Long-press its icon for: ${p.shortcuts.map((s) => s.name).join(', ')}` : 'It will have no shortcuts on its icon.'}</p>
        )}
        <p>Its address stays the same. An installed copy picks up the change when your phone next refreshes it.</p>
      </>
    );
  }
  if (p.type === 'change_script_grants') {
    const before = app?.script && a.status === 'pending' && Object.keys(app.script.grants).length ? app.script.grants : null;
    return <Script a={a} grants={p.grants} name={name} connections={connections} before={before} />;
  }
  if (p.type === 'change_routines') {
    // The comparison is made only while the request waits. Once decided, the page lists what was asked for.
    return a.routine_changes ? (
      <RoutineDiff a={a} changes={a.routine_changes} name={name} />
    ) : (
      <Routines a={a} title={`What ${a.agent_name} asked to keep doing`} routines={p.routines} />
    );
  }
  if (p.type === 'change_brief') return <BriefChange a={a} app={app} brief={p.brief} name={name} />;
  const goingBack = app?.live_version != null && p.version < app.live_version;
  return (
    <>
      {a.status === 'pending' && p.failed && (
        <>
          <p>
            <strong>This version did not start.</strong> Handroll checked it and found a problem. If you approve, it goes on your phone as it is. If you did not
            expect this, choose Don’t allow and ask your agent to fix it.
          </p>
          <details>
            <summary>Show what failed</summary>
            <p>Some of this may be the app’s own words (not checked by Handroll).</p>
            <ul class="plainlist" style={{ overflowWrap: 'anywhere' }}>
              {p.failed.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </details>
        </>
      )}
      <p>{goingBack ? `${name} will go back to version ${p.version}.` : `Version ${p.version} of ${name} will become the one you use.`}</p>
      {a.status === 'pending' && diff && <Changes diff={diff} name={name} open={technical} version={p.version} commit={p.commit} />}
      {a.script_sites && (
        <>
          <h2>What the new code can reach</h2>
          <ul class="plainlist">
            {a.script_sites.map(contacts(connections)).map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <p>Handroll always asks before new code like this goes live.</p>
        </>
      )}
      {a.agents_off && (
        <p>
          {a.agents_off_words} To let them back in, open <Link to={`/apps/${a.app_id}/people`}>Use it together</Link>.
        </p>
      )}
      {p.brief && <BriefChange a={a} app={app} brief={p.brief} name={name} />}
    </>
  );
}

function Technical({ a }: { a: ApprovalView }) {
  const p = a.payload;
  const routines = p.type === 'create_app' ? (p.app.routines ?? []) : p.type === 'change_routines' ? p.routines : [];
  const script = scriptGrantsOf(p);
  return (
    <>
      {p.type === 'create_app' && <ScopeTable scope={p.app.grants.records} />}
      {(p.type === 'change_grants' || p.type === 'change_kinds') && p.grants && <ScopeTable scope={p.grants.records} />}
      {(p.type === 'create_app' || p.type === 'change_kinds') &&
        (p.type === 'create_app' ? p.app.kinds : p.kinds).map((k) => (
          <section key={k.name}>
            <h3>Schema: {k.name}</h3>
            <pre tabIndex={0}>{JSON.stringify(k.schema, null, 2)}</pre>
          </section>
        ))}
      {p.type === 'publish' && (
        <p>
          Version {p.version}
          {p.commit ? `, commit ${shortRef(p.commit)}` : ''}.
        </p>
      )}
      {script && (
        <section>
          <h3>Script grants</h3>
          <pre tabIndex={0}>{JSON.stringify(script, null, 2)}</pre>
        </section>
      )}
      {routines.map((r) => (
        <section key={r.name}>
          <h3>Instructions: {r.name}</h3>
          {r.instructions ? (
            <pre tabIndex={0} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {r.instructions}
            </pre>
          ) : (
            <p class="muted">None.</p>
          )}
        </section>
      ))}
    </>
  );
}

/** `onPending` hears what still waits once this approval is decided, so the count on the home screen icon follows at once. */
export function Approval({ id, me, pending, onPending }: { id: string; me: Me; pending: ApprovalView[]; onPending: (list: ApprovalView[]) => void }) {
  // A version that waits for a change of what the app keeps opens that one, which offers the version next.
  const a = useLoad(() => get.approval(id).then((x) => (x.after && go(`/approvals/${x.after}`, true), x)));
  const loaded = a.data;
  const app = useLoad(() => (loaded?.app_id ? get.app(loaded.app_id) : Promise.resolve(null)), [loaded?.app_id]);
  // A key the request counts on may have been removed since it was asked: approving would only fail, so say so first.
  // The saved names also say which of them are connections, so each service is worded as what it is.
  const asked = loaded && scriptGrantsOf(loaded.payload)?.hosts;
  const hosts = loaded?.status === 'pending' ? asked : undefined;
  const needsKeys = !!hosts?.some((h) => h.secret !== undefined);
  const named = !!asked?.some((h) => h.secret !== undefined);
  // A publish names keys only to say which are connections: it takes no touch, as the key was allowed with one.
  const worded = named || !!loaded?.script_sites?.some((s) => s.secret !== undefined);
  const keys = useLoad(() => (worded ? get.keys() : Promise.resolve([])), [worded]);
  const missing = missingKeys(hosts, keys.data ?? []);
  const lapsed = lapsedConnections(hosts, keys.data ?? []);
  const [decided, setDecided] = useState<ApprovalView | null>(null);
  // What still waits once this one is decided, asked for afresh: another may have been decided elsewhere meanwhile.
  const [next, setNext] = useState<ApprovalView[]>([]);
  const act = useAction();
  if (a.error) return <NotFound error={a.error} />;
  const currentApp = loaded?.app_id ? (app.data?.id === loaded.app_id ? app.data : undefined) : null;
  if (!loaded || (loaded.app_id && currentApp === undefined && !app.error) || (worded && !keys.data && !keys.error)) return <Loading />;
  const view = decided ?? loaded;
  const current = currentApp ?? null;
  // A publish that waits comes with what it would change, read with the approval from its pinned files. Its diff is
  // null while the version's files differ from the pin: core would refuse it, so the page says so before the owner taps.
  const wanted = view.payload;
  const moved = view.status === 'pending' && loaded.diff === null;
  const decide = (approve: boolean) =>
    act.run(async () => {
      let done: ApprovalView;
      // Letting a script send a saved key takes the passkey again, as saving the key did.
      const proof = approve && named && (await touch('nothing was approved'));
      try {
        done = await send(api.approvals[':id'].decide.$post({ param: { id }, json: { approve, ...proof } }));
      } catch (e) {
        // A failed approval is recorded as not allowed, so the page reads it again. A request that got no answer
        // leaves the page and its buttons as they were, with the alert above them, so it can be tapped again.
        if (!(e instanceof ApiError && e.status === 0)) {
          a.reload();
          void get.pending().then(onPending, () => {});
        }
        throw e;
      }
      // The decision is made, so it is shown at once. The next request is offered only once the list of what still
      // waits arrives, or, if it cannot be fetched, from the list the page already had, less this one.
      setDecided(done);
      void get
        .pending()
        .catch(() => pending)
        .then((all) => {
          const list = all.filter((x) => x.id !== id);
          onPending(list);
          setNext(list);
        });
    });

  if (decided) {
    const ok = decided.status === 'approved';
    const result = decided.result as AppDetail | null;
    const isPublish = ok && wanted.type === 'publish' && result?.url;
    const see = ok && result?.slug && (
      <Link to={`/apps/${result.slug}`} class="button plain">
        See {result.name}
      </Link>
    );
    const review = next[0] && (
      <Link to={`/approvals/${next[0].id}`} class={isPublish ? 'button plain' : 'button action'}>
        Review next request ({next.length} waiting)
      </Link>
    );
    return (
      <>
        <Back to="/" name="Apps" />
        <Heading title={ok ? 'Approved' : 'Not allowed'} />
        {ok && !isPublish && result ? (
          // Many agents hear nothing of a yes once their reply has ended, and the app they were to build would wait for good.
          <>
            <p>
              <strong>If {view.agent_name} does not carry on by itself, tell it you approved.</strong>
            </p>
            <CopyBox value={`I approved your request for ${result.name}. Carry on.`} label="Message for your agent" />
          </>
        ) : (
          <p>
            {!ok && 'Nothing was changed. '}
            <strong>You can go back to your agent now.</strong>
          </p>
        )}
        {isPublish && current?.live_version && (
          <p>If {result!.name} looks the same when you open it, tap “New version ready” in it, or close it and open it again.</p>
        )}
        <div class="row">
          {isPublish ? (
            <a href={isPublish} class="button action">
              Open {result!.name}
            </a>
          ) : (
            review
          )}
          {see}
          {isPublish && review}
        </div>
      </>
    );
  }

  const hideDetails = (view.status === 'pending' && !!loaded.diff?.files.length) || view.payload.type === 'change_brief';

  return (
    <>
      <Back to="/" name="Apps" />
      {/* Under the heading, which takes focus as the screen opens, so a screen reader goes on to it. */}
      <Heading title={approvalHeadline(view.agent_name, view.payload, current?.name)} />
      {view.status === 'pending' && <p class="tag">Waiting for you</p>}
      <section class="facts" aria-label="What will happen">
        <Facts a={view} app={current} connections={connectionNames(keys.data)} diff={loaded.diff} technical={me.approval_view === 'technical'} />
      </section>
      {view.reason && (
        <figure class="quote">
          <figcaption>In {view.agent_name}’s own words (not checked by Handroll)</figcaption>
          <blockquote>{view.reason}</blockquote>
        </figure>
      )}
      {!hideDetails && (
        <details open={me.approval_view === 'technical'}>
          <summary>Show details</summary>
          <Technical a={view} />
        </details>
      )}
      {view.status === 'pending' ? (
        <>
          <Problem>{act.error}</Problem>
          {keys.data && missing.length > 0 && (
            <Problem>
              <span>
                This needs {list(missing.map((h) => `${called(h.secret!)} for ${h.host}`))}, which you have not saved.{' '}
                <Link
                  to={`/settings/services?addKey=${encodeURIComponent(missing[0].secret!)}&host=${encodeURIComponent(missing[0].host)}&returnTo=${encodeURIComponent(`/approvals/${id}`)}`}
                >
                  Add it in Settings
                </Link>
                , then come back to approve.
              </span>
            </Problem>
          )}
          {lapsed.length > 0 && (
            <Problem>
              <span>
                This needs {list(lapsed.map((h) => `the ${h.secret} connection to ${h.host}`))}, which the service has stopped accepting.{' '}
                <Link to={`/settings/services?reconnect=${encodeURIComponent(lapsed[0].secret!)}&returnTo=${encodeURIComponent(`/approvals/${id}`)}`}>
                  Reconnect it in Settings
                </Link>
                , then come back to approve.
              </span>
            </Problem>
          )}
          {needsKeys && keys.error && (
            <Problem>
              <span>The keys you saved for other services could not be checked, so this cannot be approved yet. {keys.error.message}</span>
              <button class="plain" onClick={keys.reload}>
                Try again
              </button>
            </Problem>
          )}
          {moved && (
            <Problem>
              The files of this version changed after {view.agent_name} asked, so what would go live is no longer what was asked for. It cannot be approved. Ask{' '}
              {view.agent_name} to ask again.
            </Problem>
          )}
          {loaded.diff && <Unshown approval={id} files={loaded.diff.files} />}
          <div class="row">
            <button
              class="action"
              disabled={act.busy || moved || (needsKeys && (!keys.data || missing.length > 0 || lapsed.length > 0))}
              onClick={() => decide(true)}
            >
              {'failed' in wanted ? 'Publish anyway' : 'Approve'}
            </button>
            <button class="plain" disabled={act.busy} onClick={() => decide(false)}>
              Don’t allow
            </button>
          </div>
        </>
      ) : (
        <>
          {/* An approval that could not be applied is recorded as not allowed; why stays on the page. */}
          <Problem>{act.error}</Problem>
          <p role="status">
            <strong>
              {isWithdrawn(view)
                ? `${view.agent_name} withdrew this request, so nothing changed.`
                : view.status === 'approved'
                  ? 'You approved this.'
                  : 'This was not allowed.'}
            </strong>
          </p>
        </>
      )}
    </>
  );
}

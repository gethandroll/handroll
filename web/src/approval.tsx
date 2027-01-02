import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  LIMITS,
  type AppBrief,
  type AppDetail,
  type ApprovalView,
  type Gates,
  type HostGrant,
  type RoutineChanges,
  type RoutineDef,
  type VersionDiff,
} from '../../src/contract';
import { approvalHeadline, called, contacts, grantChange, grantLines, isWithdrawn, scriptGrantsOf, type CanLine } from '../../src/headline';
import { ApiError, api, send, get, type Me } from './api';
import { Can } from './can';
import { appLines, compare, kindLines } from './lines';
import { touch } from './signin';
import { AppIcon, Back, BriefView, CopyBox, Heading, Link, Loading, NotFound, Problem, Text, go, listen, useAction, useLoad } from './ui';
import { Unshown } from './unshown';
import {
  cap,
  changeSummary,
  connectionNames,
  fields,
  fileChange,
  lapsedConnections,
  list,
  missingKeys,
  patchLines,
  plural,
  scriptChange,
  shortRef,
} from './words';

/** A heading over its lines; nothing when there are none. */
const titled = (title: string, lines: CanLine[]) =>
  lines[0] && (
    <>
      <h2>{title}</h2>
      <Can lines={lines} label={title} />
    </>
  );

const ABLE = 'It will be able to';
/** What a change to what an app may do gives it, takes away and leaves. */
const halves = ({ added, gone = [], kept }: { added: CanLine[]; gone?: CanLine[]; kept: CanLine[] }) => (
  <>
    {titled('What is new', added)}
    {titled('What goes', gone)}
    {titled('Already allowed', kept)}
  </>
);

/** When a routine is done, in the Worker's words for its cadence; one with none is done when the owner asks. */
const cadenceOf = (a: ApprovalView, r: RoutineDef) => cap((r.cadence && a.routine_words?.[r.name]) || 'when you ask');

/** Work an agent keeps doing for the app, each with what it does, when, and what it needs from outside the app. */
const routineLines = (a: ApprovalView, routines: RoutineDef[]) =>
  routines.map((r): CanLine => ({
    icon: 'clock',
    text: r.name,
    // When comes first and each has a line of its own, so what the agent wrote cannot pass for it.
    note: [cadenceOf(a, r), ...(r.needs.length ? [`Needs ${list(r.needs)}`] : []), r.does],
  }));

const instructions = (routines: RoutineDef[]) => routines.map((r) => <Text key={r.name} label={`Instructions: ${r.name}`} text={r.instructions} />);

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
      {waiting && parts.some((part) => !brief[part].length) && <p>A part left empty goes.</p>}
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
  instructions: () => 'Its instructions are new: see More about this',
};

/** What a change of routines does to the app as it is now: what is new, what changes and what goes. */
function RoutineDiff({ a, changes, name }: { a: ApprovalView; changes: RoutineChanges; name: string }) {
  const { added, changed, removed } = changes;
  // The app may have been given these very routines since they were asked for.
  if (!added.length && !changed.length && !removed.length) return <p>Nothing would change: {name} already has these routines.</p>;
  return (
    <>
      {titled('What is new', routineLines(a, added))}
      {titled(
        'What changes',
        changed.map((c) => ({ icon: 'clock', text: c.name, note: c.fields.map((f) => CHANGED[f](a, c.to)) })),
      )}
      {titled(
        'What goes',
        removed.map((text) => ({ icon: 'clock', text })),
      )}
    </>
  );
}

const MARK = { add: '+ ', del: '- ', same: '  ', at: '' };

/** Each file a version changes. Every line is shown as text: nothing an app's files hold (HTML, SVG) is ever put on this page as markup. */
const Files = ({ files }: Pick<VersionDiff, 'files'>) => (
  <>
    <h2>Files</h2>
    <ul class="changes">
      {files.map((f) => (
        <li key={f.path}>
          <strong>{f.path}</strong>
          <div class="muted">{fileChange(f)}</div>
          {f.patch !== null && (
            <pre class="patch">
              {patchLines(f.patch).map((l, i) => (
                <span key={i} class={l.type}>
                  {MARK[l.type]}
                  {l.text}
                  {l.type !== 'at' && '\n'}
                </span>
              ))}
            </pre>
          )}
        </li>
      ))}
    </ul>
    <p class="muted">Lines with + are new, with - go.</p>
  </>
);

const longPress = (shortcuts: { name: string }[]) => `Long-press its icon for: ${shortcuts.map((s) => s.name).join(', ')}`;

/**
 * When a new app and its later versions go live, by the owner's own rules; those are left out while they are not known.
 * New code that can contact a website always waits. A first version without a script does not, whatever was allowed.
 */
const live = (reaches: boolean, built: string, gates?: Gates) =>
  (reaches ? 'New code that can contact a website waits for you.' : built) +
  (!gates
    ? ''
    : gates.publish
      ? reaches
        ? ' So do its later versions.'
        : ' Later versions wait for you.'
      : ` ${reaches ? 'Other versions go live by themselves' : 'So do its later versions'}, as you chose in Settings.`);

/**
 * One request in the owner's words. `ask` stands above the app's name. `sight` is what they must see before they say yes:
 * all the app may do, and what a yes changes. `more` is the rest, behind "More about this". `after` is what a yes does.
 */
interface Words {
  ask: string;
  sight: ComponentChildren;
  more?: ComponentChildren;
  after: string;
  /** What the technical details show, as it is stored. */
  stored?: unknown;
}

function tell(a: ApprovalView, app: AppDetail | null, connections: string[], gates?: Gates, diff?: VersionDiff | null): Words {
  const p = a.payload;
  const name = app?.name ?? 'the app';
  // The app as it is, to compare with; null once decided, when the page lists what was asked for.
  const now = a.status === 'pending' ? app : null;
  const script = scriptGrantsOf(p);
  const byItself = script && (
    <>
      <h2>When it runs by itself</h2>
      <p>
        It runs with nobody watching. You can pause it from the app’s Inside screen, and undo what a run changed from its History.
        {script.notify && ` It can send at most ${LIMITS.notifications_per_day} notifications a day.`}
      </p>
      {!!script.hosts?.length && (
        <p>
          Everything it sends is listed on the app’s Inside screen.
          {script.hosts.some((h) => h.secret) && ' It never sees your key: Handroll adds it on the way out.'}
        </p>
      )}
    </>
  );
  switch (p.type) {
    case 'create_app': {
      const { kinds, grants, script_grants, routines = [], shortcuts, brief, about } = p.app;
      const { from } = p;
      return {
        ask: from ? `make a copy of${from.name === p.app.name ? '' : ` ${from.name} called`}` : 'make',
        sight: (
          <>
            {about && <p class="about">“{about}”</p>}
            {from && kinds.length > 0 && <p>{'example' in from ? 'It starts with nothing saved in it.' : `What you saved in ${from.name} is not copied.`}</p>}
            {titled(ABLE, [
              ...appLines(
                kinds.map((k) => k.name),
                grants,
              ),
              ...(script_grants ? grantLines(script_grants, connections, a.schedule_words) : []),
            ])}
            {!kinds.length && <p>It saves nothing in Handroll.</p>}
            {/* A copy brings its source's routines with nobody to do them, whoever asked for the copy. */}
            {titled(from ? 'Work that needs an agent' : `What ${a.agent_name} will keep doing`, routineLines(a, routines))}
            {from && routines.length > 0 && <p>No agent does this work yet. You can give it to one on the app’s page.</p>}
          </>
        ),
        more: (
          <>
            {brief && <BriefView brief={brief} H="h2" />}
            {kinds.length > 0 && (
              <>
                <h2>What it saves</h2>
                <ul class="plainlist">
                  {kinds.map((k) => (
                    <li key={k.name}>
                      {cap(plural(k.name))}: {fields(k).join(', ')}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {instructions(routines)}
            {byItself}
            {from && 'version' in from && <p>It starts from version {from.version}.</p>}
            {!!shortcuts?.length && <p>{longPress(shortcuts)}</p>}
            {a.app_url && (
              <>
                <h2>Address</h2>
                <p>{new URL(a.app_url).host}</p>
              </>
            )}
          </>
        ),
        after: live(!!script_grants?.hosts?.length, `Once ${a.agent_name} has ${from ? 'published' : 'built'} it and it starts, it goes live.`, gates),
        stored: { kinds, grants, script_grants },
      };
    }
    case 'change_kinds':
      return {
        ask: 'change',
        sight: titled('What it will save', kindLines(p.kinds, app && { ...app.grants.records, ...p.grants?.records }, now && now.kinds)),
        after: NOW,
        stored: p,
      };
    case 'change_grants': {
      const kinds = [...new Set([...(app?.kinds.map((k) => k.name) ?? []), ...Object.keys(p.grants.records ?? {})])];
      return {
        ask: 'change',
        sight: now ? halves(compare(kinds, now.grants, p.grants)) : titled(ABLE, appLines(kinds, p.grants)),
        after: NOW,
        stored: p,
      };
    }
    case 'change_script_grants': {
      const change = grantChange(now?.script?.grants ?? {}, p.grants, connections, a.schedule_words);
      return {
        ask: 'change',
        // With nothing new or nothing kept there is one list, of all of it.
        sight: change.added[0] && change.kept[0] ? halves(change) : titled(ABLE, grantLines(p.grants, connections, a.schedule_words)),
        more: byItself,
        after: `${NOW} You can pause it from the app’s Inside screen.`,
        stored: p,
      };
    }
    case 'change_identity': {
      const accent = p.accent ?? app?.accent;
      return {
        ask: 'change',
        sight: (
          <>
            <h2>What changes</h2>
            {p.name !== undefined && (
              <p>
                It will be called <strong>{p.name}</strong>
                {app && app.name !== p.name ? `, not ${app.name}` : ''}.
              </p>
            )}
            {p.about !== undefined && <p>{p.about ? `It will be described as: “${p.about}”` : 'It will have no description.'}</p>}
            {p.accent !== undefined && (
              <p>
                Its colour will be <span class="icon" style={{ background: p.accent }} /> {p.accent}.
              </p>
            )}
            {p.icon !== undefined && (
              <p>
                It will get this icon:{' '}
                <span class="icon" style={{ background: accent }}>
                  <img src={`/s/approvals/${a.id}/icon.svg`} alt="The new icon" />
                </span>
              </p>
            )}
            {p.shortcuts !== undefined && <p>{p.shortcuts.length ? longPress(p.shortcuts) : 'It will have no shortcuts on its icon.'}</p>}
          </>
        ),
        after: 'Its address stays the same. An installed copy picks up the change when your phone next refreshes it.',
        stored: p,
      };
    }
    case 'change_routines':
      return {
        ask: 'change',
        // The comparison is made only while the request waits. Once decided, the page lists what was asked for.
        sight: a.routine_changes ? (
          <RoutineDiff a={a} changes={a.routine_changes} name={name} />
        ) : (
          titled(`What ${a.agent_name} asked to keep doing`, routineLines(a, p.routines))
        ),
        more: instructions(p.routines),
        after: NOW,
      };
    case 'change_brief':
      return { ask: 'change', sight: <BriefChange a={a} app={app} brief={p.brief} name={name} />, after: NOW };
  }
  const { version, commit, failed, brief } = p;
  const waits = a.status === 'pending';
  // Once decided, the versions that came later say nothing of what this one was.
  const current = waits ? app?.live_version : undefined;
  const back = !!current && version < current;
  const changes = waits && diff;
  const code = changes ? scriptChange(changes.files) : undefined;
  const sites = a.script_sites ?? [];
  return {
    ask: back ? `go back to version ${version} of` : current === null ? 'give you the first version of' : 'update',
    sight: (
      <>
        {waits && failed && (
          <>
            <Problem>
              This version did not start. Handroll checked it and found a problem. If you did not expect this, choose Don’t allow and ask your agent to fix it.
            </Problem>
            <details>
              <summary>Show what failed</summary>
              <p>Some of this may be the app’s own words (not checked by Handroll).</p>
              {failed.map((f) => (
                <p key={f}>{f}</p>
              ))}
            </details>
          </>
        )}
        {a.agents_off && (
          <p>
            {a.agents_off_words} To let them back in, open <Link to={`/apps/${a.app_id}/people`}>Use it together</Link>.
          </p>
        )}
        {/* What Handroll found stands before the agent's own words, which can be long. */}
        {titled('What the new code can reach', sites.map(contacts(connections, sites.length)))}
        {changes && <Unshown approval={a.id} files={changes.files} />}
        {changes &&
          titled('What changes', [
            { icon: 'code', text: changeSummary(changes), note: code },
            { icon: 'same', text: 'What it is allowed to do stays the same' },
          ])}
        <Reason a={a} />
        {brief && <BriefChange a={a} app={app} brief={brief} name={name} />}
      </>
    ),
    more: (
      <>
        {changes && changes.files.length > 0 && <Files files={changes.files} />}
        <p class="muted">
          Version {version}
          {commit ? `, commit ${shortRef(commit)}` : ''}.
        </p>
      </>
    ),
    after: failed
      ? 'It goes on your phone as it is.'
      : current === null
        ? 'It goes live for the first time.'
        : back
          ? 'It replaces the newer version you use now.'
          : 'It replaces the version you use now. You can go back at any time.',
  };
}

const NOW = 'It applies at once.';

const Reason = ({ a }: { a: ApprovalView }) =>
  a.reason ? (
    <figure class="quote">
      <figcaption>In {a.agent_name}’s own words (not checked by Handroll)</figcaption>
      <blockquote>{a.reason}</blockquote>
    </figure>
  ) : null;

/**
 * What a yes does and the buttons, at the bottom of a phone's screen whatever the length of the request. While what must
 * be read runs on below it, it says so. That sign is for the eye: a screen reader meets the words before the buttons.
 */
function Foot({ children }: { children: ComponentChildren }) {
  const foot = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState(false);
  useEffect(() => {
    const facts = document.querySelector('.facts')!;
    // The foot is gone when the last scroll or change of size is heard after a decision.
    const look = () => foot.current && setBelow(facts.getBoundingClientRect().bottom > foot.current.getBoundingClientRect().top + 1);
    // It looks at once, and again as something in the request is opened or arrives.
    const grown = new ResizeObserver(look);
    grown.observe(facts);
    const stop = listen({ scroll: look, resize: look });
    return () => (stop(), grown.disconnect());
  });
  return (
    <div class="foot" ref={foot}>
      {below && (
        <button class="below" tabIndex={-1} aria-hidden="true" onClick={() => scrollBy(0, innerHeight / 3)}>
          More to read below
        </button>
      )}
      {children}
    </div>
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
  const gates = useLoad(get.gates);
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

  const waits = view.status === 'pending';
  const lost = waits && !!app.error;
  const broken = lost ? app : needsKeys && keys.error && keys;
  /** A key or connection the owner must see to first, with the way there and back. */
  const settle = (of: HostGrant[], word: (secret: string) => string, why: string, param: string, verb: string) =>
    of[0] && (
      <Problem>
        <span>
          This needs {list(of.map((h) => `${word(h.secret!)} for ${h.host}`))}, {why}.{' '}
          <Link to={`/settings/services?${new URLSearchParams({ [param]: of[0].secret!, host: of[0].host, returnTo: `/approvals/${id}` })}`}>
            {verb} it in Settings
          </Link>
          , then come back to approve.
        </span>
      </Problem>
    );
  const technical = me.approval_view === 'technical';
  const { ask, sight, more, after, stored } = tell(view, current, connectionNames(keys.data), gates.data, loaded.diff);
  const made = wanted.type === 'create_app' ? wanted.app : null;
  const { name, accent, icon } = made ? { ...made, icon: `/s/approvals/${id}/icon.svg` } : { name: 'an app', accent: '', ...current, icon: current?.icon_url };

  return (
    <>
      {!waits && <Back to="/" name="Apps" />}
      <div class="apphead asked">
        {icon && <AppIcon src={icon} accent={accent} size={64} />}
        {/* It takes focus as the screen opens, so a screen reader goes on from it. */}
        <Heading title={approvalHeadline(view.agent_name, view.payload, current?.name)}>
          <small>
            {view.agent_name} wants to {ask}
          </small>{' '}
          {name}
        </Heading>
      </div>
      <section class="facts" aria-label="What will happen">
        {waits && (
          <>
            {keys.data && settle(missing, called, 'which you have not saved', 'addKey', 'Add')}
            {settle(lapsed, (secret) => `the ${secret} connection`, 'which the service has stopped accepting', 'reconnect', 'Reconnect')}
            {broken && (
              <Problem>
                <span>
                  {lost ? 'The app' : 'The keys you saved for other services'} could not be checked, so this cannot be approved yet. {broken.error!.message}
                </span>
                <button class="plain" onClick={broken.reload}>
                  Try again
                </button>
              </Problem>
            )}
            {moved && (
              <Problem>
                The files of this version changed after {view.agent_name} asked, so it cannot be approved. Ask {view.agent_name} to ask again.
              </Problem>
            )}
          </>
        )}
        {/* What a request changes cannot be said without the app it changes. A version's warnings can. */}
        {(!lost || wanted.type === 'publish') && sight}
      </section>
      <details class="more" open={technical}>
        <summary>More about this</summary>
        {more}
        {wanted.type !== 'publish' && <Reason a={view} />}
        {!!stored && (
          <details open={technical}>
            <summary>Technical details</summary>
            <pre tabIndex={0}>{JSON.stringify(stored, null, 2)}</pre>
          </details>
        )}
      </details>
      {waits ? (
        <Foot>
          <Problem>{act.error}</Problem>
          <p>
            {!lost && after}
            {named && ' Approving asks for your passkey.'}
          </p>
          <button
            class="action"
            disabled={act.busy || moved || lost || (needsKeys && (!keys.data || missing.length > 0 || lapsed.length > 0))}
            onClick={() => decide(true)}
          >
            {'failed' in wanted ? 'Publish anyway' : 'Approve'}
          </button>
          <button class="plain" disabled={act.busy} onClick={() => decide(false)}>
            Don’t allow
          </button>
        </Foot>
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

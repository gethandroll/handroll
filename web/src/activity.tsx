import { useEffect, useRef, useState } from 'preact/hooks';
import type { FeedEvent } from '../../src/contract';
import { api, send, get } from './api';
import { Back, Confirm, Failed, Heading, Link, Loading, Problem, Text, go, openedFrom, useAction, useLoad } from './ui';
import { clock, count, day, headline, lastChange, lines, rewordings, routineLines, sentence, type Line } from './words';

export const UNDOABLE = new Set(['record.create', 'record.update', 'record.delete', 'record.restore']);

type TypeFilter = 'all' | 'items' | 'apps' | 'scripts';
const FILTERS: { id: TypeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'items', label: 'Your items' },
  { id: 'apps', label: 'App updates' },
  { id: 'scripts', label: 'Scripts' },
];

function matchesType(line: Line, filter: TypeFilter) {
  if (filter === 'all') return true;
  const { action, call } = line.event;
  const run = line.parts !== null && !call;
  if (filter === 'scripts') return action.startsWith('script.') || run;
  if (filter === 'items') return !run && action.startsWith('record.');
  return !run && !action.startsWith('record.') && !action.startsWith('script.');
}

type Last = ReturnType<typeof lastChange>;

/**
 * Whether the changes of a run or a call can still be undone, and whether they already were. A script.run line, and each
 * change of a call, counts the changes even when they are further down the feed. It is all or nothing, so an item that
 * something else changed since keeps the rest from it too; one further down the feed shows only once it is read, and until
 * then the server refuses.
 */
function undoState({ event, parts }: Line, last: Last) {
  const writes = (parts ?? []).filter((p) => UNDOABLE.has(p.action));
  const late = writes.some((p) => !p.undone_by && last(p).run_id !== p.run_id);
  if (event.call) return { undone: !event.call.left, can: event.call.left > 0 && !late };
  const undone = writes.length > 0 && writes.every((p) => p.undone_by);
  const changed = writes.length > 0 || ((event.after as { changes?: number } | null)?.changes ?? 0) > 0;
  return { undone, can: changed && !undone && !late };
}

/** Under a run's line: what it changed and sent, what the script wrote down, and the way to take it all back. */
function Run({ line, last, live, busy, onUndo }: { line: Line; last: Last; live: boolean; busy: boolean; onUndo: () => void }) {
  const { event, parts } = line;
  const [open, setOpen] = useState(false);
  const run = useLoad(() => (open ? get.run(event.app_id!, event.run_id!) : Promise.resolve(null)), [open]);
  const failed = (event.after as { ok?: boolean } | null)?.ok === false;
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      {/* A failed run opens on its error, under the summary that already says what it is. */}
      <summary>{failed ? 'What went wrong' : 'What it did'}</summary>
      {open && run.data?.error && <pre tabIndex={0}>{run.data.error}</pre>}
      {parts!.length > 0 && (
        <>
          {failed && <h3>What it did first</h3>}
          <ul class="plainlist">
            {parts!.map((p) => (
              <li key={p.id}>
                {sentence(p, 'It')}
                {p.undone_by ? ' (undone)' : ''}
              </li>
            ))}
          </ul>
        </>
      )}
      {open &&
        (run.error ? (
          <Failed error={run.error} />
        ) : !run.data ? (
          <Loading />
        ) : (
          <>
            <h3>Notes the script wrote</h3>
            {run.data.logs.length ? <pre tabIndex={0}>{run.data.logs.join('\n')}</pre> : <p class="muted">It wrote no notes.</p>}
          </>
        ))}
      {live && undoState(line, last).can && (
        <button class="plain" disabled={busy} onClick={onUndo}>
          Undo this run
        </button>
      )}
    </details>
  );
}

/** Under the line of an agent's call: each item it changed, with its own way back, and the way to take them all back. */
function Call({
  line,
  last,
  live,
  busy,
  onUndo,
  onUndoAll,
}: {
  line: Line;
  last: Last;
  live: boolean;
  busy: boolean;
  onUndo: (e: FeedEvent) => void;
  onUndoAll: () => void;
}) {
  const further = line.event.call!.changes - line.parts!.length;
  return (
    <details>
      <summary>What changed</summary>
      <ul class="lines">
        {line.parts!.map((p) => (
          <li key={p.id}>
            <span>{sentence(p)}</span>
            {p.undone_by ? (
              <span class="muted">undone</span>
            ) : (
              live &&
              last(p) === p && (
                <button class="link" disabled={busy} aria-label={`Undo: ${sentence(p)}`} onClick={() => onUndo(p)}>
                  Undo
                </button>
              )
            )}
          </li>
        ))}
      </ul>
      {further > 0 && <p class="muted">{further} more, further back. “Show more” brings them here.</p>}
      {live && undoState(line, last).can && (
        <button class="plain" disabled={busy} onClick={onUndoAll}>
          Undo these changes
        </button>
      )}
    </details>
  );
}

export function Activity({ app }: { app: string | null }) {
  const apps = useLoad(get.apps);
  const [events, setEvents] = useState<FeedEvent[] | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [n, setN] = useState(0);
  const [undoing, setUndoing] = useState<FeedEvent | null>(null);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusNote, setStatusNote] = useState('');
  const act = useAction();
  const filter = apps.data?.find((a) => a.slug === app);

  // Counts the first pages asked for and shown. An answer to a request made before the last of these is dropped.
  const page = useRef(0);

  // A fresh first page whenever the filter changes or something was undone.
  useEffect(() => {
    if (app && !apps.data) return;
    const asked = ++page.current;
    get.events(filter?.id).then(
      (r) => {
        if (asked !== page.current) return;
        page.current++;
        setEvents(r.events);
        setCursor(r.cursor);
      },
      (e) => asked === page.current && setError(e),
    );
  }, [filter?.id, !!apps.data, n]);

  if (apps.error) return <Failed error={apps.error} />;
  if (error) return <Problem>{error.message}</Problem>;
  if (!events || !apps.data) return <Loading />;
  const names = new Map(apps.data.map((a) => [a.id, a.name]));
  // Back goes where this was opened from, as the current tab does (app.tsx): an app's History screen, an app's page,
  // or Settings. An app removed since then leaves the way back to the list of apps. Choosing another app in Show
  // changes neither.
  const [, opener, screen] = /^\/apps\/([^/]+)(?:\/([^/]+))?/.exec(openedFrom()) ?? [];
  const from = apps.data.find((a) => a.slug === opener);
  const more = () => {
    setStatusNote('');
    return act.run(async () => {
      const asked = page.current;
      const r = await get.events(filter?.id, cursor).catch((e) => {
        if (asked === page.current) throw e;
      });
      if (!r || asked !== page.current) return;
      setEvents([...events, ...r.events]);
      setCursor(r.cursor);
    });
  };
  const undo = (e: FeedEvent, app: string) => {
    setStatusNote('');
    return act.run(async () => {
      await send(api.apps[':id'].undo.$post({ param: { id: app }, json: { event_id: e.id } }));
      setStatusNote('Undone.');
      setN((x) => x + 1);
    });
  };
  const undoAll = (e: FeedEvent) => {
    setStatusNote('');
    return act.run(async () => {
      await send(api.apps[':id'].runs[':run'].undo.$post({ param: { id: e.app_id!, run: e.run_id! } }));
      setStatusNote(e.call ? 'Undone.' : 'Run undone.');
      setN((x) => x + 1);
    });
  };

  const last = lastChange(events);
  // Newest first, in a section for each day. A script's run is one line, with what it did under it, and so is an agent's call.
  const days: { label: string; items: Line[] }[] = [];
  for (const line of lines(events).filter((l) => matchesType(l, typeFilter))) {
    const label = day(line.event.created);
    if (days[days.length - 1]?.label === label) days[days.length - 1].items.push(line);
    else days.push({ label, items: [line] });
  }

  return (
    <>
      {from ? (
        screen === 'history' ? (
          <Back to={`/apps/${from.slug}/history`} name="History" />
        ) : (
          <Back to={`/apps/${from.slug}`} name={from.name} />
        )
      ) : opener ? (
        <Back to="/" name="Apps" />
      ) : (
        <Back to="/settings" name="Settings" />
      )}
      {/* The tab names the app shown, as the app's own page names this screen. */}
      <Heading title={filter ? `Everything that changed in ${filter.name}` : 'Everything that changed'}>Everything that changed</Heading>
      <label for="app-filter">Show</label>
      <select
        id="app-filter"
        value={app ?? ''}
        onChange={(e) => {
          setStatusNote('');
          go(e.currentTarget.value ? `/settings/history?app=${e.currentTarget.value}` : '/settings/history', true, false);
        }}
      >
        <option value="">All apps</option>
        {apps.data.map((a) => (
          <option key={a.id} value={a.slug}>
            {a.name}
          </option>
        ))}
      </select>
      <div class="chips" role="group" aria-label="Filter by type">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" aria-pressed={typeFilter === f.id} onClick={() => setTypeFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      {filter && (
        <p>
          <Link to={`/apps/${filter.slug}/trash`}>Deleted items in {filter.name}</Link>
        </p>
      )}
      {/* Always in the page, so a screen reader hears the words when they arrive. */}
      <div class={statusNote ? 'notice' : undefined} role="status">
        {statusNote && <p>{statusNote}</p>}
      </div>
      <Problem>{act.error}</Problem>
      {events.length === 0 ? (
        <p>Nothing has happened yet. When you or your agent change something, it shows up here.</p>
      ) : days.length === 0 ? (
        <p class="muted">No matching changes{cursor !== null ? ' yet. Show more to look further back.' : '.'}</p>
      ) : null}
      {days.map((d) => (
        <section key={d.label} aria-label={d.label}>
          <h2>{d.label}</h2>
          <ul class="cards">
            {d.items.map((line) => {
              const e = line.event;
              // None for a removed app, whose changes cannot be undone.
              const app = e.app_id ? names.get(e.app_id) : undefined;
              // A run's line already says when it ran.
              if (line.parts && e.app_id) {
                const all = { line, last, live: !!app, busy: act.busy };
                return (
                  <li key={e.run_id}>
                    <div>
                      <span>{headline(line)}</span>
                      <div class="muted">{[app, e.call && clock(e.created), undoState(line, last).undone && 'undone'].filter(Boolean).join(' · ')}</div>
                    </div>
                    {e.call ? (
                      <Call {...all} onUndo={(p) => undo(p, p.app_id!)} onUndoAll={() => setUndoing(e)} />
                    ) : (
                      <Run {...all} onUndo={() => setUndoing(e)} />
                    )}
                  </li>
                );
              }
              return (
                <li key={e.id}>
                  <div>
                    <span>{sentence(e)}</span>
                    {routineLines(e).length > 0 && (
                      <ul class="plainlist">
                        {routineLines(e).map((l) => (
                          <li key={l}>{l}</li>
                        ))}
                      </ul>
                    )}
                    {rewordings(e).map((r) => (
                      <details key={r.line}>
                        <summary>{r.line}</summary>
                        <Text label="Before" text={r.was} />
                        <Text label="After" text={r.now} />
                      </details>
                    ))}
                    <div class="muted">{[app, clock(e.created), e.undone_by && 'undone', e.undoes && 'an undo'].filter(Boolean).join(' · ')}</div>
                  </div>
                  {UNDOABLE.has(e.action) && !e.undone_by && !e.undoes && last(e) === e && app && (
                    <button class="plain" disabled={act.busy} aria-label={`Undo: ${sentence(e)}`} onClick={() => undo(e, e.app_id!)}>
                      Undo
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {cursor !== null && (
        <button class="plain" disabled={act.busy} onClick={more}>
          Show more
        </button>
      )}
      {undoing?.call && (
        <Confirm title="Undo these changes?" yes="Undo these changes" onYes={() => void undoAll(undoing)} onNo={() => setUndoing(null)}>
          This takes back {count(undoing.call.left, 'change')} {undoing.who} made at once. Items it added go to Deleted items.
        </Confirm>
      )}
      {undoing && !undoing.call && (
        <Confirm title="Undo this run?" yes="Undo this run" onYes={() => void undoAll(undoing)} onNo={() => setUndoing(null)}>
          Everything {undoing.who} changed in this run goes back to how it was. Notifications it sent stay sent.
        </Confirm>
      )}
    </>
  );
}

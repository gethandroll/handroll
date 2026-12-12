import { useState } from 'preact/hooks';
import { LIMITS, type AppDetail, type GitAccess } from '../../src/contract';
import { gitCommands } from '../../src/mcp/instructions';
import { UNDOABLE } from './activity';
import { api, get, send } from './api';
import { AppScreen, Failed, Link, Loading, Problem, copyText, useAction, useLoad } from './ui';
import { firstLine, lines, sentence, shortRef, when } from './words';

/**
 * The last few changes to one app, with undo, and a way to the full history. For an app with a script, what the script
 * did, and its pauses and resumes, are left to the script's own section on Inside, so a run is listed once.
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

/**
 * For someone who works with git: a command that copies the app's files to their computer. It is asked for on a tap,
 * shown once and kept nowhere. It can only read: changes go in through an agent.
 */
function Clone({ app }: { app: AppDetail }) {
  const [access, setAccess] = useState<GitAccess | null>(null);
  const [copied, setCopied] = useState('');
  const act = useAction();
  const ask = () =>
    act.run(async () => {
      setCopied('');
      setAccess(await send(api.apps[':id'].git.$post({ param: { id: app.id }, json: { scope: 'read' } })));
    });
  const cmd = access ? gitCommands(access, app.slug).clone : '';
  const copy = () =>
    copyText(cmd).then(
      () => setCopied('Copied.'),
      () => setCopied('Could not copy. Select the command and copy it.'),
    );
  return (
    <details>
      <summary>Clone with git</summary>
      <p class="muted">
        Every version is also kept as a commit, so the files of {app.name} can be copied to a computer with git. The command below can only read them, and it
        works for {LIMITS.git_token_seconds / 3600 === 1 ? 'one hour' : `${LIMITS.git_token_seconds / 60} minutes`}.
      </p>
      <Problem>{act.error}</Problem>
      {access ? (
        <>
          <pre class="command" tabIndex={0} aria-label="The command to clone with">
            {cmd}
          </pre>
          <div class="row">
            <button type="button" class="plain" onClick={copy}>
              Copy command
            </button>
          </div>
          <p class="muted" role="status">
            {copied}
          </p>
          <p class="muted">It is shown this once and Handroll does not keep it. Treat it like a password until it stops working at {when(access.expires)}.</p>
        </>
      ) : (
        <button type="button" class="plain" disabled={act.busy} onClick={ask}>
          Show the command
        </button>
      )}
    </details>
  );
}

function List({ app, onChange }: { app: AppDetail; onChange: () => void }) {
  const act = useAction();
  const back = (version: number) =>
    act.run(async () => {
      await send(api.apps[':id'].publish.$post({ param: { id: app.id }, json: { version } }));
      onChange();
    });
  return (
    <section aria-labelledby="versions">
      <h2 id="versions">Versions</h2>
      <Problem>{act.error}</Problem>
      {app.versions.length === 0 ? (
        <p>No versions yet.</p>
      ) : (
        <ul class="cards">
          {[...app.versions].reverse().map((v) => (
            <li key={v.version}>
              <div>
                <strong>Version {v.version}</strong>
                {v.version === app.live_version && <span class="tag">Live</span>}
                {v.version === app.draft_version && <span class="tag">Draft</span>}
                <div class="muted">
                  {v.note ? `${v.note} · ` : ''}
                  {v.created_by}, {when(v.created)}
                  {app.git && v.commit ? ` · ${shortRef(v.commit)}` : ''}
                </div>
              </div>
              {v.published !== null && v.version !== app.live_version && (
                <button class="plain" disabled={act.busy} aria-label={`Go back to this version (version ${v.version})`} onClick={() => back(v.version)}>
                  Go back to this version
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {app.git?.error && (
        <p class="muted">
          The newest version is not in the git copy of {app.name} yet. Handroll will try again by itself, and nothing is lost: the app and its versions work as
          they are. ({firstLine(app.git.error)})
        </p>
      )}
      {app.git && app.versions.length > 0 && <Clone app={app} />}
    </section>
  );
}

/**
 * What changed in an app lately, and its versions, each with the way back to it, and the command to clone with.
 * `onChange` is called after going back to a version, which can settle something the app needed its owner for.
 */
export const History = ({ slug, onChange }: { slug: string; onChange?: () => void }) => (
  <AppScreen slug={slug} title="History" tab={(name) => `History of ${name}`}>
    {(app, reload) => (
      <>
        <Recent app={app} />
        <List
          app={app}
          onChange={() => {
            reload();
            onChange?.();
          }}
        />
      </>
    )}
  </AppScreen>
);

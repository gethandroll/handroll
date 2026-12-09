import { useState } from 'preact/hooks';
import { LIMITS, type AppDetail, type GitAccess } from '../../src/contract';
import { gitCommands } from '../../src/mcp/instructions';
import { api, send } from './api';
import { AppScreen, Problem, copyText, useAction } from './ui';
import { firstLine, shortRef, when } from './words';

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
    <>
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
    </>
  );
}

/**
 * An app's versions, each with the way back to it, and the command to clone with. `onChange` is called after going
 * back to a version, which can settle something the app needed its owner for.
 */
export const Versions = ({ slug, onChange }: { slug: string; onChange?: () => void }) => (
  <AppScreen slug={slug} title="Versions" tab={(name) => `Versions of ${name}`}>
    {(app, reload) => (
      <List
        app={app}
        onChange={() => {
          reload();
          onChange?.();
        }}
      />
    )}
  </AppScreen>
);

import { useRef, useState } from 'preact/hooks';
import type { AppDetail, CopyLink } from '../../src/contract';
import { api, call, send } from './api';
import { inApp } from './native';
import { AppScreen, CopyBox, Failed, Loading, Problem, go, useAction, useLoad } from './ui';
import { slugFrom, when } from './words';

/** A new app that starts from this one's live pages and code, with nothing saved in it. */
function MakeCopy({ app }: { app: AppDetail }) {
  const [name, setName] = useState(`${app.name} copy`);
  const [address, setAddress] = useState<string | null>(null); // null: follow the name
  const act = useAction();
  const slug = address ?? slugFrom(name);
  // An app's address starts with its slug, so what follows it (its owner's name and the domain) is the copy's too.
  const host = new URL(app.url).host.slice(app.slug.length);
  const valid = /^[a-z][a-z0-9]{1,30}$/.test(slug);
  const make = (e: Event) => {
    e.preventDefault();
    void act.run(async () => {
      const made = await send(api.apps[':id'].duplicate.$post({ param: { id: app.id }, json: { slug, name: name.trim() } }));
      go(`/apps/${made.slug}`);
    });
  };
  return (
    <section aria-labelledby="copy">
      <h2 id="copy">Make a copy</h2>
      <p>
        A new app that starts with the same pages and code as {app.name}. What you saved in {app.name} is not copied: the copy starts empty
        {app.script ? ', and its code does nothing on its own until you allow it' : ''}.
      </p>
      {app.live_version === null ? (
        <p class="muted">You can make a copy once {app.name} is live.</p>
      ) : (
        <form onSubmit={make}>
          <label for="copy-name">What to call the copy</label>
          <input
            id="copy-name"
            name="name"
            type="text"
            required
            maxLength={40}
            autocomplete="off"
            value={name}
            onInput={(e) => setName(e.currentTarget.value)}
          />
          <label for="copy-address">Its address</label>
          <input
            id="copy-address"
            name="slug"
            type="text"
            required
            minLength={2}
            maxLength={31}
            pattern="[a-z][a-z0-9]*"
            autocomplete="off"
            autocapitalize="none"
            spellcheck={false}
            aria-describedby="copy-address-preview copy-address-note"
            value={slug}
            onInput={(e) => setAddress(e.currentTarget.value)}
          />
          <p class="muted domain-preview" id="copy-address-preview">
            Web address:{' '}
            {valid ? (
              <code>
                {slug}
                {host}
              </code>
            ) : (
              '…'
            )}
          </p>
          <p class="muted" id="copy-address-note">
            At least 2 lowercase letters or digits, starting with a letter. It becomes part of the copy’s web address and cannot be changed later.
          </p>
          <Problem>{act.error}</Problem>
          <div class="row">
            <button type="submit" class="plain" disabled={act.busy}>
              Make a copy
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

/** "Give a copy": making single-use copy links and cancelling the open ones. */
function GiveCopy({ app }: { app: AppDetail }) {
  const path = `/s/apps/${app.id}/copies`;
  const { data, error, reload } = useLoad(() => call<{ links: CopyLink[] }>(path));
  const act = useAction();
  // A link's address is known only as it is made: the list holds no addresses, so the new one is shown once.
  const [made, setMade] = useState<{ url: string; id: string } | null>(null);
  const [note, setNote] = useState('');
  const noteRef = useRef<HTMLParagraphElement>(null);
  const give = () =>
    void act.run(async () => {
      const r = await call<{ url: string; link: CopyLink }>(path, 'POST');
      setMade({ url: r.url, id: r.link.id });
      setNote('');
      reload();
    });
  const cancel = (link: CopyLink) =>
    void act
      .run(async () => {
        await call(`${path}/${link.id}`, 'DELETE');
        if (made?.id === link.id) setMade(null);
        setNote('Cancelled the link.');
        reload();
      })
      .then((ok) => ok && requestAnimationFrame(() => noteRef.current?.focus()));
  return (
    <section aria-labelledby="give-copy">
      <h2 id="give-copy">Give a copy</h2>
      <p class="muted">
        A link that gives one person their own copy of {app.name}: its live pages and code. Nothing you saved in it goes along.{' '}
        {app.routines.length > 0 && `The copy takes what an agent keeps doing for ${app.name}, and not how: the instructions stay with you. `}
        It works once and expires in two weeks.
      </p>
      {app.live_version === null ? (
        <p class="muted">You can give a copy once {app.name} is live.</p>
      ) : (
        <p>
          <button type="button" disabled={act.busy} onClick={give}>
            Give a copy
          </button>
        </p>
      )}
      {made && <CopyBox value={made.url} label="Copy link" buttonLabel="Copy link" />}
      <Problem>{act.error}</Problem>
      {error ? (
        <Failed error={error} />
      ) : !data ? (
        <Loading />
      ) : (
        data.links.length > 0 && (
          <ul class="cards" aria-label="Open copy links">
            {data.links.map((l) => (
              <li key={l.id}>
                <div>
                  Made {when(l.created)}
                  <div class="muted">Expires {when(l.expires)}</div>
                </div>
                <button type="button" class="danger" disabled={act.busy} aria-label={`Cancel the link made ${when(l.created)}`} onClick={() => cancel(l)}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        )
      )}
      <p class="muted" role="status" tabIndex={-1} ref={noteRef}>
        {note}
      </p>
    </section>
  );
}

/** The two ways to a copy of an app: one for yourself, where its versions are also kept in git and outside the iOS app, where no app is made, and a link that gives one away. */
export const Copies = ({ slug }: { slug: string }) => (
  <AppScreen slug={slug} title="Copies" tab={(name) => `Copies of ${name}`}>
    {(app) => (
      <>
        {app.git && !inApp() && <MakeCopy app={app} />}
        <GiveCopy app={app} />
      </>
    )}
  </AppScreen>
);

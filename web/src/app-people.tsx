import { useRef, useState } from 'preact/hooks';
import { LIMITS, type AppDetail, type ShareLink } from '../../src/contract';
import { call, get, type Me } from './api';
import { seedAsk } from './apps';
import { inApp } from './native';
import { touch } from './signin';
import { AppScreen, Confirm, CopyBox, Failed, Loading, Problem, useAction, useLoad } from './ui';
import { dated, peopleBeside } from './words';

type Person = { id: string; name: string; joined: number; suspended: boolean };
type Together = { people: Person[]; links: ShareLink[]; shared: boolean; agents: boolean; most: number };

function Panel({ app, me }: { app: AppDetail; me: Me }) {
  const path = `/s/apps/${app.id}/people`;
  const { data, error, reload } = useLoad(() => call<Together>(path));
  const agents = useLoad(get.agents);
  const act = useAction();
  // The new link is shown once: the list holds no addresses. `start` is the owner's choice for their agents before the first link.
  const [made, setMade] = useState<{ url: string; link: { id: string } } | null>(null);
  const [start, setStart] = useState(false);
  const [removing, setRemoving] = useState<Person | null>(null);
  const [note, setNote] = useState('');
  const noteRef = useRef<HTMLParagraphElement>(null);
  if (app.live_version === null) return <p class="muted">You can share {app.name} once it is live.</p>;
  const copy = made && <CopyBox value={made.url} label="Link for one person" buttonLabel="Copy link" />;
  // A list that fails to load keeps the new link on screen: it cannot be shown again.
  if (error)
    return (
      <>
        <Failed error={error} />
        {copy}
      </>
    );
  if (!data) return <Loading />;

  const fresh = !data.shared;
  const on = fresh ? start : data.agents;
  const { most } = data;
  // How many have to go before someone new can join. A plan that ended can leave more in than it allows, and they stay.
  const over = data.people.length - most + 1;
  const allowed = me.plan ? `Your plan lets each app have ${peopleBeside(most)}` : `An app can have ${peopleBeside(most)}`;
  const save = (words: string, run: () => Promise<unknown>) =>
    act.run(async () => {
      await run();
      setNote(words);
      reload();
    });
  // A change that can take its own button away moves focus to the note.
  const change = (words: string, run: () => Promise<unknown>) =>
    void save(words, run).then((ok) => ok && requestAnimationFrame(() => noteRef.current?.focus()));
  const make = () =>
    change(
      `Made a link. Copy it now: it is not shown again.${fresh && !on ? ` Sharing this app keeps your agents out of what is in ${app.name}. To let them back in, use the switch below.` : ''}`,
      async () => {
        const r = await call<{ url: string; link: ShareLink }>(path, 'POST', { agents: on });
        setMade(r);
      },
    );
  const cancel = (link: ShareLink) =>
    change('Cancelled the link.', async () => {
      await call(`${path}/links/${link.id}`, 'DELETE');
      if (made?.link.id === link.id) setMade(null);
    });
  const remove = (p: Person) => change(`Removed ${p.name}.`, () => call(`${path}/${p.id}`, 'DELETE'));
  const toggle = () =>
    fresh
      ? setStart(!on)
      : void save(on ? `Your agents can no longer use ${app.name}.` : `Your agents can use ${app.name}.`, async () =>
          // Letting them in takes the passkey again, as loosening what needs approval does.
          call(`${path}/agents`, 'PUT', { on: !on, ...(!on && (await touch('your agents are still kept out'))) }),
        );

  const switchBox = (
    <>
      <h2>Your agents</h2>
      <label class="check">
        {/* A save in flight keeps the next tap out without `disabled`, which would drop the keyboard's place. */}
        <input
          type="checkbox"
          role="switch"
          checked={on}
          aria-describedby="agents-says"
          aria-disabled={act.busy}
          onClick={(e) => (act.busy ? e.preventDefault() : toggle())}
        />
        Let my agents use what is in {app.name}
      </label>
      <p class="muted" id="agents-says">
        Off: your agents cannot read or add anything here, and a script or routine whose agent fills {app.name} stops. On: something another person writes could
        mislead your agent into copying things from your other apps into this one. The app’s own script is not affected.
      </p>
    </>
  );
  return (
    <>
      <Problem>{act.error}</Problem>
      {fresh ? (
        <>
          <p>People you add see everything in {app.name} and can add, change and remove things. They see nothing else of yours.</p>
          {switchBox}
        </>
      ) : (
        <>
          <h2>People</h2>
          <ul class="cards">
            <li>
              <div>
                {me.username}
                <div class="muted">You. Owner</div>
              </div>
            </li>
            {data.people.map((p) => (
              <li key={p.id}>
                <div>
                  {p.name}
                  <div class="muted">Joined {dated(p.joined)}</div>
                  {p.suspended && (
                    <div class="muted">Suspended: their Handroll account is stopped, so they cannot open {app.name}. They still hold a place.</div>
                  )}
                </div>
                <button type="button" class="danger" disabled={act.busy} aria-label={`Remove ${p.name}`} onClick={() => setRemoving(p)}>
                  Remove
                </button>
              </li>
            ))}
            {data.links.map((l) => (
              <li key={l.id}>
                <div>
                  Link not used yet
                  <div class="muted">
                    {over > 0 ? `Nobody can join by it until there is room. Ends ${dated(l.expires)}` : `Works until ${dated(l.expires)}`}
                  </div>
                </div>
                <button
                  type="button"
                  class="danger"
                  disabled={act.busy}
                  aria-label={`Cancel the link that works until ${dated(l.expires)}`}
                  onClick={() => cancel(l)}
                >
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {over <= 0 && (
        <p>
          <button type="button" class={fresh ? 'action wide' : 'plain wide'} disabled={act.busy} onClick={make}>
            Make a link for one person
          </button>
        </p>
      )}
      <p class="muted" role="status" tabIndex={-1} ref={noteRef}>
        {note}
      </p>
      {copy}
      <p class="muted">
        {over > 1
          ? `${allowed}, and ${app.name} has ${data.people.length}. They all stay. Nobody new can join until you remove ${over}.`
          : over === 1
            ? `${allowed}, and ${app.name} has ${most}. Remove someone to add someone else.`
            : `${allowed}.`}
        {fresh && ` The link works once, for ${LIMITS.share_link_days} days. You can remove anyone at any time.`}
      </p>
      {!fresh && switchBox}
      {!!agents.data?.length && !inApp() && (
        <p>
          <button type="button" class="plain" onClick={() => seedAsk(app, `Show me who added and who last changed each entry in ${app.name}, and when.`)}>
            Ask your agent to show who added what
          </button>
        </p>
      )}
      {removing && (
        <Confirm title={`Remove ${removing.name}?`} yes="Remove" onYes={() => remove(removing)} onNo={() => setRemoving(null)}>
          {removing.name} can no longer open {app.name}. What they added stays.
        </Confirm>
      )}
    </>
  );
}

/** "Use it together": who is in an app, the links that bring people in, and whether the owner's agents may use it. */
export const People = ({ slug, me }: { slug: string; me: Me }) => (
  <AppScreen slug={slug} title="Use it together" tab={(name) => `Use ${name} together`}>
    {(app) => <Panel app={app} me={me} />}
  </AppScreen>
);

import { useEffect, useRef, useState } from 'preact/hooks';
import { api, call, send, type Me } from './api';
import { DeviceLine } from './device-line';
import { Ask } from './ask';
import { AskThere } from './ask-there';
import { PITCH, SHELVES, type Idea, type Tag } from './ideas';
import { androidApp, installLink } from './install';
import { OUT, inApp } from './native';
import { AgentsUnknown, Back, ConnectCard, Failed, Heading, Joined, Link, Loading, NotFound, Problem, useAction, useAgents, useLoad } from './ui';

/** A static list, fetched once for every screen. A fetch that failed is tried again the next time a screen asks. */
function once<T>(path: string): () => Promise<T[]> {
  let loaded: Promise<T[]> | undefined;
  return () =>
    (loaded ??= call<T[]>(path).catch((error) => {
      loaded = undefined;
      throw error;
    }));
}
const ideas = once<Idea>('/ideas.json');
const tags = once<Tag>('/tags.json');

// Each idea has its own logo, drawn as an app's icon is: a square SVG, which the page rounds like an app's.
const Logo = ({ slug, size }: { slug: string; size: number }) => <img class="logo" src={`/ideas/${slug}.svg`} alt="" width={size} height={size} />;

const Tags = ({ of }: { of: Idea }) => <span class="tags">{of.tags.join(' · ')}</span>;

/** Ideas as links to their pages, each with its logo, its name, what it is and its tags. */
const IdeaList = ({ list }: { list: Idea[] }) => (
  <ul class="ideas">
    {list.map((i) => (
      <li key={i.slug}>
        <Link to={`/explore/${i.slug}`}>
          <Logo slug={i.slug} size={56} />
          <span>
            <strong>{i.name}</strong>
            <span class="muted">{i.about}</span>
            <Tags of={i} />
          </span>
        </Link>
      </li>
    ))}
  </ul>
);

/**
 * The ideas that are examples, in Explore's order: each links to its page, where it is added as it is. `few` are the first
 * that need no agent, as one with a routine does.
 */
export function Examples({ few }: { few: boolean }) {
  const { data, error } = useLoad(ideas);
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  const examples = SHELVES.flatMap((s) => data.filter((i) => i.example && i.shelf === s.id));
  return (
    <section aria-labelledby="examples">
      <h2 id="examples">Start with a ready-made app</h2>
      <IdeaList list={few ? examples.filter((i) => !i.tags.includes('Routine')).slice(0, 5) : examples} />
    </section>
  );
}

/**
 * An idea's example, added as it is: made and published in the owner's account, then opened on its install page. Inside
 * the Android app the page cannot go there by itself (see installLink), so the card offers the install as a link. Inside
 * the iOS app nothing is added: the card leads to this page in the browser.
 */
function AsItIs({ slug, example, name, devices }: Idea) {
  const add = useAction();
  const [page, setPage] = useState<string | null>(null);
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => link.current?.focus(), [page]);
  const install = () =>
    add.run(async () => {
      const { install_url } = await send(api.examples[':name'].install.$post({ param: { name: example! } }));
      if (androidApp()) setPage(install_url);
      else location.assign(install_url);
    });
  return (
    <section class="card" aria-labelledby="as-it-is">
      <h2 id="as-it-is">Use it as it is</h2>
      {page ? (
        <>
          <p role="status">{name} is in your apps. Install it from your browser.</p>
          <a class="button" href={installLink(page)} ref={link}>
            Install {name}
          </a>
        </>
      ) : (
        <>
          <p class="muted">It goes on your home screen in a minute, and you can ask for changes any time after.</p>
          <DeviceLine devices={devices} />
          {inApp() ? (
            <a class="button" href={`${OUT}to=/explore/${slug}%23add`}>
              Get it in your browser
            </a>
          ) : (
            <button type="button" disabled={add.busy} onClick={install}>
              Add it as it is
            </button>
          )}
        </>
      )}
      <Problem>{add.error}</Problem>
    </section>
  );
}

// Signed out there are no agents to look up: the pages show the way to sign in instead. Signed in with none, they show
// the Connect card in place, and the ask box once one is connected (useAgents).
// `hosted`: this is the hosted service, which has articles. The iOS app leaves the link out: its view would show them with no tabs.
export function Explore({ me, hosted }: { me: Me | null; hosted: boolean }) {
  const { agents, check, joined } = useAgents(!!me);
  const { data, error } = useLoad(ideas);
  const [query, setQuery] = useState('');
  const { data: kinds } = useLoad(tags);
  const [tag, setTag] = useState<Tag | null>(null);
  // The heading waits for the list: with it the server's words for this screen go (Heading in ui.tsx).
  if (!data && !error) return <Loading at="home" />;
  const words = query.trim();
  const none = `No ideas match “${words}”. `;
  const q = words.toLowerCase();
  const found = (data ?? []).filter((i) => !q || `${i.name} ${i.about} ${i.gets.join(' ')} ${i.tags.join(' ')} ${i.ask}`.toLowerCase().includes(q));
  const shown = found.filter((i) => !tag || i.tags.includes(tag.name));
  return (
    <>
      <Heading title="Explore" />
      <h2 class="red">{PITCH.title}</h2>
      <p class="muted">{PITCH.line}</p>
      <label for="search" class="hidden">
        Search ideas
      </label>
      <input id="search" type="search" placeholder="Search ideas" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      <div class="chips" role="group" aria-label="Tags">
        {kinds?.map((t) => (
          <button key={t.name} type="button" aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)}>
            {t.name}
          </button>
        ))}
      </div>
      {tag && found.length > 0 && (
        <>
          <p class="muted">{tag.line}</p>
          {!me ? (
            <p>
              <Link to="/signin">Sign in</Link> to ask for your own.
            </p>
          ) : agents?.length === 0 ? (
            <p>
              <Link to="/settings#connect">Connect an agent</Link> to ask for your own.
            </p>
          ) : !agents ? null : inApp() ? (
            <AskThere>For one of your own,</AskThere>
          ) : (
            // One box for every tag: it follows the tag, and keeps what you typed.
            <Ask id="start" title="Start your own" agents={agents} initial={tag.start} wide />
          )}
        </>
      )}
      <Joined agent={joined} />
      {error ? (
        <Failed error={error} />
      ) : shown.length === 0 ? (
        found.length > 0 ? (
          // The search finds ideas, only under other tags: offer those before asking for something new.
          <p class="muted">
            Nothing tagged {tag!.name} matches “{words}”.{' '}
            <button
              type="button"
              class="link"
              onClick={() => {
                setTag(null);
                document.querySelector<HTMLInputElement>('#search')?.focus();
              }}
            >
              Search every idea
            </button>
          </p>
        ) : agents === null ? (
          <AgentsUnknown check={check} />
        ) : agents === undefined ? (
          <Loading />
        ) : agents.length ? (
          inApp() ? (
            <AskThere>{none}For an app like that,</AskThere>
          ) : (
            <>
              <p class="muted">{none}Ask your agent for it instead.</p>
              {/* One box for the whole search: it follows the search words as they change. */}
              <Ask id="explore-ask" title="Ask for it anyway" agents={agents} initial={words} wide />
            </>
          )
        ) : me ? (
          <>
            <p class="muted">{none}Connect an agent to ask for exactly what you want.</p>
            <ConnectCard />
          </>
        ) : (
          <p class="muted">
            {none}
            <Link to="/signin">Sign in</Link> to ask for exactly what you want.
          </p>
        )
      ) : (
        SHELVES.filter((s) => shown.some((i) => i.shelf === s.id)).map((s) => (
          <section key={s.id} aria-labelledby={`shelf-${s.id}`}>
            <div class="shelf-head">
              <h3 id={`shelf-${s.id}`}>{s.label}</h3>
              <p class="muted">{s.line}</p>
            </div>
            <IdeaList list={shown.filter((i) => i.shelf === s.id)} />
          </section>
        ))
      )}
      {hosted && !inApp() && (
        <p>
          <a href="/chores">Chores</a>
        </p>
      )}
    </>
  );
}

export function IdeaPage({ slug, me }: { slug: string; me: Me | null }) {
  const { agents, check, joined } = useAgents(!!me);
  const { data, error } = useLoad(ideas);
  if (!data && !error) return <Loading />;
  const idea = data?.find((i) => i.slug === slug);
  if (!idea) return <NotFound to="/explore" name="Explore" error={error} />;
  const shelf = SHELVES.find((s) => s.id === idea.shelf)!;
  return (
    <>
      <Back to="/explore" name="Explore" />
      <div class="apphead">
        <Logo slug={idea.slug} size={72} />
        <div>
          <Heading title={idea.page?.title ?? idea.name}>{idea.name}</Heading>
          <p class="muted">{idea.about}</p>
        </div>
      </div>
      <p class="muted">
        <strong>{shelf.label}.</strong> {shelf.line}
      </p>
      <p>
        <Tags of={idea} />
      </p>
      <section class="card" aria-labelledby="gets">
        <h2 id="gets">What you get</h2>
        <ul class="checks">
          {idea.gets.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      </section>
      {me && idea.example && <AsItIs {...idea} />}
      <Joined agent={joined} />
      {agents === null ? (
        <AgentsUnknown check={check} />
      ) : agents === undefined ? (
        <Loading />
      ) : agents.length ? (
        inApp() ? (
          <AskThere>For an app like this,</AskThere>
        ) : (
          <>
            <div class="long">
              <Ask id="idea" title="Make it yours" agents={agents} initial={idea.ask} wide />
            </div>
            <p class="muted center-link">Change anything before you ask, and ask for changes any time after.</p>
          </>
        )
      ) : me ? (
        <>
          <p class="muted">Connect an agent once, then ask it for an app like this.</p>
          <ConnectCard />
        </>
      ) : (
        <section class="card" aria-labelledby="connect-first">
          <h2 id="connect-first">Sign in to make this app yours</h2>
          <p>
            <Link to="/signin" class="button action">
              Sign in
            </Link>
          </p>
        </section>
      )}
      {idea.page?.body.map((words) => (
        <p>{words}</p>
      ))}
    </>
  );
}

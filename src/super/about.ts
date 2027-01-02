// What a search engine, or a chat app that shows a link, reads about the super app's pages that anyone can open. They all come from one file, which says
// "Handroll", names no address and has no words in it, so without this they look like copies of one empty page. The script
// sets the title a person sees once it runs, and takes away the words written here (`Heading` in web/src/ui.tsx).

import { html } from 'hono/html';
import { PITCH, SHELVES, type Idea } from '../../web/src/ideas';
import { originOf, requestOrigin } from '../core/auth';
import { copyLinks } from '../core/copies';
import { asCoreError } from '../core/errors';
import { MARK } from '../mark';
import { linkCard } from './link-card';

type Markup = ReturnType<typeof html>;
interface About {
  title: string;
  description: string;
  /** What the page says, as the screen of the same address says it (web/src/explore.tsx), for a reader that runs no script. */
  words?: Markup;
  /** Tags for the page's head that only this page has. */
  head?: Markup;
}

const PAGES: Record<string, About> = {
  '/join': {
    title: 'Join Handroll',
    description: 'Join Handroll, where your own agent builds apps for you alone and keeps them the way you like them.',
  },
  '/signin': {
    title: 'Sign in',
    description: 'Sign in to Handroll with your passkey, to your apps and the things you keep in them.',
  },
};

const COPY = /^\/copy\/([0-9a-f]{32})$/;
const EXPLORE = /^\/explore(?:\/([^/]+))?$/;

const logo = (slug: string, size: number) => html`<img class="logo" src="/ideas/${slug}.svg" alt="" width="${size}" height="${size}" />`;
const tags = (idea: Idea) => html`<span class="tags">${idea.tags.join(' · ')}</span>`;

/** Only the hosted service has articles, a Worker of its own at this address. */
const CHORES = html`<p><a href="/chores">Chores</a></p>`;

const exploreWords = (ideas: Idea[], hosted: boolean) =>
  html`<h1>Explore</h1>
    <h2 class="red">${PITCH.title}</h2>
    <p class="muted">${PITCH.line}</p>
    <input id="search" type="search" placeholder="Search ideas" aria-label="Search ideas" disabled />
    ${SHELVES.map(
      (shelf) =>
        html`<section>
          <div class="shelf-head">
            <h3>${shelf.label}</h3>
            <p class="muted">${shelf.line}</p>
          </div>
          <ul class="ideas">
            ${ideas
              .filter((i) => i.shelf === shelf.id)
              .map(
                (i) =>
                  html`<li>
                    <a href="/explore/${i.slug}">${logo(i.slug, 56)}<span><strong>${i.name}</strong><span class="muted">${i.about}</span>${tags(i)}</span></a>
                  </li>`,
              )}
          </ul>
        </section>`,
    )}
    ${hosted && CHORES}`;

const ideaWords = (idea: Idea) => {
  const shelf = SHELVES.find((s) => s.id === idea.shelf)!;
  return html`<p class="back-row">
      <a href="/explore" class="back"><span aria-hidden="true">←</span> Back to Explore</a>
    </p>
    <div class="apphead">
      ${logo(idea.slug, 72)}
      <div>
        <h1>${idea.name}</h1>
        <p class="muted">${idea.about}</p>
      </div>
    </div>
    <p class="muted"><strong>${shelf.label}.</strong> ${shelf.line}</p>
    <p>${tags(idea)}</p>
    <section class="card">
      <h2>What you get</h2>
      <ul class="checks">
        ${idea.gets.map((g) => html`<li>${g}</li>`)}
      </ul>
    </section>
    ${idea.page?.body.map((words) => html`<p>${words}</p>`)}`;
};

/** What a copy link says before anyone signs in, to a chat app above all. One that cannot be used says what every other address does. */
async function aboutCopy(env: Env, url: URL, code: string): Promise<About | undefined> {
  try {
    const offer = await copyLinks.peek(env, code);
    const title = `Get a copy of ${offer.name}`;
    const description = offer.about || `${offer.from_username} is giving you a copy of ${offer.name}.`;
    return { title, description, head: linkCard({ title, description, image: `${originOf(url.host)}/copy/${code}/icon.png` }) };
  } catch (error) {
    if (asCoreError(error)?.status === 404) return undefined;
    throw error;
  }
}

/** What to say of the page at `url`: null for an idea Explore does not have, undefined for any other address with no words of its own. */
async function aboutPage(env: Env, url: URL): Promise<About | null | undefined> {
  const copy = COPY.exec(url.pathname);
  if (copy) return aboutCopy(env, url, copy[1]);
  const explore = EXPLORE.exec(url.pathname);
  if (!explore) return Object.hasOwn(PAGES, url.pathname) ? PAGES[url.pathname] : undefined;
  const ideas = await (await env.ASSETS.fetch(new Request(new URL('/ideas.json', url)))).json<Idea[]>();
  const slug = explore[1];
  if (!slug)
    return {
      title: 'Explore',
      description: 'Ideas for apps made to order. Your agent builds any of these for you alone, and you keep it for as long as it is useful.',
      words: exploreWords(ideas, env.POLICIES === 'true'),
    };
  const idea = ideas.find((i) => i.slug === slug);
  if (!idea) return null;
  return {
    title: idea.page?.title ?? idea.name,
    description: idea.page?.description ?? idea.about,
    words: ideaWords(idea),
  };
}

/** The page as it stands until the script has the same screen ready: the super app's header, then the words. */
const standing = (words: Markup) =>
  html`<div id="page">
    <header class="bar">
      <a href="/" class="brand" aria-label="Handroll, your apps">${MARK}Handroll</a>
    </header>
    <main>${words}</main>
  </div>`;

/** The super app's page for `req` with its own title, description and address, a 404 for an idea Explore does not have, or null for an address that has none of its own. */
export async function describedPage(env: Env, req: Request): Promise<Response | null> {
  const url = new URL(req.url);
  const about = await aboutPage(env, url);
  if (about === undefined) return null;
  // The file's ETag stands for every page made from it, so it is neither asked about nor passed on.
  const whole = new Request(req);
  whole.headers.delete('If-None-Match');
  const shell = await env.ASSETS.fetch(whole);
  // The screen says there is no such page, and the status says so to a search engine, which would keep a 200.
  if (!about) {
    const missing = new Response(shell.body, { status: 404, headers: shell.headers });
    missing.headers.delete('ETag');
    return missing;
  }
  const words = about.words && String(await standing(about.words));
  const head = about.head && String(await about.head);
  const page = new HTMLRewriter()
    .on('title', {
      element: (e) => void e.setInnerContent(`${about.title} · Handroll`),
    })
    .on('meta[name="description"]', { element: (e) => void e.setAttribute('content', about.description) })
    // The screen reads the ideas as soon as it stands in for the words, so they are asked for while the script is on its way.
    .on('head', { element: (e) => void (words && e.append('<link rel="preload" href="/ideas.json" as="fetch" crossorigin />', { html: true })) })
    .on('head', { element: (e) => void (head && e.append(head, { html: true })) })
    .on('#app', { element: (e) => void (words && e.before(words, { html: true })) })
    .transform(shell);
  const out = new Response(page.body, page);
  out.headers.delete('ETag');
  // Without the query: a label such as `?ref=` is the same page. A header rather than a <link> in the page, where it
  // would stay as the app moves to other screens: a phone shares the address in the <link>, not the one on screen.
  out.headers.set('Link', `<${requestOrigin(req)}${url.pathname}>; rel="canonical"`);
  return out;
}

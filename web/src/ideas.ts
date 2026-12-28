import type { Device } from '../../src/contract';

// The ideas on Explore are content, not code: /ideas.json holds the words, /ideas/<slug>.svg the logo of each, and
// /tags.json the tags. All are static files, so adding one adds nothing to the super app's JavaScript.

/**
 * What Explore says above the ideas. An app here is made for one person and kept for as long as they want it:
 * that is the claim, so the words never call an app small or measure it against an app store.
 */
export const PITCH = {
  title: 'Made to order',
  line: 'From the budget app you pay for every month to the solitaire that stops for adverts. Your agent builds any of these for you alone, and you keep it for as long as it is useful.',
};

/** The shelves Explore sorts its ideas onto, in the order shown: the staples and the games first, then by how long an app is for. */
export const SHELVES = [
  { id: 'daily', label: 'For every day', line: 'The staples, with no adverts, changed whenever you ask.' },
  { id: 'fun', label: 'For fun', line: 'Games with nothing to sell you.' },
  { id: 'season', label: 'For a season', line: 'There while you need it, then gone.' },
  { id: 'keeps', label: 'For keeps', line: 'Yours for good, and nobody else’s.' },
] as const;
export type Shelf = (typeof SHELVES)[number]['id'];

/** A kind of app, which Explore filters by. `start` is a first message left for you to finish: "Make me a 3D game where ". */
export interface Tag {
  name: string;
  line: string;
  start: string;
}

/** `ask` is a first message for your agent, which you can change before asking. */
export interface Idea {
  slug: string;
  name: string;
  shelf: Shelf;
  /** The names of its tags, in the order of /tags.json. */
  tags: string[];
  about: string;
  gets: string[];
  /**
   * What its page says to someone who searched for this kind of app: the title and the description a search engine shows,
   * and paragraphs for the page. Only an idea that has it is in the sitemap: a page of its few lines alone has little to
   * be found by.
   */
  page?: { title: string; description: string; body: string[] };
  /** What the app can ask for once it is added; empty for none. The same as its example's grants, for an idea that has one. */
  devices: Device[];
  ask: string;
  /** The folder of `examples/` that holds this idea already built, which its page adds as it is. */
  example?: string;
}

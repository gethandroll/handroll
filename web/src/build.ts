// What this page knows about a newer build of itself on the server, and when it is safe to load it. A deploy changes
// the hashed file names the page links (see update.tsx, which finds out). The page then loads the new build the next
// time a screen is opened, when the screen being left is given up anyway, so nobody is asked to reload.

const DAY = 24 * 60 * 60 * 1000;

/** When this page first saw that the server has a newer build; null while it runs the build the server has. */
let since: number | null = null;
/** Requests that change something and are still on their way. */
let writes = 0;

/** The server has a newer build than this page runs. The first sighting counts; later ones change nothing. */
export const noteNewer = (now: number) => void (since ??= now);

/**
 * Whether opening a screen now should load the page from the server in place of a change of screen in the page.
 * Not while a change is still being sent, which the load would cut off, and not offline, where the load would end on
 * the offline page while the page as it is can still show what it has.
 */
export const loadNewer = (online: boolean) => since !== null && writes === 0 && online;

/** A newer build has been known for a day and no screen was opened in that time: the page says so (see update.tsx). */
export const overdue = (now: number) => since !== null && now - since >= DAY;

/** `fetch`, counting each request that is not a GET until it is answered or fails. */
export const counted =
  <A extends [input: any, init?: { method?: string }], R>(fetch: (...args: A) => Promise<R>) =>
  (...args: A): Promise<R> => {
    if ((args[1]?.method ?? 'GET').toUpperCase() === 'GET') return fetch(...args);
    writes++;
    return fetch(...args).finally(() => writes--);
  };

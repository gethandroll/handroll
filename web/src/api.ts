import type { hc } from 'hono/client';
// Made by `pnpm typecheck` (tsc), from the Worker's routes in src/super/api.ts.
import type { SuperApi } from '../../.types/src/super/api';
import { CHANGES_SESSION } from '../../src/saved-apps';
import { counted } from './build';
import { JSON_BODY, route } from './route';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body: any,
  ) {
    super(message);
  }
}

/** Fired when the server says the session is gone, so the shell can show the sign-in screen. */
export const SIGNED_OUT = 'handroll:signed-out';

/** The saved Apps screen (web/public/sw.js) goes: whoever is here next must not be shown it. */
export const forgetApps = async () => {
  try {
    await caches.delete('apps');
  } catch {}
};

// Every request the app makes. One that changes something is counted while it is on its way, so the page is not loaded
// afresh under it, and one that can change who is signed in takes the saved Apps screen with it (src/saved-apps.ts).
const write = counted((path: string, init?: RequestInit) => {
  const ask = () => fetch(path, init);
  return CHANGES_SESSION.test(path) ? forgetApps().then(ask).finally(forgetApps) : ask();
});

/** What Hono's typed client takes, less what `route` does not do: its URL helpers and WebSockets. */
type Client<T> = { [K in keyof T as K extends '$url' | '$path' | '$ws' ? never : K]: K extends `$${string}` ? T[K] : Client<T[K]> };

/** The super app's API, typed by its routes: a wrong path, method, body or field of the answer does not compile. */
export const api: Client<ReturnType<typeof hc<SuperApi>>> = route(write, '/s');

/** The body of a successful answer from `api`. */
type Answer<R> = R extends { json(): Promise<infer T> } ? T : never;

/**
 * The JSON of a successful answer, or an `ApiError` that says what went wrong in words for a screen. A 401 means
 * the session is gone, so the shell hears SIGNED_OUT. `read` takes something else than JSON from the answer.
 */
export async function send<R extends { ok: boolean; status: number; json(): Promise<unknown> }, T = Answer<R>>(
  request: Promise<R>,
  read: (res: R) => Promise<unknown> = (res) => res.json(),
): Promise<T> {
  const res = await request.catch(() => {
    // It never reached the server (no connection, say): the browser's own words, like "Failed to fetch", are not for a screen.
    throw new ApiError(0, 'Could not reach Handroll. Check your connection and try again.', null);
  });
  const json = (await (res.ok ? read(res) : res.json()).catch(() => null)) as any;
  if (!res.ok) {
    if (res.status === 401) dispatchEvent(new Event(SIGNED_OUT));
    throw new ApiError(res.status, json?.error?.message ?? 'Something went wrong. Try again.', json);
  }
  return json;
}

/** The text of one file of a publish that waits; null when the connection dropped on the way. */
export const pinnedText = (id: string, path: string): Promise<string | null> =>
  send(api.approvals[':id'].file.$get({ param: { id }, query: { path } }), (res) => res.text());

/** A request outside the typed API (sign-in under /auth, and static files), answered as `send` answers. */
export const call = <T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> =>
  send(
    write(path, {
      method,
      headers: body === undefined ? undefined : JSON_BODY,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  ) as Promise<T>;

export const get = {
  me: () => send(api.me.$get()),
  apps: () => send(api.apps.$get()).then((r) => r.apps),
  app: (ref: string) => send(api.apps[':ref'].$get({ param: { ref } })),
  run: (app: string, run: string) => send(api.apps[':id'].runs[':run'].$get({ param: { id: app, run } })),
  pending: () => send(api.approvals.$get({ query: { status: 'pending' } })).then((r) => r.approvals),
  approval: (id: string) => send(api.approvals[':id'].$get({ param: { id } })),
  events: (app?: string | null, cursor?: number | null) =>
    send(api.events.$get({ query: { limit: '50', app: app || undefined, cursor: cursor ? String(cursor) : undefined } })),
  trash: (id: string, cursor?: string | null) => send(api.apps[':id'].trash.$get({ param: { id }, query: { cursor: cursor || undefined } })),
  gates: () => send(api.settings.gates.$get()),
  agents: () => send(api.agents.$get()).then((r) => r.agents),
  push: () => send(api.push.$get()),
  passkeys: () => send(api.passkeys.$get()).then((r) => r.passkeys),
  /** `redirect_url` is the address a service sends the owner back to when they connect it. */
  services: () => send(api.secrets.$get()),
  keys: () => get.services().then((r) => r.keys),
  requests: (id: string) => send(api.apps[':id'].egress.$get({ param: { id } })).then((r) => r.requests),
  feedback: () => send(api.feedback.$get()).then((r) => r.feedback),
};

/** "Remove": the owner removes one of an app's routines, by its name. */
export const removeRoutine = (app: string, routine: string) => send(api.apps[':id'].routines.remove.$post({ param: { id: app }, json: { routine } }));
/** Another agent asked to do it: the owner takes a routine from its agent, so any agent may claim it. */
export const releaseRoutine = (app: string, routine: string) => send(api.apps[':id'].routines.release.$post({ param: { id: app }, json: { routine } }));

type Loaded<F extends (...args: any[]) => Promise<unknown>> = Awaited<ReturnType<F>>;
/** `username` is '' for an account that has yet to pick one. `first_run`: there is no user yet. */
export type Me = Extract<Loaded<typeof get.me>, { signed_in: true }>;
/** What `/s/me` says to someone signed out. */
export type Visitor = Extract<Loaded<typeof get.me>, { signed_in: false }>;
/**
 * `opens`: the web app that takes a first message in its address, by where the agent was connected from. `routines`:
 * what it holds, each with its app's id to group by and its name to show.
 */
export type Agent = Loaded<typeof get.agents>[number];
/** `current`: this browser signed in with it. */
export type Passkey = Loaded<typeof get.passkeys>[number];
/** A saved key for another service, or a connection to one, and the apps allowed to use it. Never the key itself. */
export type SavedKey = Loaded<typeof get.keys>[number];

// What an app host needs before it does any work: the app at the address, who the cookie's token is, and what the app
// lets that actor reach. They are read in one D1 batch, one call where three were.
import type { Actor } from '../contract';
import { accessBySlug, accessOf, type AccessRow } from './access';
import { appBySlugStatement, appBySlug, appOfRow } from './apps';
import { appTokenBySlug, sha256Hex, usedAppToken, type AppTokenRow } from './auth';
import { crossing } from './db';

type AppRow = Parameters<typeof appOfRow>[1];
export type HostedApp = NonNullable<Awaited<ReturnType<typeof appBySlug>>>;
export type AppContext = { app: HostedApp; actor: Extract<Actor, { type: 'app' | 'preview' }> | null };

/**
 * The app at `<slug>--<username>` and the actor the app cookie's `token` stands for. Null when there is no such app,
 * or its owner is suspended. The actor is null for a token that is revoked, expired or another app's. Called only
 * with a cookie: a request with none is a stranger, and what is stored is not read for a stranger.
 *
 * The app, the token and the app's access are read in one batch, which D1 runs as one transaction: the token is
 * checked against the very app row it came with, and the actor's `access` is never older than the request. The
 * once-a-day `last_used` write is a separate call, as for any token.
 */
export async function appContext(env: Env, token: string, slug: string, username: string): Promise<AppContext | null> {
  const hash = await sha256Hex(token);
  const [appResult, tokenResult, accessResult] = await crossing(env, 'context.app').batch([
    appBySlugStatement(env, slug, username),
    appTokenBySlug(env, hash, slug, username),
    accessBySlug(env, slug, username),
  ]);
  const app = await appOfRow(env, appResult!.results[0] as AppRow | undefined, username);
  if (!app) return null;
  const row = tokenResult!.results[0] as AppTokenRow | undefined;
  const access = accessOf(accessResult!.results[0] as AccessRow | undefined);
  if (!row || !access) return { app, actor: null };
  return { app, actor: { ...(await usedAppToken(env, hash, app.id, row)), access } };
}

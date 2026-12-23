// What an app host needs before it does any work: the app at the address, who the cookie's token is, and what the app
// lets that actor reach. They are read in one D1 batch, one call where three were.
import type { Actor, Platform } from '../contract';
import { accessBySlug, accessOf, type AccessRow, type OpenRow } from './access';
import { appGrantsOf, appBySlugStatement, appBySlug, appOfRow } from './apps';
import { appTokenBySlug, sha256Hex, usedAppToken, type AppTokenRow } from './auth';
import { crossing } from './db';

type AppRow = Parameters<typeof appOfRow>[1];
export type HostedApp = NonNullable<Awaited<ReturnType<typeof appBySlug>>>;
export type AppContext = { app: HostedApp; actor: Extract<Actor, { type: 'app' | 'preview' }>; open: OpenRow } | { app: HostedApp; actor: null };

/**
 * How long a Cloudflare location keeps the app it found at an address, or that it found none. Only the app's own row
 * is kept, which is the same whoever asks. The token and the app's access are read on every request, and their
 * statements check that the app is not in the trash and its owner neither suspended nor removed, so those changes hold
 * at once, and so do a change of the grants and a first publish, since an app never published is not kept. Files are read by version on every
 * request, so a later publish or rollback serves its files at once too. An address kept as empty still reads the
 * token, so a live token there means an app has since appeared and everything is read again. What may lag by this
 * long: the version a page names in its meta tag, and a new name, icon, accent or shortcuts.
 */
export const APP_LOOKUP_TTL_MS = 10_000;

// The Worker is typed with the DOM lib, which does not know the Workers default cache.
const lookups = (caches as unknown as { default: Cache }).default;
const lookupKey = (slug: string, username: string) => `https://app-lookups.invalid/${encodeURIComponent(slug)}/${encodeURIComponent(username)}`;

async function kept(slug: string, username: string): Promise<{ app: HostedApp | null } | undefined> {
  const hit = await lookups.match(lookupKey(slug, username)).catch(() => undefined);
  if (!hit) return undefined;
  const { until, app } = await hit.json<{ until: number; app: HostedApp | null }>();
  return until > Date.now() ? { app } : undefined;
}

async function keep(slug: string, username: string, app: HostedApp | null) {
  const body = JSON.stringify({ until: Date.now() + APP_LOOKUP_TTL_MS, app });
  const headers = { 'content-type': 'application/json', 'cache-control': `public, max-age=${APP_LOOKUP_TTL_MS / 1000}` };
  await lookups.put(lookupKey(slug, username), new Response(body, { headers })).catch(() => {});
}

/**
 * The app at `<slug>--<username>` and the actor the app cookie's `token` stands for. Null when there is no such app,
 * or its owner is suspended. The actor is null for a token that is revoked, expired or another app's, and for a member's
 * once they are out of the app (`memberIn` in src/core/auth.ts). Called only
 * with a cookie: a request with none is a stranger, and what is stored is not read for a stranger.
 *
 * The app comes from this location's kept lookup when there is one (see APP_LOOKUP_TTL_MS), else it is read in the
 * same batch as the token and the access. Either way the token and the access are one batch, so a kept address costs
 * the same whether or not it holds an app. A batch is one transaction, so the token and the access always describe the
 * same app; a live token of an app other than the kept one (or at an address kept as empty) means another app now holds
 * the address, and everything is read again. The once-a-day `last_used` write is a separate call, as for any token.
 */
export async function appContext(env: Env, token: string, slug: string, username: string, platform: Platform): Promise<AppContext | null> {
  const hash = await sha256Hex(token);
  const known = await kept(slug, username);
  if (known) {
    const [tokenResult, accessResult] = await crossing(env, 'context.app').batch([
      appTokenBySlug(env, hash, slug, username),
      accessBySlug(env, slug, username),
    ]);
    const row = tokenResult!.results[0] as AppTokenRow | undefined;
    const accessRow = accessResult!.results[0] as (AccessRow & OpenRow) | undefined;
    const access = accessOf(accessRow);
    if (!row || !accessRow || !access) return known.app && { app: known.app, actor: null };
    // The grants come with the access, never from the kept row: a phone that updated to the new worker within the time
    // would otherwise keep pages made with the old ones.
    if (known.app && row.app_id === known.app.id)
      return {
        app: { ...known.app, grants: appGrantsOf(accessRow.grants) },
        actor: { ...(await usedAppToken(env, hash, known.app.id, row, platform)), access },
        open: accessRow,
      };
  }
  const [appResult, tokenResult, accessResult] = await crossing(env, 'context.app').batch([
    appBySlugStatement(env, slug, username),
    appTokenBySlug(env, hash, slug, username),
    accessBySlug(env, slug, username),
  ]);
  const app = await appOfRow(env, appResult!.results[0] as AppRow | undefined, username);
  // An app never published is kept by no one, so its first publish shows at once.
  if (!app || app.live_version !== null) await keep(slug, username, app);
  if (!app) return null;
  const row = tokenResult!.results[0] as AppTokenRow | undefined;
  const accessRow = accessResult!.results[0] as (AccessRow & OpenRow) | undefined;
  const access = accessOf(accessRow);
  if (!row || !accessRow || !access) return { app, actor: null };
  return { app, actor: { ...(await usedAppToken(env, hash, app.id, row, platform)), access }, open: accessRow };
}

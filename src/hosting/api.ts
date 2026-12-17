import { Hono, type Context } from 'hono';
import { ATTACHMENT_TYPES, CoreError, type PushSubscriptionInput } from '../contract';
import { appErrors } from '../core/app-errors';
import { appUsage } from '../core/app-usage';
import { apps } from '../core/apps';
import { files, type ByteRange } from '../core/files';
import { push } from '../core/push';
import { records, scratchRecords } from '../core/records';
import type { HostingEnv } from './routes';

// /api on an app host: a thin layer over the records core. The core enforces scope.

/** The cookie's actor, if it is the right kind for this host: an installed-app token live, a preview token on preview. Read with the app, so it costs no call. */
export function actorOf(c: Context<HostingEnv>) {
  const actor = c.get('held');
  return actor && actor.type === (c.get('preview') ? 'preview' : 'app') ? actor : null;
}

export const apiRoutes = new Hono<HostingEnv>();

/** The records a request reads and writes: a preview's are the app's scratch, never the records the owner keeps. */
const store = (c: Context<HostingEnv>) => (c.get('actor').type === 'preview' ? scratchRecords : records);

apiRoutes.use('*', async (c, next) => {
  const actor = actorOf(c);
  if (!actor) throw new CoreError(401, 'unauthenticated', 'Open the app and confirm with your passkey first');
  c.set('actor', actor);
  await next();
  // A file sets its own: its id is its content, so a browser keeps it.
  if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store');
});

const body = (c: { req: { json<T>(): Promise<T> } }) => c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
const key = (c: { req: { header(name: string): string | undefined } }) => c.req.header('idempotency-key') || undefined;
const num = (v: string | undefined) => (v === undefined || v === '' ? undefined : Number(v));

/** Counts for the app's owner (src/core/app-usage.ts), after the answer: a count that fails is dropped, never the request. */
const later = (c: Context<HostingEnv>, count: Promise<void>) => c.executionCtx.waitUntil(count.catch((error) => console.warn('usage not counted', error)));

/** A record write; one the server refuses as invalid or stale is counted by kind, field and code before it is answered. */
async function write<T>(c: Context<HostingEnv>, kind: unknown, run: () => Promise<T>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof CoreError && (error.status === 422 || error.status === 409))
      later(c, appUsage.refused(c.env, c.get('actor'), c.get('app').id, kind, error));
    throw error;
  }
}

apiRoutes.get('/me', async (c) => {
  const actor = c.get('actor');
  const app = await apps.get(c.env, actor, c.get('app').id);
  return c.json({
    name: app.name,
    slug: app.slug,
    accent: app.accent,
    actor: { type: actor.type, name: actor.name },
    // `apps.get` already keeps from an installed app the kinds its grants do not name.
    kinds: app.kinds.map((k) => ({
      name: k.name,
      schema: k.schema,
      search_fields: k.search_fields,
      file_fields: k.file_fields ?? [],
      access: actor.type === 'app' ? app.grants.records[k.name] : 'write',
    })),
  });
});

apiRoutes.get('/records', async (c) => {
  const { kind, q, cursor, limit } = c.req.query();
  const appId = c.get('app').id;
  if (q !== undefined) {
    const found = await store(c).search(c.env, c.get('actor'), appId, { query: q, kind: kind || undefined, limit: num(limit) });
    if (found.records.length === 0) later(c, appUsage.emptySearch(c.env, c.get('actor'), appId, kind || undefined));
    return c.json(found);
  }
  return c.json(await store(c).list(c.env, c.get('actor'), appId, { kind: kind || undefined, cursor: cursor || undefined, limit: num(limit) }));
});

apiRoutes.get('/records/:id', async (c) => c.json(await store(c).get(c.env, c.get('actor'), c.get('app').id, c.req.param('id'))));

apiRoutes.post('/records', async (c) => {
  const { kind, data, id } = await body(c);
  const res = await write(c, kind, () =>
    store(c).put(
      c.env,
      c.get('actor'),
      c.get('app').id,
      [{ kind: kind as string, data: data as Record<string, unknown>, id: id as string | undefined }],
      key(c),
    ),
  );
  return c.json({ record: res.records[0], event_id: res.event_ids[0] }, 201);
});

apiRoutes.put('/records/:id', async (c) => {
  const { data, version } = await body(c);
  const actor = c.get('actor');
  const appId = c.get('app').id;
  const id = c.req.param('id');
  if (typeof version !== 'number') throw new CoreError(422, 'invalid', 'version is the version you read', { field: 'version' });
  const { kind } = await store(c).get(c.env, actor, appId, id);
  const res = await write(c, kind, () => store(c).put(c.env, actor, appId, [{ id, kind, data: data as Record<string, unknown>, version }], key(c)));
  return c.json({ record: res.records[0], event_id: res.event_ids[0] });
});

apiRoutes.delete('/records/:id', async (c) => {
  const version = num(c.req.query('version'));
  if (version === undefined || !Number.isInteger(version)) throw new CoreError(422, 'invalid', 'version is the version you read', { field: 'version' });
  return c.json(await write(c, undefined, () => store(c).remove(c.env, c.get('actor'), c.get('app').id, c.req.param('id'), version, key(c))));
});

apiRoutes.post('/undo', async (c) => {
  const { event_id } = await body(c);
  if (typeof event_id !== 'number') throw new CoreError(422, 'invalid', 'event_id is the number a write returned', { field: 'event_id' });
  return c.json(await store(c).undo(c.env, c.get('actor'), c.get('app').id, event_id));
});

// An error the app's page met, from the data client: kept for the owner's agents (src/core/app-errors.ts).
apiRoutes.post('/errors', async (c) => {
  await appErrors.report(c.env, c.get('actor'), c.get('app').id, (await body(c)).errors);
  return c.body(null, 204);
});

// Uses the app's pages name with handroll.count, for the owner's agents (src/core/app-usage.ts).
apiRoutes.post('/usage', async (c) => {
  await appUsage.count(c.env, c.get('actor'), c.get('app').id, (await body(c)).counts);
  return c.body(null, 204);
});

// Notifications for this app on this device. The installed-app token only: a preview has no service worker, so core refuses it.
apiRoutes.get('/push', async (c) => c.json({ public_key: c.env.VAPID_PUBLIC_KEY, devices: await push.list(c.env, c.get('actor'), c.get('app').id) }));
apiRoutes.post('/push', async (c) =>
  c.json(await push.subscribe(c.env, c.get('actor'), c.get('app').id, (await body(c)) as unknown as PushSubscriptionInput), 201),
);
apiRoutes.delete('/push', async (c) => {
  await push.unsubscribe(c.env, c.get('actor'), c.get('app').id, (await body(c)).endpoint as string);
  return c.json({ ok: true });
});

// ---- files on records ----

apiRoutes.put('/files/:id', async (c) => {
  const length = c.req.header('content-length');
  const { file, created } = await files.put(c.env, c.get('actor'), c.get('app').id, {
    id: c.req.param('id'),
    kind: c.req.query('kind') ?? '',
    type: c.req.header('content-type') ?? '',
    length: length !== undefined && /^\d+$/.test(length) ? Number(length) : null,
    body: c.req.raw.body ?? new Blob([]).stream(),
  });
  return c.json({ file }, created ? 201 : 200);
});

/** The one range a `Range` header asks for, or undefined for no header or one that is not a single `bytes=start-end?`. */
function rangeOf(header: string | undefined): ByteRange | undefined {
  const match = /^bytes=(\d+)-(\d*)$/.exec(header?.trim() ?? '');
  if (!match) return undefined;
  const start = Number(match[1]);
  const end = match[2] === '' ? undefined : Number(match[2]);
  return end !== undefined && end < start ? undefined : { start, end };
}

/** True when `If-None-Match` names this file's tag, or is `*`. A proxy that compresses may have weakened the tag (`W/"…"`). */
const sameTag = (header: string | undefined, etag: string) =>
  (header ?? '').split(',').some((tag) => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === etag);

// Hono answers HEAD with the GET handler's headers and no body. The bytes are never cached at the edge: they are the
// owner's, and this route has already checked the cookie that reads them.
apiRoutes.get('/files/:id', async (c) => {
  let found;
  try {
    found = await files.get(c.env, c.get('actor'), c.get('app').id, c.req.param('id'), rangeOf(c.req.header('range')));
  } catch (error) {
    if (error instanceof CoreError && error.status === 416) return c.json(error.toJSON(), 416, { 'content-range': `bytes */${error.detail.size}` });
    throw error;
  }
  const { file, body, range } = found;
  const etag = `"${file.id}"`;
  const headers: Record<string, string> = {
    'content-type': file.content_type,
    etag,
    'cache-control': 'private, max-age=31536000, immutable',
    'content-security-policy': "default-src 'none'; sandbox",
    'x-content-type-options': 'nosniff',
  };
  if (!(ATTACHMENT_TYPES as readonly string[]).includes(file.content_type)) headers['content-disposition'] = 'attachment';
  if (sameTag(c.req.header('if-none-match'), etag)) {
    await body.cancel();
    return c.body(null, 304, headers);
  }
  const length = range ? range.end - range.start + 1 : file.size;
  headers['content-length'] = String(length);
  if (range) headers['content-range'] = `bytes ${range.start}-${range.end}/${range.total}`;
  if (c.req.method === 'HEAD') {
    await body.cancel();
    return c.body(null, range ? 206 : 200, headers);
  }
  return c.body(body, range ? 206 : 200, headers);
});

apiRoutes.all('*', (c) => c.json(new CoreError(404, 'not_found', 'No such API path').toJSON(), 404));

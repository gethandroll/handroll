import { Hono, type Context } from 'hono';
import { jsonBody } from '../body';
import { ATTACHMENT_TYPES, CoreError, LIMITS, type PushSubscriptionInput } from '../contract';
import { appErrors } from '../core/app-errors';
import { appUsage } from '../core/app-usage';
import { appCookie, auth, sha256Hex } from '../core/auth';
import { files, type ByteRange } from '../core/files';
import { idle, staleOpen } from '../core/idle';
import { push } from '../core/push';
import { changesSince, lastChange, records, scratchRecords } from '../core/records';
import { reports } from '../core/reports';
import { sharing } from '../core/sharing';
import { readRunCookie } from '../preview-run';
import type { HostingEnv } from './routes';
import { notModified } from './serve';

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
  // A played preview's clock stamps its writes in the scratch. Only the preview actor of this host gets one.
  const { clock, readOnly } = actor.type === 'preview' ? readRunCookie(c.req.raw) : { clock: 0, readOnly: false };
  // A page opened only to be measured leaves the scratch as the play left it, whatever the app does as it starts.
  if (readOnly && !['GET', 'HEAD'].includes(c.req.method)) throw new CoreError(403, 'forbidden', 'This page is only being looked at, so it can write nothing');
  c.set('actor', actor.type === 'preview' && clock ? { ...actor, clock } : actor);
  // Who this cookie stands for, so the service worker knows whose changes wait on the device. One it sends later names
  // who made it, and is refused when somebody else has signed in there since.
  const person = (actor.type === 'app' && actor.member) || actor.owner;
  const by = c.req.header('handroll-by');
  if (by !== undefined && by !== person) {
    c.header('handroll-person', person);
    return c.json(new CoreError(409, 'conflict', 'Somebody else is signed in on this device now').toJSON(), 409);
  }
  const began = Date.now();
  await next();
  c.header('handroll-person', person);
  // When this was read, for the service worker: it keeps answers, and tells the later of two by no clock but this one.
  c.header('handroll-at', `${began}-${Date.now()}`);
  // A file sets its own: its id is its content, so a browser keeps it.
  if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store');
  // Someone besides the owner is in the app now, as read with the token: the data client then asks for changes.
  if (c.get('open')?.shared) c.header('handroll-shared', '1');
});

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

// `people` names whose ids a record's `created_by` and `updated_by` hold: the owner first, whose id is null, then everyone
// who has been in the app, those who left marked so. `me` is the one holding this cookie.
apiRoutes.get('/me', async (c) => {
  const actor = c.get('actor');
  const app = c.get('app');
  const { name, accent } = c.get('open')!;
  const members = await sharing.names(c.env, app.id);
  const people = [{ id: null, name: c.get('address').user, left: false }, ...members];
  const member = actor.type === 'app' ? actor.member : undefined;
  return c.json({
    name,
    slug: app.slug,
    accent,
    actor: { type: actor.type, name: actor.name },
    me: member ? { id: member, name: members.find((p) => p.id === member)?.name ?? '' } : { id: null, name: people[0]!.name },
    people,
    // Read with the token. An installed app is not told of the kinds its grants do not name.
    kinds: (actor.access?.kinds ?? [])
      .filter((k) => actor.type !== 'app' || k.name in app.grants.records)
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .map((k) => ({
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
    const found = await store(c).search(c.env, c.get('actor'), appId, { query: q, kind: kind || undefined, cursor: cursor || undefined, limit: num(limit) });
    if (found.records.length === 0 && !cursor) later(c, appUsage.emptySearch(c.env, c.get('actor'), appId, kind || undefined));
    return c.json(found);
  }
  return c.json(await store(c).list(c.env, c.get('actor'), appId, { kind: kind || undefined, cursor: cursor || undefined, limit: num(limit) }));
});

apiRoutes.get('/records/:id', async (c) => c.json(await store(c).get(c.env, c.get('actor'), c.get('app').id, c.req.param('id'))));

apiRoutes.post('/records', async (c) => {
  const { kind, data, id } = await jsonBody(c);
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
  const { data, version } = await jsonBody(c);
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

// The newest record change the app may read, by its event's id, which only rises: an open shared app asks every few
// seconds and reads again when it did. With `after`, the number it knows, `ids` are the changes since,
// so that it tells its own from others'. With `LIMITS.changes_ids` or more there are none, and it reads again.
apiRoutes.get('/changes', async (c) => {
  const after = num(c.req.query('after'));
  if (after === undefined) return c.json({ last: await lastChange(c.env, c.get('actor'), c.get('app').id) });
  if (!Number.isSafeInteger(after) || after < 0) throw new CoreError(422, 'invalid', 'after is the number an earlier answer gave', { field: 'after' });
  const ids = await changesSince(c.env, c.get('actor'), c.get('app').id, after, LIMITS.changes_ids);
  return c.json({ last: ids[0] ?? after, ...(ids.length < LIMITS.changes_ids && { ids }) });
});

// A whole kind, a page at a time, then what changed in it: for the service worker, which keeps it on the device, and for
// a page with none.
apiRoutes.get('/changed', async (c) => {
  const { kind = '', after } = c.req.query();
  return c.json(await store(c).changed(c.env, c.get('actor'), c.get('app').id, { kind, after }));
});

apiRoutes.post('/undo', async (c) => {
  const { event_id } = await jsonBody(c);
  if (typeof event_id !== 'number') throw new CoreError(422, 'invalid', 'event_id is the number a write returned', { field: 'event_id' });
  return c.json(await store(c).undo(c.env, c.get('actor'), c.get('app').id, event_id));
});

// An error the app's page met, from the data client: kept for the owner's agents (src/core/app-errors.ts).
apiRoutes.post('/errors', async (c) => {
  await appErrors.report(c.env, c.get('actor'), c.get('app').id, (await jsonBody(c)).errors);
  return c.body(null, 204);
});

// The page came into view, said by the data client on each load and each return: the app was opened. Only this counts it,
// and only this wakes an app that sleeps. A preview, mostly an agent checking its work, does neither. The answer says whether
// the owner has the app in Review mode, which is never so for a preview or for a member, who sends no report. Its `last`
// is the newest change as the page reads its records, which what GET /changes says later is compared with.
apiRoutes.post('/opened', async (c) => {
  const app = c.get('app');
  const open = c.get('open');
  const now = Date.now();
  const [last] = await Promise.all([
    lastChange(c.env, c.get('actor'), app.id),
    auth.opened(c.env, appCookie(c.req.raw)!, app.id), // the actor came from this cookie
  ]);
  if (c.get('actor').type === 'app' && open && staleOpen(open, now)) await idle.wake(c.env, app.owner, app.id, now);
  const actor = c.get('actor');
  return c.json({ review_mode: actor.type === 'app' && !actor.member && actor.access?.review_mode === true, last });
});

// What the owner sends from the app in Review mode (src/core/reports.ts).
apiRoutes.post('/reports', async (c) => c.json(await reports.add(c.env, c.get('actor'), c.get('app').id, await jsonBody(c)), 201));

// Uses the app's pages name with handroll.count, for the owner's agents (src/core/app-usage.ts).
apiRoutes.post('/usage', async (c) => {
  await appUsage.count(c.env, c.get('actor'), c.get('app').id, (await jsonBody(c)).counts);
  return c.body(null, 204);
});

// Notifications for this app on this device. The installed-app token only: a preview has no notifications, so core refuses it.
apiRoutes.get('/push', async (c) => c.json({ public_key: c.env.VAPID_PUBLIC_KEY, devices: await push.list(c.env, c.get('actor'), c.get('app').id) }));
apiRoutes.post('/push', async (c) =>
  c.json(
    await push.subscribe(
      c.env,
      c.get('actor'),
      c.get('app').id,
      (await jsonBody(c)) as unknown as PushSubscriptionInput,
      await sha256Hex(appCookie(c.req.raw)!), // the actor came from this cookie
    ),
    201,
  ),
);
apiRoutes.delete('/push', async (c) => {
  await push.unsubscribe(c.env, c.get('actor'), c.get('app').id, (await jsonBody(c)).endpoint as string);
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
  };
  if (!(ATTACHMENT_TYPES as readonly string[]).includes(file.content_type)) headers['content-disposition'] = 'attachment';
  if (notModified(c, file.id)) {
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

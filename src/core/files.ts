// Files on records. The bytes are in R2 at `att/<owner>/<id>`, one object a file and never shared, so a person's photo
// can be deleted. The row is `record_files` (migrations/0001_init.sql): it is written before the bytes and marked
// `stored` after them, so a stop anywhere between leaves a row the sweep finds, and the sweep's removal deletes any
// object written under it.
import { ATTACHMENT_TYPES, CoreError, LIMITS, type Actor, type FileView } from '../contract';
import { quotaRefused } from './apps';
import { newcomerGuard, newcomerRefused } from './newcomers';
import { batchAs } from './auth';
import { crossing, owned } from './db';
import { quota } from './quota';
import { countWrite } from './ratelimit';
import { access, loadApp, memberOf, reachRecords, type AppCtx } from './records';

/** The R2 key of one owner's file. */
export const key = (owner: string, id: string) => `att/${owner}/${id}`;

export interface PutInput {
  id: string;
  kind: string;
  /** The request's `content-type`, parameters and all. */
  type: string;
  /** The request's `content-length`, or null, which is refused with 411. */
  length: number | null;
  body: ReadableStream;
  /** The write rate has counted this file already, with the call that asked for it. */
  counted?: boolean;
}

/** A byte range as the `Range` header asks for it: `end` is the last byte, inclusive, and left out means to the end. */
export interface ByteRange {
  start: number;
  end?: number;
}

export interface FilesCore {
  /**
   * Keeps the bytes under the owner and the id. `created` is false for a repeat of an id with the same bytes; the route
   * answers 201 when `created`, else 200.
   */
  put(env: Env, actor: Actor, appId: string, input: PutInput): Promise<{ file: FileView; created: boolean }>;
  /**
   * The file and its bytes. `range` is null for the whole file. A range that starts at or past the end is a 416
   * `range`. The route uses the file's id as the ETag.
   */
  get(
    env: Env,
    actor: Actor,
    appId: string,
    id: string,
    range?: ByteRange,
  ): Promise<{ file: FileView; body: ReadableStream; range: { start: number; end: number; total: number } | null }>;
  /** Removes rows never stored after an hour and rows no record claimed after 8 days, then deletes each waiting removal's object. */
  sweep(env: Env, now: number): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** How long a file may wait for its bytes, and for a record to claim it, before the sweep removes it. */
const UNSTORED_FOR = HOUR;
const UNCLAIMED_FOR = 8 * DAY;
/** The rows and the removals one sweep takes on, so a run stays within a Worker's subrequests; the cron comes back for the rest. */
const SWEEP_BATCH = 500;

interface Row {
  app_id: string;
  kind: string;
  size: number;
  content_type: string;
  record_id: string | null;
  sha256: string | null;
  stored: number | null;
}

const view = (id: string, row: Pick<Row, 'kind' | 'size' | 'content_type' | 'record_id'>): FileView => ({
  id,
  kind: row.kind,
  size: row.size,
  content_type: row.content_type,
  record_id: row.record_id,
});

/** The type a file is kept as: the request's, without its parameters, when it is one we show; else a download. */
function typeOf(type: string) {
  const bare = type.split(';')[0]!.trim().toLowerCase();
  return (ATTACHMENT_TYPES as readonly string[]).includes(bare) ? bare : 'application/octet-stream';
}

function need(actor: Actor, ctx: AppCtx, kind: string, level: 'read' | 'write') {
  const a = access(actor, ctx, kind);
  if (a === 'none' || (level === 'write' && a === 'read'))
    throw new CoreError(403, 'forbidden', `this ${actor.type === 'script' ? 'script' : 'app'} may not ${level} ${kind}`);
}

const tooLarge = (length: number) =>
  new CoreError(
    413,
    'too_large',
    `This file is ${length} bytes, and one file on a record may be at most ${LIMITS.attachment_bytes / 1_000_000} MB. Make it smaller first.`,
    { limit: LIMITS.attachment_bytes },
  );

const conflict = (id: string) =>
  new CoreError(409, 'conflict', `The file id ${id} is already used by another file. Make a fresh UUID for this one and upload it again.`);

const notFound = (id: string) => new CoreError(404, 'not_found', `no file ${id}`);

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * The body as it passes, with its sha-256 once it has ended. More bytes than `length` said, or fewer, fail the stream,
 * and `refusal` is then the error to answer with.
 */
function measured(body: ReadableStream, length: number) {
  // Workers has DigestStream only on `crypto`, which the DOM's types also declare, without it.
  const digest = new (crypto as unknown as { DigestStream: typeof DigestStream }).DigestStream('SHA-256');
  const hashing = digest.getWriter();
  let seen = 0;
  let refusal: CoreError | null = null;
  const refuse = (error: CoreError) => {
    refusal = error;
    throw error;
  };
  const stream = body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      async transform(chunk, controller) {
        seen += chunk.byteLength;
        if (seen > length)
          refuse(new CoreError(413, 'too_large', `The body is longer than its content-length of ${length} bytes. Send it again with its true length.`));
        await hashing.write(chunk);
        controller.enqueue(chunk);
      },
      async flush() {
        if (seen < length) refuse(new CoreError(400, 'bad_request', `The body ended after ${seen} bytes; its content-length said ${length}. Send it again.`));
        await hashing.close();
      },
    }),
  );
  return { stream, sha256: async () => hex(await digest.digest), refusal: () => refusal };
}

export const put: FilesCore['put'] = async (env, actor, appId, input) => {
  const { id, kind, length } = input;
  if (length === null) throw new CoreError(411, 'length_required', 'An upload needs a content-length: send the file whole, not in chunks.');
  if (length > LIMITS.attachment_bytes) throw tooLarge(length);
  if (!UUID.test(id)) throw new CoreError(400, 'bad_request', 'A file id must be a UUID the page makes, as it makes a record id.');
  const ctx = await loadApp(env, actor, appId);
  need(actor, ctx, kind, 'write');
  if (!ctx.kinds.has(kind)) throw new CoreError(422, 'invalid', `unknown kind "${kind}"`, { field: 'kind' });
  if (!input.counted) await countWrite(env, actor);
  const contentType = typeOf(input.type);
  const owner = actor.owner;
  const db = owned(env, owner);

  // Another owner's id is not seen here: its insert below fails on the primary key instead.
  const row = await db
    .prepare('SELECT app_id, kind, size, content_type, record_id, sha256, stored FROM record_files WHERE id = ?1 AND owner = ?2')
    .bind(id, owner)
    .first<Row>();
  if (row && (row.app_id !== appId || row.kind !== kind)) throw conflict(id);

  const body = measured(input.body, length);
  if (row?.stored) {
    // A repeat, such as a queued upload sent again: the same bytes are answered as they were, other bytes are refused.
    try {
      await body.stream.pipeTo(new WritableStream());
    } catch (error) {
      throw body.refusal() ?? error;
    }
    if ((await body.sha256()) !== row.sha256) throw conflict(id);
    return { file: view(id, row), created: false };
  }

  // The row first, with the size the request declared, so the quota counts it before any byte is kept. A row left
  // unstored by an earlier try is taken over, with a fresh hour before the sweep. A removal still waiting for this key
  // is dropped, so it cannot delete the object about to be written.
  const now = Date.now();
  const claim = row
    ? db
        .prepare('UPDATE record_files SET size = ?3, content_type = ?4, created = ?5 WHERE id = ?1 AND owner = ?2 AND stored IS NULL')
        .bind(id, owner, length, contentType, now)
    : db
        .prepare('INSERT INTO record_files (id, owner, app_id, kind, size, content_type, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
        .bind(id, owner, appId, kind, length, contentType, now);
  try {
    await batchAs(env, owner, appId, memberOf(actor), [
      claim,
      db.prepare('DELETE FROM file_removals WHERE key = ?1').bind(key(owner, id)),
      ...(await quota.attachmentsGuard(env, owner)),
      newcomerGuard(env, owner, 500, now), // the row; the bytes are in R2
    ]);
  } catch (error) {
    const refused = quotaRefused(error) ?? newcomerRefused(error, now);
    if (refused) throw refused;
    // The id is another owner's, or a file of this owner's sent twice at once.
    if (String(error).includes('UNIQUE')) throw conflict(id);
    throw error;
  }

  // R2 needs the length of a stream up front; FixedLengthStream gives it, and fails if the body does not match it.
  try {
    await env.FILES.put(key(owner, id), body.stream.pipeThrough(new FixedLengthStream(length)));
  } catch (error) {
    throw body.refusal() ?? error;
  }

  // A member let out while the bytes were on their way: the row stays unstored, and the sweep takes it and the object.
  const [marked] = await batchAs(env, owner, appId, memberOf(actor), [
    db.prepare('UPDATE record_files SET stored = ?3, sha256 = ?4 WHERE id = ?1 AND owner = ?2').bind(id, owner, Date.now(), await body.sha256()),
  ]);
  if (!marked!.meta.changes) {
    // The sweep took the row while the bytes were on their way: nothing would ever delete this object. A plain error is
    // a 500, so a queued upload is sent again and starts over.
    await env.FILES.delete(key(owner, id));
    throw new Error(`The file ${id} was removed while its bytes were being stored. Send it again.`);
  }
  return { file: { id, kind, size: length, content_type: contentType, record_id: row?.record_id ?? null }, created: true };
};

export const get: FilesCore['get'] = async (env, actor, appId, id, range) => {
  const ctx = await loadApp(env, actor, appId);
  // With the app's agent switch off a preview, which acts as the agent, gets no file at all, before its row or its bytes
  // are read: an unclaimed file a preview uploaded cannot be told from one a member uploaded, since a scratch record
  // claims none.
  reachRecords(actor, ctx);
  const row = await owned(env, actor.owner)
    .prepare('SELECT kind, size, content_type, record_id FROM record_files WHERE id = ?1 AND owner = ?2 AND app_id = ?3 AND stored IS NOT NULL')
    .bind(id, actor.owner, appId)
    .first<Pick<Row, 'kind' | 'size' | 'content_type' | 'record_id'>>();
  if (!row) throw notFound(id);
  need(actor, ctx, row.kind, 'read');
  let span: { start: number; end: number; total: number } | null = null;
  if (range) {
    const end = Math.min(range.end ?? row.size - 1, row.size - 1);
    if (range.start >= row.size || end < range.start)
      throw new CoreError(416, 'range', `The file is ${row.size} bytes; ask for a range that starts before its end.`, { size: row.size });
    span = { start: range.start, end, total: row.size };
  }
  const object = await env.FILES.get(key(actor.owner, id), span ? { range: { offset: span.start, length: span.end - span.start + 1 } } : undefined);
  if (!object) throw notFound(id);
  return { file: view(id, row), body: object.body, range: span };
};

/**
 * The rows the sweep removes, given the parameters that hold the two cut-offs. A claimed file is never one of them, at
 * any age: its record holds it until a purge.
 */
const swept = (unclaimed: string, unstored: string) => `record_id IS NULL AND (created < ${unclaimed} OR (stored IS NULL AND created < ${unstored}))`;

export const sweep: FilesCore['sweep'] = async (env, now) => {
  const db = crossing(env, 'files.sweep');
  const unclaimed = now - UNCLAIMED_FOR;
  const unstored = now - UNSTORED_FOR;
  const { results: rows } = await db
    .prepare(`SELECT id FROM record_files WHERE ${swept('?1', '?2')} LIMIT ${SWEEP_BATCH}`)
    .bind(unclaimed, unstored)
    .all<{ id: string }>();
  if (rows.length) {
    // The batch names the condition again, so a file a record claimed since the read is neither deleted nor removed.
    const ids = JSON.stringify(rows.map((r) => r.id));
    await db.batch([
      db
        .prepare(
          `INSERT INTO file_removals (key, at) SELECT 'att/' || owner || '/' || id, ?4 FROM record_files
           WHERE id IN (SELECT value FROM json_each(?1)) AND ${swept('?2', '?3')} ON CONFLICT (key) DO NOTHING`,
        )
        .bind(ids, unclaimed, unstored, now),
      db.prepare(`DELETE FROM record_files WHERE id IN (SELECT value FROM json_each(?1)) AND ${swept('?2', '?3')}`).bind(ids, unclaimed, unstored),
    ]);
  }

  const { results: removals } = await db.prepare(`SELECT key FROM file_removals ORDER BY at LIMIT ${SWEEP_BATCH}`).all<{ key: string }>();
  if (!removals.length) return;
  const keys = removals.map((r) => r.key);
  try {
    await env.FILES.delete(keys);
  } catch (error) {
    // The removals stay, and the next run tries them again.
    console.error('files.sweep: R2 delete failed', error);
    return;
  }
  await db.prepare('DELETE FROM file_removals WHERE key IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(keys)).run();
};

export const files = { key, put, get, sweep };

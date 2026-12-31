// Content-addressed bytes in R2 under blobs/<sha-256 hex>. Written once, shared by every version and app with the same content.
//
// Bytes no `app_files` row names are deleted by the cron's `sweep`, `BLOB_GRACE_MS` after they stopped being named. The sweep looks only at
// `blob_marks` (migrations/0001_init.sql): `put` marks a blob before it stores it, and triggers on `app_files`
// mark one whenever a row stops naming it. So bytes written for a batch that never commits are found, and bytes a
// batch is about to name are never deleted: the put renewed their mark, and a batch commits long before the grace
// period runs out.
//
// R2 cannot delete on a condition, so the sweep and a put meet in D1, which runs one statement at a time. The sweep
// claims a blob with a deadline (`claimed`) in the statement that finds it unnamed and its mark old; it deletes only
// while well inside that deadline. A put renews the mark in one statement that also reads `claimed`: when a claim is
// still open it waits for the deadline, after which no delete can land, and only then looks for the bytes and stores
// them if they are gone. Either the put's mark comes first, and the sweep cannot claim the blob, or the claim does,
// and the put waits it out.
import type { BlobsCore } from '../contract';
import { crossing } from './db';

/**
 * How long bytes are kept after the last file that named them went, or after their last put. Longer than D1 Time
 * Travel's 30 days: a restore to any point it reaches brings back `app_files` rows, and their bytes must still be in R2.
 * The privacy note says files stay "up to 32 days": this, plus the cron's ticks.
 */
export const BLOB_GRACE_MS = 31 * 24 * 3_600_000;
/**
 * How long a sweep's claim lasts, and how much of it must be left for the sweep to start its delete: a delete starts
 * in the claim's first 30 seconds, so it would have to take over four minutes to land after a put that waited the
 * claim out. A put meets a claim only when bytes nothing named for the whole grace period are written again in the
 * same minute the sweep takes them.
 */
const CLAIM_MS = 5 * 60_000;
const CLAIM_MARGIN_MS = CLAIM_MS - 30_000;
/** Blobs one sweep takes on: R2 deletes at most 1,000 keys a call. Also the page of the pass over the bucket. */
const SWEEP_BATCH = 500;

const key = (blob: string) => `blobs/${blob}`;
const hex = (digest: ArrayBuffer) => Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');

export const blobs: BlobsCore = {
  async name(bytes) {
    return hex(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  },

  async put(env, bytes, named) {
    const blob = named ?? (await blobs.name(bytes));
    const claimed = await crossing(env, 'blobs.put')
      .prepare(
        'INSERT INTO blob_marks (blob, at, size) VALUES (?, ?, ?) ON CONFLICT (blob) DO UPDATE SET at = excluded.at, size = excluded.size, found = NULL RETURNING claimed',
      )
      .bind(blob, Date.now(), bytes.byteLength)
      .first<number | null>('claimed');
    const wait = (claimed ?? 0) - Date.now();
    if (wait > 0) await new Promise((done) => setTimeout(done, wait));
    if (!(await env.FILES.head(key(blob)))) await env.FILES.put(key(blob), bytes);
    return { blob, size: bytes.byteLength };
  },

  async get(env, blob, range) {
    return (await env.FILES.get(key(blob), { range }))?.body ?? null;
  },

  async sweep(env, now) {
    await sweep(env, now).catch((error: unknown) => console.error('blobs.sweep failed', error)); // the next tick tries again
  },
};

/**
 * One page of the pass over the bucket: each blob there that no file names and that carries no mark is marked as found
 * now, with its size. A blob a file names is left alone, and should the file go, its trigger marks it. When the
 * listing ends the next pass starts from the top, so bytes an older Worker stored unmarked are found too.
 */
async function pass(env: Env, db: ReturnType<typeof crossing>, now: number, cursor: string | null) {
  const list = () => env.FILES.list({ prefix: 'blobs/', limit: SWEEP_BATCH, ...(cursor ? { cursor } : {}) });
  // A listing that fails twice in a row on a cursor may be failing on the cursor itself, which R2 might no longer
  // take: the next tick starts the pass from the top. One that fails once, or without a cursor, keeps its place.
  const page = await list().catch(() =>
    list().catch(async (error: unknown) => {
      if (cursor)
        await db
          .prepare('UPDATE blob_sweep SET cursor = NULL WHERE id = 1 AND cursor = ?1')
          .bind(cursor)
          .run()
          .catch((reset: unknown) => console.error('blobs.sweep: could not start the pass again from the top', reset));
      throw error;
    }),
  );
  const listed = page.objects.map((o) => ({ blob: o.key.slice('blobs/'.length), size: o.size }));
  await db.batch([
    db
      .prepare(
        `INSERT INTO blob_marks (blob, at, size, found)
         SELECT value ->> 'blob', ?2, value ->> 'size', 1 FROM json_each(?1) j
         WHERE NOT EXISTS (SELECT 1 FROM app_files f WHERE f.blob = j.value ->> 'blob')
         ON CONFLICT (blob) DO NOTHING`,
      )
      .bind(JSON.stringify(listed), now),
    db.prepare('UPDATE blob_sweep SET cursor = ?1, passes = passes + ?2 WHERE id = 1').bind(page.truncated ? page.cursor : null, page.truncated ? 0 : 1),
  ]);
}

async function sweep(env: Env, now: number) {
  const db = crossing(env, 'blobs.sweep');
  const paused = async () => !!(await db.prepare('SELECT paused FROM blob_sweep WHERE id = 1').first<number>('paused'));
  if (await paused()) return;
  await deletes(env, db, now, paused);
  // After the deletes and apart from them: a pass that keeps failing must not stop them.
  const cursor = await db.prepare('SELECT cursor FROM blob_sweep WHERE id = 1').first<string | null>('cursor');
  await pass(env, db, now, cursor).catch((error: unknown) => console.error('blobs.sweep: the pass over the bucket failed', error));
}

async function deletes(env: Env, db: ReturnType<typeof crossing>, now: number, paused: () => Promise<boolean>) {
  const old = now - BLOB_GRACE_MS;
  // A mark whose blob a file names again has nothing left to say: should the file go, its trigger marks it anew.
  await db
    .prepare(
      `DELETE FROM blob_marks WHERE blob IN (SELECT m.blob FROM blob_marks m WHERE m.at < ?1 AND (m.claimed IS NULL OR m.claimed < ?2)
           AND EXISTS (SELECT 1 FROM app_files f WHERE f.blob = m.blob) LIMIT ${SWEEP_BATCH})`,
    )
    .bind(old, Date.now())
    .run();
  const until = Date.now() + CLAIM_MS;
  const { results } = await db
    .prepare(
      `UPDATE blob_marks SET claimed = ?1 WHERE blob IN (SELECT m.blob FROM blob_marks m WHERE m.at < ?2 AND (m.claimed IS NULL OR m.claimed < ?3)
           AND NOT EXISTS (SELECT 1 FROM app_files f WHERE f.blob = m.blob) LIMIT ${SWEEP_BATCH}) RETURNING blob`,
    )
    .bind(until, old, Date.now())
    .all<{ blob: string }>();
  if (!results.length) return;
  // The switch is read again here, so setting it stops a tick already under way.
  if (await paused()) return;
  // Too late to start: the claim lapses, and the next tick claims these again.
  if (Date.now() > until - CLAIM_MARGIN_MS) return;
  try {
    await env.FILES.delete(results.map((r) => key(r.blob)));
  } catch (error) {
    console.error('blobs.sweep: R2 delete failed', error);
    return;
  }
  // A mark a put renewed meanwhile stays: its bytes are being written again. Should one have been renewed or named
  // after all, say so loudly: its put waited the claim out, so the bytes are there unless the delete landed late.
  const renewed = await db
    .prepare(
      `SELECT m.blob FROM blob_marks m WHERE m.blob IN (SELECT value FROM json_each(?1))
         AND (m.at >= ?2 OR EXISTS (SELECT 1 FROM app_files f WHERE f.blob = m.blob))`,
    )
    .bind(JSON.stringify(results.map((r) => r.blob)), old)
    .all<{ blob: string }>();
  for (const { blob } of renewed.results)
    if (!(await env.FILES.head(key(blob)))) console.error('blobs.sweep: a blob written again during its delete is missing', blob);
  // What the file named goes with its bytes, on the same terms: a put waits the claim out, so the row its batch makes comes after this.
  const gone = JSON.stringify(results.map((r) => r.blob));
  await db.batch([
    db
      .prepare(
        `DELETE FROM blob_libraries WHERE blob IN (SELECT m.blob FROM blob_marks m JOIN json_each(?1) j ON j.value = m.blob WHERE m.claimed = ?2 AND m.at < ?3)
           AND NOT EXISTS (SELECT 1 FROM app_files f WHERE f.blob = blob_libraries.blob)`,
      )
      .bind(gone, until, old),
    db.prepare('DELETE FROM blob_marks WHERE blob IN (SELECT value FROM json_each(?1)) AND claimed = ?2 AND at < ?3').bind(gone, until, old),
  ]);
}

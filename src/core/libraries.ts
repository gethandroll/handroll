// Which libraries each app names. A library is imported by its path, `/_handroll/lib/<id>/index.js`, so the ids an app
// uses are in the text of its pages and scripts, found by the pattern its service worker keeps libraries by.
//
// `blob_libraries` has a row for each stored file of those kinds, made by a trigger when an app's file is stored
// (migrations/0011_blob_libraries.sql), so no write waits for this. The cron reads the files whose row has no `ids` yet.
// What a file names never changes, since a blob is named by its hash: a version gone back to and a copied app are known
// at once.
import retiring from '../../client/lib/retiring.json' with { type: 'json' };
import { CoreError, LIMITS, type LibrariesCore, type RetiringLibraries } from '../contract';
// @ts-expect-error TS7016: the service worker's own script has no declaration file.
import { NAMED as pattern } from '../../client/sw-libraries.js';
import { cut, NAME } from './behind';
import { blobs } from './blobs';
import { appHost } from '../host';
import { crossing, owned } from './db';
import { READ } from './library-sql';
import { push } from './push';
import { appNotFound, reaches } from './reach';
import { asAdmin } from './users';

const NAMED = pattern as RegExp;
const RETIRING: RetiringLibraries = retiring;

/** The most a tick reads: this many files, and no further file once it has read this many bytes. */
const TICK_FILES = 50;
const TICK_BYTES = LIMITS.file_bytes;
/** How often a file is tried. One left after that goes on waiting, and is tried again once it is stored again. */
const TRIES = 5;
/** The longest reference looked for across two pieces of a file, and the most ids kept for one file: both far past any real one. */
const LONGEST = 1_000;
const MOST_IDS = 500;

/** The most owners a tick tells, as tips do. */
const MOST_TOLD = 50;
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** The live apps of accounts that are not removed, `a` of owner `u`, once for each retiring id (`j.value`) in the list bound as ?1. */
const ON_RETIRING = `apps a JOIN users u ON u.id = a.owner AND u.removed IS NULL
  JOIN app_files f ON f.app_id = a.id AND f.version = a.live_version AND ${READ}
  JOIN blob_libraries l ON l.blob = f.blob
  JOIN json_each(l.ids) j ON j.value IN (SELECT value FROM json_each(?1))`;

/** The notices of app `a` about id `j.value`: each a time its owner was told. The action is the condition of the index `events_safety`. */
const NOTICES = `events e, json_each(e.after, '$.ids') told WHERE e.app_id = a.id AND e.action = 'app.safety_notice' AND told.value = j.value`;

/** Whether the owner is to be told of the id now: never told, or told once and that a week before ?2. So never a third time. */
const DUE = `u.suspended IS NULL AND a.deleted IS NULL
  AND (SELECT COUNT(*) = 0 OR (COUNT(*) = 1 AND MAX(e.created) <= ?2 - ${WEEK}) FROM ${NOTICES})`;

type Told = { id: string; owner: string; name: string; slug: string };

/** The notification for the apps of one owner. */
const notice = (apps: Told[]) => ({
  title: apps.length > 1 ? `${apps.length} of your apps need a safety update.` : `${cut(apps[0]!.name, NAME)} needs a safety update.`,
  body: 'Tap to see what to do.',
  url: apps.length > 1 ? '/' : `/apps/${apps[0]!.slug}`,
});

/** The ids a file names, read a piece at a time, so no file is held whole. `read` is told the size of each piece. */
async function idsIn(body: ReadableStream<Uint8Array>, read: (bytes: number) => void): Promise<string[]> {
  const ids = new Set<string>();
  const decoder = new TextDecoder();
  let text = '';
  const look = () => {
    for (const [, id] of text.matchAll(NAMED)) ids.add(id!);
    text = text.slice(-LONGEST); // an id may go on in the next piece
  };
  for await (const piece of body) {
    read(piece.byteLength);
    text += decoder.decode(piece, { stream: true });
    look();
    if (ids.size >= MOST_IDS) break;
  }
  return [...ids].slice(0, MOST_IDS).sort();
}

export const libraries: LibrariesCore = {
  async sweep(env) {
    const db = crossing(env, 'libraries.sweep');
    const taken: string[] = [];
    let bytes = 0;
    while (taken.length < TICK_FILES && bytes < TICK_BYTES) {
      // Taken one at a time, and counted before it is read: a file whose read ends the whole tick then stands behind
      // every file tried less, and costs none of them a try.
      const blob = await db
        .prepare(
          `UPDATE blob_libraries SET tried = tried + 1 WHERE blob = (
             SELECT blob FROM blob_libraries WHERE ids IS NULL AND tried < ${TRIES} AND blob NOT IN (SELECT value FROM json_each(?1)) ORDER BY tried LIMIT 1
           ) RETURNING blob`,
        )
        .bind(JSON.stringify(taken))
        .first<string>('blob');
      if (!blob) return;
      taken.push(blob);
      try {
        const body = await blobs.get(env, blob);
        if (!body) throw new Error('its bytes are not in R2');
        const ids = await idsIn(body, (n) => (bytes += n));
        await db.prepare('UPDATE blob_libraries SET ids = ?2 WHERE blob = ?1').bind(blob, JSON.stringify(ids)).run();
      } catch (error) {
        console.error('libraries.sweep: could not read', blob, error);
      }
    }
  },

  async forApp(env, actor, appId) {
    if (actor.type !== 'session' && actor.type !== 'agent')
      throw new CoreError(403, 'forbidden', 'Only the owner or a connected agent can see which libraries an app names');
    if (!reaches(actor, appId)) throw appNotFound(actor, 'No such app');
    const { results } = await crossing(env, 'libraries.app')
      .prepare(
        `SELECT DISTINCT l.ids FROM apps a JOIN app_files f ON f.app_id = a.id AND f.version = COALESCE(a.draft_version, a.live_version)
         LEFT JOIN blob_libraries l ON l.blob = f.blob WHERE a.id = ?1 AND a.owner = ?2 AND a.deleted IS NULL AND ${READ}`,
      )
      .bind(appId, actor.owner)
      .all<{ ids: string | null }>();
    if (results.some((r) => r.ids === null)) return null;
    return [...new Set(results.flatMap((r) => JSON.parse(r.ids!) as string[]))].sort();
  },

  async counts(env, admin) {
    await asAdmin(env, admin);
    const db = crossing(env, 'libraries.counts');
    const [apps, waiting] = await db.batch<{ id: string; n: number }>([
      db.prepare(
        `SELECT j.value AS id, COUNT(DISTINCT a.id) AS n FROM apps a JOIN users u ON u.id = a.owner AND u.removed IS NULL
         JOIN app_files f ON f.app_id = a.id AND f.version = a.live_version JOIN blob_libraries l ON l.blob = f.blob JOIN json_each(l.ids) j
         WHERE a.deleted IS NULL AND ${READ} GROUP BY j.value`,
      ),
      db.prepare("SELECT '' AS id, COUNT(*) AS n FROM blob_libraries WHERE ids IS NULL"),
    ]);
    return { apps: Object.fromEntries(apps!.results.map((r) => [r.id, r.n])), waiting: waiting!.results[0]!.n };
  },
  async tell(env, now) {
    const ids = JSON.stringify(Object.keys(RETIRING));
    if (ids === '[]') return;
    const db = crossing(env, 'libraries.tell');
    const { results } = await db
      .prepare(
        `SELECT id, owner, name, slug FROM (
           SELECT DISTINCT a.id, a.owner, a.name, a.slug, DENSE_RANK() OVER (ORDER BY a.owner) AS nth FROM ${ON_RETIRING} WHERE ${DUE}
         ) WHERE nth <= ${MOST_TOLD}`,
      )
      .bind(ids, now)
      .all<Told>();
    // One notice for an owner, however many of their apps it is about.
    for (const owner of new Set(results.map((app) => app.owner))) {
      const due = results.filter((app) => app.owner === owner);
      // Written before the push, and only for what is still due: an app that moved since the read is not told of, and of
      // two ticks at once one is. A tick that ends between the two leaves the events at no devices, which an admin sees.
      const { results: written } = await db
        .prepare(
          `INSERT INTO events (owner, app_id, actor_type, actor_id, actor_name, action, after, created)
           SELECT owner, id, 'handroll', 'handroll', 'Handroll', 'app.safety_notice', json_object('ids', json_group_array(library), 'devices', 0), ?2
           FROM (SELECT DISTINCT a.owner, a.id, j.value AS library FROM ${ON_RETIRING}
                 WHERE a.id IN (SELECT value FROM json_each(?3)) AND ${DUE} ORDER BY a.id, library)
           GROUP BY id RETURNING id, app_id`,
        )
        .bind(ids, now, JSON.stringify(due.map((app) => app.id)))
        .all<{ id: number; app_id: string }>();
      const told = due.filter((app) => written.some((e) => e.app_id === app.id));
      if (!told.length) continue;
      try {
        const { sent } = await push.send(env, owner, null, notice(told), { urgency: 'normal' });
        if (sent)
          await owned(env, owner)
            .prepare("UPDATE events SET after = json_set(after, '$.devices', ?2) WHERE id IN (SELECT value FROM json_each(?1)) AND owner = ?3")
            .bind(JSON.stringify(written.map((e) => e.id)), sent, owner)
            .run();
      } catch (error) {
        console.error('libraries.tell: the notice was not sent, or not noted', error);
      }
    }
  },

  async affected(env, admin) {
    await asAdmin(env, admin);
    const out: Record<string, { address: string; reached: boolean }[]> = Object.fromEntries(Object.keys(RETIRING).map((id) => [id, []]));
    if (!Object.keys(out).length) return out;
    const { results } = await crossing(env, 'libraries.affected')
      .prepare(
        `SELECT DISTINCT j.value AS library, a.slug, u.username, EXISTS (SELECT 1 FROM ${NOTICES} AND e.after ->> 'devices' > 0) AS reached
         FROM ${ON_RETIRING} WHERE a.deleted IS NULL ORDER BY u.username, a.slug`,
      )
      .bind(JSON.stringify(Object.keys(out)))
      .all<{ library: string; slug: string; username: string; reached: number }>();
    for (const r of results) out[r.library]!.push({ address: appHost(env, r.slug, r.username), reached: r.reached === 1 });
    return out;
  },
};

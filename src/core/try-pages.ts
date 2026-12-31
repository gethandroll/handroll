import { CoreError, LIMITS, type AppGrants, type KindDef, type Owner, type TryPagesCore, type TryPageRole } from '../contract';
import { demoHost, demoOf, examples, type Demo, type Sample } from '../examples';
import { isSlug } from '../host';
import { appGrantsOf, commit, contentTypeOf, guard, loadApp, loadKinds } from './apps';
import { freshTouch, originOf } from './auth';
import { blobs } from './blobs';
import { plainSchema } from './copies';
import { crossing, directory, owned, type Handle } from './db';
import { push } from './push';
import { withDays } from './sample-days';
import { storedRoutines } from './routines';
import { endRole } from './try-role';
import { asAdmin } from './users';
import { recordValidator } from './validate';

// A try page: an app of an account that holds the role, at /try/<name> for anyone to use with no account, as a bundled
// demo is (src/hosting/public.ts). Asking for one copies all it will ever serve into its row, in the shape of a bundled
// example. So what an admin looks at is what goes live, and no later change of the app reaches it. Agents may hold the
// account's passkey, so only an admin's own touch lets a page through, or lets the account's pages go live without one.

const invalid = (field: string, message: string) => new CoreError(422, 'invalid', message, { field });
const conflict = (message: string, detail = {}) => new CoreError(409, 'conflict', message, detail);
const nameTaken = (name: string) => conflict(`/try/${name} is another app's. Choose another name, or ask an admin to free it.`, { field: 'name' });
const noPage = () => new CoreError(404, 'not_found', 'No such page. It may have been replaced or taken down.');

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
/** 125 random bits, as a slug, so that it can be a host. */
const newId = () => `t${Array.from(crypto.getRandomValues(new Uint8Array(25)), (byte) => ALPHABET[byte & 31]).join('')}`;
const RANDOM = /^t[a-z2-7]{25}$/;

/** SQL that holds while page `t` may be served: its account `u` has the role and is in good standing, and its app `a` is not removed. */
const STANDS = 'u.try_pages > 0 AND u.suspended IS NULL AND u.removed IS NULL AND a.id IS NOT NULL';
const FROM = 'FROM try_pages t JOIN users u ON u.id = t.owner LEFT JOIN apps a ON a.id = t.app_id AND a.owner = t.owner AND a.deleted IS NULL';

// ---- what is served ----

/** What a row holds. */
type Page = Pick<Demo, 'about' | 'app' | 'files' | 'samples'>;

/** Pages as this isolate read them, by id. What a page holds never changes, only whether it is served, and that is read every time. */
const kept = new Map<string, Page>();
const KEPT = 8;

async function served(env: Env, where: string, value: string): Promise<{ id: string; name: string; page: Page } | null> {
  const db = crossing(env, 'try-pages.open');
  const row = await db
    .prepare(`SELECT t.id, t.name ${FROM} WHERE ${where} AND t.ended IS NULL AND ${STANDS}`)
    .bind(value)
    .first<{ id: string; name: string }>();
  if (!row) return null;
  let page = kept.get(row.id);
  if (!page) {
    const text = await db.prepare('SELECT page FROM try_pages WHERE id = ? AND ended IS NULL').bind(row.id).first<string>('page');
    if (!text) return null; // taken down between the two
    page = JSON.parse(text) as Page;
    if (kept.size >= KEPT) kept.delete(kept.keys().next().value!);
    kept.set(row.id, page);
  }
  return { ...row, page };
}

/** The demo called `name`: a bundled one, which always wins and needs no database, or a live try page. Null for neither. */
export async function demoAt(env: Env, name: string): Promise<Demo | null> {
  const bundled = demoOf(name);
  if (bundled || !isSlug(name)) return bundled;
  const found = await served(env, 't.name = ? AND t.live IS NOT NULL', name);
  return found && { ...found.page, name, explore: false };
}

/** The waiting page an admin is looking at on this host, as a demo by that name, until the look runs out. */
export async function lookedAt(env: Env, host: string): Promise<Demo | null> {
  const found = RANDOM.test(host) ? await served(env, 't.look = ? AND t.look_until > unixepoch() * 1000 AND t.live IS NULL', host) : null;
  return found && { ...found.page, name: host, explore: false };
}

// ---- asking ----

/** The account's role, 0 for none. */
const roleOf = async (env: Env, owner: Owner) =>
  (await directory(env).prepare('SELECT try_pages FROM users WHERE id = ? AND suspended IS NULL AND removed IS NULL').bind(owner).first<number>('try_pages')) ??
  0;

/** The live version's files as text. The sizes are read first, so a big app is refused before any file is. */
async function textFiles(env: Env, owner: Owner, appId: string, version: number) {
  const { results } = await owned(env, owner)
    .prepare('SELECT path, blob, size FROM app_files WHERE app_id = ? AND version = ? ORDER BY path')
    .bind(appId, version)
    .all<{ path: string; blob: string; size: number }>();
  if (results.some((f) => f.path === 'script.js'))
    throw invalid('app', 'A try page runs no script, and this app has a script.js. Publish a version without it.');
  if (results.reduce((sum, f) => sum + f.size, 0) > LIMITS.try_page_bytes) throw tooBig();
  const files: Record<string, string> = {};
  for (const { path, blob } of results) {
    const notText = () => invalid('app', `${path} is not a text file. A try page holds text only: draw pictures as SVG or put them in the page as data.`);
    if (!contentTypeOf(path).includes('charset=utf-8')) throw notText();
    const body = await blobs.get(env, blob);
    if (!body) throw new CoreError(502, 'upstream', `${path} could not be read. Try again.`);
    const bytes = await new Response(body).arrayBuffer();
    try {
      files[path] = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      throw notText();
    }
  }
  return files;
}
const tooBig = () => invalid('app', `A try page and its samples are at most ${LIMITS.try_page_bytes / 1_000_000} MB.`);

/** What access beyond its records an app has, by the names its owner knows. */
const beyondRecords = (grants: AppGrants) =>
  (['share_target', 'camera', 'microphone', 'location', 'widget'] as const).filter((key) => grants[key]).map((key) => key.replace('_', ' '));

function samplesOf(text: string | undefined, kinds: KindDef[], grants: AppGrants): Sample[] {
  if (text === undefined)
    throw invalid('sample.json', 'The app needs a sample.json: a list of {"kind", "data"}, the records a visitor starts with. Publish a version with one.');
  let list: unknown;
  try {
    list = JSON.parse(text);
  } catch {
    throw invalid('sample.json', 'sample.json is not JSON.');
  }
  if (!Array.isArray(list) || !list.length || list.length > LIMITS.try_page_samples)
    throw invalid('sample.json', `sample.json is a list of 1 to ${LIMITS.try_page_samples} records, each {"kind", "data"}.`);
  const check = recordValidator();
  return list.map((item: unknown, i) => {
    const { kind, data, ...more } = (item ?? {}) as { kind?: unknown; data?: unknown };
    const def = kinds.find((k) => k.name === kind);
    if (!def || !grants.records[def.name] || Object.keys(more).length)
      throw invalid('sample.json', `sample.json: record ${i + 1} is {"kind", "data"}, with a kind this app may read.`);
    check(def, withDays(data, Date.now()));
    return { kind: def.name, data: data as Record<string, unknown> };
  });
}

/** Tells every admin that a page went live without being asked about. A push that fails leaves it live. */
async function tellAdmins(env: Env, name: string, app: string, username: string) {
  const { results } = await directory(env).prepare('SELECT id FROM users WHERE admin = 1 AND suspended IS NULL AND removed IS NULL').all<{ id: Owner }>();
  const told = { title: `/try/${name} is live`, body: `${app}, by ${username}. Tap to look at it or take it down.`, url: '/try-pages' };
  for (const { status, reason } of (await Promise.allSettled(results.map(({ id }) => push.send(env, id, null, told)))) as PromiseRejectedResult[])
    if (status === 'rejected') console.error('try page push failed', reason);
}

/** The name is the app's from now on, if it was nobody's. */
const hold = (db: Handle<'crossing'>, name: string, appId: string, now: number) =>
  db.prepare('INSERT INTO try_names (name, held_by, since) VALUES (?, ?, ?) ON CONFLICT (name) DO NOTHING').bind(name, appId, now);

const STATE = "CASE WHEN t.live IS NULL THEN 'waiting' ELSE 'live' END AS state";

export const tryPages: TryPagesCore = {
  roleOf,

  async ask(env, session, input) {
    const role = await roleOf(env, session.owner);
    if (!role) throw new CoreError(404, 'not_found', 'Not found');
    const { name } = input;
    if (!isSlug(name)) throw invalid('name', 'A name is 2 to 31 lowercase letters and digits, and starts with a letter.');
    if (Object.hasOwn(examples, name)) throw conflict(`/try/${name} is one of Handroll's own examples. Choose another name.`, { field: 'name' });
    const app = await loadApp(env, session, typeof input.app === 'string' ? input.app : '');
    if (app.live_version === null) throw conflict(`"${app.name}" has never been published. Publish it first.`, { field: 'app' });
    const grants = appGrantsOf(app.grants);
    const more = beyondRecords(grants);
    if (more.length) throw invalid('app', `A try page reaches records only, and this app may also use: ${more.join(', ')}. Take that away first.`);
    const kinds = await loadKinds(env, session.owner, app.id);
    if (kinds.some((k) => k.file_fields?.length)) throw invalid('app', 'A try page keeps no files, and a kind of this app has a file field.');

    if ((await storedRoutines(env, session.owner, app.id)).length)
      throw invalid('app', 'This app has routines, which an agent does with its owner’s records. A try page has neither.');

    const { 'sample.json': sample, ...files } = await textFiles(env, session.owner, app.id, app.live_version);
    if (files['index.html'] === undefined) throw invalid('app', 'The app has no index.html.');
    const page: Page = {
      about: app.about,
      app: {
        slug: name,
        name: app.name,
        about: app.about,
        icon: app.icon,
        accent: app.accent,
        kinds: kinds.map(({ name, schema, search_fields }) => ({ name, schema: plainSchema(schema) as KindDef['schema'], search_fields })),
        grants: { records: grants.records },
        shortcuts: JSON.parse(app.shortcuts),
        layers: JSON.parse(app.layers),
      },
      files,
      samples: samplesOf(sample, kinds, grants),
    };
    const text = JSON.stringify(page);
    if (new TextEncoder().encode(text).length > LIMITS.try_page_bytes) throw tooBig();

    const db = crossing(env, 'try-pages.change');
    const held =
      'SELECT 1 FROM try_pages WHERE name = ?1 AND app_id <> ?2 AND ended IS NULL UNION ALL SELECT 1 FROM try_names WHERE name = ?1 AND held_by <> ?2';
    if (await db.prepare(held).bind(name, app.id).first()) throw nameTaken(name);
    const now = Date.now();
    const live = role === 2 ? now : null;
    try {
      await commit(db, [
        // The role as it was read, so one that ended meanwhile wins.
        guard(db, 'EXISTS (SELECT 1 FROM users WHERE id = ? AND try_pages = ? AND suspended IS NULL AND removed IS NULL)', session.owner, role),
        guard(db, 'EXISTS (SELECT 1 FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL)', app.id, session.owner),
        guard(db, `NOT EXISTS (${held})`, name, app.id),
        ...(live ? [hold(db, name, app.id, now)] : []),
        db.prepare("UPDATE try_pages SET ended = ?, page = '' WHERE name = ? AND ended IS NULL AND (live IS NULL OR ?)").bind(now, name, role === 2 ? 1 : 0),
        db
          .prepare('INSERT INTO try_pages (id, name, owner, app_id, version, page, asked, live) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(newId(), name, session.owner, app.id, app.live_version, text, now, live),
        guard(db, '(SELECT COUNT(*) FROM try_pages WHERE owner = ? AND ended IS NULL) <= ?', session.owner, LIMITS.try_pages),
      ]);
    } catch (error) {
      if (String(error).includes('try_pages.name')) throw nameTaken(name);
      throw error;
    }
    if (live) await tellAdmins(env, name, app.name, session.username);
    return { name, state: live ? 'live' : 'waiting' };
  },

  async mine(env, session) {
    if (!(await roleOf(env, session.owner))) throw new CoreError(404, 'not_found', 'Not found');
    const { results } = await directory(env)
      .prepare(
        `SELECT t.name, json_extract(t.page, '$.app.name') AS app, t.version, ${STATE} FROM try_pages t WHERE t.owner = ? AND t.ended IS NULL ORDER BY t.asked DESC`,
      )
      .bind(session.owner)
      .all<{ name: string; app: string; version: number; state: 'waiting' | 'live' }>();
    return results;
  },

  async all(env, admin) {
    await asAdmin(env, admin);
    const [pages, accounts, names] = await Promise.all([
      crossing(env, 'try-pages.open')
        .prepare(
          `SELECT t.id, t.name, json_extract(t.page, '$.app.name') AS app, t.version, t.asked, COALESCE(u.username, '') AS username, ${STATE}, (${STANDS}) AS stands ${FROM} WHERE t.ended IS NULL ORDER BY t.asked DESC`,
        )
        .all<{ id: string; name: string; app: string; version: number; asked: number; username: string; state: 'waiting' | 'live'; stands: number }>(),
      directory(env)
        .prepare('SELECT username, try_pages AS role FROM users WHERE try_pages > 0 AND username IS NOT NULL AND removed IS NULL ORDER BY username')
        .all<{ username: string; role: 1 | 2 }>(),
      directory(env)
        .prepare('SELECT name FROM try_names n WHERE NOT EXISTS (SELECT 1 FROM try_pages WHERE name = n.name AND ended IS NULL) ORDER BY name')
        .all<{ name: string }>(),
    ]);
    return {
      pages: pages.results.map((page) => ({ ...page, stands: page.stands === 1 })),
      accounts: accounts.results,
      names: names.results.map(({ name }) => name),
    };
  },

  async look(env, admin, id) {
    await asAdmin(env, admin);
    const host = newId();
    const done = await directory(env)
      .prepare('UPDATE try_pages SET look = ?, look_until = ? WHERE id = ? AND live IS NULL AND ended IS NULL')
      .bind(host, Date.now() + LIMITS.try_look_minutes * 60_000, id)
      .run();
    if (!done.meta.changes) throw noPage();
    return `${originOf(demoHost(env, host))}/`;
  },

  async approve(env, admin, id, assertion) {
    await asAdmin(env, admin);
    const db = crossing(env, 'try-pages.change');
    const page = await directory(env)
      .prepare('SELECT name, app_id, look FROM try_pages WHERE id = ?')
      .bind(id)
      .first<{ name: string; app_id: string; look: string | null }>();
    const waits = `EXISTS (SELECT 1 ${FROM} WHERE t.id = ? AND t.live IS NULL AND t.ended IS NULL AND ${STANDS})`;
    if (!page || !(await db.prepare(`SELECT ${waits} AS waits`).bind(id).first<number>('waits'))) throw noPage();
    // Each new request is a row nobody has looked at, so one that took the place of a page the admin saw is not let through for it.
    if (!page.look) throw conflict(`Look at /try/${page.name} first. It may have been asked for again since you did.`);
    await freshTouch(env, admin.owner, assertion);
    const now = Date.now();
    await commit(db, [
      guard(db, waits, id),
      db.prepare("UPDATE try_pages SET ended = ?1, page = '' WHERE name = ?2 AND live IS NOT NULL AND ended IS NULL").bind(now, page.name),
      hold(db, page.name, page.app_id, now),
      guard(db, '(SELECT held_by FROM try_names WHERE name = ?) = ?', page.name, page.app_id),
      db.prepare('UPDATE try_pages SET live = ?, let_by = ? WHERE id = ?').bind(now, admin.owner, id),
    ]);
  },

  async end(env, admin, id) {
    await asAdmin(env, admin);
    const db = crossing(env, 'try-pages.change');
    const page = await directory(env)
      .prepare('SELECT name, owner, app_id FROM try_pages WHERE id = ? AND (live IS NOT NULL OR ended IS NULL)')
      .bind(id)
      .first<{ name: string; owner: Owner; app_id: string }>();
    // One that ended before it was ever live, too: refusing it from an old screen must not take the live page down.
    if (!page) throw noPage();
    await db.batch([
      // One that was never live is refused alone, and what is live stays. Otherwise all the app has at the address goes: the
      // page may have been replaced since the admin's screen was drawn.
      db
        .prepare(
          `UPDATE try_pages SET ended = ?1, page = '' WHERE ended IS NULL AND name = ?3 AND app_id = ?4
           AND (id = ?2 OR EXISTS (SELECT 1 FROM try_pages WHERE id = ?2 AND live IS NOT NULL))`,
        )
        .bind(Date.now(), id, page.name, page.app_id),
      // So the account cannot put it straight back.
      db.prepare('UPDATE users SET try_pages = 1 WHERE id = ? AND try_pages = 2').bind(page.owner),
    ]);
  },

  async free(env, admin, name) {
    await asAdmin(env, admin);
    const done = await directory(env)
      .prepare('DELETE FROM try_names WHERE name = ?1 AND NOT EXISTS (SELECT 1 FROM try_pages WHERE name = ?1 AND ended IS NULL)')
      .bind(name)
      .run();
    if (!done.meta.changes) throw conflict(`/try/${name} is not held, or a page is live or waiting there. Take that down first.`);
  },

  async setRole(env, admin, { username, role }, assertion) {
    await asAdmin(env, admin);
    if (role !== 0 && role !== 1 && role !== 2) throw invalid('role', 'role is 0, 1 or 2');
    const people = directory(env);
    const owner = await people
      .prepare('SELECT id FROM users WHERE username = ?1 AND removed IS NULL AND (suspended IS NULL OR ?2 = 0)')
      .bind(typeof username === 'string' ? username.trim().toLowerCase() : '', role)
      .first<Owner>('id');
    if (!owner) throw new CoreError(404, 'not_found', 'No account has that username.', { field: 'username' });
    if (role) await freshTouch(env, admin.owner, assertion);
    const db = crossing(env, 'try-pages.change');
    await db.batch(
      role
        ? [db.prepare('UPDATE users SET try_pages = ? WHERE id = ? AND removed IS NULL AND suspended IS NULL').bind(role satisfies TryPageRole, owner)]
        : endRole(db, owner, Date.now()),
    );
  },
};

import { CoreError, LIMITS, type Actor, type ExportedApp, type ExportedAppsCore } from '../contract';
import { appHost } from '../host';
import { freshTouch } from './auth';
import { crossing, owned } from './db';
import { billingOn, lockedSql } from './plan-sql';
import { plans } from './plans';

// An app as an Android app of its owner's. The owner's browser makes and signs it at
// /phone-app with a key only they hold. Kept here is what a later one must agree with (its ID, certificate and
// version) and what the app's address says to Android: which app, signed by whom, may open it with no address bar.

/** Two parts or more, each a letter and then letters, digits or `_`: what Android and Google Play take. */
const PACKAGE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i;
const PACKAGE_MAX = 100;

type Session = Extract<Actor, { type: 'session' }>;

const invalid = (field: string, message: string) => new CoreError(422, 'invalid', message, { field });

/** A certificate's SHA-256 as 64 lower-case hex digits. Play Console shows it in capitals with colons. */
function digest(value: unknown, field: string): string {
  const hex = typeof value === 'string' ? value.replace(/[\s:]/g, '').toLowerCase() : '';
  if (!/^[0-9a-f]{64}$/.test(hex)) throw invalid(field, 'A certificate is its SHA-256 fingerprint: 32 pairs of letters and digits.');
  return hex;
}

const COLUMNS = 'package, upload_cert, store_certs, version, made, ended';
type Row = Omit<ExportedApp, 'store_certs'> & { store_certs: string };
const shown = (row: Row): ExportedApp => ({ ...row, store_certs: JSON.parse(row.store_certs) as string[] });

async function ownApp(env: Env, session: Session, appId: string) {
  const app = await owned(env, session.owner)
    .prepare('SELECT id, slug, name, accent, live_version FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL')
    .bind(appId, session.owner)
    .first<{ id: string; slug: string; name: string; accent: string; live_version: number | null }>();
  if (!app) throw new CoreError(404, 'not_found', 'No such app');
  return app;
}

const made = (env: Env, session: Session, appId: string) =>
  owned(env, session.owner).prepare(`SELECT ${COLUMNS} FROM exported_apps WHERE app_id = ? AND owner = ?`).bind(appId, session.owner).first<Row>();

/** The address turned round, with an environment's own letters in it, so that a trial never uses up the ID the real app will want. */
const suggested = (env: Env, slug: string, username: string) => {
  const domain = env.BASE_HOST.split(':')[0]!.split('.').reverse();
  return [...domain, env.ENV_SUFFIX, username, slug]
    .map((part) => part.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .join('.');
};

const otherId = (id: string) => new CoreError(409, 'conflict', `This app's Android ID is ${id}. It can't change: phones would take it for another app.`);
const otherKey = () => new CoreError(409, 'conflict', 'This is not the key the last one was signed with.');

export const exportedApps: ExportedAppsCore = {
  async get(env, session, appId) {
    const app = await ownApp(env, session, appId);
    const [row, { exported_apps }] = await Promise.all([made(env, session, appId), plans.limits(env, session.owner)]);
    return {
      app: { id: app.id, name: app.name, accent: app.accent, host: appHost(env, app.slug, session.username), published: app.live_version !== null },
      suggested: suggested(env, app.slug, session.username),
      allowed: exported_apps,
      exported_app: row && shown(row),
    };
  },

  async make(env, session, appId, input, assertion) {
    const app = await ownApp(env, session, appId);
    const id = input.package;
    if (typeof id !== 'string' || id.length > PACKAGE_MAX || !PACKAGE.test(id))
      throw invalid('package', `An Android ID has two or more parts with dots between, each starting with a letter, and at most ${PACKAGE_MAX} characters.`);
    const cert = digest(input.upload_cert, 'upload_cert');
    const newKey = input.new_key === true;
    if (!(await plans.limits(env, session.owner)).exported_apps) throw new CoreError(403, 'plan', 'Making an Android app is part of the Pro plan.');
    if (app.live_version === null) throw new CoreError(409, 'conflict', 'Publish the app first: an Android app opens its published version.');
    const before = await made(env, session, appId);
    if (before && before.package !== id) throw otherId(before.package);
    if (before && before.upload_cert !== cert && !newKey) throw otherKey();
    await freshTouch(env, session.owner, assertion);
    // One statement, so two at once get a number each, and what was checked above still holds as it is written.
    const row = await owned(env, session.owner)
      .prepare(
        `INSERT INTO exported_apps (app_id, owner, package, upload_cert, version, made)
         SELECT id, owner, ?3, ?4, 1, ?5 FROM apps WHERE id = ?1 AND owner = ?2 AND deleted IS NULL AND live_version IS NOT NULL
         ON CONFLICT (app_id) DO UPDATE SET upload_cert = excluded.upload_cert, version = version + 1, made = excluded.made, ended = NULL
           WHERE package = excluded.package AND (upload_cert = excluded.upload_cert OR ?6)
         RETURNING ${COLUMNS}`,
      )
      .bind(appId, session.owner, id, cert, Date.now(), Number(newKey))
      .first<Row>();
    if (!row) throw new CoreError(409, 'conflict', 'The app changed while this was made. Start again.');
    return shown(row);
  },

  async setStoreCerts(env, session, appId, certs, assertion) {
    await ownApp(env, session, appId);
    if (!Array.isArray(certs)) throw invalid('certs', 'certs is a list');
    const list = [...new Set(certs.map((c) => digest(c, 'certs')))];
    if (list.length > LIMITS.exported_app_certs) throw invalid('certs', `At most ${LIMITS.exported_app_certs} certificates. Take one away first.`);
    const none = () => new CoreError(409, 'conflict', 'Make the Android app first.');
    if (!(await made(env, session, appId))) throw none();
    await freshTouch(env, session.owner, assertion);
    const row = await owned(env, session.owner)
      .prepare(`UPDATE exported_apps SET store_certs = ? WHERE app_id = ? AND owner = ? RETURNING ${COLUMNS}`)
      .bind(JSON.stringify(list), appId, session.owner)
      .first<Row>();
    if (!row) throw none();
    return shown(row);
  },

  async end(env, session, appId) {
    await ownApp(env, session, appId);
    const row = await owned(env, session.owner)
      .prepare(`UPDATE exported_apps SET ended = COALESCE(ended, ?) WHERE app_id = ? AND owner = ? RETURNING ${COLUMNS}`)
      .bind(Date.now(), appId, session.owner)
      .first<Row>();
    if (!row) throw new CoreError(404, 'not_found', 'This app has no Android app');
    return shown(row);
  },

  async links(env, slug, username) {
    const row = await crossing(env, 'exported-apps.links')
      .prepare(
        `SELECT e.package, e.upload_cert, e.store_certs FROM users u JOIN apps a ON a.owner = u.id JOIN exported_apps e ON e.app_id = a.id
         WHERE u.username = ?1 AND a.slug = ?2 AND a.deleted IS NULL AND u.suspended IS NULL AND e.ended IS NULL
           AND NOT ${billingOn(env) ? lockedSql('a', '?3') : '(?3 IS NULL)'}`,
      )
      .bind(username, slug, Date.now())
      .first<Pick<Row, 'package' | 'upload_cert' | 'store_certs'>>();
    return row && { package: row.package, certs: [...new Set([row.upload_cert, ...(JSON.parse(row.store_certs) as string[])])] };
  },
};

import { CoreError, LIMITS, type Actor, type Owner, type WidgetKeysCore } from '../contract';
import { memberIn, randomToken, sha256Hex } from './auth';
import { crossing, directory } from './db';

// What a home screen widget holds instead of a sign-in: a key that reads the widget's lines and makes its one change
// (src/core/widgets.ts), and the one-time code a phone exchanges for it. Both are rows of `app_tokens`.

const DAY_MS = 86_400_000;

/** The name a widget's writes carry in the app's history. */
const NAME = 'Home screen widget';

/**
 * How a widget's key and code are stored. An app's token is stored under its bare hash, and every lookup of one hashes
 * what it was given: so none of them, nor one written later, can find these rows, and a widget's key never becomes the
 * sign-in of its app.
 */
export const stored = async (key: string) => `widget:${await sha256Hex(key)}`;

const ended = () => new CoreError(401, 'unauthenticated', 'This widget is signed out. Add it again from Handroll.');

export const widgetKeys: WidgetKeysCore = {
  async keep(env, t) {
    const key = randomToken();
    const now = Date.now();
    await directory(env)
      .prepare(
        `INSERT INTO app_tokens (token_hash, owner, app_id, type, actor_id, actor_name, created, expires, member, phone)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(await stored(key), t.owner, t.appId, t.type, t.passkeyId ?? t.member ?? t.owner, NAME, now, now + t.ttlMs, t.member, t.phone)
      .run();
    return key;
  },

  async holder(env, key) {
    const hash = await stored(key);
    const now = Date.now();
    // The key is how the owner is found, and the app it is for is an owned row: a crossing.
    const row = await crossing(env, 'widget-keys.holder')
      .prepare(
        `SELECT t.owner, t.app_id, t.actor_id, t.actor_name, t.last_used, t.member FROM app_tokens t
         JOIN apps a ON a.id = t.app_id AND a.owner = t.owner AND a.deleted IS NULL JOIN users u ON u.id = a.owner
         WHERE t.token_hash = ? AND t.type = 'widget' AND t.revoked IS NULL AND t.expires > ? AND u.suspended IS NULL AND u.removed IS NULL AND ${memberIn('t')}`,
      )
      .bind(hash, now)
      .first<{ owner: Owner; app_id: string; actor_id: string; actor_name: string; last_used: number | null; member: Owner | null }>();
    if (!row) throw ended();
    const today = Math.floor(now / DAY_MS) * DAY_MS;
    if (row.last_used === null || row.last_used < today) {
      // As `usedAppToken` does: written once a day, so the end is a day later than the key's life. A phone refreshes with
      // nobody there, so the person is not counted as having used the app.
      await directory(env)
        .prepare('UPDATE app_tokens SET last_used = ?1, expires = ?2 WHERE token_hash = ?3 AND (last_used IS NULL OR last_used < ?4)')
        .bind(now, now + (LIMITS.widget_days + 1) * DAY_MS, hash, today)
        .run();
    }
    const id = row.member ?? row.actor_id;
    return { type: 'app', owner: row.owner, id, name: row.actor_name, appId: row.app_id, ...(row.member !== null && { member: row.member }) } satisfies Actor;
  },

  // Not built yet.
  link: () => Promise.reject(new Error('widgetKeys.link is not built')),
  claim: () => Promise.reject(new Error('widgetKeys.claim is not built')),
  end: () => Promise.reject(new Error('widgetKeys.end is not built')),
  endPhone: () => Promise.reject(new Error('widgetKeys.endPhone is not built')),
};

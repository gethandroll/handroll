// What a records call needs to know of an app, read in one statement: the installed app's record grants, its kinds, and
// whether its script listens for record changes (so a write knows whether to hand anything over).
import { CoreError, type AppAccess, type AppGrants, type KindDef } from '../contract';
import { crossing, owned } from './db';

/** The columns of every access statement; `where` picks the app. */
const SELECT = `SELECT a.grants,
  (SELECT json_group_array(json_object('name', k.name, 'schema', json(k.schema), 'search_fields', json(k.search_fields), 'file_fields', json(k.file_fields)))
     FROM kinds k WHERE k.app_id = a.id) AS kinds,
  EXISTS (SELECT 1 FROM scripts s WHERE s.app_id = a.id AND s.paused IS NULL AND json_array_length(s.grants, '$.on_record') > 0) AS listens`;

export interface AccessRow {
  grants: string;
  kinds: string;
  listens: number;
}

/** What an access statement's first row says, or null when it found no app. */
export const accessOf = (row: AccessRow | null | undefined): AppAccess | null =>
  row ? { records: (JSON.parse(row.grants) as AppGrants).records, kinds: JSON.parse(row.kinds) as KindDef[], listens: row.listens === 1 } : null;

/** The access of the app at this address, for a batch with others: before the owner is known, as the app host finds it. `accessOf` reads its first row. */
export const accessBySlug = (env: Env, slug: string, username: string) =>
  crossing(env, 'access.by-slug')
    .prepare(`${SELECT} FROM apps a JOIN users u ON u.id = a.owner WHERE a.slug = ? AND u.username = ? AND a.deleted IS NULL AND u.suspended IS NULL`)
    .bind(slug, username);

/** The access of one of `owner`'s apps; 404 for one that is missing, in the trash or another owner's. */
export async function readAccess(env: Env, owner: string, appId: string): Promise<AppAccess> {
  const row = await owned(env, owner)
    .prepare(`${SELECT} FROM apps a WHERE a.id = ? AND a.owner = ? AND a.deleted IS NULL`)
    .bind(appId, owner)
    .first<AccessRow>();
  const access = accessOf(row);
  if (!access) throw new CoreError(404, 'not_found', `no app ${appId}`);
  return access;
}

// What a records call needs to know of an app, read in one statement: the installed app's record grants, its kinds,
// whether its script listens for record changes (so a write knows whether to hand anything over), its Review mode, and
// whether the owner's agents may use its records.
import { CoreError, type Actor, type AppAccess, type AppGrants, type KindDef } from '../contract';
import { crossing, owned } from './db';
import { billingOn, lockedSql } from './plan-sql';

/** The columns of every access statement; `where` picks the app. */
const SELECT = `SELECT a.grants, a.review_mode, a.agent_records, a.agents_kept_out,
  (SELECT json_group_array(json_object('name', k.name, 'schema', json(k.schema), 'search_fields', json(k.search_fields), 'file_fields', json(k.file_fields)))
     FROM kinds k WHERE k.app_id = a.id) AS kinds,
  EXISTS (SELECT 1 FROM scripts s WHERE s.app_id = a.id AND s.paused IS NULL AND json_array_length(s.grants, '$.on_record') > 0) AS listens`;

export interface AccessRow {
  grants: string;
  kinds: string;
  listens: number;
  review_mode: number;
  agent_records: number;
  agents_kept_out: number | null;
}

/** What an access statement's first row says, or null when it found no app. */
export const accessOf = (row: AccessRow | null | undefined): AppAccess | null =>
  row
    ? {
        records: (JSON.parse(row.grants) as AppGrants).records,
        kinds: JSON.parse(row.kinds) as KindDef[],
        listens: row.listens === 1,
        review_mode: row.review_mode === 1,
        agent_records: row.agent_records === 1,
        agents_kept_out: row.agents_kept_out,
      }
    : null;

/**
 * With the app's agent switch off (`agent_records`), whether `actor` is one the owner's records are kept from: their
 * agent, or a preview, which acts as one. What a member wrote can steer an agent that reaches the owner's other apps.
 */
export const keptFromAgents = (actor: Pick<Actor, 'type'>, agentRecords: boolean) => !agentRecords && (actor.type === 'agent' || actor.type === 'preview');

/** What turned the app's agent switch off, from its `agents_kept_out`. */
export const offBy = (keptOut: number | null) => (keptOut === null ? 'unknown' : keptOut ? 'owner' : 'sharing');

const WHY_OFF = {
  owner: 'its owner turned it off',
  sharing: 'sharing the app turned it off, which its owner may not have noticed',
  unknown: 'sharing the app turned it off, or its owner did',
};
/** Why the switch is off, for an agent. */
export const whyOff = (keptOut: number | null) => WHY_OFF[offBy(keptOut)];

/** The refusal of a call `keptFromAgents` rules out. */
export const agentsOff = (keptOut: number | null) =>
  new CoreError(
    403,
    'forbidden',
    `This app's agent switch is off: ${whyOff(keptOut)}. Its records, and what its pages and script met, are kept from you. Only the owner can turn it on again: on the app's page in Handroll, under "Use it together".`,
  );

export const isAgentsOff = (error: unknown) => error instanceof CoreError && [1, 0, null].some((keptOut) => error.message === agentsOff(keptOut).message);

/**
 * When an app was last opened, whether it sleeps, whether its owner's plan has locked it, and whether anyone besides its
 * owner is in it now: what opening it on its host asks.
 */
export interface OpenRow {
  active: number;
  idle: number | null;
  locked: number;
  shared: number;
  /** As they are now: the app's own row may be a kept one (APP_LOOKUP_TTL_MS in src/core/context.ts). */
  name: string;
  accent: string;
}

/**
 * The access of the app at this address, for a batch with others: before the owner is known, as the app host finds it.
 * `accessOf` reads its first row, which is an `OpenRow` too, so no request asks again.
 */
export const accessBySlug = (env: Env, slug: string, username: string) =>
  crossing(env, 'access.by-slug')
    .prepare(
      `${SELECT}, a.name, a.accent, COALESCE(a.active, a.created) AS active, a.idle, ${billingOn(env) ? lockedSql('a', '?3') : '?3 IS NULL'} AS locked,
         EXISTS (SELECT 1 FROM members m JOIN users mu ON mu.id = m.member
                  WHERE m.app_id = a.id AND m.ended IS NULL AND mu.removed IS NULL AND mu.suspended IS NULL) AS shared
       FROM apps a JOIN users u ON u.id = a.owner WHERE a.slug = ?1 AND u.username = ?2 AND a.deleted IS NULL AND u.suspended IS NULL`,
    )
    .bind(slug, username, Date.now());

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

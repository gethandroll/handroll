import { waitUntil } from 'cloudflare:workers';
import { Validator } from '@cfworker/json-schema';
import {
  CoreError,
  type Actor,
  type AppBrief,
  type AppDetail,
  type AppIdentity,
  type AppShortcut,
  type AppSummary,
  type AppsCore,
  type AttentionReason,
  type ApprovalPayload,
  type ApprovalView,
  type CreateAppInput,
  DEVICES,
  type Device,
  type DuplicateInput,
  type EventAction,
  type Gated,
  type ApprovalType,
  type Gates,
  type FileEntry,
  type GitState,
  HOST_METHODS,
  type HostGrant,
  type HostMethod,
  type InstallInput,
  type KindDef,
  type LayerPin,
  LIMITS,
  NEW_ACCOUNT,
  type Owner,
  type AppGrants,
  type RecordGrants,
  type RoutineDef,
  type ScriptGrants,
  type WrittenFile,
  type CopyOf,
} from '../contract';
import { offBy } from './access';
import { scriptGrantsOf } from '../headline';
import { appHost, isOutsideHost, isSlug, isTokenPath, superHost } from '../host';
import { ICON_POLICY } from '../icon';
import { DEFAULT_GATES, auth, originOf, sha256Hex } from './auth';
import { compilePattern, patternsIn, pointed, runnableSchema } from './patterns';
import { blobs } from './blobs';
import { artifactsOn, firstDue, gitOff, repos } from './git';
import { checkCron } from './cron';
import { appPath, push } from './push';
import { nextDue, scheduleWords, scriptState } from './scripts';
import { NO_USAGE, appUsage } from './app-usage';
import { asCoreError } from './errors';
import { PARSED } from './findings';
import { count } from './counters';
import { FILE_ROW, historyGuard, historyRefused, jsonBytes, versionGuard } from './history';
import { NEVER_REFUSED, TOKEN_ROW, newcomerGuard, newcomers } from './newcomers';
import { crossing, directory, owned, type Batchable, type Handle, type Store } from './db';
import { attention } from './attention';
import { quota } from './quota';
import { appNotFound, idsOfSql, joinReach, reaches, reachParam } from './reach';
import { checkRoutines, diff, insertRoutine, planRoutineChange, removeRoutines, routineViews, routineWords, storedRoutines } from './routines';
import { users } from './users';
import { addsWidget, checkWidget } from './widget-grant';
import { searchTextSql } from './search-text';
import { scratch } from './scratch';

/** Only the owner's session and agents change apps; app and preview tokens never do. */
export type Author = Extract<Actor, { type: 'session' | 'agent' }>;
/** A validated change, ready to commit in one batch. */
/** `grants` is set by a change of grants: the request in its one form, whether it adds anything, and whether that is a camera, a microphone or a place. `publish` is set by a publish: see `scriptReach`. `after` starts what the change does outside D1 once its batch has committed. Nobody waits for it. */
export type Plan = {
  appId: string;
  statements: Batchable<'owned'>[];
  /** `widget` when it adds a home screen widget, or changes one. */
  grants?: { payload: ApprovalPayload; adds: boolean; sensitive?: boolean; widget?: boolean };
  publish?: ScriptReach;
  /** An icon the change brings that the app, or the one it is a copy of, did not have. */
  drawn?: string;
  after?: () => void;
};

type AppRow = {
  id: string;
  owner: Owner;
  slug: string;
  name: string;
  about: string;
  brief: string | null; // JSON AppBrief
  shortcuts: string; // JSON AppShortcut[]
  icon: string;
  accent: string;
  grants: string; // JSON AppGrants
  live_version: number | null;
  draft_version: number | null;
  copied_from: Owner | null; // whose copy link made it, or a duplicate of such an app
  layers: string; // JSON LayerPin[]
  review_mode: number; // 1 while on
};
type KindRow = { name: string; schema: string; search_fields: string; file_fields: string };
/** A stored kind, without a rule that can no longer run: what a change is compared with and a copy is given. */
const kindOfRow = (k: KindRow) => {
  const { schema, dropped } = runnableSchema(JSON.parse(k.schema) as Record<string, unknown>);
  return {
    name: k.name,
    schema,
    ...(dropped.length && { rules_not_applied: dropped }),
    search_fields: JSON.parse(k.search_fields) as string[],
    file_fields: JSON.parse(k.file_fields) as string[],
  };
};
export type ApprovalRow = Omit<ApprovalView, 'payload' | 'schedule_words' | 'result' | 'url' | 'app_url'> & {
  owner: Owner;
  payload: string;
  result: string | null;
};

const MAX_ICON = 20_000;
// What an icon costs to draw as a PNG of 512 pixels (src/icon-draw.ts), measured: the examples' icons, of 4 to 42
// elements, take 25 to 75 ms. Within these limits the worst one made took 3 s and 75 MB, where a request has 30 s and
// 128 MB; 2 kB of noise filters, of a clip in a clip or of a `<use>` of a `<use>` runs past them. So can a line of a
// million dashes or one scaled a million times, which no count finds: the mark in `iconPng` holds those.
const MAX_ICON_ELEMENTS = 60;
const COSTLY_ELEMENTS = ['filter', 'mask', 'pattern', 'marker', 'use', 'image'];
const KIND = /^[a-z][a-z0-9_]{0,30}$/;
const FILE_PATH = /^[A-Za-z0-9_@+-][A-Za-z0-9._@+-]*(\/[A-Za-z0-9_@+-][A-Za-z0-9._@+-]*)*$/; // relative; no segment starts with a dot, so no ".."
const PLATFORM_PATH =
  /^(api|auth|_handroll)(\/|$)|^(install|share|sw\.js|manifest\.webmanifest|icon\.svg|icon-(maskable-)?(192|512)\.png|apple-touch-icon\.png|badge-96\.png)$/i;
const CONTENT_TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  webmanifest: 'application/manifest+json; charset=utf-8',
  map: 'application/json; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  wasm: 'application/wasm',
  pdf: 'application/pdf',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  webm: 'video/webm',
};
const OCTET_STREAM = 'application/octet-stream';

const utf8 = (text: string) => new TextEncoder().encode(text);
const bytes = (text: string) => utf8(text).length;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const invalid = (field: string, message: string) => new CoreError(422, 'invalid', message, { field });
const json = (v: unknown) => (v === undefined ? null : JSON.stringify(v));
/** JSON with sorted keys, so two schemas compare equal whatever order their keys came in. */
const stable = (v: unknown): string =>
  isObject(v)
    ? `{${Object.keys(v)
        .sort()
        .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
        .join(',')}}`
    : Array.isArray(v)
      ? `[${v.map(stable).join(',')}]`
      : (JSON.stringify(v) ?? 'null');

function assertAuthor(actor: Actor): asserts actor is Author {
  if (actor.type !== 'session' && actor.type !== 'agent') throw new CoreError(403, 'forbidden', 'Only the owner or a connected agent can change an app');
}

/** What an event's row takes beside its before and after, its indexes too. */
const EVENT_ROW = 200;
/** An owner's own small events have room past the day's limit, so one whose agents used the day up can still go back a version. */
const SMALL_EVENT = 1_000;
const OWNER_SPARE = 10_000_000;

/** What storing a file adds beside its row in the version's list: its rows for the sweep, for the libraries it names and in the day's count. */
const STORED_FILE = 600;

/**
 * The statements that log an event about an app and count its bytes towards the owner's history for the day (src/core/history.ts), with `row`: the bytes the change stores and the event does not hold.
 * What a new account may add (src/core/newcomers.ts) counts them twice, since the app's own rows hold the same, and `files`: how many the change stores.
 */
export function event(
  env: Env,
  actor: Actor,
  appId: string,
  action: EventAction,
  x: { kind?: string; before?: unknown; after?: unknown; row?: number; files?: number },
): Batchable<'owned'>[] {
  const [before, after, now] = [json(x.before), json(x.after), Date.now()];
  const size = EVENT_ROW + jsonBytes(before) + jsonBytes(after) + (x.row ?? 0);
  const small = actor.type === 'session' && size <= SMALL_EVENT;
  return [
    owned(env, actor.owner)
      .prepare(
        'INSERT INTO events (owner, app_id, actor_type, actor_id, actor_name, action, kind, before, after, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(actor.owner, appId, actor.type, actor.id, actor.name, action, x.kind ?? null, before, after, now),
    // An app is removed once, so its owner always can.
    historyGuard(env, actor.owner, size, now, action !== 'app.remove', small ? OWNER_SPARE : 0),
    newcomerGuard(
      env,
      actor.owner,
      2 * size + (x.files ?? 0) * STORED_FILE,
      now,
      action === 'app.remove' ? NEVER_REFUSED : small ? NEW_ACCOUNT.owner_bytes : 0,
    ),
  ];
}

const taken = (slug: string) => new CoreError(409, 'conflict', `The name "${slug}" is already taken`, { field: 'slug' });

/**
 * A statement that rolls its batch back unless `condition` (SQL) holds when it runs. The error it raises
 * ("malformed JSON") is what `commit` reads as a lost race.
 */
export const guard = <S extends Store>(handle: Handle<S>, condition: string, ...args: unknown[]) =>
  handle.prepare(`SELECT CASE WHEN ${condition} THEN 1 ELSE json('guard') END`).bind(...args);

/**
 * A statement that rolls its batch back unless `used` (SQL for a number, counted when the statement runs, so after the
 * writes before it in the batch) is at most `limit`. The error it raises carries its own numbers out of the rolled-back
 * batch: SQLite refuses the path `quota:<name>:<limit>:<used>` by name, and `quotaRefused` reads it back. So a person
 * over a quota is told so, and is not told the app changed, which is what `guard`'s error means.
 */
export const quotaGuard = <S extends Store>(handle: Handle<S>, name: string, limit: number, used: string, ...args: unknown[]) =>
  handle
    .prepare(`SELECT CASE WHEN n <= ${limit} THEN 1 ELSE json_extract('{}', 'quota:${name}:${limit}:' || n) END FROM (SELECT (${used}) AS n)`)
    .bind(...args);

/** What each quota says when it refuses, by the name its guard gives `quotaGuard`. */
const OVER_QUOTA: Record<string, (limit: number) => string> = {
  apps: (limit) => `You have ${limit} apps, which is the most one account may have. Remove one first.`,
  file_bytes: (limit) => `Your apps' files would pass ${limit / 1_000_000} MB, which is the most one account may keep. Remove an app or some files first.`,
  records: (limit) => `Your apps would hold more than ${limit} records, which is the most one account may keep. Delete some first.`,
  record_bytes: (limit) => `Your records would pass ${limit / 1_000_000} MB, which is the most one account may keep. Delete some first.`,
  approvals: (limit) =>
    `${limit} requests already wait for the user's approval, which is the most one account may have, so this one was not made. Ask the user to approve or decline some in Handroll, then ask again.`,
  approval_bytes: (limit) =>
    `The requests waiting for the user's approval would pass ${limit / 1_000_000} MB, which is the most one account may have, so this one was not made. Ask the user to approve or decline some in Handroll, then ask again.`,
  attachment_bytes: (limit) =>
    `Your records' files would pass ${limit / 1_000_000} MB, which is the most one account may keep. Delete some records and empty their trash first.`,
  // An agent reads these and a store app shows them, and both forbid selling there: each says the limit and what makes room.
  plan_apps: (limit) => `Your plan holds ${limit} ${limit === 1 ? 'app' : 'apps'}, and you have that many. Remove one first.`,
  plan_file_bytes: (limit) => `Your apps' files would pass ${limit / 1_000_000} MB, which is the most your plan keeps. Remove an app or some files first.`,
  agents: (limit) => `You have ${limit} agents connected, which is the most one account may have. Disconnect one in Settings and connect again.`,
};

/** The 409 `quota` a failed batch stands for, when a `quotaGuard` is what failed it; else null. */
export function quotaRefused(error: unknown): CoreError | null {
  const found = /quota:(\w+):(\d+):(\d+)/.exec(String(error));
  if (!found) return null;
  const [, name, limit, used] = found;
  return new CoreError(409, 'quota', OVER_QUOTA[name!]?.(Number(limit)) ?? `That is over a limit of ${limit}. Remove something first.`, {
    limit: Number(limit),
    used: Number(used),
  });
}

/** Runs a plan's statements as one transaction, on the handle whose tables they write. `slug` is the new app's, when they make one. */
export async function commit<S extends Store>(handle: Handle<S>, statements: Batchable<S>[], slug?: string) {
  try {
    await handle.batch(statements);
  } catch (error) {
    const refused = quotaRefused(error) ?? historyRefused(error) ?? asCoreError(error);
    if (refused) throw refused;
    // Someone else took the slug between the check and the write.
    if (slug !== undefined && String(error).includes('apps.slug')) throw taken(slug);
    if (String(error).includes('malformed JSON'))
      throw new CoreError(409, 'conflict', 'The app changed while this change was being applied. Read it again and retry.');
    throw error;
  }
}

// ---- reading ---------------------------------------------------------------

/** Where an owner's app with this slug lives: its own host under `BASE_HOST`, named by the slug and the owner's username. */
export const appOrigin = (env: Pick<Env, 'BASE_HOST' | 'ENV_SUFFIX'>, slug: string, username: string) => originOf(appHost(env, slug, username));

/** Where the super app loads an app's icon from. The hash makes a changed icon, or a changed policy for icons, a new address, so the answer can be kept long. */
export const iconVersion = async (icon: string) => (await sha256Hex(ICON_POLICY + icon)).slice(0, 12);

type SummaryRow = Pick<AppRow, 'id' | 'slug' | 'name' | 'about' | 'accent' | 'icon' | 'live_version' | 'draft_version'>;

export const summary = async (env: Env, row: SummaryRow, username: string): Promise<AppSummary> => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  about: row.about,
  accent: row.accent,
  icon_url: `/s/apps/${row.id}/icon.svg?v=${await iconVersion(row.icon)}`,
  url: appOrigin(env, row.slug, username),
  live_version: row.live_version,
  draft_version: row.draft_version,
});

/** The owner's app by id or slug, not in the trash; 404 for anything else, an app token's other apps included: to the
 * token they do not exist. */
export async function loadApp(env: Env, actor: Actor, ref: string) {
  const row = await owned(env, actor.owner)
    .prepare('SELECT * FROM apps WHERE owner = ? AND (id = ? OR slug = ?) AND deleted IS NULL')
    .bind(actor.owner, ref, ref)
    .first<AppRow>();
  if (!row || !reaches(actor, row.id)) throw appNotFound(actor, `No app "${ref}"`);
  if ('appId' in actor && actor.appId !== row.id) throw new CoreError(404, 'not_found', `No app "${ref}"`);
  return row;
}

export const loadKinds = async (env: Env, owner: Owner, appId: string) =>
  (
    await owned(env, owner).prepare('SELECT name, schema, search_fields, file_fields FROM kinds WHERE app_id = ? ORDER BY name').bind(appId).all<KindRow>()
  ).results.map(kindOfRow);

/** The active app with this slug in the owner's namespace, whoever asks: it says whether the slug is taken. For an agent that names an app, `reachedAppBySlug`. */
export const ownedAppBySlug = (env: Env, owner: Owner, slug: string) =>
  owned(env, owner)
    .prepare('SELECT id, slug, name, live_version, draft_version FROM apps WHERE owner = ? AND slug = ? AND deleted IS NULL')
    .bind(owner, slug)
    .first<Pick<AppRow, 'id' | 'slug' | 'name' | 'live_version' | 'draft_version'>>();

/** The app with this slug that the agent or owner may reach, or null: an app out of an agent's reach is as one that is not there. */
export async function reachedAppBySlug(env: Env, actor: Actor, slug: string) {
  const app = await ownedAppBySlug(env, actor.owner, slug);
  return app && reaches(actor, app.id) ? app : null;
}

export type HostedApp = AppSummary & { owner: Owner; icon: string; grants: AppGrants; shortcuts: AppShortcut[] };

/** The statement that finds an app by its address, for a caller that runs it in a batch with others. `appOfRow` reads its first row. */
export const appBySlugStatement = (env: Env, slug: string, username: string) =>
  crossing(env, 'apps.host')
    .prepare('SELECT a.* FROM apps a JOIN users u ON u.id = a.owner WHERE a.slug = ? AND u.username = ? AND a.deleted IS NULL AND u.suspended IS NULL')
    .bind(slug, username);

/** What the hosting layer needs to know about an app before anyone has signed in to it, from the first row of `appBySlugStatement`; null for none. */
export const appOfRow = async (env: Env, row: AppRow | null | undefined, username: string): Promise<HostedApp | null> =>
  row
    ? { ...(await summary(env, row, username)), owner: row.owner, icon: row.icon, grants: appGrantsOf(row.grants), shortcuts: JSON.parse(row.shortcuts) }
    : null;

const filesAt = async (env: Env, owner: Owner, appId: string, version: string) =>
  (
    await owned(env, owner)
      .prepare(
        `SELECT f.path, f.blob FROM apps a JOIN app_files f ON f.app_id = a.id AND f.version = ${version} WHERE a.id = ? AND a.deleted IS NULL ORDER BY f.path`,
      )
      .bind(appId)
      .all<{ path: string; blob: string }>()
  ).results;

/** Paths and blobs of the live version: the hosting layer's service worker precache list, before auth. */
export const liveFiles = (env: Env, owner: Owner, appId: string) => filesAt(env, owner, appId, 'a.live_version');

/** Paths and blobs of the draft, or of the live version when no draft is in progress, as `entry` reads a preview's files. */
export const draftFiles = (env: Env, owner: Owner, appId: string) => filesAt(env, owner, appId, 'COALESCE(a.draft_version, a.live_version)');

export const gatesOf = async (env: Env, owner: Owner): Promise<Gates> => ({
  ...DEFAULT_GATES,
  ...JSON.parse((await owned(env, owner).prepare('SELECT gates FROM settings WHERE owner = ?').bind(owner).first<string>('gates')) ?? '{}'),
});

/**
 * `username` is the approval's owner's: a new app's address carries it. A change of routines that still waits is
 * compared with the app's routines as they are now, so the owner reads what approving it would do.
 */
const KEEPS = { owner: 'You keep your agents', sharing: 'Sharing this app keeps your agents', unknown: 'Your agents are kept' };
const agentsOffWords = (by: keyof typeof KEEPS, name: string) =>
  `${KEEPS[by]} out of what is in ${name}, so Handroll asks before their code goes live. New code can read everything in it.`;

/**
 * SQL: whether `v` is a waiting publish of a version that was never live. One that was needs no change that still waits.
 */
const NEW_VERSION = `v.type = 'publish' AND v.status = 'pending' AND NOT EXISTS (
  SELECT 1 FROM app_versions l WHERE l.app_id = v.app_id AND l.version = v.payload ->> '$.version' AND l.published IS NOT NULL)`;

/** SQL: the change of kinds that the waiting publish `v` waits for: any of its app, as agents share the app's draft. */
const KINDS_FIRST = `SELECT k.id FROM approvals k WHERE k.owner = v.owner AND k.status = 'pending' AND k.type = 'change_kinds' AND k.app_id = v.app_id
  AND ${NEW_VERSION} ORDER BY k.created LIMIT 1`;

/**
 * Denies the versions whose saves would be refused, once a change of kinds has been, and answers their ids. The rule: a
 * version waits while any change of its app's kinds does, and ends when none waits, none was approved after it was asked
 * for, and one refused since then, by an agent that asked for the version or wrote in it, is not in the app's kinds.
 * An agent that connected again is the same one. It judges what is stored, so it may run after any refusal, and again
 * before a version is approved.
 */
export async function endRefused(env: Env, owner: Owner): Promise<string[]> {
  const db = owned(env, owner);
  const refused = (
    await db
      .prepare(
        `SELECT v.id, c.payload, (SELECT json_group_array(json_object('name', n.name, 'schema', n.schema, 'search_fields', n.search_fields, 'file_fields', n.file_fields))
           FROM kinds n WHERE n.app_id = v.app_id) AS kinds
         FROM approvals v JOIN approvals c ON c.owner = v.owner AND c.app_id = v.app_id AND c.type = 'change_kinds' AND c.status = 'denied' AND c.decided >= v.created
         WHERE v.owner = ? AND ${NEW_VERSION}
           AND NOT EXISTS (SELECT 1 FROM approvals o WHERE o.owner = v.owner AND o.app_id = v.app_id AND o.type = 'change_kinds'
             AND (o.status = 'pending' OR (o.status = 'approved' AND o.decided >= v.created)))
           AND (c.agent_id IN (${idsOfSql('v.agent_id')}) OR EXISTS (SELECT 1 FROM events e WHERE e.app_id = v.app_id AND e.action = 'app.update'
             AND e.actor_id IN (${idsOfSql('c.agent_id')}) AND e.after ->> '$.version' = v.payload ->> '$.version'))`,
      )
      .bind(owner)
      .all<{ id: string; payload: string; kinds: string }>()
  ).results;
  const ended = refused.flatMap(({ id, payload, kinds }) => {
    const now = new Map((JSON.parse(kinds) as KindRow[]).map((k) => [k.name, kindOfRow(k)]));
    const inPlace = ({ name, ...kind }: KindDef) => now.has(name) && breakingChange(kind, now.get(name)!) === null;
    return (JSON.parse(payload) as { kinds: KindDef[] }).kinds.every(inPlace) ? [] : [id];
  });
  if (!ended.length) return [];
  const result = { code: 'conflict', message: 'A change of kinds this version may need was not made. Ask for a new publish of pages that do without it.' };
  await db
    .prepare(
      `UPDATE approvals SET status = 'denied', result = ?, decided = ? WHERE owner = ? AND status = 'pending' AND id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(result), Date.now(), owner, JSON.stringify(ended))
    .run();
  return ended;
}

export const approvalView = async (env: Env, row: ApprovalRow, username: string): Promise<ApprovalView> => {
  const payload = JSON.parse(row.payload) as ApprovalPayload;
  const scripted = payload.type === 'change_script_grants' ? payload.grants : payload.type === 'create_app' ? payload.app.script_grants : undefined;
  const schedule_words = scripted && scheduleWords(scripted.schedule);
  const carried = payload.type === 'create_app' ? payload.app.routines : payload.type === 'change_routines' ? payload.routines : undefined;
  const routine_changes =
    payload.type === 'change_routines' && row.status === 'pending' && row.app_id !== null
      ? diff(await storedRoutines(env, row.owner, row.app_id), payload.routines)
      : undefined;
  // As the grants are now, not as they were when it was asked: another request may have been approved in between.
  const reach =
    payload.type === 'publish' && row.status === 'pending' && row.app_id !== null && (await scriptReach(env, row.owner, row.app_id, payload.version));
  const after =
    reach && (await owned(env, row.owner).prepare(`SELECT (${KINDS_FIRST}) AS id FROM approvals v WHERE v.id = ?`).bind(row.id).first<string>('id'));
  return {
    id: row.id,
    type: row.type,
    app_id: row.app_id,
    agent_id: row.agent_id,
    agent_name: row.agent_name,
    payload,
    ...(schedule_words !== undefined && { schedule_words }),
    ...(carried?.length ? { routine_words: routineWords(carried) } : {}),
    ...(routine_changes && { routine_changes }),
    ...(reach && reach.sites.length && { script_sites: reach.sites }),
    ...(reach && reach.agentsOff && { agents_off: reach.agentsOff, agents_off_words: agentsOffWords(reach.agentsOff, reach.name) }),
    ...(after && { after }),
    reason: row.reason,
    status: row.status,
    result: row.result === null ? null : JSON.parse(row.result),
    url: `${originOf(superHost(env))}/approvals/${row.id}`,
    app_url: payload.type === 'create_app' ? appOrigin(env, payload.app.slug, username) : null,
    created: row.created,
    decided: row.decided,
  };
};

// ---- validation ------------------------------------------------------------

/** Every `pattern` and `patternProperties` key must be one a write can run, however long the text. */
function checkPatterns(schema: unknown, field: string) {
  for (const { path, pattern } of patternsIn(schema, field)) {
    try {
      compilePattern(pattern);
    } catch (error) {
      const shown = `${pattern.slice(0, 80)}${pattern.length > 80 ? '…' : ''}`;
      throw invalid(path, `The pattern at ${path} cannot be used: ${error instanceof Error ? error.message : error}. It is: ${shown}`);
    }
  }
}

const isSchema = (node: unknown) => isObject(node) || typeof node === 'boolean';

/** Every reference must point inside the schema itself: nothing is fetched, and nothing dangles. */
function checkRefs(node: unknown, root: unknown, field: string) {
  if (Array.isArray(node)) return node.forEach((n) => checkRefs(n, root, field));
  if (!isObject(node)) return;
  for (const keyword of ['$ref', '$dynamicRef', '$recursiveRef']) {
    const ref = node[keyword];
    if (typeof ref === 'string' && !isSchema(pointed(root, ref)))
      throw invalid(
        field,
        `The schema's ${keyword} "${ref}" does not resolve. Only local references like "#/$defs/name" to a part of this schema are allowed.`,
      );
  }
  Object.values(node).forEach((n) => checkRefs(n, root, field));
}

const isText = (p: unknown) => isObject(p) && (p.type === 'string' || (p.type === 'array' && isObject(p.items) && p.items.type === 'string'));

/** The bytes of a kind's definition: what its row stores. */
const kindBytes = ({ schema, search_fields, file_fields }: Omit<KindDef, 'name'>) => bytes(JSON.stringify([schema, search_fields, file_fields]));

/** The kinds an app would have with `kinds` added or changed, against the limits on one app's kinds. One that is over them can still get smaller. */
function checkKindsFit(kinds: KindDef[], existing: KindDef[] = []) {
  const all = [...existing.filter((k) => !kinds.some((kind) => kind.name === k.name)), ...kinds];
  if (all.length > Math.max(LIMITS.app_kinds, existing.length))
    throw invalid(
      'kinds',
      `The app would have ${all.length} kinds; an app has at most ${LIMITS.app_kinds} kinds. Use one kind for records of the same shape, with a field that tells them apart.`,
    );
  const size = (list: KindDef[]) => list.reduce((sum, kind) => sum + kindBytes(kind), 0);
  const total = size(all);
  if (total > Math.max(LIMITS.app_kinds_bytes, size(existing)))
    throw invalid(
      'kinds',
      `The definitions of the app's kinds would be ${total} bytes; together they are at most ${LIMITS.app_kinds_bytes / 1_000} kB. Make the schemas you send shorter, their descriptions and lists first, and keep long text in records or files.`,
    );
}

function checkKinds(kinds: unknown): Required<KindDef>[] {
  if (!Array.isArray(kinds)) throw invalid('kinds', 'kinds must be a list');
  checkKindsFit(kinds.filter(isObject) as unknown as KindDef[]); // before any schema is compiled
  const seen = new Set<string>();
  return kinds.map((kind: KindDef, i) => {
    const field = `kinds[${i}]`;
    if (!isObject(kind) || typeof kind.name !== 'string' || !KIND.test(kind.name))
      throw invalid(`${field}.name`, 'A kind name is lowercase letters, digits and underscores, starts with a letter and is at most 31 characters');
    // Grants are looked up by kind name in plain objects, and every one has a `constructor`: it would pass for a grant nobody gave.
    if (kind.name === 'constructor') throw invalid(`${field}.name`, 'A kind cannot be named "constructor". Pick another name');
    if (seen.has(kind.name)) throw invalid(`${field}.name`, `The kind "${kind.name}" is listed twice`);
    seen.add(kind.name);
    const schema = kind.schema;
    if (!isObject(schema) || schema.type !== 'object') throw invalid(`${field}.schema`, 'A kind schema is a JSON Schema with "type": "object"');
    if (schema.properties !== undefined && !isObject(schema.properties)) throw invalid(`${field}.schema`, '"properties" must be an object');
    if (schema.required !== undefined && !(Array.isArray(schema.required) && schema.required.every((r) => typeof r === 'string')))
      throw invalid(`${field}.schema`, '"required" must be a list of property names');
    checkPatterns(schema, `${field}.schema`);
    checkRefs(schema, schema, `${field}.schema`);
    try {
      new Validator(schema, '2020-12', true, compilePattern).validate({});
    } catch (error) {
      throw invalid(`${field}.schema`, `The schema does not compile: ${error instanceof Error ? error.message : error}`);
    }
    const properties = schema.properties ?? {};
    const text = Object.keys(properties).filter((p) => isText(properties[p]));
    const file_fields = kind.file_fields ?? [];
    if (!Array.isArray(file_fields) || file_fields.some((f) => !text.includes(f)))
      throw invalid(`${field}.file_fields`, 'file_fields must name top-level string or string-array properties');
    if (file_fields.length > LIMITS.kind_file_fields) throw invalid(`${field}.file_fields`, `A kind has at most ${LIMITS.kind_file_fields} file fields`);
    const searchable = text.filter((p) => !file_fields.includes(p));
    const search_fields = kind.search_fields ?? searchable;
    if (Array.isArray(search_fields) && search_fields.some((f) => file_fields.includes(f)))
      throw invalid(`${field}.file_fields`, 'A file field holds a file id, so it cannot also be a search field');
    if (!Array.isArray(search_fields) || search_fields.some((f) => !searchable.includes(f)))
      throw invalid(`${field}.search_fields`, 'search_fields must name top-level string or string-array properties');
    return { name: kind.name, schema, search_fields, file_fields };
  });
}

/** Record grants in one form: each kind once, sorted by name. `field` is where the caller passed them. */
function checkRecords(value: unknown, kinds: string[], field: string): RecordGrants {
  if (!isObject(value)) throw invalid(field, `${field} maps a kind to "read" or "write"; a kind left out gets no access`);
  for (const [kind, access] of Object.entries(value)) {
    if (!kinds.includes(kind)) throw invalid(`${field}.${kind}`, `${field} names "${kind}", which is not a kind of this app`);
    if (access !== 'read' && access !== 'write') throw invalid(`${field}.${kind}`, `Access to "${kind}" is "read" or "write"; leave the kind out for none`);
  }
  return Object.fromEntries(Object.entries(value as RecordGrants).sort(([a], [b]) => (a < b ? -1 : 1)));
}

const APP_GRANT_KEYS = ['records', 'share_target', ...DEVICES, 'widget'];

/** An app's grants as stored. One stored before a grant existed does not have it. */
export const appGrantsOf = (stored: string): AppGrants => ({
  camera: false,
  microphone: false,
  location: false,
  widget: null,
  ...(JSON.parse(stored) as Pick<AppGrants, 'records' | 'share_target'> & Partial<AppGrants>),
});

/**
 * Grants as they are written down, in an app or in a request that waits: without `widget` when there is none. A version of
 * Handroll from before it refuses a grant it does not know, so after a rollback no request with one could be approved.
 */
const storedGrants = <T extends { widget?: AppGrants['widget'] }>({ widget, ...grants }: T) => (widget ? { ...grants, widget } : grants);

/** The installed app's grants in one form. */
function checkAppGrants(input: unknown, kinds: Pick<KindDef, 'name' | 'schema' | 'file_fields'>[]): AppGrants {
  if (!isObject(input))
    throw invalid(
      'grants',
      'grants is {"records": {"<kind>": "read" or "write"}, "share_target"?, "camera"?, "microphone"?, "location"?: true or false, "widget"?: an object or null}',
    );
  for (const key of Object.keys(input)) {
    if (!APP_GRANT_KEYS.includes(key))
      throw invalid(`grants.${key}`, `"${key}" is not a grant of an installed app. The grants are ${new Intl.ListFormat('en-GB').format(APP_GRANT_KEYS)}.`);
  }
  const flag = (key: 'share_target' | Device) => {
    const { [key]: value = false } = input;
    if (typeof value !== 'boolean') throw invalid(`grants.${key}`, `${key} must be true or false`);
    return value;
  };
  const records = checkRecords(
    input.records,
    kinds.map((k) => k.name),
    'grants.records',
  );
  return {
    records,
    share_target: flag('share_target'),
    camera: flag('camera'),
    microphone: flag('microphone'),
    location: flag('location'),
    widget: checkWidget(input.widget, kinds, records),
  };
}

/** Would `after` let its holder reach any kind further than `before` did: read what it could not, or write what it could only read? */
const addsRecords = (before: RecordGrants = {}, after: RecordGrants = {}) =>
  Object.entries(after).some(([kind, access]) => (access === 'write' ? before[kind] !== 'write' : !before[kind]));

/** Would `after` let the installed app do anything `before` did not? That is what the owner must approve. */
export const addsAppGrants = (before: AppGrants, after: AppGrants) =>
  addsRecords(before.records, after.records) ||
  (after.share_target && !before.share_target) ||
  addsDevice(before, after) ||
  addsWidget(before.widget, after.widget);

/** Would `after` let the app ask for a camera, a microphone or a place it could not ask for before? A new app has no `before`. */
const addsDevice = (before: AppGrants | null, after: AppGrants) => DEVICES.some((device) => after[device] && !before?.[device]);

/** Why replacing `before` with `after` could invalidate a stored record, or null when the change only adds. */
export function breakingChange(
  { schema: before, file_fields: filesBefore = [] }: Pick<KindDef, 'schema' | 'file_fields'>,
  { schema: after, file_fields: filesAfter = [] }: Pick<KindDef, 'schema' | 'file_fields'>,
): string | null {
  const was = (before.properties ?? {}) as Record<string, unknown>;
  const now = (after.properties ?? {}) as Record<string, unknown>;
  for (const name of Object.keys(was)) {
    if (!Object.hasOwn(now, name)) return `The property "${name}" was removed. Existing records may hold it, so a property can never be removed.`;
    if (stable(was[name]) !== stable(now[name]))
      return `The schema of the existing property "${name}" changed. Existing records were written under the old one; add a new property instead.`;
  }
  // A file field is a promise about what records hold: a record written before it was one holds plain text, and a client that
  // reads the name as a file id would trip over it; a name taken out leaves stored ids that nothing owns.
  const turned = filesAfter.find((name) => Object.hasOwn(was, name) && !filesBefore.includes(name));
  if (turned) return `"${turned}" became a file field. Existing records hold plain text there, so make a new property a file field instead.`;
  const dropped = filesBefore.find((name) => !filesAfter.includes(name));
  if (dropped) return `"${dropped}" is no longer a file field. Existing records hold file ids there, so a file field stays one.`;
  const required = new Set((before.required ?? []) as string[]);
  const added = ((after.required ?? []) as string[]).find((name) => !required.has(name));
  if (added) return `"${added}" became required. Existing records may lack it, so anything new must be optional.`;
  const free = new Set(['properties', 'required', 'title', 'description']);
  const keyword = [...new Set([...Object.keys(before), ...Object.keys(after)])].find((k) => !free.has(k) && stable(before[k]) !== stable(after[k]));
  if (keyword) return `The schema keyword "${keyword}" changed. Only new optional properties can be added to an existing kind.`;
  return null;
}

// ---- planning: validate, then return the statements that apply the change ---

function checkName(name: unknown): asserts name is string {
  if (typeof name !== 'string' || !name.trim() || name.length > 60) throw invalid('name', 'A name is 1 to 60 characters');
}
/** An app's sentence on what it does, trimmed: one line, so a list can show it under the name. Empty means none. */
export function checkAbout(about: unknown): string {
  const text = typeof about === 'string' ? about.trim() : undefined;
  if (text === undefined || text.length > LIMITS.about_chars || /[\n\v\f\r\u0085\u2028\u2029]/.test(text))
    throw invalid('about', `about is one sentence on what the app does: one line of at most ${LIMITS.about_chars} characters`);
  return text;
}
const BRIEF_KEYS = ['outcome', 'requirements', 'left_out', 'signals'] as const;
const NO_BRIEF: AppBrief = { outcome: '', requirements: [], left_out: [], signals: [] };
/**
 * What an app is for, trimmed and checked: the four parts and no other key, an outcome of at most
 * `LIMITS.brief_outcome_chars`, and in each list at most `LIMITS.brief_lines` lines of 1 to `LIMITS.brief_line_chars`
 * characters, none with a line break, so a line can be cited by its position. A part left out is empty. A brief whose
 * four parts are all empty is none, which is null.
 */
export function checkBrief(brief: unknown): AppBrief | null {
  const shape = `brief is {"outcome": "...", "requirements": ["..."], "left_out": ["..."], "signals": ["..."]}, and no other key`;
  if (!isObject(brief)) throw invalid('brief', shape);
  const other = Object.keys(brief).find((key) => !(BRIEF_KEYS as readonly string[]).includes(key));
  if (other !== undefined) throw invalid('brief', `brief has no part "${other}". ${shape}`);
  const { outcome = '', ...lists } = brief;
  if (typeof outcome !== 'string' || outcome.trim().length > LIMITS.brief_outcome_chars)
    throw invalid('brief.outcome', `brief.outcome is text of at most ${LIMITS.brief_outcome_chars} characters`);
  const checked: AppBrief = { ...NO_BRIEF, outcome: outcome.trim() };
  for (const part of ['requirements', 'left_out', 'signals'] as const) {
    const lines = lists[part] ?? [];
    if (!Array.isArray(lines) || lines.length > LIMITS.brief_lines)
      throw invalid(`brief.${part}`, `brief.${part} is a list of at most ${LIMITS.brief_lines} lines`);
    checked[part] = lines.map((line, i) => {
      const text = typeof line === 'string' ? line.trim() : undefined;
      if (!text || text.length > LIMITS.brief_line_chars || /[\n\v\f\r\u0085\u2028\u2029]/.test(text))
        throw invalid(`brief.${part}`, `Line ${i + 1} of brief.${part} is one line of 1 to ${LIMITS.brief_line_chars} characters, with no line break`);
      return text;
    });
  }
  return BRIEF_KEYS.every((key) => (key === 'outcome' ? !checked.outcome : !checked[key].length)) ? null : checked;
}
/** What differs between two briefs, each as a `brief.change` event holds it: only the parts that changed, and null for none. */
function briefChange(before: AppBrief | null, after: AppBrief | null) {
  const [from, to] = [before ?? NO_BRIEF, after ?? NO_BRIEF];
  const parts = BRIEF_KEYS.filter((key) => JSON.stringify(from[key]) !== JSON.stringify(to[key]));
  const only = (of: AppBrief | null) => (of ? (Object.fromEntries(parts.map((key) => [key, of[key]])) as Partial<AppBrief>) : null);
  return { before: only(before), after: only(after) };
}
/** The statements that replace an app's brief with `next` (null for none) and say what changed. None when the brief would stay as it is. */
function setBrief(env: Env, actor: Author, app: AppRow, next: AppBrief | null): Batchable<'owned'>[] {
  const stored = app.brief ? (JSON.parse(app.brief) as AppBrief) : null;
  if (JSON.stringify(stored) === JSON.stringify(next)) return [];
  return [
    owned(env, actor.owner)
      .prepare('UPDATE apps SET brief = ? WHERE id = ? AND owner = ?')
      .bind(next && JSON.stringify(next), app.id, actor.owner),
    ...event(env, actor, app.id, 'brief.change', briefChange(stored, next)),
  ];
}
/** An app's long-press shortcuts: at most `LIMITS.shortcuts`, each a one-line name and a path on the app's own host. */
export function checkShortcuts(value: unknown): AppShortcut[] {
  const shape = `shortcuts is a list of at most ${LIMITS.shortcuts} {"name": "Today", "url": "/today"}, a name being one line of 1 to ${LIMITS.shortcut_name_chars} characters`;
  if (!Array.isArray(value) || value.length > LIMITS.shortcuts) throw invalid('shortcuts', shape);
  return value.map((entry) => {
    if (!isObject(entry) || typeof entry.name !== 'string') throw invalid('shortcuts', shape);
    const name = entry.name.trim();
    if (!name || name.length > LIMITS.shortcut_name_chars || /[\n\v\f\r\u0085\u2028\u2029]/.test(name)) throw invalid('shortcuts', shape);
    return { name, url: appPath(entry.url, 'shortcuts') };
  });
}
function checkAccent(accent: unknown): asserts accent is string {
  if (typeof accent !== 'string' || !/^#[0-9a-f]{6}$/i.test(accent)) throw invalid('accent', 'accent is a colour written as #rrggbb');
}
/** An SVG's source as an XML parser reads it: a character may be written as its number. A name may still carry a prefix. */
const xmlText = (svg: string) =>
  svg.replace(/&#(?:x([0-9a-f]+)|([0-9]+));/gi, (_, hex?: string, dec?: string) => {
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
function checkIcon(icon: unknown): asserts icon is string {
  if (typeof icon !== 'string' || bytes(icon) > MAX_ICON || !/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(icon))
    throw invalid('icon', 'icon is SVG source of at most 20 kB');
  if (/<(?:[^\s<>/]+:)?(?:script|foreignObject)|\bon[a-z]+\s*=|javascript:|www\.w3\.org\/1999\/xhtml/i.test(xmlText(icon)))
    throw invalid(
      'icon',
      'An icon is a drawing only: it cannot carry scripts, event handlers, foreignObject or HTML (the namespace http://www.w3.org/1999/xhtml)',
    );
}
/**
 * What an icon costs to draw, asked when somebody first gives it: not of one an app already has or its copy takes over,
 * nor again when a request that waited is approved. A CDATA section is read as the text in it, and CSS allows a comment
 * after a property's name.
 */
function checkNewIcon(icon: unknown) {
  checkIcon(icon);
  const text = xmlText(icon).replace(/<!\[CDATA\[|\]\]>/g, '');
  const elements = [...text.matchAll(/<(?:[^\s<>/!?:]+:)?([^\s<>/!?:]+)/g)].map(([, name]) => name!.toLowerCase());
  const clips = elements.filter((name) => name === 'clippath').length;
  if (elements.length > MAX_ICON_ELEMENTS || clips > 1 || elements.some((name) => COSTLY_ELEMENTS.includes(name)) || /\bfilter\s*(?:[:=]|\/\*)/i.test(text))
    throw invalid(
      'icon',
      `An icon has at most ${MAX_ICON_ELEMENTS} elements and one clipPath, and no ${COSTLY_ELEMENTS.slice(0, -1).join(', ')} or ${COSTLY_ELEMENTS.at(-1)}: those can cost more to draw than a request may. Join shapes of one colour into one path, and shade with a gradient or an opacity`,
    );
}

/** Loaded when one is copied: the examples are text the bundler puts in, so what runs this file without it could not load it. */
const exampleNamed = async (name: string) => (await import('../examples')).exampleNamed(name);

const LAYER_NAME = /^[a-z][a-z0-9-]*$/;
const LAYER_VERSION = /^\d+\.\d+\.\d+$/;
/**
 * The layers an app is pinned to, as given: a list of `{ name, version }`, one per name. Core is handed pins, not names:
 * that a pin names a layer that exists is for the entry point that resolved it, and is not checked here. Left out is none.
 */
function checkLayers(value: unknown): LayerPin[] {
  if (value === undefined) return [];
  const shape = 'layers is a list of {"name": "games", "version": "1.0.0"}';
  if (!Array.isArray(value)) throw invalid('layers', shape);
  const seen = new Set<string>();
  return value.map((pin: unknown, i) => {
    const field = `layers[${i}]`;
    if (!isObject(pin) || Object.keys(pin).some((key) => key !== 'name' && key !== 'version'))
      throw invalid('layers', `${field} is {"name", "version"} and nothing else. ${shape}`);
    const { name, version } = pin;
    if (typeof name !== 'string' || !LAYER_NAME.test(name))
      throw invalid('layers', `${field}.name is lowercase letters, digits and hyphens, and starts with a letter`);
    if (typeof version !== 'string' || !LAYER_VERSION.test(version))
      throw invalid('layers', `${field}.version is three whole numbers joined by dots, like "1.0.0"`);
    if (seen.has(name)) throw invalid('layers', `The layer "${name}" is pinned twice`);
    seen.add(name);
    return { name, version };
  });
}

/** The first draft's files, path to text, which only an app made empty takes, and only with a layer to name it after. */
function checkStarter(value: unknown, layers: LayerPin[], from?: CopyOf): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (from) throw invalid('starter', 'A copy brings its own files, not a starter');
  if (!layers.length) throw invalid('starter', "A starter is a layer's, so name the layer in layers");
  if (!isObject(value) || Object.values(value).some((text) => typeof text !== 'string')) throw invalid('starter', 'starter maps each path to its text');
  return value as Record<string, string>;
}

async function planCreate(env: Env, actor: Author, input: CreateAppInput, from?: CopyOf): Promise<Plan> {
  if (!isObject(input)) throw new CoreError(400, 'bad_request', 'Missing the app definition');
  const { slug, name, icon, accent } = input;
  if (!isSlug(slug)) throw invalid('slug', 'A slug is 2 to 31 lowercase letters and digits, starts with a letter and is not a reserved name');
  checkName(name);
  const about = checkAbout(input.about ?? '');
  const brief = input.brief === undefined ? null : checkBrief(input.brief);
  const shortcuts = checkShortcuts(input.shortcuts ?? []);
  checkAccent(accent);
  checkIcon(icon);
  const kinds = checkKinds(input.kinds);
  const layers = checkLayers(input.layers);
  const starter = checkStarter(input.starter, layers, from);
  const grants = checkAppGrants(input.grants, kinds);
  // An agent declaring routines holds them, and writes their instructions. A copy's routines are its source's, so
  // they have no holder, whoever asked for the copy, and come as they are.
  const declared = actor.type === 'agent' && !from;
  const routines = checkRoutines(
    input.routines,
    kinds.map((k) => k.name),
    () => declared,
  );
  // Checked as `change_script_grants` checks them, so a new app's script starts where that tool would have taken it.
  const checked =
    input.script_grants === undefined
      ? {}
      : checkGrants(
          input.script_grants,
          kinds.map((k) => k.name),
          env,
          await savedKeys(env, actor.owner),
        );
  const script_grants = Object.keys(checked).length ? checked : undefined;
  if (await ownedAppBySlug(env, actor.owner, slug)) throw taken(slug);
  const db = owned(env, actor.owner);
  // A copy: the source must still be there, with the version that was shown.
  // `duplicate` has told an agent of a wrong name. One missing here left while the request waited, and its owner reads this.
  const example =
    from && 'example' in from
      ? await exampleNamed(from.example).catch(() => {
          throw new CoreError(404, 'not_found', `${from.name} is no longer one of Handroll’s examples. Ask your agent for something like it.`);
        })
      : null;
  // The files are the example's of today, so what was asked for with them must be too: a deploy while the request waits can change both.
  const needs = (app: Pick<CreateAppInput, 'kinds' | 'grants' | 'layers'>) => JSON.stringify([app.kinds, app.grants, checkLayers(app.layers)]);
  if (example && needs(input) !== needs(example.app))
    throw new CoreError(409, 'conflict', `${example.app.name} has changed since this copy was asked for. Ask your agent to copy it again.`);
  const copied = from && 'app_id' in from ? from : null;
  const source = copied && (await loadApp(env, actor, copied.app_id));
  if (source && !(await db.prepare('SELECT 1 FROM app_versions WHERE app_id = ? AND version = ?').bind(source.id, copied.version).first()))
    throw new CoreError(404, 'not_found', `"${source.name}" has no version ${copied.version}`);

  const id = crypto.randomUUID();
  const now = Date.now();
  // An example's files are the first draft, as a starter's are.
  const first = starter
    ? { files: starter, note: `Starter of ${layers[0]!.name}@${layers[0]!.version}` }
    : example && { files: example.files, note: `Copy of Handroll's example ${example.app.name}` };
  // The blobs are in R2 before the batch that names them; a batch that fails leaves them to the cron's sweep.
  const firstFiles = first && (await installFiles(env, actor.owner, id, { write: first.files }));
  const note = copied && `Copy of ${copied.name}, version ${copied.version}`.slice(0, 200);
  return {
    appId: id,
    ...(!from && { drawn: icon }),
    // An approval carries the routines and script grants as checked, not as sent: the owner reads what approving it stores.
    grants: {
      payload: {
        type: 'create_app',
        app: {
          ...input,
          grants: storedGrants(input.grants),
          brief: brief ?? undefined,
          ...(input.routines !== undefined && { routines }),
          script_grants,
          layers: layers.length ? layers : undefined,
          starter,
        },
        ...(from && { from }),
      },
      adds: true,
      sensitive: addsDevice(null, grants) || !!script_grants,
      widget: addsWidget(null, grants.widget),
    },
    statements: [
      // A duplicate of a copy still runs the giver's code, so it keeps who that was.
      db
        .prepare(
          'INSERT INTO apps (id, owner, slug, name, about, brief, shortcuts, icon, accent, grants, layers, created, active, copied_from, review_mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(
          id,
          actor.owner,
          slug,
          name.trim(),
          about,
          brief && JSON.stringify(brief),
          JSON.stringify(shortcuts),
          icon,
          accent.toLowerCase(),
          JSON.stringify(storedGrants(grants)),
          JSON.stringify(layers),
          now,
          now,
          source ? source.copied_from : null,
          // An app an agent makes is the one its owner will most want changed. A duplicate starts as a copy does, without it.
          +(actor.type === 'agent' && !from),
        ),
      ...kinds.map((k) =>
        db
          .prepare('INSERT INTO kinds (app_id, name, owner, schema, search_fields, file_fields, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(id, k.name, actor.owner, JSON.stringify(k.schema), JSON.stringify(k.search_fields), JSON.stringify(k.file_fields), now, now),
      ),
      // Before its routines, which only an agent that reaches the app may hold.
      ...(actor.type === 'agent' ? [joinReach(env, actor.owner, actor.id, id)] : []),
      ...routines.map((r) => insertRoutine(env, id, actor.owner, r, declared ? actor.id : null)),
      ...event(env, actor, id, 'app.create', {
        after: { slug, name: name.trim(), accent, kinds, grants, ...(from && { from }) },
        row: jsonBytes(JSON.stringify([icon, brief, routines])),
      }),
      ...(script_grants
        ? [
            ...event(env, actor, id, 'script.change', { before: {}, after: script_grants }),
            // As `change_script_grants` starts a script: its cursor at the newest event, so it never replays history.
            db
              .prepare('INSERT INTO scripts (app_id, owner, grants, cursor, next_run) VALUES (?, ?, ?, (SELECT COALESCE(MAX(id), 0) FROM events), ?)')
              .bind(id, actor.owner, JSON.stringify(script_grants), nextDue(script_grants.schedule, now)),
          ]
        : []),
      ...(await quota.appGuard(env, actor.owner)),
      // Version 1 of a copy is a draft with the source version's files. The blobs are shared: nothing is copied in R2.
      ...(source
        ? [
            db.prepare('INSERT INTO app_versions (app_id, version, note, created, created_by) VALUES (?, 1, ?, ?, ?)').bind(id, note, now, actor.name),
            db
              .prepare(
                'INSERT INTO app_files (app_id, version, path, blob, size, content_type) SELECT ?, 1, path, blob, size, content_type FROM app_files WHERE app_id = ? AND version = ?',
              )
              .bind(id, source.id, copied!.version),
            ...versionGuard(env, actor.owner, id, 1, now),
            db.prepare('UPDATE apps SET draft_version = 1 WHERE id = ? AND owner = ?').bind(id, actor.owner),
          ]
        : []),
      // Version 1 of an app with a starter, or of an example's copy, is a draft with exactly those files.
      ...(firstFiles
        ? [
            db.prepare('INSERT INTO app_versions (app_id, version, note, created, created_by) VALUES (?, 1, ?, ?, ?)').bind(id, first!.note, now, actor.name),
            ...firstFiles,
            db.prepare('UPDATE apps SET draft_version = 1 WHERE id = ? AND owner = ?').bind(id, actor.owner),
            ...(await quota.bytesGuard(env, actor.owner, id, 1)),
          ]
        : []),
      ...((source || first) && artifactsOn(env) ? [firstDue(db, id, now)] : []),
    ],
    // The git side of a copy or of a starter: a plain repo, with version 1 as its first commit. It carries on after the
    // answer (`repos.mirror` keeps it alive), since making a repo takes seconds and the app needs none to work. A failure
    // is left on the app's app_repos row and repaired like any other commit that failed.
    after: () => {
      count(env, 'app_created', actor.owner, id);
      if ((source || first) && artifactsOn(env)) void mirrorVersion(env, actor.owner, id, { version: 1, note: first?.note ?? note, commit: null });
    },
  };
}

/**
 * The statements that rebuild one kind's search rows in `fts` from the records in `table`: `records` and `records_fts`,
 * or `scratch_records` and `scratch_records_fts`, which hold the same columns. The text is the one records.ts indexes:
 * the named top-level strings, and the strings inside named string arrays.
 */
function reindexStmts(env: Env, owner: Owner, table: string, fts: string, appId: string, kind: string, searchFields: string[]): Batchable<'owned'>[] {
  const db = owned(env, owner);
  return [
    db.prepare(`DELETE FROM ${fts} WHERE app_id = ? AND kind = ?`).bind(appId, kind),
    db
      .prepare(
        `INSERT INTO ${fts} (record_id, app_id, kind, text)
         SELECT r.id, r.app_id, r.kind, ${searchTextSql('r.data', '?1')}
         FROM ${table} r WHERE r.app_id = ?2 AND r.kind = ?3 AND r.deleted IS NULL`,
      )
      .bind(JSON.stringify(searchFields), appId, kind),
  ];
}

async function planKinds(env: Env, actor: Author, appId: string, input: KindDef[], records?: RecordGrants): Promise<Plan> {
  const app = await loadApp(env, actor, appId);
  const kinds = checkKinds(input);
  if (!kinds.length) throw invalid('kinds', 'Name at least one kind to add or change');
  const rows = (
    await owned(env, actor.owner).prepare('SELECT name, schema, search_fields, file_fields FROM kinds WHERE app_id = ?').bind(app.id).all<KindRow>()
  ).results;
  const existing = new Map(rows.map((k) => [k.name, { raw: k, ...kindOfRow(k) }]));
  checkKindsFit(kinds, [...existing.values()]);
  // The installed app's access rides along only for kinds this change adds; an existing kind's access is a change of grants.
  const added =
    records === undefined
      ? {}
      : checkRecords(
          records,
          kinds.map((k) => k.name),
          'grants.records',
        );
  for (const kind of Object.keys(added)) {
    if (existing.has(kind))
      throw invalid(
        `grants.records.${kind}`,
        `"${kind}" already exists, so the installed app's access to it is a change of grants of its own (change_app_grants)`,
      );
  }
  const now = Date.now();
  const statements = kinds.flatMap((kind) => {
    const found = existing.get(kind.name);
    const before = found && { name: found.name, schema: found.schema, search_fields: found.search_fields, file_fields: found.file_fields };
    const why = before && breakingChange(before, kind);
    if (why) throw new CoreError(422, 'breaking_schema', `The change to "${kind.name}" could invalidate existing records. ${why}`, { why, kind: kind.name });
    const reindex = before && stable(before.search_fields) !== stable(kind.search_fields);
    return [
      // Checked against this exact old definition: a change committed meanwhile makes this one a 409, never a lost update.
      guard(
        owned(env, actor.owner),
        '(SELECT schema || search_fields || file_fields FROM kinds WHERE app_id = ? AND name = ?) IS ?',
        app.id,
        kind.name,
        found ? found.raw.schema + found.raw.search_fields + found.raw.file_fields : null,
      ),
      ...(reindex
        ? [
            ...reindexStmts(env, actor.owner, 'records', 'records_fts', app.id, kind.name, kind.search_fields),
            // The scratch is indexed as the app is; an app with no scratch has no rows, and these do nothing.
            ...reindexStmts(env, actor.owner, 'scratch_records', 'scratch_records_fts', app.id, kind.name, kind.search_fields),
          ]
        : []),
      owned(env, actor.owner)
        .prepare(
          `INSERT INTO kinds (app_id, name, owner, schema, search_fields, file_fields, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (app_id, name) DO UPDATE SET schema = excluded.schema, search_fields = excluded.search_fields, file_fields = excluded.file_fields, updated = excluded.updated WHERE kinds.owner = excluded.owner`,
        )
        .bind(app.id, kind.name, app.owner, JSON.stringify(kind.schema), JSON.stringify(kind.search_fields), JSON.stringify(kind.file_fields), now, now),
      ...event(env, actor, app.id, 'kind.change', { kind: kind.name, before: before ?? null, after: kind }),
    ];
  });
  if (Object.keys(added).length) {
    const before = appGrantsOf(app.grants);
    statements.push(
      owned(env, actor.owner)
        .prepare('UPDATE apps SET grants = json_patch(grants, ?) WHERE id = ? AND owner = ?')
        .bind(JSON.stringify({ records: added }), app.id, actor.owner),
      ...event(env, actor, app.id, 'grants.change', { before, after: { ...before, records: { ...before.records, ...added } } }),
    );
  }
  return { appId: app.id, statements };
}

async function planGrants(env: Env, actor: Author, appId: string, input: CreateAppInput['grants']): Promise<Plan> {
  const app = await loadApp(env, actor, appId);
  const grants = checkAppGrants(input, await loadKinds(env, actor.owner, app.id));
  const before = appGrantsOf(app.grants);
  return {
    appId: app.id,
    grants: {
      payload: { type: 'change_grants', grants: storedGrants(grants) },
      adds: addsAppGrants(before, grants),
      sensitive: addsDevice(before, grants),
      widget: addsWidget(before.widget, grants.widget),
    },
    statements: [
      // Checked against the grants this was compared with: a change committed meanwhile makes this one a 409, so a removal never turns into an unapproved addition.
      guard(owned(env, actor.owner), '(SELECT grants FROM apps WHERE id = ?) IS ?', app.id, app.grants),
      owned(env, actor.owner)
        .prepare('UPDATE apps SET grants = ? WHERE id = ? AND owner = ?')
        .bind(JSON.stringify(storedGrants(grants)), app.id, actor.owner),
      ...event(env, actor, app.id, 'grants.change', { before, after: grants }),
    ],
  };
}

/** The whole set of routines the app is to have. It waits only when it adds a routine or changes what the owner reads of one. */
async function planRoutines(env: Env, actor: Author, appId: string, input: RoutineDef[]): Promise<Plan> {
  const app = await loadApp(env, actor, appId);
  const change = await planRoutineChange(
    env,
    actor,
    app,
    input,
    (await loadKinds(env, actor.owner, app.id)).map((k) => k.name),
  );
  return { appId: app.id, grants: { payload: { type: 'change_routines', routines: change.next }, adds: change.adds }, statements: change.statements };
}

async function planIdentity(env: Env, actor: Author, appId: string, input: AppIdentity): Promise<Plan> {
  const app = await loadApp(env, actor, appId);
  if (!isObject(input)) throw new CoreError(400, 'bad_request', 'Missing the name, icon, accent, about or shortcuts');
  const { name, icon, accent, about, shortcuts } = input;
  if (name === undefined && icon === undefined && accent === undefined && about === undefined && shortcuts === undefined)
    throw invalid('name', 'Give a new name, icon, accent, about or shortcuts');
  if (name !== undefined) checkName(name);
  if (accent !== undefined) checkAccent(accent);
  if (icon !== undefined) checkIcon(icon);
  const next = {
    name: name?.trim() ?? app.name,
    about: about === undefined ? app.about : checkAbout(about),
    shortcuts: shortcuts === undefined ? app.shortcuts : JSON.stringify(checkShortcuts(shortcuts)),
    icon: icon ?? app.icon,
    accent: accent?.toLowerCase() ?? app.accent,
  };
  // The log names what changed. An icon is 20 kB of SVG, so it is only marked.
  const changed = (of: typeof next) => ({
    ...(name !== undefined && { name: of.name }),
    ...(accent !== undefined && { accent: of.accent }),
    ...(about !== undefined && { about: of.about }),
    ...(shortcuts !== undefined && { shortcuts: JSON.parse(of.shortcuts) as AppShortcut[] }),
    ...(icon !== undefined && { icon: true }),
  });
  return {
    appId: app.id,
    ...(next.icon !== app.icon && { drawn: next.icon }),
    statements: [
      owned(env, actor.owner)
        .prepare('UPDATE apps SET name = ?, about = ?, shortcuts = ?, icon = ?, accent = ? WHERE id = ? AND owner = ?')
        .bind(next.name, next.about, next.shortcuts, next.icon, next.accent, app.id, actor.owner),
      ...event(env, actor, app.id, 'identity.change', { before: changed(app), after: changed(next) }),
    ],
  };
}

const GRANT_KEYS = ['schedule', 'on_record', 'records', 'notify', 'ai', 'hosts'];
const HOST_KEYS = ['host', 'methods', 'secret', 'token_path'];

type SavedKey = { name: string; host: string; broken: number | null; connection: number };

/** The hosts of a grant set in one form: one entry a host, sorted by host, each with its methods spelled out and sorted. */
function checkHosts(value: unknown, env: Env, keys: SavedKey[]): HostGrant[] {
  const bad = (message: string) => invalid('script_grants.hosts', message);
  const shape =
    'hosts is a list of {"host": "api.example.com", "methods"?: ["GET", "POST"], "secret"?: "the name of a saved key", "token_path"?: "/where/the/key/buys/a/token"}';
  if (!Array.isArray(value)) throw bad(shape);
  if (value.length > LIMITS.script_hosts) throw bad(`hosts names ${value.length} hosts; a script may reach at most ${LIMITS.script_hosts}`);
  const hosts = value.map((entry): HostGrant => {
    if (!isObject(entry) || Object.keys(entry).some((k) => !HOST_KEYS.includes(k))) throw bad(shape);
    const { host, methods = ['GET'], secret, token_path } = entry;
    if (!isOutsideHost(host, env)) {
      throw bad(
        `${JSON.stringify(host)} is not a host a script may reach. Give the exact lowercase name, like "api.example.com": no "https://", port, path, wildcard or IP address, and not a private or Handroll host.`,
      );
    }
    if (!Array.isArray(methods) || !methods.length || methods.some((m) => !HOST_METHODS.includes(m as HostMethod)))
      throw bad(`methods of ${host} is a list from ${HOST_METHODS.join(', ')}; leave it out for GET only`);
    if (secret !== undefined) {
      const key = typeof secret === 'string' ? keys.find((k) => k.name === secret) : undefined;
      // Read by an agent (change_script_grants, dry_run_script) and by the owner, when a key is removed between the consent screen loading and Approve.
      if (!key)
        throw bad(
          `${host} needs the key ${JSON.stringify(secret)}, and no key of that name is saved in Handroll. A key is saved in Handroll under Settings, "Keys & connected services"; an agent sees the saved names with list_connector_keys.`,
        );
      if (key.host !== host) throw bad(`The key "${key.name}" was saved for ${key.host} and can only be sent there, not to ${host}`);
      if (key.broken !== null)
        throw bad(
          `${host} needs the connection "${key.name}", and the service has stopped accepting it. Only the user can reconnect it, in Handroll under Settings, "Keys & connected services".`,
        );
      if (token_path !== undefined && key.connection)
        throw bad(`token_path of ${host} is for a key the user pasted, and "${key.name}" is a connection, which Handroll already renews: leave token_path out`);
    }
    if (token_path !== undefined) {
      if (secret === undefined) throw bad(`token_path of ${host} is where a saved key is traded for a token, so it needs a "secret" too`);
      if (!isTokenPath(token_path, host)) {
        throw bad(
          `token_path of ${host} is a path on that same host, like "/oauth/token": it starts with "/", has at most ${LIMITS.token_path_chars} characters, and has no "https://", host, query, "#", "%", "\\", "//", "." or ".." part`,
        );
      }
    }
    return {
      host,
      methods: HOST_METHODS.filter((m) => methods.includes(m)),
      ...(secret !== undefined && { secret: secret as string }),
      ...(token_path !== undefined && { token_path }),
    };
  });
  const twice = hosts.find((h, i) => hosts.findIndex((o) => o.host === h.host) !== i);
  if (twice) throw bad(`hosts names ${twice.host} twice; name each host once, with all its methods`);
  return hosts.sort((a, b) => (a.host < b.host ? -1 : 1));
}

/** A schedule an agent may ask for: a cron and a zone and nothing else, which `checkCron` accepts. */
function checkSchedule(schedule: unknown, field: string): ScriptGrants['schedule'] {
  if (schedule === undefined) return undefined;
  if (
    !isObject(schedule) ||
    Object.keys(schedule).some((k) => k !== 'cron' && k !== 'tz') ||
    typeof schedule.cron !== 'string' ||
    typeof schedule.tz !== 'string'
  )
    throw invalid(
      field,
      'schedule is {"cron": five fields, "tz": an IANA time zone}, both required, like {"cron": "30 7 * * 1-5", "tz": "Europe/London"} for 7:30 on weekdays',
    );
  const why = checkCron(schedule.cron, schedule.tz);
  if (why) throw invalid(field, why);
  return { cron: schedule.cron, tz: schedule.tz };
}

/** A valid grant set in one form: lists sorted without repeats, a host's methods spelled out, and nothing that grants nothing. */
function checkGrants(input: unknown, kinds: string[], env: Env, keys: SavedKey[]): ScriptGrants {
  if (!isObject(input)) throw new CoreError(400, 'bad_request', 'Missing the script grants');
  const field = (key: string) => `script_grants.${key}`;
  for (const key of Object.keys(input)) {
    if (!GRANT_KEYS.includes(key))
      throw invalid(field(key), `"${key}" is not a script grant. The grants are ${new Intl.ListFormat('en-GB').format(GRANT_KEYS)}.`);
  }
  const records = input.records === undefined ? {} : checkRecords(input.records, kinds, field('records'));
  const listed = input.on_record ?? [];
  if (!Array.isArray(listed)) throw invalid(field('on_record'), 'on_record is a list of kind names');
  for (const kind of listed) {
    if (typeof kind !== 'string' || !kinds.includes(kind))
      throw invalid(field('on_record'), `on_record names ${JSON.stringify(kind)}, which is not a kind of this app`);
  }
  const on_record = [...new Set(listed as string[])].sort();
  const blind = on_record.find((kind) => !records[kind]);
  if (blind) throw invalid(field('on_record'), `on_record names "${blind}", which the script could not read. Give it "read" or "write" in records as well.`);

  const { notify, ai } = input;
  const schedule = checkSchedule(input.schedule, field('schedule'));
  if (notify !== undefined && typeof notify !== 'boolean') throw invalid(field('notify'), 'notify must be true or false');
  if (ai !== undefined && typeof ai !== 'boolean') throw invalid(field('ai'), 'ai must be true or false');
  const hosts = input.hosts === undefined ? [] : checkHosts(input.hosts, env, keys);
  return {
    ...(schedule && { schedule }),
    ...(on_record.length && { on_record }),
    ...(Object.keys(records).length && { records }),
    ...(notify && { notify }),
    ...(ai && { ai }),
    ...(hosts.length && { hosts }),
  };
}

/**
 * Would `after` let the script do anything `before` did not? That is what the owner must approve. It adds when:
 * a kind becomes readable or writable (`records`) or a trigger (`on_record`) that was not; `notify` turns on;
 * there is a schedule that is not exactly the old one (a different schedule counts even when it runs less often);
 * `ai` turns on; or a host is new, gains a method, or is given a key it did not have (a different key included), or
 * its key's `token_path` is set, changed or dropped (dropping it sends the key itself on every request).
 */
export function addsGrants(before: ScriptGrants, after: ScriptGrants) {
  const beyond = (now: string[] = [], was: string[] = []) => now.some((kind) => !was.includes(kind));
  return (
    (after.schedule !== undefined && stable(after.schedule) !== stable(before.schedule)) ||
    beyond(after.on_record, before.on_record) ||
    addsRecords(before.records, after.records) ||
    (!!after.notify && !before.notify) ||
    (!!after.ai && !before.ai) ||
    (after.hosts ?? []).some((host) => {
      const was = before.hosts?.find((h) => h.host === host.host);
      return (
        !was ||
        beyond(host.methods ?? ['GET'], was.methods ?? ['GET']) ||
        (host.secret !== undefined && (host.secret !== was.secret || host.token_path !== was.token_path))
      );
    })
  );
}

// Read here, not through `secrets`: only the names and hosts are needed, to hold a grant's `secret` to the host its key was saved for.
const savedKeys = async (env: Env, owner: Owner) =>
  (
    await owned(env, owner)
      .prepare('SELECT name, host, broken, oauth IS NOT NULL AS connection FROM connector_keys WHERE owner = ?')
      .bind(owner)
      .all<SavedKey>()
  ).results;

/** A proposed grant set, checked against the app's kinds exactly as a change of grants is. */
export async function checkScriptGrants(env: Env, owner: Owner, appId: string, input: unknown) {
  return checkGrants(
    input,
    (await loadKinds(env, owner, appId)).map((k) => k.name),
    env,
    await savedKeys(env, owner),
  );
}

async function planScript(env: Env, actor: Author, appId: string, input: ScriptGrants): Promise<Plan> {
  const app = await loadApp(env, actor, appId);
  const grants = await checkScriptGrants(env, app.owner, app.id, input);
  const raw = await owned(env, actor.owner).prepare('SELECT grants FROM scripts WHERE app_id = ?').bind(app.id).first<string>('grants');
  const before: ScriptGrants = raw === null ? {} : JSON.parse(raw);
  const sameSchedule = stable(grants.schedule) === stable(before.schedule);
  const listens = !before.on_record?.length && !!grants.on_record?.length;
  return {
    appId: app.id,
    grants: { payload: { type: 'change_script_grants', grants }, adds: addsGrants(before, grants), sensitive: true },
    statements: [
      // Checked against the grants this was compared with: a change committed meanwhile makes this one a 409, so a removal never turns into an unapproved addition.
      guard(owned(env, actor.owner), '(SELECT grants FROM scripts WHERE app_id = ?) IS ?', app.id, raw),
      ...event(env, actor, app.id, 'script.change', { before, after: grants }),
      // The cursor starts at the newest event, and again when on_record is first granted, so a script never replays history.
      // An unchanged schedule keeps its next_run: the tick may have moved it since it was read.
      owned(env, actor.owner)
        .prepare(
          `INSERT INTO scripts (app_id, owner, grants, cursor, next_run) VALUES (?1, ?2, ?3, (SELECT COALESCE(MAX(id), 0) FROM events), ?4)
         ON CONFLICT (app_id) DO UPDATE SET grants = excluded.grants,
           cursor = CASE WHEN ?5 THEN excluded.cursor ELSE cursor END,
           next_run = CASE WHEN ?6 THEN next_run ELSE excluded.next_run END WHERE scripts.owner = excluded.owner`,
        )
        .bind(app.id, app.owner, JSON.stringify(grants), nextDue(grants.schedule, Date.now()), +listens, +sameSchedule),
    ],
  };
}

/** The manifest of one version, by path. */
export const filesOf = async (env: Env, owner: Owner, appId: string, version: number) =>
  (
    await owned(env, owner)
      .prepare('SELECT path, blob, size, content_type FROM app_files WHERE app_id = ? AND version = ? ORDER BY path')
      .bind(appId, version)
      .all<FileEntry>()
  ).results;

/** The git commit of one version, or null. */
const commitOf = (env: Env, owner: Owner, appId: string, version: number) =>
  owned(env, owner).prepare('SELECT "commit" FROM app_versions WHERE app_id = ? AND version = ?').bind(appId, version).first<string | null>('commit');

/** path → blob (sha-256) of each file in one version. */
const fileBlobs = async (env: Env, owner: Owner, appId: string, version: number) =>
  Object.fromEntries((await filesOf(env, owner, appId, version)).map((f) => [f.path, f.blob]));

type ScriptReach = { name: string; first: boolean; sites: HostGrant[]; agentsOff: ApprovalView['agents_off']; unmoved: Batchable<'owned'> };

/**
 * What new code would reach if `version` went live. `sites`: the sites the owner let the app's script contact, each with
 * the name of the key it may use, when this version's script.js is not the live one; none when it is the same, when the
 * version has no script.js, or when no site is allowed. `first`: nothing is live yet. `agentsOff`: what keeps the
 * owner's agents out of the app's records, which any new code can read. `unmoved` rolls its batch back once
 * what this was read from has changed, for a publish that applies without asking because of it.
 */
async function scriptReach(env: Env, owner: Owner, appId: string, version: number): Promise<ScriptReach> {
  const db = owned(env, owner);
  const read = await db
    .prepare(
      `SELECT a.name, a.live_version AS live, a.agent_records AS agents, a.agents_kept_out AS kept_out, (SELECT grants FROM scripts WHERE app_id = a.id) AS grants,
         (SELECT blob FROM app_files WHERE app_id = a.id AND version = ?3 AND path = 'script.js') AS next,
         (SELECT blob FROM app_files WHERE app_id = a.id AND version = a.live_version AND path = 'script.js') AS now
       FROM apps a WHERE a.id = ?1 AND a.owner = ?2`,
    )
    .bind(appId, owner, version)
    .first<{ name: string; live: number | null; agents: number; kept_out: number | null; grants: string | null; next: string | null; now: string | null }>();
  const { name, live, agents, kept_out, grants, next, now } = read!;
  return {
    name,
    first: live === null,
    sites: next !== null && next !== now && grants !== null ? ((JSON.parse(grants) as ScriptGrants).hosts ?? []) : [],
    agentsOff: agents === 1 ? undefined : offBy(kept_out),
    unmoved: guard(
      db,
      `(SELECT live_version FROM apps WHERE id = ?1) IS ?3 AND (SELECT grants FROM scripts WHERE app_id = ?1) IS ?4
       AND (SELECT blob FROM app_files WHERE app_id = ?1 AND version = ?2 AND path = 'script.js') IS ?5
       AND (SELECT agent_records FROM apps WHERE id = ?1) = ?6`,
      appId,
      version,
      live,
      grants,
      next,
      agents,
    ),
  };
}

/**
 * `pinned`: the file blobs the owner was shown when the publish was asked for; anything else is refused.
 * `commit`: the version's git commit when it was asked for. A version that then had one must still have that one;
 * one that had none may have gained one since (a repair), because its files are held to `pinned` all the same.
 */
async function planPublish(
  env: Env,
  actor: Author,
  appId: string,
  version: number,
  pinned?: Record<string, string>,
  commit?: string | null,
  brief?: AppBrief,
): Promise<Plan> {
  const app = await loadApp(env, actor, appId);
  if (!Number.isInteger(version)) throw invalid('version', 'version is a whole number');
  if (version === app.live_version) throw new CoreError(409, 'conflict', `Version ${version} is already live`);
  if (!(await owned(env, actor.owner).prepare('SELECT 1 FROM app_versions WHERE app_id = ? AND version = ?').bind(app.id, version).first()))
    throw new CoreError(404, 'not_found', `This app has no version ${version}`);
  if (pinned && stable(await fileBlobs(env, actor.owner, app.id, version)) !== stable(pinned)) {
    throw new CoreError(
      409,
      'conflict',
      `The files of version ${version} changed after this publish was requested, so what was reviewed is not what would go live. Ask for a new publish.`,
    );
  }
  if (commit && (await commitOf(env, actor.owner, app.id, version)) !== commit) {
    throw new CoreError(
      409,
      'conflict',
      `Version ${version} is no longer commit ${commit.slice(0, 7)}, so what was reviewed is not what would go live. Ask for a new publish.`,
    );
  }
  const n = pinned && Object.keys(pinned).length;
  const now = Date.now();
  // A publish with no brief leaves the stored one alone.
  const briefed = brief === undefined ? [] : setBrief(env, actor, app, checkBrief(brief));
  const first = app.live_version === null;
  return {
    appId: app.id,
    statements: [
      ...(pinned
        ? [
            guard(
              owned(env, actor.owner),
              '(SELECT count(*) FROM app_files WHERE app_id = ?1 AND version = ?2) = ?3 AND (SELECT count(*) FROM app_files f JOIN json_each(?4) j ON j.key = f.path AND j.value = f.blob WHERE f.app_id = ?1 AND f.version = ?2) = ?3',
              app.id,
              version,
              n,
              JSON.stringify(pinned),
            ),
          ]
        : []),
      ...(commit ? [guard(owned(env, actor.owner), '(SELECT "commit" FROM app_versions WHERE app_id = ? AND version = ?) IS ?', app.id, version, commit)] : []),
      // Of two publishes that both found nothing live, one is the first and the other is refused, so its owner is told once.
      ...(first ? [guard(owned(env, actor.owner), '(SELECT live_version FROM apps WHERE id = ?) IS NULL', app.id)] : []),
      // Publishing the draft ends it; rolling back to an older version leaves a draft in progress alone.
      owned(env, actor.owner)
        .prepare(
          'UPDATE apps SET live_version = ?1, draft_version = CASE WHEN draft_version = ?1 THEN NULL ELSE draft_version END WHERE id = ?2 AND owner = ?3',
        )
        .bind(version, app.id, actor.owner),
      owned(env, actor.owner).prepare('UPDATE app_versions SET published = COALESCE(published, ?) WHERE app_id = ? AND version = ?').bind(now, app.id, version),
      ...event(env, actor, app.id, 'app.publish', { before: { live_version: app.live_version }, after: { live_version: version } }),
      // The preview's records were for the draft just published, or for one a rollback leaves behind: either way a new
      // preview starts its scratch afresh. Dropped in this batch, so a publish that is refused or waiting leaves it.
      ...scratch.dropStmts(env, actor.owner, app.id),
      ...briefed,
    ],
    publish: await scriptReach(env, actor.owner, app.id, version),
    after: () => {
      count(env, 'app_published', actor.owner, app.id);
      // What the owner publishes themselves is no news to them. A version they said yes to is still its agent's.
      if (first && actor.type === 'agent') waitUntil(push.notifyLive(env, actor.owner, app));
    },
  };
}

/** A change of the brief alone: it names no version, so approving it late moves none. */
async function planBrief(env: Env, actor: Author, appId: string, brief: AppBrief): Promise<Plan> {
  const app = await loadApp(env, actor, appId);
  const statements = setBrief(env, actor, app, checkBrief(brief));
  if (!statements.length) throw new CoreError(409, 'conflict', 'The brief is already this one');
  return { appId: app.id, statements };
}

/** Validates a change and returns what applies it. Runs before an approval is asked for and again when it is granted. */
export function plan(env: Env, actor: Author, payload: ApprovalPayload, appId: string | null): Promise<Plan> {
  switch (payload.type) {
    case 'create_app':
      return planCreate(env, actor, payload.app, payload.from);
    case 'change_kinds':
      return planKinds(env, actor, appId!, payload.kinds, payload.grants?.records);
    case 'change_grants':
      return planGrants(env, actor, appId!, payload.grants);
    case 'change_identity':
      return planIdentity(env, actor, appId!, payload);
    case 'publish':
      return planPublish(env, actor, appId!, payload.version, payload.files, payload.commit, payload.brief);
    case 'change_script_grants':
      return planScript(env, actor, appId!, payload.grants);
    case 'change_routines':
      return planRoutines(env, actor, appId!, payload.routines);
    case 'change_brief':
      return planBrief(env, actor, appId!, payload.brief);
  }
}

/** The switch each type of request follows. `sensitive_grants` holds some of them as well. */
const GATE_OF: Record<ApprovalType, Exclude<keyof Gates, 'sensitive_grants'>> = {
  create_app: 'create_app',
  change_identity: 'create_app',
  change_routines: 'create_app',
  change_kinds: 'change_kinds',
  change_grants: 'change_grants',
  change_script_grants: 'change_grants',
  publish: 'publish',
  change_brief: 'publish',
};

/** Whether the agent's next publish of an app would wait whatever is in it. False also for one that waits for what it holds. */
export async function publishWaits(env: Env, owner: Owner, appId: string): Promise<boolean> {
  const app = await owned(env, owner)
    .prepare('SELECT live_version, agent_records FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL')
    .bind(appId, owner)
    .first<{ live_version: number | null; agent_records: number }>();
  return !!app && (!app.agent_records || (app.live_version !== null && (await gatesOf(env, owner)).publish));
}

/** Apply now, or leave an approval for the owner when an agent asks and the gate is on. */
async function gated(env: Env, actor: Actor, payload: ApprovalPayload, appId: string | null, reason: string): Promise<Gated<AppDetail>> {
  assertAuthor(actor);
  const change = await plan(env, actor, payload, appId); // so the owner is never asked to approve something that would fail
  if (change.drawn !== undefined) checkNewIcon(change.drawn);
  // Letting a script use a saved key takes a fresh touch of a passkey (`approvals.decide`), which nothing here has: an agent
  // asks for it and the owner approves. A session alone, which may be a stolen cookie, is refused.
  if (actor.type === 'session' && change.grants?.adds && scriptGrantsOf(change.grants.payload)?.hosts?.some((h) => h.secret !== undefined))
    throw new CoreError(403, 'forbidden', 'Letting a script use a saved key takes your passkey: have your agent ask for it, then approve that request.');
  // A change of grants that only removes never waits.
  // A change of identity or of routines follows `create_app`, which approved the app's name, look and routines in the first
  // place, and a change of what a script may do follows `change_grants`.
  const adds = change.grants?.adds ?? true;
  // The first version of an app that has never been live does not wait either: approving `create_app` or
  // `duplicate_app` was the owner's yes to the app, and asking again once it is built is a second trip for the same
  // decision. Nobody but the owner has the app yet, and later versions keep their own approval.
  // Three versions wait whatever the switch says, a first one too: any version of an app whose owner keeps their agents out of
  // its records, since its code would read them all; one that did not start; and one whose script.js is new
  // while the script may contact a site. The permission covers any code published under it, with the owner's key and
  // records, and the page that approved it showed no code. So the yes is given to each new script.js, on the page that shows it.
  // A limited agent's script permissions wait too: a script can send an app's records elsewhere, which is more than its
  // owner let the agent do by letting it into the app.
  // And a widget waits: it puts records where anyone who sees the phone can read them, and gives a phone a key of its own.
  const held =
    !!change.grants?.widget ||
    (payload.type === 'publish' && !!payload.failed) ||
    !!change.publish?.sites.length ||
    !!change.publish?.agentsOff ||
    (actor.type === 'agent' && actor.reach !== null && adds && !!change.grants && Object.keys(scriptGrantsOf(change.grants.payload) ?? {}).length > 0);
  const gate = change.publish?.first ? null : GATE_OF[payload.type];
  const gates = actor.type === 'agent' && adds && gate ? await gatesOf(env, actor.owner) : null;
  // The switch for the sensitive grants overlaps the one for this type of request: either holds it.
  if (actor.type === 'agent' && (held || (gates && gate && (gates[gate] || (change.grants?.sensitive && gates.sensitive_grants))))) {
    if (change.grants) payload = change.grants.payload;
    if (payload.type === 'publish')
      payload = {
        ...payload,
        files: payload.files ?? (await fileBlobs(env, actor.owner, change.appId, payload.version)),
        commit: await commitOf(env, actor.owner, change.appId, payload.version),
      };
    const row: ApprovalRow = {
      id: crypto.randomUUID(),
      owner: actor.owner,
      agent_id: actor.id,
      agent_name: actor.name,
      type: payload.type,
      app_id: appId && change.appId,
      payload: JSON.stringify(payload),
      reason: String(reason ?? '').slice(0, 1000),
      status: 'pending',
      result: null,
      created: Date.now(),
      decided: null,
    };
    const db = owned(env, actor.owner);
    await commit(db, [
      // What was decided longer ago than the history goes back is kept no longer. The index on (owner, status) finds it.
      db
        .prepare("DELETE FROM approvals WHERE owner = ? AND status IN ('approved', 'denied') AND decided < ?")
        .bind(row.owner, row.created - LIMITS.history_days * 24 * 3_600_000),
      db
        .prepare('INSERT INTO approvals (id, owner, agent_id, agent_name, type, app_id, payload, reason, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(row.id, row.owner, row.agent_id, row.agent_name, row.type, row.app_id, row.payload, row.reason, row.created),
      ...quota.approvalsGuard(env, row.owner),
      historyGuard(env, row.owner, jsonBytes(row.payload), row.created),
      newcomerGuard(env, row.owner, EVENT_ROW + jsonBytes(row.payload) + jsonBytes(row.reason), row.created),
    ]);
    return { status: 'pending', approval: await approvalView(env, row, await users.usernameOf(env, row.owner)) };
  }
  // Nobody is asked, so what made that right (nothing live yet, the same script.js, no site, agents let in) must still hold as it applies.
  await commit(
    owned(env, actor.owner),
    change.publish ? [change.publish.unmoved, ...change.statements] : change.statements,
    payload.type === 'create_app' ? payload.app.slug : undefined,
  );
  change.after?.();
  // The app a limited agent just made is in its reach from now on, which `actor`, read before it was made, does not say.
  const sees = actor.type === 'agent' && actor.reach && !appId ? { ...actor, reach: [...actor.reach, change.appId] } : actor;
  return { status: 'applied', value: await apps.get(env, sees, change.appId) };
}

// The rules every file of a version meets, however it arrived: `writeFiles` and `syncPush` share them.
function checkPath(path: string) {
  const field = `files.${path}`;
  if (path.length > 200 || !FILE_PATH.test(path))
    throw invalid(
      field,
      `"${path.slice(0, 200)}" is not a path an app can hold. A path is relative, like "index.html" or "js/app.js": letters, digits, ".", "_", "-", "@" and "+", no leading slash, no ".." and no name that starts with a dot`,
    );
  if (PLATFORM_PATH.test(path)) throw invalid(field, `"${path}" belongs to the platform; an app cannot upload it`);
}
function checkSize(path: string, size: number) {
  if (size > LIMITS.file_bytes) throw invalid(`files.${path}`, `"${path}" is ${size} bytes; a file is at most ${LIMITS.file_bytes / 1e6} MB`);
}
function checkCount(files: number) {
  if (files > LIMITS.version_files) throw invalid('files', `The version would have ${files} files; a version holds at most ${LIMITS.version_files}`);
}
function checkTotal(total: number) {
  if (total > LIMITS.version_bytes)
    throw invalid('files', `The version would be ${total} bytes; all files together are at most ${LIMITS.version_bytes / 1e6} MB`);
}
export function contentTypeOf(path: string) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return (name.includes('.') && CONTENT_TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()]) || OCTET_STREAM;
}
/**
 * Whether a file served with this type can run by itself: as a page, a script or a module. The types listed here cannot,
 * because every file goes out with `nosniff` and a policy that lets an SVG opened on its own run nothing (`fileCsp`). Any
 * other counts as able to, unknown bytes among them. False is no promise that the bytes are harmless: a page can read
 * any file, whatever its type, and start what it holds as WebAssembly.
 */
export const canRun = (contentType: string) => !/^(image|font|audio|video)\/|^text\/(css|plain|markdown)\b|^application\/(manifest\+)?json\b/.test(contentType);
/** A file for the findings: its text when its content type is text (core gives those a utf-8 charset) and small enough to be read, else its bytes. */
export function writtenFile(path: string, data: Uint8Array, contentType: string): WrittenFile {
  const size = data.byteLength;
  return contentType.includes('charset=utf-8') && size <= (/\.html$/i.test(path) ? LIMITS.findings_page_bytes : LIMITS.file_note_bytes)
    ? { path, text: new TextDecoder().decode(data), size }
    : { path, bytes: data, size };
}
function checkNote(note: unknown) {
  if (note !== undefined && (typeof note !== 'string' || note.length > 200)) throw invalid('note', 'A note is at most 200 characters');
}
/** Adds a note to a draft that has some: notes of one draft are joined, and the oldest text falls off past 200 characters. */
const addNote = (db: Handle<'owned'>, appId: string, version: number, note: string) =>
  // A known limit: one note per version. A notes table, if history comes to matter.
  db
    .prepare(
      "UPDATE app_versions SET note = substr(CASE WHEN note IS NULL OR note = ?1 THEN ?1 ELSE note || ' · ' || ?1 END, -200) WHERE app_id = ?2 AND version = ?3",
    )
    .bind(note, appId, version);

/**
 * One attempt at a draft write; `apps.writeFiles` retries it once when a concurrent upload lands first. `from` holds, for
 * a file whose new text was made from its old one, the blob that was read: a 409 `conflict` when the draft holds another.
 */
async function writeDraft(
  env: Env,
  actor: Actor,
  appId: string,
  files: Record<string, string | Uint8Array | null>,
  note?: string,
  from: Record<string, string> = {},
): Promise<{ app: AppDetail; sent: WrittenFile[] }> {
  assertAuthor(actor);
  const app = await loadApp(env, actor, appId);
  if (!isObject(files)) throw invalid('files', 'files maps each path to its text or bytes, or to null to delete it');
  checkNote(note);

  const base = app.draft_version ?? app.live_version;
  const db = owned(env, actor.owner);
  const sizes = new Map(
    (
      await db.prepare('SELECT path, size FROM app_files WHERE app_id = ? AND version = ?').bind(app.id, base).all<{ path: string; size: number }>()
    ).results.map((f) => [f.path, f.size]),
  );
  const written: { path: string; data: Uint8Array; contentType: string }[] = [];
  const added = Object.entries(files).filter(([path, content]) => content !== null && !sizes.has(path)).length;
  for (const [path, content] of Object.entries(files)) {
    if (content === null) {
      sizes.delete(path);
      continue;
    }
    checkPath(path);
    if (typeof content !== 'string' && !(content instanceof Uint8Array))
      throw invalid(`files.${path}`, 'File content must be text or bytes, or null to delete the file');
    const data = typeof content === 'string' ? utf8(content) : content;
    checkSize(path, data.byteLength);
    sizes.set(path, data.byteLength);
    written.push({ path, data, contentType: contentTypeOf(path) });
  }
  checkCount(sizes.size);
  checkTotal([...sizes.values()].reduce((a, b) => a + b, 0));

  // Every blob is in R2 before the batch that names it, and the quota is asked first, on the declared sizes. Bytes
  // of a batch that fails all the same are deleted by the cron's sweep.
  const named = await Promise.all(written.map(async (f) => ({ ...f, blob: await blobs.name(f.data) })));
  await quota.bytesBeforeStore(
    env,
    actor.owner,
    { appId: app.id, version: app.draft_version, paths: Object.keys(files) },
    named.map((f) => ({ blob: f.blob, size: f.data.byteLength })),
  );
  const stored = await Promise.all(named.map(async (f) => ({ ...f, ...(await blobs.put(env, f.data, f.blob)) })));

  let version = app.draft_version;
  // The draft read above must still be the draft: not started by a concurrent upload, not published meanwhile.
  const statements: Batchable<'owned'>[] = [guard(db, '(SELECT draft_version FROM apps WHERE id = ?) IS ?', app.id, app.draft_version)];
  if (version === null) {
    version = ((await db.prepare('SELECT MAX(version) AS v FROM app_versions WHERE app_id = ?').bind(app.id).first<number>('v')) ?? 0) + 1;
    statements.push(
      db
        .prepare('INSERT INTO app_versions (app_id, version, note, created, created_by) VALUES (?, ?, ?, ?, ?)')
        .bind(app.id, version, note ?? null, Date.now(), actor.name),
      db
        .prepare(
          'INSERT INTO app_files (app_id, version, path, blob, size, content_type, git) SELECT app_id, ?, path, blob, size, content_type, git FROM app_files WHERE app_id = ? AND version = ?',
        )
        .bind(version, app.id, app.live_version),
      ...versionGuard(env, actor.owner, app.id, version, Date.now()),
      db.prepare('UPDATE apps SET draft_version = ? WHERE id = ? AND owner = ?').bind(version, app.id, actor.owner),
    );
  } else {
    // The draft's files are about to change, so the commit it had no longer names them. The commit after this batch sets the new one.
    statements.push(db.prepare('UPDATE app_versions SET "commit" = NULL WHERE app_id = ? AND version = ?').bind(app.id, version));
    if (note !== undefined) statements.push(addNote(db, app.id, version, note));
  }
  for (const [path, blob] of Object.entries(from))
    statements.push(guard(db, '(SELECT blob FROM app_files WHERE app_id = ? AND version = ? AND path = ?) IS ?', app.id, version, path, blob));
  for (const [path, content] of Object.entries(files)) {
    if (content === null) statements.push(db.prepare('DELETE FROM app_files WHERE app_id = ? AND version = ? AND path = ?').bind(app.id, version, path));
  }
  for (const f of stored) {
    statements.push(
      db
        .prepare(
          `INSERT INTO app_files (app_id, version, path, blob, size, content_type) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (app_id, version, path) DO UPDATE SET git = CASE WHEN blob = excluded.blob THEN git END, blob = excluded.blob, size = excluded.size, content_type = excluded.content_type`,
        )
        .bind(app.id, version, f.path, f.blob, f.size, f.contentType),
    );
  }
  // Checked again inside the batch: uploads that each fit can still overflow together.
  statements.push(
    guard(db, '(SELECT COALESCE(SUM(size), 0) FROM app_files WHERE app_id = ? AND version = ?) <= ?', app.id, version, LIMITS.version_bytes),
    guard(db, '(SELECT COUNT(*) FROM app_files WHERE app_id = ? AND version = ?) <= ?', app.id, version, LIMITS.version_files),
    ...(await quota.bytesGuard(env, actor.owner, app.id, version)),
  );

  statements.push(
    ...event(env, actor, app.id, 'app.update', {
      after: {
        version,
        note: note ?? null,
        files: Object.fromEntries(Object.entries(files).map(([path, content]) => [path, content === null ? 'deleted' : 'written'])),
      },
      row: added * FILE_ROW,
      files: stored.length,
    }),
  );
  if (base === 1 && artifactsOn(env)) await firstCommit(env, actor.owner, app.id);
  await commit(db, statements);
  return { app: await apps.get(env, actor, app.id), sent: written.map((f) => writtenFile(f.path, f.data, f.contentType)) };
}

/** `apps.writeFiles`, and for a caller that edits files, `from`: the blob each edited file was read as (see `writeDraft`). */
export async function writeFiles(
  env: Env,
  actor: Actor,
  appId: string,
  files: Record<string, string | Uint8Array | null>,
  note?: string,
  from?: Record<string, string>,
): Promise<AppDetail & { written: WrittenFile[] }> {
  // A concurrent upload that lands first trips a guard; one retry re-reads the draft, so both land or the cap refuses cleanly.
  const { app: written, sent } = await writeDraft(env, actor, appId, files, note, from).catch((error) =>
    error instanceof CoreError && error.code === 'conflict' ? writeDraft(env, actor, appId, files, note, from) : Promise.reject(error),
  );
  let detail = written;
  if (artifactsOn(env)) {
    // The write has succeeded whatever the repo answers: a commit that fails is noted on the app and made later.
    await mirrorVersion(env, actor.owner, written.id, written.versions.at(-1)!);
    detail = await apps.get(env, actor, written.id);
  }
  return { ...detail, written: sent };
}

/** How the app's repo stands: the newest version's commit, and why it has none when the last try failed. */
async function gitState(env: Env, owner: Owner, appId: string): Promise<GitState> {
  const row = await owned(env, owner)
    .prepare(
      'SELECT (SELECT "commit" FROM app_versions WHERE app_id = ?1 ORDER BY version DESC LIMIT 1) AS head, (SELECT error FROM app_repos WHERE app_id = ?1) AS error',
    )
    .bind(appId)
    .first<GitState>();
  return { head: row?.head ?? null, error: row?.head ? null : (row?.error ?? null) };
}

/** A call to the app's repo that the caller is waiting on: when Artifacts fails it, the answer is a 502 in plain words. */
const upstream = <T>(call: Promise<T>): Promise<T> =>
  call.catch((error) => {
    throw error instanceof CoreError
      ? error
      : new CoreError(
          502,
          'upstream',
          `The app's git repo did not answer, so nothing was changed. Try again in a moment. (${error instanceof Error ? error.message : error})`.slice(0, 600),
        );
  });

type VersionRow = { version: number; note: string | null; commit: string | null };
const newestVersion = (env: Env, owner: Owner, appId: string) =>
  owned(env, owner).prepare('SELECT version, note, "commit" FROM app_versions WHERE app_id = ? ORDER BY version DESC LIMIT 1').bind(appId).first<VersionRow>();
const messageOf = (v: VersionRow) => v.note ?? `Version ${v.version}`;

/**
 * Commits a version to the app's repo; never rejects. A copy (`apps.duplicate`) gets a plain repo like any other app,
 * not a fork of its source's: its first commit is its version 1, so none of the source's history, its unpublished
 * draft included, comes with it.
 */
async function mirrorVersion(env: Env, owner: Owner, appId: string, v: VersionRow, wait?: number) {
  return repos.mirror(env, owner, appId, v.version, messageOf(v), wait);
}

/**
 * The newest version's commit, made now if it has none: what the repo is caught up to before anyone clones or syncs.
 * Null for an app with no version. Unlike a version write, this waits for the commit to its end (`LIMITS.commit_ms`):
 * the caller is about to hand out the repo, or to read it, and must not do so while it holds half a version.
 */
async function caughtUp(env: Env, owner: Owner, appId: string) {
  const newest = await newestVersion(env, owner, appId);
  if (!newest || newest.commit) return newest?.commit ?? null;
  const commit = await mirrorVersion(env, owner, appId, newest, LIMITS.commit_ms + 5_000);
  if (!commit)
    throw new CoreError(
      502,
      'upstream',
      `The app's git repo could not be brought up to version ${newest.version}: ${(await gitState(env, owner, appId)).error ?? 'it did not answer'}. Try again in a moment.`,
    );
  return commit;
}

/**
 * Before the first change to a copy or an app from a starter: its version 1, made with the app, becomes a commit as it
 * was made. That commit carries on after the app's answer, and a write that overtook it would leave it out of the repo for
 * good. Once a try has failed no write waits again: the app comes before its history.
 */
async function firstCommit(env: Env, owner: Owner, appId: string) {
  const due = await owned(env, owner)
    .prepare(
      `SELECT 1 FROM apps a JOIN app_versions v ON v.app_id = a.id AND v.version = 1 AND v.created = a.created AND v."commit" IS NULL
       JOIN app_repos r ON r.app_id = a.id AND r.error IS NULL
       WHERE a.id = ? AND NOT EXISTS (SELECT 1 FROM app_versions WHERE app_id = a.id AND version > 1)`,
    )
    .bind(appId)
    .first();
  if (due) await caughtUp(env, owner, appId).catch(() => null);
}

/**
 * Publishing the draft is refused while `main` holds a push that never became the draft, so an agent that pushed and
 * forgot `git_sync` does not publish the files from before its push. One read of the repo's head per request.
 * Any head that is not the draft's commit counts: Handroll always commits on top of the head, so a different head is
 * someone else's push. Not checked: a draft with no commit (its own commit failed, so the head says nothing), an app
 * with no repo, going back to an earlier version, and approving a request that was already asked for. When Artifacts
 * does not answer the publish goes through: the working product comes first, and the Worker's log says so.
 */
export async function assertSynced(env: Env, owner: Owner, appId: string, draft: number) {
  if (!artifactsOn(env)) return;
  const commit = await commitOf(env, owner, appId, draft);
  if (!commit) return;
  const head = await repos.head(env, owner, appId).catch((error) => {
    console.warn(`publish of app ${appId}: its repo did not answer, so the draft was published without checking for a push that was not synced`, error);
    return null;
  });
  if (!head || head === commit) return;
  throw new CoreError(
    409,
    'conflict',
    `Files were pushed to this app with git (commit ${head.slice(0, 7)}) and have not been taken into the draft, so publishing now would leave them out. An agent takes them in with git_sync; then publish. To publish the draft as it is instead, change any file with write_app_files first: that puts the repo back on the draft.`,
    { unsynced: head, commit },
  );
}

/** The rules of a pushed tree that end the walk before anything deeper is read: `repos.tree` calls this for every file and folder as it is listed. */
function treeRules() {
  let files = 0;
  let folders = 0;
  return ({ path, type }: { path: string; type: string }) => {
    if (type === 'tree') {
      // A folder of installed packages at the top is a build's leftovers, thousands of files that are not the app. (Deeper down, a bundler puts fonts and images under a folder of that name.)
      if (path === 'node_modules')
        throw invalid(
          'files.node_modules',
          'The pushed commit has a "node_modules" folder. A repo holds the app\'s files and nothing a build installs: take the folder out of the commit (git rm -r --cached node_modules), keep it outside the clone or in .git/info/exclude, and push again.',
        );
      if (path.split('/').length > LIMITS.sync_depth)
        throw invalid(
          `files.${path.slice(0, 200)}`,
          `The pushed commit has folders more than ${LIMITS.sync_depth} deep ("${path.slice(0, 200)}"). Push a flatter tree.`,
        );
      if (++folders > LIMITS.sync_folders)
        throw invalid(
          'files',
          `The pushed commit has more than ${LIMITS.sync_folders} folders; an app synced from git holds at most that many. Push a smaller tree.`,
        );
      return;
    }
    if (++files > LIMITS.version_files)
      throw invalid(
        'files',
        `The pushed commit has more than ${LIMITS.version_files} files; an app synced from git holds at most that many. Push a smaller tree.`,
      );
    if (type === 'symlink') throw invalid(`files.${path}`, `"${path}" is a symbolic link. An app holds plain files only; push a commit without it.`);
    if (type === 'gitlink') throw invalid(`files.${path}`, `"${path}" is a git submodule. An app holds plain files only; push a commit without it.`);
    checkPath(path);
  };
}

/** One attempt at a sync; `apps.syncPush` retries it once when a write lands first. */
async function syncDraft(
  env: Env,
  actor: Author,
  appId: string,
  note?: string,
): Promise<{ status: 'synced' | 'unchanged'; commit: string | null; app: AppDetail; written: WrittenFile[] }> {
  const app = await loadApp(env, actor, appId);
  checkNote(note);
  // A version whose own commit failed goes first, so the head is never mistaken for a push.
  const known = await caughtUp(env, app.owner, app.id);
  const head = await upstream(repos.head(env, app.owner, app.id));
  if (!head || head === known) return { status: 'unchanged', commit: head, app: await apps.get(env, actor, app.id), written: [] };

  const tree = await upstream(repos.tree(env, app.owner, app.id, head, treeRules()));
  // Bytes Handroll already has under the same git id, in any version of this app, are not read again.
  const db = owned(env, actor.owner);
  const seen = await db
    .prepare('SELECT DISTINCT git, blob, size FROM app_files WHERE app_id = ? AND git IN (SELECT value FROM json_each(?))')
    .bind(app.id, JSON.stringify([...new Set(tree.map((f) => f.git))]))
    .all<{ git: string; blob: string; size: number }>();
  const stored = new Map(seen.results.map((f) => [f.git, { blob: f.blob, size: f.size }]));
  const pathsOf = new Map<string, string[]>();
  for (const f of tree) pathsOf.set(f.git, [...(pathsOf.get(f.git) ?? []), f.path]);
  const fresh = [...pathsOf.keys()].filter((id) => !stored.has(id));
  if (fresh.length > LIMITS.sync_files)
    throw invalid(
      'files',
      `The pushed commit adds or changes ${fresh.length} files; one sync reads at most ${LIMITS.sync_files}. Push the change in smaller commits and call git_sync after each.`,
    );
  let total = tree.reduce((sum, f) => sum + (stored.get(f.git)?.size ?? 0), 0);
  checkTotal(total); // what is known already, before anything is read
  // One file at a time. Artifacts hands a file over whole and says its size only then (a tree entry has none), so
  // the most a sync holds is one file as large as a push may carry (32 MiB, refused here without being copied) or
  // one file an app may hold, twice (50 MB): well under a Worker's 128 MB. A commit that is too large in all is
  // refused at the file that takes it over, before the next is read.
  await upstream(
    repos.blobs(env, app.owner, app.id, fresh, LIMITS.file_bytes, async (id, file) => {
      const paths = pathsOf.get(id)!;
      if (!file) throw new CoreError(502, 'upstream', `The app's git repo did not return "${paths[0]}", so nothing was changed. Try again in a moment.`);
      checkSize(paths[0]!, file.size);
      checkTotal((total += file.size * paths.length));
      // The quota on what the new draft holds so far: the files not read yet can only add to it.
      const blob = await blobs.name(file.bytes!);
      const known = [...stored.values(), { blob, size: file.size }];
      await quota.bytesBeforeStore(env, app.owner, { appId: app.id, version: app.draft_version, paths: null }, known, [{ blob, size: file.size }]);
      stored.set(id, await blobs.put(env, file.bytes!, blob));
    }),
  );

  const base = app.draft_version ?? app.live_version;
  const before = new Map((base === null ? [] : await filesOf(env, app.owner, app.id, base)).map((f) => [f.path, f.blob]));
  const files = tree.map((f) => ({ path: f.path, ...stored.get(f.git)!, content_type: contentTypeOf(f.path), git: f.git }));
  const changed = Object.fromEntries([
    ...files.filter((f) => before.get(f.path) !== f.blob).map((f) => [f.path, 'written']),
    ...[...before.keys()].filter((path) => !files.some((f) => f.path === path)).map((path) => [path, 'deleted']),
  ]);
  const text = note ?? ((await upstream(repos.subject(env, app.owner, app.id, head))).slice(0, 200) || undefined);

  let version = app.draft_version;
  const statements: Batchable<'owned'>[] = [guard(db, '(SELECT draft_version FROM apps WHERE id = ?) IS ?', app.id, app.draft_version)];
  if (version === null) {
    version = ((await db.prepare('SELECT MAX(version) AS v FROM app_versions WHERE app_id = ?').bind(app.id).first<number>('v')) ?? 0) + 1;
    statements.push(
      db
        .prepare('INSERT INTO app_versions (app_id, version, note, created, created_by, "commit") VALUES (?, ?, ?, ?, ?, ?)')
        .bind(app.id, version, text ?? null, Date.now(), actor.name, head),
      db.prepare('UPDATE apps SET draft_version = ? WHERE id = ? AND owner = ?').bind(version, app.id, actor.owner),
    );
  } else {
    statements.push(
      db.prepare('UPDATE app_versions SET "commit" = ? WHERE app_id = ? AND version = ?').bind(head, app.id, version),
      ...(text === undefined ? [] : [addNote(db, app.id, version, text)]),
      db.prepare('DELETE FROM app_files WHERE app_id = ? AND version = ?').bind(app.id, version),
    );
  }
  // The draft's whole file list is the commit's tree. A statement carries 500 files, so a large tree stays a small batch.
  for (let i = 0; i < files.length; i += 500) {
    statements.push(
      db
        .prepare(
          `INSERT INTO app_files (app_id, version, path, blob, size, content_type, git)
         SELECT ?1, ?2, value ->> 'path', value ->> 'blob', value ->> 'size', value ->> 'content_type', value ->> 'git' FROM json_each(?3)`,
        )
        .bind(app.id, version, JSON.stringify(files.slice(i, i + 500))),
    );
  }
  // A new draft's list is counted whole, and a draft there already by the files it gains.
  const added = app.draft_version === null ? 0 : files.filter((f) => !before.has(f.path)).length;
  if (app.draft_version === null) statements.push(...versionGuard(env, actor.owner, app.id, version, Date.now()));
  // A push is the other way a file arrives, and it counts toward the owner's file quota as an upload does.
  statements.push(...(await quota.bytesGuard(env, actor.owner, app.id, version)));
  statements.push(
    ...event(env, actor, app.id, 'app.update', {
      after: { version, note: text ?? null, commit: head, files: changed },
      row: added * FILE_ROW,
      files: Object.keys(changed).length,
    }),
  );
  await commit(db, statements);
  // The files this sync added or changed, for the findings. A file a sync reads is not kept in memory, so those the
  // findings parse are read again, up to what one call parses, and big pages up to the size of one: a push may bring far
  // more than fits in memory.
  let [read, big] = [0, 0];
  const wants = ({ path, size }: FileEntry) => {
    const small = size <= LIMITS.findings_file_bytes;
    if (small ? !PARSED.test(path) || read + size > LIMITS.findings_call_bytes : !/\.html$/i.test(path) || big + size > LIMITS.findings_page_bytes)
      return false;
    if (small) read += size;
    else big += size;
    return true;
  };
  const sent = await Promise.all(
    files
      .filter((f) => before.get(f.path) !== f.blob)
      .map(async (f): Promise<WrittenFile> => {
        const body = wants(f) ? await blobs.get(env, f.blob) : null;
        return body ? { path: f.path, text: await new Response(body).text(), size: f.size } : { path: f.path, size: f.size };
      }),
  );
  return {
    status: 'synced',
    commit: head,
    app: await apps.get(env, actor, app.id),
    written: sent,
  };
}

/** The files of version 1 of an install, as statements for its batch. Checked, and any bytes stored in R2, first. */
// Only `from` reads another person's files; `write` makes the owner's own, so a caller that passes `write` gets owned statements.
function installFiles(env: Env, owner: Owner, appId: string, files: { write: Record<string, string | Uint8Array> }): Promise<Batchable<'owned'>[]>;
function installFiles(env: Env, owner: Owner, appId: string, files: InstallInput['files']): Promise<Batchable<'crossing'>[]>;
async function installFiles(env: Env, owner: Owner, appId: string, files: InstallInput['files']): Promise<Batchable<'crossing'>[]> {
  if ('from' in files) {
    const { app_id, version } = files.from;
    // `from` may name another person's app, so its version is read, and its files copied, across owners.
    const across = crossing(env, 'apps.install');
    if (!(await across.prepare('SELECT 1 FROM app_versions WHERE app_id = ? AND version = ?').bind(app_id, version).first()))
      throw new CoreError(404, 'not_found', 'The version to copy is not there any more');
    // The blobs are shared: nothing is copied in R2. Their git ids belong to the source's repo, so they are not taken.
    return [
      across
        .prepare(
          'INSERT INTO app_files (app_id, version, path, blob, size, content_type) SELECT ?, 1, path, blob, size, content_type FROM app_files WHERE app_id = ? AND version = ?',
        )
        .bind(appId, app_id, version),
    ];
  }
  const written = Object.entries(files.write).map(([path, content]) => {
    checkPath(path);
    const data = typeof content === 'string' ? utf8(content) : content;
    checkSize(path, data.byteLength);
    return { path, data };
  });
  checkCount(written.length);
  checkTotal(written.reduce((sum, f) => sum + f.data.byteLength, 0));
  // Every blob is in R2 before the batch that names it, and the quota is asked first, on the declared sizes. Bytes
  // of a batch that fails all the same are deleted by the cron's sweep.
  const named = await Promise.all(written.map(async (f) => ({ ...f, blob: await blobs.name(f.data) })));
  await quota.bytesBeforeStore(
    env,
    owner,
    { appId, version: null, paths: null },
    named.map((f) => ({ blob: f.blob, size: f.data.byteLength })),
  );
  const stored = await Promise.all(named.map(async (f) => ({ path: f.path, ...(await blobs.put(env, f.data, f.blob)), content_type: contentTypeOf(f.path) })));
  // A statement carries 500 files, so a large version stays a small batch.
  const statements: Batchable<'crossing'>[] = [];
  for (let i = 0; i < stored.length; i += 500) {
    statements.push(
      owned(env, owner)
        .prepare(
          `INSERT INTO app_files (app_id, version, path, blob, size, content_type)
         SELECT ?1, 1, value ->> 'path', value ->> 'blob', value ->> 'size', value ->> 'content_type' FROM json_each(?2)`,
        )
        .bind(appId, JSON.stringify(stored.slice(i, i + 500))),
    );
  }
  return statements;
}

async function install(
  env: Env,
  session: Extract<Actor, { type: 'session' }>,
  input: InstallInput,
  also?: { on: Handle<'crossing'>; statements: Batchable<'crossing'>[] },
): Promise<AppDetail> {
  if (session?.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can add an app this way');
  const { slug, name, icon, accent } = input;
  if (!isSlug(slug)) throw invalid('slug', 'A slug is 2 to 31 lowercase letters and digits, starts with a letter and is not a reserved name');
  checkName(name);
  const about = checkAbout(input.about ?? '');
  const shortcuts = checkShortcuts(input.shortcuts ?? []);
  checkAccent(accent);
  checkIcon(icon);
  const kinds = checkKinds(input.kinds);
  // An install's files are its own; a starter is for an app made empty.
  if (input.starter !== undefined) throw invalid('starter', 'An install brings its own files, not a starter');
  const layers = checkLayers(input.layers);
  const grants = checkAppGrants(input.grants, kinds);
  // What an agent keeps doing for the app it came from, with no holder: an agent takes each on and writes what it lacks.
  const routines = checkRoutines(
    input.routines,
    kinds.map((k) => k.name),
    () => false,
  );
  if (await ownedAppBySlug(env, session.owner, slug)) throw taken(slug);
  const id = input.id ?? crypto.randomUUID();
  const files = await installFiles(env, session.owner, id, input.files);

  const now = Date.now();
  const db = owned(env, session.owner);
  const statements: Batchable<'crossing'>[] = [
    db
      .prepare(
        'INSERT INTO apps (id, owner, slug, name, about, shortcuts, icon, accent, grants, layers, created, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        id,
        session.owner,
        slug,
        name.trim(),
        about,
        JSON.stringify(shortcuts),
        icon,
        accent.toLowerCase(),
        JSON.stringify(storedGrants(grants)),
        JSON.stringify(layers),
        now,
        now,
      ),
    ...kinds.map((k) =>
      db
        .prepare('INSERT INTO kinds (app_id, name, owner, schema, search_fields, file_fields, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, k.name, session.owner, JSON.stringify(k.schema), JSON.stringify(k.search_fields), JSON.stringify(k.file_fields), now, now),
    ),
    ...routines.map((r) => insertRoutine(env, id, session.owner, r, null)),
    db.prepare('INSERT INTO app_versions (app_id, version, created, created_by, published) VALUES (?, 1, ?, ?, ?)').bind(id, now, session.name, now),
    ...files,
    db.prepare('UPDATE apps SET live_version = 1 WHERE id = ? AND owner = ?').bind(id, session.owner),
    ...event(env, session, id, 'app.create', {
      after: { slug, name: name.trim(), accent, kinds, grants, live_version: 1 },
      row: jsonBytes(JSON.stringify([icon, routines])),
    }),
    ...versionGuard(env, session.owner, id, 1, now),
  ];
  const guards = [...(await quota.appGuard(env, session.owner)), ...(await quota.bytesGuard(env, session.owner, id, 1))];
  // One batch either way: with `also`, on the crossing that made its statements. Without it, `files.from` may have
  // copied another person's files, so the batch is a crossing of its own.
  if (also) await commit(also.on, [...statements, ...also.statements, ...guards], slug);
  else await commit(crossing(env, 'apps.install'), [...statements, ...guards], slug);
  count(env, 'app_created', session.owner, id);
  // The repo's first commit is this version, as for any version written. It never rejects.
  if (artifactsOn(env)) await mirrorVersion(env, session.owner, id, { version: 1, note: null, commit: null });
  return apps.get(env, session, id);
}

/** Why each app needs its owner. An installed app and a preview are told none: neither can settle one. */
const reasons = async (env: Env, actor: Actor, appIds: string[]) =>
  actor.type === 'app' || actor.type === 'preview' ? new Map<string, AttentionReason[]>() : attention.forApps(env, actor.owner, appIds);

/**
 * How many of the owner's own devices the app is installed on (installed tokens that still work) and how many have its
 * notifications on. The devices of people the owner let in are theirs, and are left out.
 */
const deviceCounts = async (env: Env, owner: string, appId: string) =>
  (await directory(env)
    .prepare(
      `SELECT (SELECT COUNT(*) FROM app_tokens WHERE app_id = ?1 AND owner = ?2 AND member IS NULL AND type = 'installed' AND revoked IS NULL
                 AND (expires IS NULL OR expires > ?3)) AS installed,
              (SELECT COUNT(*) FROM push_subscriptions WHERE app_id = ?1 AND owner = ?2 AND member IS NULL) AS notifications`,
    )
    .bind(appId, owner, Date.now())
    .first<AppDetail['devices']>())!;

/** The username of whoever gave the owner this app as a copy, or null for an app its owner made. */
const copiedFrom = async (env: Env, giver: Owner | null) =>
  giver && ((await directory(env).prepare('SELECT username FROM users WHERE id = ?').bind(giver).first<string | null>('username')) ?? '(removed account)');

// ---- the core ----------------------------------------------------------------

export const apps: AppsCore = {
  async list(env, actor) {
    // The owner's apps and their username in one statement: `apps` is the owner's and `users` the directory's, so the
    // join is a crossing. Every app has an owner row, so the join drops none.
    const rows = await crossing(env, 'apps.list')
      .prepare(
        'SELECT a.*, u.username FROM apps a JOIN users u ON u.id = a.owner WHERE a.owner = ?1 AND a.deleted IS NULL AND (?2 IS NULL OR a.id = ?2) AND (?3 IS NULL OR a.id IN (SELECT value FROM json_each(?3))) ORDER BY a.name',
      )
      .bind(actor.owner, 'appId' in actor ? actor.appId : null, reachParam(actor))
      .all<AppRow & { username: string | null }>();
    const needs = await reasons(
      env,
      actor,
      rows.results.map((row) => row.id),
    );
    return Promise.all(
      rows.results.map(async (row) => ({
        ...(await summary(env, row, row.username ?? '')),
        attention: needs.get(row.id) ?? [],
        shares: appGrantsOf(row.grants).share_target,
        widget: row.live_version !== null && appGrantsOf(row.grants).widget !== null,
      })),
    );
  },

  async get(env, actor, ref) {
    const [app, username] = await Promise.all([loadApp(env, actor, ref), users.usernameOf(env, actor.owner)]);
    // A session sees every pending approval, an agent its own, an app token none.
    const asker = actor.type === 'session' ? null : actor.type === 'agent' ? actor.id : '';
    const db = owned(env, actor.owner);
    const mine = actor.type === 'session' || actor.type === 'agent';
    // None of these waits for another, so they are asked together: one after the other, each would add a trip to the database.
    const [[counts, versions, files, pending], view, needs, kinds, script, git, routines, devices, usage, copied_from] = await Promise.all([
      db.batch([
        // Counted, not kept: 20,000 records take about 2 ms of their index, and a kept count would write one more row with every
        // record added or trashed, which is billed as a thousand rows read.
        db.prepare('SELECT kind, COUNT(*) AS n FROM records WHERE app_id = ? AND deleted IS NULL GROUP BY kind').bind(app.id),
        db.prepare('SELECT version, note, created, created_by, published, "commit" FROM app_versions WHERE app_id = ? ORDER BY version').bind(app.id),
        db
          .prepare('SELECT path, blob, size, content_type FROM app_files WHERE app_id = ? AND version = ? ORDER BY path')
          .bind(app.id, app.draft_version ?? app.live_version),
        db
          .prepare("SELECT * FROM approvals WHERE owner = ?3 AND status = 'pending' AND app_id = ?1 AND (?2 IS NULL OR agent_id = ?2) ORDER BY created")
          .bind(app.id, asker, app.owner),
      ]),
      summary(env, app, username),
      reasons(env, actor, [app.id]),
      loadKinds(env, app.owner, app.id),
      // What the script may touch names kinds, so an installed app, which is kept from some, is not told.
      actor.type === 'app' ? null : scriptState(env, actor, app),
      actor.type === 'app' || !artifactsOn(env) ? null : gitState(env, app.owner, app.id),
      // An agent's instructions are for the owner and their agents, not for the app's own pages.
      mine ? routineViews(env, app.owner, app.id) : [],
      deviceCounts(env, app.owner, app.id),
      // What its pages met is for the owner and their agents, as routines are.
      mine ? appUsage.view(env, actor, app.id) : NO_USAGE,
      copiedFrom(env, app.copied_from),
    ]);
    const count = new Map((counts.results as { kind: string; n: number }[]).map((c) => [c.kind, c.n]));
    const grants = appGrantsOf(app.grants);
    // An app actor never learns of kinds its grants keep from it.
    const visible = (kind: string) => actor.type !== 'app' || kind in grants.records;
    return {
      // The owner's own words, for them and their agents: an app's own pages and a preview are not told, as with routines.
      brief: mine && app.brief ? (JSON.parse(app.brief) as AppBrief) : null,
      ...view,
      attention: needs.get(app.id) ?? [],
      review_mode: app.review_mode === 1,
      icon: app.icon,
      kinds: kinds.filter((k) => visible(k.name)).map((k) => ({ ...k, record_count: count.get(k.name) ?? 0 })),
      grants,
      versions: versions.results as AppDetail['versions'],
      files: files.results as AppDetail['files'],
      script,
      git,
      pending_approvals: await Promise.all((pending.results as ApprovalRow[]).map((row) => approvalView(env, row, username))),
      routines,
      devices,
      shortcuts: JSON.parse(app.shortcuts) as AppShortcut[],
      usage,
      copied_from,
      layers: JSON.parse(app.layers) as LayerPin[],
    };
  },

  create: (env, actor, input, reason) => gated(env, actor, { type: 'create_app', app: input }, null, reason),

  changeKinds: (env, actor, appId, kinds, reason, records) =>
    gated(env, actor, { type: 'change_kinds', kinds, ...(records && { grants: { records } }) }, appId, reason),

  changeGrants: (env, actor, appId, grants, reason) => gated(env, actor, { type: 'change_grants', grants: grants as AppGrants }, appId, reason),

  // No event: the switch changes nothing an app does or holds.
  async setReviewMode(env, session, appId, on) {
    if (session.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can turn Review mode on or off');
    if (typeof on !== 'boolean') throw invalid('on', 'on is true or false');
    const done = await owned(env, session.owner)
      .prepare('UPDATE apps SET review_mode = ? WHERE id = ? AND owner = ? AND deleted IS NULL')
      .bind(+on, appId, session.owner)
      .run();
    if (!done.meta.changes) throw new CoreError(404, 'not_found', 'No such app');
  },

  // Off only: the app's own code can call this too.
  async endReviewMode(env, actor, appId) {
    if (actor.type !== 'app' || actor.member) throw new CoreError(403, 'forbidden', 'Only the owner can turn Review mode off');
    if (actor.appId !== appId) throw new CoreError(404, 'not_found', 'No such app');
    const done = await owned(env, actor.owner)
      .prepare('UPDATE apps SET review_mode = 0 WHERE id = ? AND owner = ? AND deleted IS NULL')
      .bind(appId, actor.owner)
      .run();
    if (!done.meta.changes) throw new CoreError(404, 'not_found', 'No such app');
  },

  changeIdentity: (env, actor, appId, identity, reason) =>
    gated(
      env,
      actor,
      { type: 'change_identity', name: identity?.name, icon: identity?.icon, accent: identity?.accent, about: identity?.about, shortcuts: identity?.shortcuts },
      appId,
      reason,
    ),

  changeRoutines: (env, actor, ref, routines, reason) => gated(env, actor, { type: 'change_routines', routines }, ref, reason),

  async publish(env, actor, appId, version, reason, brief, pinned) {
    assertAuthor(actor);
    const app = await loadApp(env, actor, appId);
    // The request keeps the brief as checked, so the owner reads what approving it stores.
    const checked = brief === undefined ? undefined : (checkBrief(brief) ?? NO_BRIEF);
    // Naming the live version, or no version while there is no draft, asks for the brief and no version at all.
    if (checked && (version === undefined ? app.draft_version === null : version === app.live_version))
      return gated(env, actor, { type: 'change_brief', brief: checked }, appId, reason);
    const target = version ?? app.draft_version;
    if (target == null) throw new CoreError(409, 'conflict', 'There is no draft to publish. Upload files first, or name a version to go back to.');
    // The publish check has asked this already, before it opened the files that are pinned here.
    if (target === app.draft_version && !pinned) await assertSynced(env, app.owner, app.id, target);
    return gated(env, actor, { type: 'publish', version: target, ...(checked && { brief: checked }), ...pinned }, appId, reason);
  },

  writeFiles: (env, actor, appId, files, note) => writeFiles(env, actor, appId, files, note),

  async entry(env, owner, appId, path, draft) {
    // A preview with no draft in progress shows the live version rather than nothing.
    return owned(env, owner)
      .prepare(
        `SELECT f.path, f.blob, f.size, f.content_type FROM apps a JOIN app_files f ON f.app_id = a.id
         AND f.version = ${draft ? 'COALESCE(a.draft_version, a.live_version)' : 'a.live_version'}
       WHERE a.id = ? AND a.deleted IS NULL AND f.path = ?`,
      )
      .bind(appId, path)
      .first<FileEntry>();
  },

  changeScriptGrants: (env, actor, appId, grants, reason) => gated(env, actor, { type: 'change_script_grants', grants }, appId, reason),

  async duplicate(env, actor, from, input, reason) {
    if (!artifactsOn(env)) throw gitOff();
    assertAuthor(actor);
    if (!isObject(input)) throw new CoreError(400, 'bad_request', 'Missing the slug and name of the copy');
    if (typeof from !== 'string') {
      const { app: of } = await exampleNamed(from.example);
      const { slug, name, icon = of.icon, accent = of.accent, about = of.about } = input;
      if (icon !== of.icon) checkNewIcon(icon);
      return gated(
        env,
        actor,
        { type: 'create_app', app: { ...of, slug, name, icon, accent, about }, from: { example: from.example, name: of.name } },
        null,
        reason,
      );
    }
    const source = await loadApp(env, actor, from);
    if (source.live_version === null)
      throw new CoreError(409, 'conflict', `"${source.name}" has never been published, so there is no version to copy. Publish it first.`);
    const { slug, name, icon = source.icon, accent, about }: DuplicateInput = input;
    if (icon !== source.icon) checkNewIcon(icon);
    const routines = await storedRoutines(env, source.owner, source.id);
    const sentence = about ?? source.about;
    const app: CreateAppInput = {
      slug,
      name,
      ...(sentence !== '' && { about: sentence }),
      ...(source.brief && { brief: JSON.parse(source.brief) as AppBrief }),
      ...(source.shortcuts !== '[]' && { shortcuts: JSON.parse(source.shortcuts) as AppShortcut[] }),
      icon,
      accent: accent ?? source.accent,
      kinds: await loadKinds(env, source.owner, source.id),
      grants: appGrantsOf(source.grants),
      layers: JSON.parse(source.layers) as LayerPin[],
      ...(routines.length ? { routines } : {}),
    };
    return gated(env, actor, { type: 'create_app', app, from: { app_id: source.id, name: source.name, version: source.live_version } }, null, reason);
  },

  install,

  async gitAccess(env, actor, appId, scope) {
    if (!artifactsOn(env)) throw gitOff();
    assertAuthor(actor);
    const app = await loadApp(env, actor, appId);
    if (scope !== 'read' && scope !== 'write') throw invalid('scope', 'scope is "read" or "write"');
    await newcomers.charge(env, app.owner, TOKEN_ROW);
    // A clone made with this token checks out the newest version's files.
    const head = await caughtUp(env, app.owner, app.id);
    const { id, ...access } = await upstream(repos.token(env, app.owner, app.id, scope));
    if (!(await auth.keepGitToken(env, actor, app.id, { id, expires: access.expires }))) {
      await repos.endTokens(env, app.owner, app.id, [id]);
      throw new CoreError(403, 'forbidden', actor.type === 'agent' ? 'This agent was disconnected' : 'This account is suspended');
    }
    return { ...access, scope, branch: 'main', head };
  },

  async syncPush(env, actor, appId, note) {
    if (!artifactsOn(env)) throw gitOff();
    assertAuthor(actor);
    // A write that lands first trips the guard; one retry reads the app again.
    return syncDraft(env, actor, appId, note).catch((error) =>
      error instanceof CoreError && error.code === 'conflict' ? syncDraft(env, actor, appId, note) : Promise.reject(error),
    );
  },

  async remove(env, actor, appId) {
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can remove an app');
    const app = await loadApp(env, actor, appId);
    const db = owned(env, actor.owner);
    // `push_subscriptions` and `app_tokens` are directory tables beside the owner's, so the batch is a crossing.
    await commit(crossing(env, 'apps.remove'), [
      db.prepare('UPDATE apps SET deleted = ? WHERE id = ? AND owner = ?').bind(Date.now(), app.id, actor.owner),
      ...event(env, actor, app.id, 'app.remove', { before: { slug: app.slug, name: app.name } }),
      directory(env).prepare('DELETE FROM push_subscriptions WHERE app_id = ? AND owner = ?').bind(app.id, actor.owner), // a removed app has nobody to notify
      directory(env)
        .prepare("UPDATE app_tokens SET revoked = ? WHERE app_id = ? AND owner = ? AND type IN ('widget', 'widget_link') AND revoked IS NULL")
        .bind(Date.now(), app.id, actor.owner), // and no widget to fill, nor a code that would become a key
      db.prepare('DELETE FROM scripts WHERE app_id = ? AND owner = ?').bind(app.id, actor.owner), // and no script left to run
      removeRoutines(env, app.id, actor.owner), // and nothing for an agent to keep doing
      db
        .prepare("UPDATE approvals SET status = 'denied', result = ?, decided = ? WHERE app_id = ? AND owner = ? AND status = 'pending'")
        .bind(JSON.stringify(new CoreError(404, 'not_found', 'The app was removed').toJSON()), Date.now(), app.id, actor.owner),
    ]);
    await repos.remove(env, app.owner, app.id); // which ends every git token for it; a failure is left on its app_repos row
  },
};

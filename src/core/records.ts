// Records: scope, validation, versioned writes, events, idempotency, undo, search.
//
// One implementation is built twice, from the names of the four tables it works over: `records` over the owner's own
// records, and `scratchRecords` over an app's scratch (src/core/scratch.ts), the copy a draft's preview reads and writes
// instead. A preview never reaches `records`. Nothing a scratch write does leaves the scratch tables: it claims no
// file, counts against no quota of the owner's, hands nothing to the app's script and is refused no id that a record
// elsewhere holds.
// Every write is one D1 batch (a transaction). A version-checked UPDATE that
// matches nothing does not fail on its own, so each one is followed by GUARD,
// which raises an SQL error unless the UPDATE changed exactly one row. That
// error rolls the whole batch back; the caller then re-reads to explain why.
//
// Three kinds of caller are narrowed here, whatever the layer above let through: an installed app by its phone
// scope, a preview to its own app, and an app's script to its own app and the kinds the owner granted it. With the
// app's agent switch off, the owner's agents reach none of its records (`keptFromAgents`).
//
// A record names the member who made it and the one who last changed it (`created_by`, `updated_by`), from the actor
// alone: an installed app held by someone the owner let in. The owner's side (the owner, their agents, the app's
// script) names no one. A member undoes only a change of their own.
import { waitUntil } from 'cloudflare:workers';
import {
  CoreError,
  LIMITS,
  NEW_ACCOUNT,
  type Actor,
  type ChangedPage,
  type EventAction,
  type KindDef,
  type RecordAccess,
  type RecordGrants,
  type PutRecord,
  type RecordView,
  type RecordsCore,
  type ScriptGrants,
} from '../contract';
import { agentsOff, keptFromAgents, readAccess } from './access';
import { quotaRefused } from './apps';
import { batchAs } from './auth';
import { crossing, owned, type Batchable } from './db';
import { asCoreError } from './errors';
import { key as fileKey } from './files';
import { historyGuard, historyRefused, jsonBytes } from './history';
import { newcomerGuard } from './newcomers';
import { pageOf, pageSql, rowBytes } from './pages';
import { quota } from './quota';
import { countWrite } from './ratelimit';
import { appNotFound, reaches } from './reach';
import { scratch, scratchGuard, scratchRefused } from './scratch';
import { mustBeRunning, scripts, storedGrants } from './scripts';
import { recordValidator } from './validate';

const GUARD = "SELECT CASE changes() WHEN 1 THEN 1 ELSE json('write guard ' || changes()) END";
const MAX_PUT = 100;
const MAX_RECORD = 256_000; // bytes of a record's JSON
/** What the row of an idempotency key holds beside its key and the records: the ids and times, and for each record its event's id. */
const KEPT_ROW = 200;
const KEPT_EVENT = 17;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AppCtx {
  id: string;
  /** What the installed app may do with each kind. */
  records: RecordGrants;
  kinds: Map<string, KindDef>;
  /** Whether the app's script listens for record changes: a write hands it its events only then. */
  listens: boolean;
  /** For a script actor: what the owner granted, as stored, or the proposed set of a trial dry run (reads only). Never what the sandbox passed. */
  grants: ScriptGrants;
  /** Whether the owner's agents may use the app's records: its agent switch. */
  agent_records: boolean;
  agents_kept_out: number | null;
}

/** Load an app the actor may address: 404 if missing, another owner's, or not the app, preview or script actor's own, so
 * an app's token cannot tell whether another app exists. */
export async function loadApp(env: Env, actor: Actor, appId: string): Promise<AppCtx> {
  if ('appId' in actor && actor.appId !== appId) throw new CoreError(404, 'not_found', `no app ${appId}`);
  if (!reaches(actor, appId)) throw appNotFound(actor, `no app ${appId}`);
  // An actor that carries its access was read with its token, so it is not older than the request.
  const access =
    (actor.type === 'app' || actor.type === 'preview') && actor.appId === appId && actor.access ? actor.access : await readAccess(env, actor.owner, appId);
  return {
    id: appId,
    records: access.records,
    kinds: new Map(access.kinds.map((k) => [k.name, k])),
    listens: access.listens,
    grants: actor.type === 'script' ? (actor.trial ?? (await storedGrants(env, actor.owner, appId))) : {},
    agent_records: access.agent_records,
    agents_kept_out: access.agents_kept_out,
  };
}

/** Refuses an agent or a preview the app's records, and their files, while its agent switch is off. */
export function reachRecords(actor: Actor, ctx: AppCtx) {
  if (keptFromAgents(actor, ctx.agent_records)) throw agentsOff(ctx.agents_kept_out);
}

/** The member an actor stands for, the person whose id a record's authors hold; none for the owner's side. */
export const memberOf = (actor: Actor) => (actor.type === 'app' ? actor.member : undefined);

/** `r` as a change by `actor` leaves it: a member's names them in `updated_by`, one by the owner's side names no one. */
function changedBy(r: RecordView, actor: Actor): RecordView {
  const next = { ...r };
  delete next.updated_by;
  const member = memberOf(actor);
  return member ? { ...next, updated_by: member } : next;
}

export function access(actor: Actor, ctx: AppCtx, kind: string): RecordAccess | 'none' {
  if (actor.type === 'app') return ctx.records[kind] ?? 'none';
  if (actor.type === 'script') return ctx.grants.records?.[kind] ?? 'none';
  return 'write';
}

/** Kinds the actor may read, or null for all of them. */
export function readableKinds(actor: Actor, ctx: AppCtx): string[] | null {
  return actor.type === 'app' || actor.type === 'script' ? [...ctx.kinds.keys()].filter((k) => access(actor, ctx, k) !== 'none') : null;
}

function need(actor: Actor, ctx: AppCtx, kind: string, level: 'read' | 'write') {
  const a = access(actor, ctx, kind);
  if (a === 'none' || (level === 'write' && a === 'read'))
    throw new CoreError(403, 'forbidden', `this ${actor.type === 'script' ? 'script' : 'app'} may not ${level} ${kind}`);
}

/**
 * The outbox kick: after a commit, hand the new events to the app's script without making the caller wait.
 * Only an app whose script listens has anything to deliver, so any other write makes no query for it.
 * A script's own writes never kick: delivery skips them.
 */
function kick(env: Env, actor: Actor, ctx: AppCtx) {
  if (actor.type !== 'script' && ctx.listens) waitUntil(scripts.deliver(env, ctx.id));
}

function kindOf(actor: Actor, ctx: AppCtx, name: string): KindDef {
  const k = ctx.kinds.get(name);
  if (k) return k;
  // An app or script actor is never told about kinds outside its scope.
  const known = readableKinds(actor, ctx) ?? [...ctx.kinds.keys()];
  throw new CoreError(422, 'invalid', `unknown kind "${name}"; this app has: ${known.join(', ') || 'none'}`, { field: 'kind', kinds: known });
}

interface Row {
  id: string;
  kind: string;
  data: string;
  version: number;
  created: number;
  updated: number;
  deleted: number | null;
  created_by: string | null;
  updated_by: string | null;
}
const view = (r: Row): RecordView => ({
  id: r.id,
  kind: r.kind,
  data: JSON.parse(r.data),
  version: r.version,
  created: r.created,
  updated: r.updated,
  deleted: r.deleted,
  ...(r.created_by !== null && { created_by: r.created_by }),
  ...(r.updated_by !== null && { updated_by: r.updated_by }),
});

type Put = Awaited<ReturnType<RecordsCore['put']>>;

/** The four tables a store works over, and whether it is the scratch. */
interface Store {
  scratch: boolean;
  records: string;
  fts: string;
  events: string;
  idempotency: string;
}
/**
 * The time a write is stamped with. Real time, except in a scratch for an actor that carries a clock: a dry run at a chosen
 * time. The owner's records never read it. Everything that is not a stamp (the scratch's `touched`, an idempotency row,
 * a guard's day) keeps real time, so the sweep and the limits are what they were.
 */
const stampOf = (s: Store, actor: Actor) => Date.now() + (s.scratch && (actor.type === 'preview' || actor.type === 'script') ? (actor.clock ?? 0) : 0);

const LIVE: Store = { scratch: false, records: 'records', fts: 'records_fts', events: 'events', idempotency: 'idempotency' };
const SCRATCH: Store = { scratch: true, records: 'scratch_records', fts: 'scratch_records_fts', events: 'scratch_events', idempotency: 'scratch_idempotency' };

async function readRows(env: Env, s: Store, ctx: AppCtx, owner: string, ids: string[]): Promise<Map<string, RecordView>> {
  if (!ids.length) return new Map();
  // CROSS JOIN keeps the ids first, so each record is looked up by its id; an IN list this shape reads all the owner's records.
  const { results } = await owned(env, owner)
    .prepare(`SELECT r.* FROM json_each(?) j CROSS JOIN ${s.records} r ON r.id = j.value WHERE r.app_id = ? AND r.owner = ?`)
    .bind(JSON.stringify(ids), ctx.id, owner)
    .all<Row>();
  return new Map(results.map((r) => [r.id, view(r)]));
}

function searchText(kind: KindDef, data: Record<string, unknown>): string {
  const fields = kind.search_fields ?? Object.keys(data); // a stored [] means "search nothing"
  return fields
    .flatMap((f) => {
      const v = data[f];
      return typeof v === 'string' ? [v] : Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
    })
    .join(' ');
}

/** The words of a text, each quoted so that FTS syntax in it is literal. Control characters (NUL among them) mean nothing to a search, and FTS5 raises on them. */
const quoted = (text: string) =>
  text
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => `"${t.replace(/"/g, '""')}"`);

/**
 * Whether a search could find a text. FTS5 takes a letter or digit for part of a word, by a Unicode table older than this
 * runtime's, so every character past ASCII counts as one here. A text without a word gets no search row: nothing finds it, and
 * deleting it would read everyone's rows.
 */
const hasWord = (text: string) => /[0-9A-Za-z\u0080-\u{10ffff}]/u.test(text);

/** The longest words of an indexed text that find its row: enough to leave few others, and a bound on the query. */
const FIND_WORDS = 16;
const FIND_WORD_CHARS = 100;

/**
 * A delete of a record's search row by its id and app, which reads the whole search table unless `unless` holds.
 * CROSS JOIN keeps the condition first: where it gives no row, the search table is not read.
 */
const scanSql = (s: Store, unless: string) =>
  `DELETE FROM ${s.fts} WHERE rowid IN (SELECT f.rowid FROM json_each(CASE WHEN ${unless} THEN '[]' ELSE '[1]' END) CROSS JOIN ${s.fts} f WHERE f.record_id = ? AND f.app_id = ?)`;

/**
 * Statements that delete a record's search row. The table holds everyone's rows and FTS5 can look one up only by its
 * words: a delete by `record_id` reads every row there is. So the row is found by the words it was indexed under, `text`.
 * A row those do not find is looked for by id, which only then reads the whole table: one whose words are signs alone, or
 * that was indexed under other search fields by a change of its kind since `kind` was read. A text with no word has no row to
 * find, unless its kind has so changed.
 */
function unindexStmts(env: Env, s: Store, owner: string, appId: string, id: string, kind: KindDef, text: string): Batchable<'owned'>[] {
  const db = owned(env, owner);
  const scan = (unless: string) => scanSql(s, unless);
  if (!hasWord(text))
    return [
      db
        .prepare(scan('(SELECT search_fields FROM kinds WHERE app_id = ? AND name = ?) IS ?'))
        .bind(appId, kind.name, JSON.stringify(kind.search_fields ?? null), id, appId),
    ];
  const words = [...new Set(quoted(text))]
    .filter((w) => w.length <= FIND_WORD_CHARS)
    .sort((a, b) => b.length - a.length)
    .slice(0, FIND_WORDS);
  return [
    db
      .prepare(`DELETE FROM ${s.fts} WHERE rowid IN (SELECT rowid FROM ${s.fts} WHERE ${s.fts} MATCH ? AND record_id = ? AND app_id = ?)`)
      .bind(words.join(' ') || '""', id, appId),
    db.prepare(scan('changes() > 0')).bind(id, appId),
  ];
}

/**
 * Statements that take a purged record's data out of a store's history: its events keep who did what and when, and the
 * answers kept for a retry, a remove's and a put's, keep their keys: without its key, a put sent again would make the
 * record again.
 */
function forgetStmts(env: Env, s: Store, owner: string, appId: string, id: string): Batchable<'owned'>[] {
  const db = owned(env, owner);
  return [
    db.prepare(`UPDATE ${s.events} SET before = NULL, after = NULL WHERE owner = ? AND app_id = ? AND record_id = ?`).bind(owner, appId, id),
    db
      .prepare(
        `UPDATE ${s.idempotency} SET response = json_set(response, '$.record.data', json('{}')) WHERE owner = ?1 AND app_id = ?2 AND instr(response, ?3) > 0 AND response ->> '$.record.id' = ?3`,
      )
      .bind(owner, appId, id),
    db
      .prepare(
        `UPDATE ${s.idempotency} SET response = json_set(response, (SELECT r.fullkey || '.data' FROM json_each(response, '$.records') r WHERE r.value ->> 'id' = ?3), json('{}')) WHERE owner = ?1 AND app_id = ?2 AND instr(response, ?3) > 0 AND EXISTS (SELECT 1 FROM json_each(response, '$.records') r WHERE r.value ->> 'id' = ?3)`,
      )
      .bind(owner, appId, id),
  ];
}

/**
 * Statements that take a purged record's copy out of the app's scratch, whatever the preview made of it. `copy` is the
 * copy as read before the batch, which finds its search row. A preview may change it before the batch runs: the copy is
 * deleted at any version, and its search row is then looked for by id.
 */
function uncopyStmts(env: Env, actor: Actor, ctx: AppCtx, id: string, copy: RecordView | undefined): Batchable<'owned'>[] {
  const s = SCRATCH;
  const { owner } = actor;
  const db = owned(env, owner);
  const kind = copy && (ctx.kinds.get(copy.kind) ?? { name: copy.kind, schema: {} });
  return [
    // A preview that keeps the kind learns from this event that the copy is gone. There is one only while there is a copy.
    db
      .prepare(
        `INSERT INTO ${s.events} (owner, app_id, actor_type, actor_id, actor_name, action, record_id, kind, created)
         SELECT owner, app_id, ?4, ?5, ?6, 'record.purge', id, kind, ?7 FROM ${s.records} WHERE app_id = ?1 AND owner = ?2 AND id = ?3`,
      )
      .bind(ctx.id, owner, id, actor.type, actor.id, actor.name, Date.now()),
    ...(kind && !copy.deleted ? unindexStmts(env, s, owner, ctx.id, id, kind, searchText(kind, copy.data)) : []),
    db
      .prepare(scanSql(s, `(SELECT version FROM ${s.records} WHERE app_id = ? AND owner = ? AND id = ?) IS ?`))
      .bind(ctx.id, owner, id, copy?.version ?? null, id, ctx.id),
    db.prepare(`DELETE FROM ${s.records} WHERE id = ? AND owner = ? AND app_id = ?`).bind(id, owner, ctx.id),
    ...forgetStmts(env, s, owner, ctx.id, id),
  ];
}

/**
 * Statements that move a record to `next` (fts rows included), plus its event, the bytes the event adds to the
 * history (its before and after JSON), for the batch's `historyGuard`, and the bytes of the record's data it stores.
 * The event comes last: idempotency reads last_insert_rowid(). Every statement that finds the record by id names its
 * app too, since a scratch holds a copy under the same id.
 */
function writeStmts(
  env: Env,
  s: Store,
  actor: Actor,
  ctx: AppCtx,
  action: EventAction,
  prev: RecordView | null,
  next: RecordView | null,
  undoes: number | null = null,
  run = actor.type === 'script' ? actor.run : null,
): { stmts: Batchable<'owned'>[]; bytes: number; data: number } {
  const db = owned(env, actor.owner);
  const r = (next ?? prev)!;
  const out: Batchable<'owned'>[] = [];
  const data = next ? JSON.stringify(next.data) : null;
  if (!prev)
    out.push(
      db
        .prepare(
          `INSERT INTO ${s.records} (id, owner, app_id, kind, data, version, created, updated, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(r.id, actor.owner, ctx.id, r.kind, data, r.version, r.created, r.updated, r.created_by ?? null, r.updated_by ?? null),
    );
  else if (!next)
    out.push(
      db.prepare(`DELETE FROM ${s.records} WHERE id = ? AND owner = ? AND app_id = ? AND version = ?`).bind(prev.id, actor.owner, ctx.id, prev.version),
      db.prepare(GUARD),
    );
  else
    out.push(
      db
        .prepare(
          `UPDATE ${s.records} SET data = ?, version = ?, updated = ?, deleted = ?, updated_by = ? WHERE id = ? AND owner = ? AND app_id = ? AND version = ?`,
        )
        .bind(data, next.version, next.updated, next.deleted, next.updated_by ?? null, prev.id, actor.owner, ctx.id, prev.version),
      db.prepare(GUARD),
    );
  const kind = ctx.kinds.get(r.kind) ?? { name: r.kind, schema: {} };
  if (prev && !prev.deleted) out.push(...unindexStmts(env, s, actor.owner, ctx.id, r.id, kind, searchText(kind, prev.data)));
  const text = next && !next.deleted ? searchText(kind, next.data) : '';
  if (hasWord(text)) out.push(db.prepare(`INSERT INTO ${s.fts} (record_id, app_id, kind, text) VALUES (?, ?, ?, ?)`).bind(r.id, ctx.id, r.kind, text));
  const before = prev && JSON.stringify(prev);
  const after = next && JSON.stringify(next);
  out.push(
    db
      .prepare(
        `INSERT INTO ${s.events} (owner, app_id, actor_type, actor_id, actor_name, action, record_id, kind, before, after, undoes, run_id, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(actor.owner, ctx.id, actor.type, actor.id, actor.name, action, r.id, r.kind, before, after, undoes, run, stampOf(s, actor)),
  );
  return { stmts: out, bytes: jsonBytes(before) + jsonBytes(after), data: jsonBytes(data) };
}

const fileRefused = (kind: KindDef, field: string, message: string) =>
  new CoreError(422, 'invalid', `${kind.name}.${field}: ${message}`, { field, schema: kind.schema });

/** The file ids a record's data names, each with the file field that names it: a field holds one id or a list of them. */
function namedFiles(kind: KindDef, data: Record<string, unknown>): { field: string; id: string }[] {
  return (kind.file_fields ?? []).flatMap((field) => {
    const value = data[field];
    if (value === undefined || value === null) return [];
    const ids = typeof value === 'string' ? [value] : Array.isArray(value) && value.every((v) => typeof v === 'string') ? (value as string[]) : null;
    if (!ids) throw fileRefused(kind, field, 'a file field holds a file id or a list of file ids');
    return ids.map((id) => ({ field, id }));
  });
}

/**
 * The check of a record write's file claims, with no write: every id a record names in its kind's file fields must be
 * a stored file of the owner, this app and the record's kind, held by no record or by this one, and named by no other
 * record of the same write; a record names at most `LIMITS.record_file_ids`. Refused with 422 `invalid` naming the
 * field. Returns the distinct ids each record claims, by record id. `put` claims them in its batch behind a guard.
 */
async function fileClaim(
  env: Env,
  owner: string,
  ctx: AppCtx,
  recs: { id: string; kind: string; data: Record<string, unknown> }[],
): Promise<Map<string, string[]>> {
  const named = recs.map((r) => {
    const kind = ctx.kinds.get(r.kind) ?? { name: r.kind, schema: {} };
    const files = namedFiles(kind, r.data);
    if (files.length > LIMITS.record_file_ids)
      throw fileRefused(kind, files[LIMITS.record_file_ids]!.field, `a record names at most ${LIMITS.record_file_ids} files; this one names ${files.length}`);
    return { r, kind, files };
  });
  const ids = [...new Set(named.flatMap((n) => n.files.map((f) => f.id)))];
  const claims = new Map<string, string[]>();
  if (!ids.length) return claims;
  const { results } = await owned(env, owner)
    .prepare('SELECT id, app_id, kind, record_id, stored FROM record_files WHERE owner = ? AND id IN (SELECT value FROM json_each(?))')
    .bind(owner, JSON.stringify(ids))
    .all<{ id: string; app_id: string; kind: string; record_id: string | null; stored: number | null }>();
  const found = new Map(results.map((f) => [f.id, f]));
  const holders = new Map<string, string>(); // file id → the record of this write that names it
  for (const { r, kind, files } of named) {
    for (const { field, id } of files) {
      const f = found.get(id);
      // Another owner's file reads as missing, so a write learns nothing of it.
      if (!f || f.app_id !== ctx.id) throw fileRefused(kind, field, `no file ${id} in this app; upload it with handroll.files.put first`);
      if (f.kind !== kind.name) throw fileRefused(kind, field, `file ${id} was uploaded for a ${f.kind}, not a ${kind.name}`);
      if (f.stored === null) throw fileRefused(kind, field, `file ${id} has not finished uploading; wait for its upload, then write again`);
      if ((f.record_id !== null && f.record_id !== r.id) || (holders.get(id) ?? r.id) !== r.id)
        throw fileRefused(kind, field, `file ${id} belongs to another record; a file is on one record only, so upload it again for this one`);
      holders.set(id, r.id);
    }
    if (files.length) claims.set(r.id, [...new Set(files.map((f) => f.id))]);
  }
  return claims;
}

/** Fails the batch unless the claim before it took every file it named: another record took one since the check. */
const CLAIMED = "SELECT CASE changes() WHEN ?1 THEN 1 ELSE json('file claim ' || changes()) END";

/** Statements that give `ids` to the record, for its write's batch. A file already the record's is matched again and counts. */
function claimStmts(env: Env, owner: string, ctx: AppCtx, record: RecordView, ids: string[]) {
  const db = owned(env, owner);
  return [
    db
      .prepare(
        'UPDATE record_files SET record_id = ?1 WHERE owner = ?2 AND app_id = ?3 AND kind = ?4 AND stored IS NOT NULL AND (record_id IS NULL OR record_id = ?1) AND id IN (SELECT value FROM json_each(?5))',
      )
      .bind(record.id, owner, ctx.id, record.kind, JSON.stringify(ids)),
    db.prepare(CLAIMED).bind(ids.length),
  ];
}

/** The bytes of a record's data as stored, or 0 for one in the trash or none: what the record-bytes quota counts. */
const storedBytes = (r: RecordView | null | undefined) => (r && !r.deleted ? new TextEncoder().encode(JSON.stringify(r.data)).length : 0);

/**
 * The quota guards for a batch that moves each record from `prev` to `next`, to go last in it so they count what it
 * wrote. A batch that adds no live record and no bytes gets none, so an edit that shrinks a record or a delete is never
 * refused, even for an owner already past a quota. One pair for the whole batch: each guard reads all the owner's records.
 */
async function quotaGuards(env: Env, actor: Actor, changes: [RecordView | null | undefined, RecordView][]) {
  const added = changes.reduce((n, [prev, next]) => n + (next.deleted ? 0 : 1) - (prev && !prev.deleted ? 1 : 0), 0);
  const grown = changes.reduce((n, [prev, next]) => n + storedBytes(next) - storedBytes(prev), 0);
  return added > 0 || grown > 0 ? quota.recordsGuard(env, actor.owner, added) : [];
}

/** An undo's batch failed: a refusal `commit` names (a quota, a removed owner) as it is, anything else as the record or event having moved. */
const undoFailed = (error: unknown, conflict: string) => (error instanceof CoreError ? error : new CoreError(409, 'conflict', conflict));

/** An idempotency key belongs to one caller and one operation: a replay never crosses actors, and a put key never answers a remove. */
const idemKey = (actor: Actor, op: 'put' | 'remove', key: string) => `${op}:${actor.type}:${actor.id}:${key}`;

async function stored<T>(env: Env, s: Store, owner: string, appId: string, key: string): Promise<T | null> {
  const row = await owned(env, owner)
    .prepare(`SELECT response FROM ${s.idempotency} WHERE owner = ? AND app_id = ? AND key = ?`)
    .bind(owner, appId, key)
    .first<{ response: string }>();
  return row && JSON.parse(row.response);
}

/** A put with more bytes than one call takes. */
const tooMuch = (limit: number, why: string, how: string) =>
  new CoreError(413, 'too_large', `${why}. Nothing was written. Split them into several calls${how}.`, { limit });

const taken = (id: string) => new CoreError(409, 'conflict', `the id ${id} is already taken; leave id out to get a fresh one`);

/**
 * A client id that a record already uses: 409, without saying whose. In the live store any record anywhere has it, so
 * it reads across people on purpose; in a scratch only the app's own scratch does, since a scratch record may keep the
 * id of the record it was copied from.
 */
async function takenIds(env: Env, s: Store, owner: string, appId: string, ids: string[]) {
  if (!ids.length) return;
  const list = JSON.stringify(ids);
  const row = s.scratch
    ? await owned(env, owner)
        .prepare(`SELECT id FROM ${s.records} WHERE app_id = ? AND id IN (SELECT value FROM json_each(?)) LIMIT 1`)
        .bind(appId, list)
        .first<{ id: string }>()
    : await crossing(env, 'records.taken-ids')
        .prepare(`SELECT id FROM ${s.records} WHERE id IN (SELECT value FROM json_each(?)) LIMIT 1`)
        .bind(list)
        .first<{ id: string }>();
  if (row) throw taken(row.id);
}

/** What a batch writes, in bytes: the events' before and after JSON, and the records' data; and the key a retry is answered by. */
interface Written {
  history: number;
  data: number;
  key?: string;
}

/** What a changed record adds beside its data: its rows, its event's, and what the indexes hold of both. */
const RECORD_ROWS = 1_000;

/**
 * About what D1 stores for a batch, for what a new account may add (src/core/newcomers.ts): the events; the data in its
 * row, its search text, the index of that and the answer kept for a retry; and that answer's key, in its row and index.
 * It was 0.85 to 1.1 of what D1 grew by for records of 300 characters to 100 kB.
 */
const storedSize = (records: number, { history, data, key = '' }: Written) => records * RECORD_ROWS + history + 4 * data + 2 * jsonBytes(key);

/**
 * The guards that go last in a batch. In the live store the owner's quotas and the day's history; in a scratch the one
 * guard on what the scratch has taken, which counts the events and the data both. The owner's own undo is counted in the
 * history but never refused (`refuse`), which a scratch has no use for: it is started again instead. In both, a new
 * account is held to what it may add, with some room for its owner's undo.
 */
async function guards(
  env: Env,
  s: Store,
  actor: Actor,
  appId: string,
  changes: [RecordView | null | undefined, RecordView][],
  written: Written,
  now: number,
  refuse = true,
): Promise<Batchable<'owned'>[]> {
  const newcomer = newcomerGuard(env, actor.owner, storedSize(changes.length, written), now, refuse ? 0 : NEW_ACCOUNT.owner_bytes);
  if (s.scratch) return [...scratchGuard(env, actor.owner, appId, written.history + written.data, now), newcomer];
  return [...(await quotaGuards(env, actor, changes)), historyGuard(env, actor.owner, written.history, now, refuse), newcomer];
}

/** Runs the actor's batch; returns the ids from every `RETURNING id` statement, in order. */
async function commit(env: Env, actor: Actor, appId: string, stmts: Batchable<'owned'>[]): Promise<number[]> {
  const results = await batchAs<{ id: number }>(env, actor.owner, appId, memberOf(actor), stmts).catch((error: unknown) => {
    throw quotaRefused(error) ?? historyRefused(error) ?? scratchRefused(error) ?? asCoreError(error) ?? error;
  });
  return results.flatMap((r) => (r.results[0]?.id === undefined ? [] : [r.results[0].id]));
}

/** The write that takes back each record event. */
const REVERSE: Partial<Record<EventAction, EventAction>> = {
  'record.create': 'record.delete',
  'record.restore': 'record.delete',
  'record.update': 'record.update',
  'record.delete': 'record.restore',
};

/**
 * The record as the undo of one event leaves it, from `prev`, the record now. An undo is a change by whoever undoes, so
 * `updated_by` names them, as any change does. `created_by` never moves: the before image an update is taken back to
 * was made by the same person, so the record keeps its maker.
 */
function undone(actor: Actor, prev: RecordView, action: EventAction, before: string | null, stamp: number): RecordView {
  const next = changedBy({ ...prev, version: prev.version + 1, updated: stamp }, actor);
  if (action === 'record.delete') next.deleted = stamp;
  if (action === 'record.restore') next.deleted = null;
  if (action === 'record.update') next.data = (JSON.parse(before!) as RecordView).data;
  return next;
}

const toLimit = (n: number | undefined) => Math.min(Math.max(Math.trunc(n ?? 50) || 50, 1), 200);

function kindFilter(actor: Actor, ctx: AppCtx, kind: string | undefined): string[] | null {
  if (kind) {
    kindOf(actor, ctx, kind);
    need(actor, ctx, kind, 'read');
    return [kind];
  }
  return readableKinds(actor, ctx);
}
const inList = (col: string, kinds: string[] | null) => (kinds ? ` AND ${col} IN (${kinds.map(() => '?').join(',') || 'NULL'})` : '');

/**
 * The first thing every call does; answers the app as the call needs it. The live store answers a preview 404, before
 * any statement: a preview's records are its app's scratch. The scratch reads the app's scratch, and starts one from a
 * copy if the app has none. The live store refuses an agent while the app's agent switch is off; the scratch does not,
 * since with it off a scratch starts empty and holds only what the owner's side put there.
 */
async function open(env: Env, s: Store, actor: Actor, appId: string): Promise<AppCtx> {
  if (s.scratch) await scratch.state(env, actor, appId);
  else if (actor.type === 'preview') throw new CoreError(404, 'not_found', `no app ${appId}`);
  const ctx = await loadApp(env, actor, appId);
  if (!s.scratch) reachRecords(actor, ctx);
  return ctx;
}

/** Where a device's copy of a kind stands: what `changed` hands out as `mark`, and reads back. */
interface Mark {
  /** The app, the person and the kind the copy is of. */
  of: [string, string, string];
  /** When the scratch it was read from was started; 0 in the live store. */
  edition: number;
  /** The newest event the copy holds, 0 for none, and when that was written. */
  last: number;
  written: number;
  /** When the copy was last whole; 0 while it is being read. */
  synced: number;
  /** While the whole kind is read: the last record of the page before. */
  cursor: [number, string] | null;
}

function readMark(text: string | undefined): Mark | null {
  try {
    const m = JSON.parse(atob(text ?? '')) as Mark;
    const numbers = [m.edition, m.last, m.written, m.synced, ...(m.cursor ? [m.cursor[0]] : [])];
    return numbers.every(Number.isSafeInteger) && (!m.cursor || typeof m.cursor[1] === 'string') ? m : null;
  } catch {
    return null;
  }
}

const DAY_MS = 86_400_000;

/**
 * One page of a kind for a device that keeps it. The whole kind first, newest first, with the app's newest event noted
 * in the batch that reads the first page: what changes while the pages are read has a later event, so the changes after
 * it finish the copy. From then on only the changes. Each batch is one moment, so a copy that is whole is exactly the
 * kind as its `last` event left it.
 *
 * A mark stands while its event is there and was written when the mark says. A database taken back in time uses the ids
 * of the events it lost again, so there the event is missing, or another. An event past `LIMITS.history_days` may be
 * missing: the cron took it. A scratch started again has another `edition`, since both can be without events.
 */
async function changedPage(env: Env, s: Store, actor: Actor, ctx: AppCtx, kind: string, after: string | undefined): Promise<ChangedPage> {
  const db = owned(env, actor.owner);
  const now = Date.now();
  const of: Mark['of'] = [ctx.id, memberOf(actor) ?? actor.owner, kind];
  const editionStmt = s.scratch
    ? db.prepare('SELECT created AS edition FROM scratches WHERE app_id = ? AND owner = ?').bind(ctx.id, actor.owner)
    : db.prepare('SELECT 0 AS edition');
  const editionOf = (r: { results: unknown[] }) => (r.results[0] as { edition: number } | undefined)?.edition ?? 0;
  const answer = (mark: Omit<Mark, 'of' | 'synced'>, page: Pick<ChangedPage, 'fresh' | 'records' | 'gone' | 'more'>): ChangedPage => ({
    ...page,
    mark: btoa(JSON.stringify({ of, ...mark, synced: page.more ? 0 : now })),
    last: mark.last,
    synced: now,
  });

  let from = readMark(after);
  if (from && (JSON.stringify(from.of) !== JSON.stringify(of) || (from.synced && from.synced < now - LIMITS.kept_days * DAY_MS))) from = null;

  if (from && !from.cursor) {
    const since = `SELECT id, record_id, kind, created FROM ${s.events} WHERE app_id = ?1 AND id > ?2 ORDER BY id LIMIT ?3`;
    const window = LIMITS.kept_changes + 1;
    const [edition, noted, all, changes] = await db.batch<unknown>([
      editionStmt,
      db.prepare(`SELECT created FROM ${s.events} WHERE id = ? AND app_id = ?`).bind(from.last, ctx.id),
      // With one max(), SQLite takes the other columns from the row that has it.
      db.prepare(`SELECT count(*) AS n, max(id) AS last, created FROM (${since})`).bind(ctx.id, from.last, window),
      // Each record once, at its newest event, as it is now. The id of one deleted for good can be another kind's since,
      // perhaps one the caller may not read: here it is gone. The page ends after `kept_page_records` or `kept_page_bytes`.
      db
        .prepare(
          `WITH since AS (${since}), newest AS (
             SELECT record_id, max(id) AS event, created AS written FROM since WHERE kind = ?4 AND record_id IS NOT NULL
             GROUP BY record_id ORDER BY event LIMIT ?5 + 1
           )
           SELECT * FROM (
             SELECT r.*, n.record_id, n.event, n.written, count(*) OVER () AS found, row_number() OVER (ORDER BY n.event) AS nth,
                    sum(CASE WHEN r.deleted IS NULL THEN coalesce(octet_length(r.data), 0) ELSE 0 END) OVER (ORDER BY n.event) AS bytes
             FROM newest n LEFT JOIN ${s.records} r ON r.id = n.record_id AND r.app_id = ?1 AND r.owner = ?6 AND r.kind = ?4
           ) WHERE nth <= ?5 AND bytes <= ?7 ORDER BY event`,
        )
        .bind(ctx.id, from.last, window, kind, LIMITS.kept_page_records, actor.owner, LIMITS.kept_page_bytes),
    ]);
    const event = noted!.results[0] as { created: number } | undefined;
    const stands =
      editionOf(edition!) === from.edition && (from.last === 0 || (event ? event.created === from.written : from.written < now - LIMITS.history_days * DAY_MS));
    const { n, last, created } = all!.results[0] as { n: number; last: number | null; created: number | null };
    const full = n === window; // there may be more events past the window
    if (stands && !(full && from.synced)) {
      const rows = changes!.results as (Row & { record_id: string; event: number; written: number; found: number })[];
      const cut = rows.length < (rows[0]?.found ?? 0);
      const at = cut
        ? { last: rows[rows.length - 1]!.event, written: rows[rows.length - 1]!.written }
        : { last: last ?? from.last, written: created ?? from.written };
      const live = rows.filter((r) => r.id !== null && r.deleted === null);
      return answer(
        { edition: from.edition, ...at, cursor: null },
        { fresh: false, records: live.map(view), gone: rows.filter((r) => !live.includes(r)).map((r) => r.record_id), more: cut || full },
      );
    }
    from = null;
  }

  const past = from?.cursor ? ' AND updated <= ?6 AND (updated < ?6 OR id < ?7)' : '';
  const [edition, newest, page] = await db.batch<unknown>([
    editionStmt,
    db.prepare(`SELECT id, created FROM ${s.events} WHERE app_id = ? ORDER BY id DESC LIMIT 1`).bind(ctx.id),
    db
      .prepare(
        `SELECT * FROM (
           SELECT *, count(*) OVER () AS found, row_number() OVER newest AS nth, sum(octet_length(data)) OVER newest AS bytes FROM (
             SELECT * FROM ${s.records} WHERE app_id = ?1 AND owner = ?2 AND deleted IS NULL AND kind = ?3${past} ORDER BY updated DESC, id DESC LIMIT ?4 + 1
           ) WINDOW newest AS (ORDER BY updated DESC, id DESC)
         ) WHERE nth <= ?4 AND bytes <= ?5 ORDER BY updated DESC, id DESC`,
      )
      .bind(ctx.id, actor.owner, kind, LIMITS.kept_page_records, LIMITS.kept_page_bytes, ...(from?.cursor ?? [])),
  ]);
  const top = newest!.results[0] as { id: number; created: number } | undefined;
  const start = from ?? { edition: editionOf(edition!), last: top?.id ?? 0, written: top?.created ?? 0 };
  const rows = page!.results as (Row & { found: number })[];
  const end = rows[rows.length - 1];
  const cut = rows.length < (rows[0]?.found ?? 0);
  return answer(
    { edition: start.edition, last: start.last, written: start.written, cursor: cut && end ? [end.updated, end.id] : null },
    // Read in several pages, it is finished by what changed meanwhile.
    { fresh: !from, records: rows.map(view), gone: [], more: cut || !!from },
  );
}

function build(s: Store): RecordsCore {
  const store: RecordsCore = {
    async list(env, actor, appId, q) {
      const ctx = await open(env, s, actor, appId);
      const kinds = kindFilter(actor, ctx, q.kind);
      const limit = toLimit(q.limit);
      // `updated <= ?` says nothing the rest does not, and is what lets the index start at the cursor, not at the newest.
      let after = '';
      const from: unknown[] = [];
      if (q.cursor) {
        let c: unknown;
        try {
          c = JSON.parse(atob(q.cursor));
        } catch {}
        if (!Array.isArray(c) || typeof c[0] !== 'number' || typeof c[1] !== 'string') throw new CoreError(400, 'bad_request', 'bad cursor');
        after = ' AND updated <= ? AND (updated < ? OR id < ?)';
        from.push(c[0], c[0], c[1]);
      }
      const db = owned(env, actor.owner);
      const newest = 'ORDER BY updated DESC, id DESC LIMIT ?';
      const page = (picked: string) => db.prepare(pageSql(s.records, picked));
      const names = kinds ?? [...ctx.kinds.keys()];
      const some = q.deleted ? kinds : names;
      // The index holds each kind's live records newest first, and none holds a whole app's. So a page of several kinds is
      // made of the first of each, and reads no more than a page of any. A kind is never removed, so `names` are all there are.
      const statement =
        q.deleted || names.length === 1
          ? page(
              `SELECT rowid AS at, ${rowBytes('data')} FROM ${s.records} WHERE app_id = ? AND owner = ? AND deleted IS ${q.deleted ? 'NOT NULL' : 'NULL'}${inList('kind', some)}${after} ${newest}`,
            ).bind(appId, actor.owner, ...(some ?? []), ...from, limit + 1, limit)
          : page(
              `SELECT r.rowid AS at, ${rowBytes('r.data')} FROM json_each(?) k CROSS JOIN ${s.records} r ON r.rowid IN (
                   SELECT rowid FROM ${s.records} WHERE app_id = ? AND owner = ? AND deleted IS NULL AND kind = k.value${after} ${newest}
                 ) ORDER BY r.updated DESC, r.id DESC LIMIT ?`,
            ).bind(JSON.stringify(names), appId, actor.owner, ...from, limit + 1, limit + 1, limit);
      const { rows, more } = pageOf((await statement.all<Row & { found: number }>()).results);
      const last = rows[rows.length - 1];
      return { records: rows.map(view), cursor: more ? btoa(JSON.stringify([last.updated, last.id])) : null };
    },

    async search(env, actor, appId, q) {
      const ctx = await open(env, s, actor, appId);
      const kinds = kindFilter(actor, ctx, q.kind);
      if (typeof q.query !== 'string') throw new CoreError(400, 'bad_request', 'query must be text');
      const terms = quoted(q.query);
      if (q.cursor && !/^\d{1,9}$/.test(q.cursor)) throw new CoreError(400, 'bad_request', 'bad cursor');
      const passed = Number(q.cursor || 0);
      const limit = toLimit(q.limit);
      if (!terms.length) return { records: [], cursor: null };
      const match = `${terms.join(' ')}*`; // the last matches as a prefix
      const { results } = await owned(env, actor.owner)
        .prepare(
          // By rank alone, which the search table sorts by itself; with a second term every match would be read.
          pageSql(
            s.records,
            `SELECT r.rowid AS at, ${rowBytes('r.data')} FROM ${s.fts} f JOIN ${s.records} r ON r.id = f.record_id AND r.app_id = f.app_id WHERE f.${s.fts} MATCH ? AND f.app_id = ? AND r.owner = ? AND r.deleted IS NULL${inList('f.kind', kinds)} ORDER BY f.rank LIMIT ? OFFSET ?`,
          ),
        )
        .bind(match, appId, actor.owner, ...(kinds ?? []), limit + 1, passed, limit)
        .all<Row & { found: number }>();
      const { rows, more } = pageOf(results);
      return { records: rows.map(view), cursor: more ? String(passed + rows.length) : null };
    },

    async get(env, actor, appId, id) {
      const ctx = await open(env, s, actor, appId);
      const r = (await readRows(env, s, ctx, actor.owner, [id])).get(id);
      if (!r) throw new CoreError(404, 'not_found', `no record ${id}`);
      need(actor, ctx, r.kind, 'read');
      return r;
    },

    async changed(env, actor, appId, q) {
      const ctx = await open(env, s, actor, appId);
      kindOf(actor, ctx, q.kind);
      need(actor, ctx, q.kind, 'read');
      return changedPage(env, s, actor, ctx, q.kind, q.after);
    },

    async put(env, actor, appId, input, idempotencyKey) {
      const ctx = await open(env, s, actor, appId);
      if (!input.length || input.length > MAX_PUT) throw new CoreError(400, 'bad_request', `put takes 1 to ${MAX_PUT} records`);
      const sizes = input.map((p) => jsonBytes(JSON.stringify(p.data) ?? ''));
      const size = sizes.reduce((a, b) => a + b, 0);
      // A record too large by itself is refused below, for what it is: no split of the call would make it fit.
      if (size > LIMITS.put_bytes && sizes.every((n) => n <= MAX_RECORD))
        throw tooMuch(LIMITS.put_bytes, `One put takes at most ${LIMITS.put_bytes / 1e6} MB of data; these records hold ${size} bytes`, '');
      await countWrite(env, actor, input.length);
      const ids = input.flatMap((p) => (p.id === undefined ? [] : [p.id]));
      if (ids.some((id) => typeof id !== 'string' || !UUID.test(id)))
        throw new CoreError(400, 'bad_request', 'id must be a uuid; leave it out to get a fresh one');
      if (new Set(ids).size !== ids.length) throw new CoreError(400, 'bad_request', 'the same id appears twice');
      const validate = recordValidator();
      input.forEach((p, i) => {
        const kind = kindOf(actor, ctx, p.kind);
        need(actor, ctx, kind.name, 'write');
        if (sizes[i]! > MAX_RECORD)
          throw new CoreError(422, 'invalid', `${kind.name}: a record is at most 256 kB of JSON; this one is ${sizes[i]} bytes`, {
            field: '',
            schema: kind.schema,
          });
        validate(kind, p.data);
      });
      if (actor.type === 'script' && !s.scratch) await mustBeRunning(env, actor); // a dry run in a scratch is in no run's flight
      // After the scope check, so a replay is authorised exactly like the first call. The key is not read before the write:
      // the batch inserts it, its primary key refuses a replay, and the catch below answers with what the first call stored.
      // A check that refuses the write reads it first, since a replay is refused by what the first call did (the record's
      // version moved on, its id is taken).
      const key = idempotencyKey && idemKey(actor, 'put', idempotencyKey);
      const priorOf = () => (key ? stored<Put>(env, s, actor.owner, appId, key) : null);
      const refused = async (err: unknown) => {
        const prior = await priorOf();
        if (prior) return prior;
        throw err;
      };

      // Throws stale/conflict/not_found for anything the current rows rule out.
      const check = (current: Map<string, RecordView>) => {
        for (const p of input) {
          if (p.id === undefined) continue;
          const cur = current.get(p.id);
          // A record of a kind the actor may not read is answered as one of another app's is, and its contents stay out of the refusal.
          if (cur && access(actor, ctx, cur.kind) === 'none')
            throw p.version === undefined ? taken(p.id) : new CoreError(404, 'not_found', `no record ${p.id}`);
          if (p.version === undefined) {
            if (cur) throw new CoreError(409, 'conflict', `record ${p.id} already exists`, { current: cur });
            continue;
          }
          if (!cur) throw new CoreError(404, 'not_found', `no record ${p.id}`);
          if (cur.kind !== p.kind) throw new CoreError(400, 'bad_request', `record ${p.id} is a ${cur.kind}, not a ${p.kind}`);
          if (cur.version !== p.version) throw new CoreError(409, 'stale', `record ${p.id} is at version ${cur.version}, not ${p.version}`, { current: cur });
          if (cur.deleted) throw new CoreError(409, 'conflict', `record ${p.id} is in the trash`, { current: cur });
        }
      };
      const current = await readRows(env, s, ctx, actor.owner, ids);
      try {
        check(current);
        await takenIds(
          env,
          s,
          actor.owner,
          appId,
          input.flatMap((p) => (p.id !== undefined && p.version === undefined ? [p.id] : [])),
        );
      } catch (err) {
        return refused(err);
      }

      const now = Date.now();
      const stamp = stampOf(s, actor);
      const stmts: Batchable<'owned'>[] = [];
      const written: Written = { history: 0, data: 0, key: key || undefined };
      const member = memberOf(actor);
      // An agent's write of several records is taken back as one, so its events share an id, as those of a script's run do.
      const run = actor.type === 'script' ? actor.run : actor.type === 'agent' && input.length > 1 ? crypto.randomUUID() : null;
      const call = actor.type === 'agent' && run ? { run_id: run } : {};
      const changes = input.map((p: PutRecord): [RecordView | null, RecordView] => {
        const prev = p.version === undefined ? null : current.get(p.id!)!;
        // Built field by field, so nothing else the caller sent, such as an author, reaches the record.
        const next: RecordView = prev
          ? changedBy({ ...prev, data: p.data, version: prev.version + 1, updated: stamp }, actor)
          : {
              id: p.id ?? crypto.randomUUID(),
              kind: p.kind,
              data: p.data,
              version: 1,
              created: stamp,
              updated: stamp,
              deleted: null,
              ...(member && { created_by: member, updated_by: member }),
            };
        const write = writeStmts(env, s, actor, ctx, prev ? 'record.update' : 'record.create', prev, next, null, run);
        stmts.push(...write.stmts);
        written.history += write.bytes;
        written.data += write.data;
        return [prev, next];
      });
      const out = changes.map(([, next]) => next);
      const claims = await fileClaim(env, actor.owner, ctx, out).catch(refused);
      if (!(claims instanceof Map)) return claims;
      // A scratch claims no file: its records name files, but a file belongs to one record of the owner's, and this one is a copy.
      if (!s.scratch) for (const r of out) if (claims.has(r.id)) stmts.push(...claimStmts(env, actor.owner, ctx, r, claims.get(r.id)!));
      if (key) {
        const answer = JSON.stringify({ records: out, ...call });
        const kept = jsonBytes(answer) + jsonBytes(key) + KEPT_ROW + input.length * KEPT_EVENT;
        if (kept > LIMITS.put_keyed_bytes)
          return refused(
            tooMuch(
              LIMITS.put_keyed_bytes,
              `With an idempotency key the answer is kept, records and all, and is at most ${LIMITS.put_keyed_bytes / 1e6} MB; this one is ${kept} bytes`,
              ', each with a key of its own',
            ),
          );
        stmts.push(
          owned(env, actor.owner)
            .prepare(
              `INSERT INTO ${s.idempotency} (owner, app_id, key, status, response, created) VALUES (?, ?, ?, 200, json_set(?, '$.event_ids', json((SELECT json_group_array(id) FROM (SELECT id FROM ${s.events} WHERE id > last_insert_rowid() - ? ORDER BY id)))), ?)`,
            )
            .bind(actor.owner, appId, key, answer, input.length, now),
        );
      }
      stmts.push(...(await guards(env, s, actor, appId, changes, written, now)));
      try {
        const event_ids = await commit(env, actor, appId, stmts);
        if (!s.scratch) kick(env, actor, ctx);
        return { records: out, event_ids, ...call };
      } catch (err) {
        // A removed owner's rows are gone, someone let out may not read, a day's history used up and a full scratch are about no one record: re-reading would explain nothing.
        if (err instanceof CoreError && (err.status === 401 || err.status === 429 || err.status === 413)) throw err;
        const prior = await priorOf();
        if (prior) return prior;
        check(await readRows(env, s, ctx, actor.owner, ids));
        // Another record claimed one of the files between the check and the batch.
        await fileClaim(env, actor.owner, ctx, out);
        // Another write took a client id between the check and the batch.
        if (String(err).includes(`${s.records}.id`)) throw new CoreError(409, 'conflict', 'a record id is already taken; leave id out to get a fresh one');
        throw err;
      }
    },

    async remove(env, actor, appId, id, version, idempotencyKey) {
      const ctx = await open(env, s, actor, appId);
      await countWrite(env, actor);
      const check = (cur: RecordView | undefined) => {
        if (!cur) throw new CoreError(404, 'not_found', `no record ${id}`);
        need(actor, ctx, cur.kind, 'write');
        if (cur.version !== version) throw new CoreError(409, 'stale', `record ${id} is at version ${cur.version}, not ${version}`, { current: cur });
        if (cur.deleted) throw new CoreError(409, 'conflict', `record ${id} is already in the trash`, { current: cur });
        return cur;
      };
      const cur = (await readRows(env, s, ctx, actor.owner, [id])).get(id);
      if (cur) need(actor, ctx, cur.kind, 'write'); // before any replay, so a replay is authorised like the first call
      if (actor.type === 'script' && !s.scratch) await mustBeRunning(env, actor);
      // As in put: the key is read before the write only when a check refuses it, and after a failed batch.
      const key = idempotencyKey && idemKey(actor, 'remove', idempotencyKey);
      const priorOf = () => (key ? stored<{ record: RecordView; event_id: number }>(env, s, actor.owner, appId, key) : null);
      let prev: RecordView;
      try {
        prev = check(cur);
      } catch (err) {
        const prior = await priorOf();
        if (prior) return prior;
        throw err;
      }
      const now = Date.now();
      const stamp = stampOf(s, actor);
      // Moving a record to the trash is a change too: its `updated_by` is what lets a member undo their own delete.
      const next = changedBy({ ...prev, version: prev.version + 1, updated: stamp, deleted: stamp }, actor);
      const { stmts, bytes, data } = writeStmts(env, s, actor, ctx, 'record.delete', prev, next);
      if (key) {
        stmts.push(
          owned(env, actor.owner)
            .prepare(
              `INSERT INTO ${s.idempotency} (owner, app_id, key, status, response, created) VALUES (?, ?, ?, 200, json_set(?, '$.event_id', last_insert_rowid()), ?)`,
            )
            .bind(actor.owner, appId, key, JSON.stringify({ record: next }), now),
        );
      }
      stmts.push(...(await guards(env, s, actor, appId, [[prev, next]], { history: bytes, data, key: key || undefined }, now)));
      try {
        const [event_id] = await commit(env, actor, appId, stmts);
        if (!s.scratch) kick(env, actor, ctx);
        return { record: next, event_id };
      } catch (err) {
        if (err instanceof CoreError && (err.status === 401 || err.status === 429 || err.status === 413)) throw err;
        const prior = await priorOf();
        if (prior) return prior;
        check((await readRows(env, s, ctx, actor.owner, [id])).get(id));
        throw err;
      }
    },

    async patch(env, actor, appId, id, { kind, where, set }) {
      const ctx = await open(env, s, actor, appId);
      // Before the record is read, so that an actor who may not write the kind does not learn whether one matches.
      need(actor, ctx, kind, 'write');
      for (let tries = 1; ; tries++) {
        const cur = (await readRows(env, s, ctx, actor.owner, [id])).get(id);
        if (!cur || cur.deleted || cur.kind !== kind) return null;
        const { data } = cur;
        // A record without the field matches `false`, as src/core/widgets.ts reads it.
        if (Object.entries(where).some(([field, value]) => (data[field] === undefined ? false : data[field]) !== value)) return null;
        try {
          return (await store.put(env, actor, appId, [{ id, kind, data: { ...data, ...set }, version: cur.version }])).records[0]!;
        } catch (error) {
          if (error instanceof CoreError && error.code === 'not_found') return null;
          if (!(error instanceof CoreError && error.code === 'stale') || tries === 3) throw error;
        }
      }
    },

    async undo(env, actor, appId, eventId) {
      const ctx = await open(env, s, actor, appId);
      if (actor.type === 'script') throw new CoreError(403, 'forbidden', 'a script cannot undo');
      await countWrite(env, actor);
      const ev = await owned(env, actor.owner)
        .prepare(`SELECT action, record_id, kind, before, after, undone_by FROM ${s.events} WHERE id = ? AND owner = ? AND app_id = ?`)
        .bind(eventId, actor.owner, appId)
        .first<{ action: EventAction; record_id: string | null; kind: string | null; before: string | null; after: string | null; undone_by: number | null }>();
      if (!ev) throw new CoreError(404, 'not_found', `no event ${eventId} in this app`);
      const action = REVERSE[ev.action];
      if (!action || !ev.record_id || !ev.kind) throw new CoreError(400, 'bad_request', `${ev.action} cannot be undone`);
      need(actor, ctx, ev.kind, 'write');
      // A member undoes only a change of their own. Every change names who made it in the record it left, `after`: the
      // event's actor is only a passkey. With no `after` (a purge took it) nothing shows whose it was.
      const member = memberOf(actor);
      if (member && (!ev.after || (JSON.parse(ev.after) as RecordView).updated_by !== member))
        throw new CoreError(403, 'forbidden', `event ${eventId} is not a change of yours: you can undo only your own`);
      if (ev.undone_by) throw new CoreError(409, 'conflict', `event ${eventId} was already undone by event ${ev.undone_by}`);
      if (!ev.after) throw new CoreError(409, 'conflict', `record ${ev.record_id} was purged, so event ${eventId} cannot be undone`);
      const after = JSON.parse(ev.after!) as RecordView;
      const prev = (await readRows(env, s, ctx, actor.owner, [ev.record_id])).get(ev.record_id);
      if (!prev || prev.version !== after.version)
        throw new CoreError(409, 'conflict', `record ${ev.record_id} changed since event ${eventId}`, { current: prev ?? null });

      const now = Date.now();
      const stamp = stampOf(s, actor);
      const next = undone(actor, prev, action, ev.before, stamp);
      const write = writeStmts(env, s, actor, ctx, action, prev, next, eventId);
      const stmts = [
        ...write.stmts,
        owned(env, actor.owner)
          .prepare(`UPDATE ${s.events} SET undone_by = last_insert_rowid() WHERE id = ? AND owner = ? AND undone_by IS NULL`)
          .bind(eventId, actor.owner),
        owned(env, actor.owner).prepare(GUARD),
        // The owner's own undo is counted but never refused, so the owner can always reverse what an agent wrote today.
        ...(await guards(env, s, actor, appId, [[prev, next]], { history: write.bytes, data: write.data }, now, actor.type !== 'session')),
      ];
      try {
        const [event_id] = await commit(env, actor, appId, stmts);
        if (!s.scratch) kick(env, actor, ctx);
        return { record: next, event_id };
      } catch (error) {
        throw undoFailed(error, `record ${ev.record_id} or event ${eventId} changed during the undo`);
      }
    },

    async undoRun(env, actor, appId, runId) {
      // Never a member's: a run's changes are the script's, and a call's the agent's.
      const ctx = await open(env, s, actor, appId);
      if (actor.type !== 'session' && actor.type !== 'agent')
        throw new CoreError(403, 'forbidden', 'only the owner or a connected agent can undo a whole run or call');
      const { results } = await owned(env, actor.owner)
        .prepare(
          `SELECT id, action, record_id, before, after, undone_by FROM ${s.events} WHERE run_id = ? AND owner = ? AND app_id = ? AND action IN (${Object.keys(
            REVERSE,
          )
            .map(() => '?')
            .join(',')}) ORDER BY id DESC`,
        )
        .bind(runId, actor.owner, appId, ...Object.keys(REVERSE))
        .all<{ id: number; action: EventAction; record_id: string; before: string | null; after: string | null; undone_by: number | null }>();
      if (!results.length) throw new CoreError(404, 'not_found', `run ${runId} changed no records in this app`);
      const todo = results.filter((ev) => !ev.undone_by);
      if (!todo.length) throw new CoreError(409, 'conflict', `run ${runId} was already undone`);
      await countWrite(env, actor, todo.length);

      // Newest first, each record walked back through every write the run made to it. `at` is the record as the
      // steps so far leave it: the stored row to begin with, which must still be as the run's last write left it.
      const stored = await readRows(env, s, ctx, actor.owner, [...new Set(todo.map((ev) => ev.record_id))]);
      const at = new Map(stored);
      const walked = new Map<string, RecordView>(); // what the run's later write found: its earlier write must have left exactly that
      const now = Date.now();
      const stamp = stampOf(s, actor);
      const stmts: Batchable<'owned'>[] = [];
      const changes: [RecordView, RecordView][] = [];
      const written: Written = { history: 0, data: 0 };
      for (const ev of todo) {
        if (!ev.after)
          throw new CoreError(409, 'conflict', `record ${ev.record_id} was purged, so run ${runId} cannot be undone`, {
            current: null,
            record_id: ev.record_id,
          });
        const after = JSON.parse(ev.after) as RecordView;
        const prev = at.get(ev.record_id);
        const expected = walked.get(ev.record_id)?.version ?? prev?.version;
        if (!prev || expected !== after.version)
          throw new CoreError(409, 'conflict', `record ${ev.record_id} changed since run ${runId}`, {
            current: stored.get(ev.record_id) ?? null,
            record_id: ev.record_id,
          });
        const action = REVERSE[ev.action]!;
        const next = undone(actor, prev, action, ev.before, stamp);
        const write = writeStmts(env, s, actor, ctx, action, prev, next, ev.id);
        written.history += write.bytes;
        written.data += write.data;
        stmts.push(
          ...write.stmts,
          owned(env, actor.owner)
            .prepare(`UPDATE ${s.events} SET undone_by = last_insert_rowid() WHERE id = ? AND owner = ? AND undone_by IS NULL`)
            .bind(ev.id, actor.owner),
          owned(env, actor.owner).prepare(GUARD),
        );
        changes.push([prev, next]);
        at.set(ev.record_id, next);
        if (ev.before) walked.set(ev.record_id, JSON.parse(ev.before) as RecordView);
      }
      stmts.push(...(await guards(env, s, actor, appId, changes, written, now, actor.type !== 'session')));
      try {
        const event_ids = await commit(env, actor, appId, stmts);
        if (!s.scratch) kick(env, actor, ctx);
        return { event_ids };
      } catch (error) {
        throw undoFailed(error, `a record changed while run ${runId} was being undone; nothing was undone`);
      }
    },

    async purge(env, actor, appId, id) {
      const ctx = await open(env, s, actor, appId);
      if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'only you can purge, from the super app');
      const prev = (await readRows(env, s, ctx, actor.owner, [id])).get(id);
      if (!prev) throw new CoreError(404, 'not_found', `no record ${id}`);
      if (!prev.deleted) throw new CoreError(409, 'conflict', `record ${id} is not in the trash`);
      const copy = s.scratch ? undefined : (await readRows(env, SCRATCH, ctx, actor.owner, [id])).get(id);
      // Permanent includes the history and, for the owner's record, the copy a preview's scratch may hold.
      // The record's files go with it: each row is deleted and its key left in `file_removals`, where the cron deletes
      // the bytes. `fileKey(owner, '')` is the owner's prefix, so the key is built from each row's id in the batch.
      // A scratch record claimed no file, so a scratch purge has none to remove.
      const db = owned(env, actor.owner);
      try {
        await commit(env, actor, appId, [
          db.prepare(`DELETE FROM ${s.records} WHERE id = ? AND owner = ? AND app_id = ? AND version = ?`).bind(prev.id, actor.owner, ctx.id, prev.version),
          db.prepare(GUARD),
          ...(s.scratch
            ? []
            : [
                db
                  .prepare('INSERT OR REPLACE INTO file_removals (key, at) SELECT ?1 || id, ?2 FROM record_files WHERE owner = ?3 AND record_id = ?4')
                  .bind(fileKey(actor.owner, ''), Date.now(), actor.owner, id),
                db.prepare('DELETE FROM record_files WHERE owner = ? AND record_id = ?').bind(actor.owner, id),
                ...uncopyStmts(env, actor, ctx, id, copy),
              ]),
          ...forgetStmts(env, s, actor.owner, ctx.id, id),
          db
            .prepare(
              `INSERT INTO ${s.events} (owner, app_id, actor_type, actor_id, actor_name, action, record_id, kind, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(actor.owner, ctx.id, actor.type, actor.id, actor.name, 'record.purge', id, prev.kind, stampOf(s, actor)),
        ]);
      } catch (error) {
        const now = (await readRows(env, s, ctx, actor.owner, [id])).get(id);
        if (error instanceof CoreError || now?.version === prev.version) throw error;
        throw new CoreError(409, 'conflict', `record ${id} changed during the purge`);
      }
    },
  };
  return store;
}

export const records: RecordsCore = build(LIVE);
export const scratchRecords: RecordsCore = build(SCRATCH);

/**
 * The id of the newest record change of a kind the actor may read in the app, or 0 for none: what an open shared app
 * asks every few seconds to learn that someone changed something. A preview asks of its scratch. The statement walks the
 * app's events by their index from the newest and stops at the first that matches, so the history's size costs nothing.
 */
export async function lastChange(env: Env, actor: Actor, appId: string): Promise<number> {
  return (await changesSince(env, actor, appId, 0, 1))[0] ?? 0;
}

/** The ids of such changes after the event `after`, the newest first and at most `limit`. */
export async function changesSince(env: Env, actor: Actor, appId: string, after: number, limit: number): Promise<number[]> {
  const s = actor.type === 'preview' ? SCRATCH : LIVE;
  const ctx = await open(env, s, actor, appId);
  const kinds = readableKinds(actor, ctx);
  const actions = Object.keys(REVERSE);
  const { results } = await owned(env, actor.owner)
    .prepare(
      `SELECT id FROM ${s.events} WHERE app_id = ? AND id > ? AND action IN (${actions.map(() => '?').join(',')})${inList('kind', kinds)} ORDER BY id DESC LIMIT ?`,
    )
    .bind(appId, after, ...actions, ...(kinds ?? []), limit)
    .all<{ id: number }>();
  return results.map((r) => r.id);
}

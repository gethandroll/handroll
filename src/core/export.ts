// An owner's whole account as one JSON file (`AccountExport`), written as it is read: rows a page at a time, and each
// file, and each file on a record, from R2 one at a time, its bytes passed on as base64 as they arrive, so the Worker never holds a whole body or
// the whole account. Everything is scoped by the session's owner.
import type {
  AgentFeedback,
  AppBrief,
  AppDetail,
  EgressLogView,
  EventView,
  ExportCore,
  LayerPin,
  Owner,
  RecordView,
  ScriptRunView,
  TesterFeedback,
} from '../contract';
import { appGrantsOf, apps, gatesOf, summary } from './apps';
import { appUsage } from './app-usage';
import { approvals } from './approvals';
import { crossing, directory, owned, type Handle, type Store } from './db';
import { key } from './files';
import { pageOf, pageSql, rowBytes } from './pages';
import { preferences } from './preferences';
import { scriptState } from './scripts';
import { secrets } from './secrets';
import { sharing } from './sharing';
import { users } from './users';

const PAGE = 50;
/** A chunk of the download is at most this many bytes. */
const CHUNK = 256 * 1024;
/** Bytes of a file turned into base64 at once: a multiple of 3, so every piece but the last needs no padding. */
const STEP = 96 * 1024;

type Text = AsyncIterable<string>;

// workerd has `Uint8Array.prototype.toBase64` (standard alphabet, padded, as `btoa`), but neither TypeScript's lib at
// this target nor the generated runtime types declare it yet.
declare global {
  interface Uint8Array<TArrayBuffer extends ArrayBufferLike = ArrayBufferLike> {
    toBase64(): string;
  }
}

/** `[a,b,c]`: each item as JSON, or written by `each` when it streams. */
async function* array<T>(items: AsyncIterable<T> | Iterable<T>, each?: (item: T) => Text): Text {
  yield '[';
  let first = true;
  for await (const item of items) {
    const comma = first ? '' : ',';
    first = false;
    if (each) {
      yield comma;
      yield* each(item);
    } else yield comma + JSON.stringify(item);
  }
  yield ']';
}

/** `{"a":…,"b":…}`, each value a JSON string or a stream of them. */
async function* object(fields: [string, Text | Iterable<string>][]): Text {
  yield '{';
  for (const [i, [name, value]] of fields.entries()) {
    yield `${i ? ',' : ''}${JSON.stringify(name)}:`;
    yield* value;
  }
  yield '}';
}

const json = (value: unknown): [string] => [JSON.stringify(value)];
/** A field of `items`, none when there are none: an account nobody shares with has no such fields. */
const unlessEmpty = (name: string, items: unknown[]): [string, [string]][] => (items.length ? [[name, json(items)]] : []);

/** Base64 of a stream of bytes, in pieces, holding at most the bytes of one read of it and a remainder of two. */
export async function* base64(body: ReadableStream<Uint8Array>): Text {
  const reader = body.getReader();
  // `toBase64` is the runtime's own encoder. Building a binary string for `btoa` cost seconds of CPU per hundred MB, enough for a
  // full account to pass the Worker's CPU limit and end its download short.
  let rest = new Uint8Array(0);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      let bytes = value;
      if (rest.length) {
        bytes = new Uint8Array(rest.length + value.length);
        bytes.set(rest);
        bytes.set(value, rest.length);
      }
      const whole = bytes.length - (bytes.length % 3);
      rest = bytes.slice(whole);
      for (let i = 0; i < whole; i += STEP) yield bytes.subarray(i, Math.min(i + STEP, whole)).toBase64();
    }
    if (rest.length) yield rest.toBase64();
  } finally {
    await reader.cancel().catch(() => {});
  }
}

/** Every file of every version the app keeps, each read from R2 when its turn comes. */
async function* files(env: Env, owner: Owner, appId: string): Text {
  const rows = (
    await owned(env, owner).prepare('SELECT version, path, content_type, blob FROM app_files WHERE app_id = ? ORDER BY version, path').bind(appId).all<{
      version: number;
      path: string;
      content_type: string;
      blob: string;
    }>()
  ).results;
  yield* array(rows, async function* (f) {
    const object = await env.FILES.get(`blobs/${f.blob}`);
    if (!object) throw new Error(`The file ${f.path} of version ${f.version} is missing from storage`);
    yield `{"version":${f.version},"path":${JSON.stringify(f.path)},"content_type":${JSON.stringify(f.content_type)},"base64":"`;
    yield* base64(object.body);
    yield '"}';
  });
}

/** Every stored file of the owner's records on the app, those of trashed records too, each read from R2 when its turn comes. A row not stored has no bytes yet and is left out. */
async function* attachmentsOf(env: Env, owner: Owner, appId: string): Text {
  const rows = (
    await owned(env, owner)
      .prepare('SELECT id, kind, record_id, content_type, size FROM record_files WHERE owner = ?1 AND app_id = ?2 AND stored IS NOT NULL ORDER BY created, id')
      .bind(owner, appId)
      .all<{ id: string; kind: string; record_id: string | null; content_type: string; size: number }>()
  ).results;
  yield* array(rows, async function* (f) {
    const object = await env.FILES.get(key(owner, f.id));
    if (!object) throw new Error(`The file ${f.id} is missing from storage`);
    yield `{"id":${JSON.stringify(f.id)},"kind":${JSON.stringify(f.kind)},"record_id":${JSON.stringify(f.record_id)},"content_type":${JSON.stringify(f.content_type)},"size":${f.size},"base64":"`;
    yield* base64(object.body);
    yield '"}';
  });
}

type Session = Parameters<ExportCore['stream']>[1];

type RecordRow = Omit<RecordView, 'data' | 'created_by' | 'updated_by'> & { owner: string; data: string; created_by: string | null; updated_by: string | null };

/** Every record of the app, trashed ones too, newest first. Read from the table, so an app in the trash is covered. */
async function* recordsOf(env: Env, owner: string, appId: string) {
  let after = null as [number, string] | null;
  for (;;) {
    const { results }: { results: (RecordRow & { found: number })[] } = await owned(env, owner)
      .prepare(
        pageSql(
          'records',
          `SELECT rowid AS at, ${rowBytes('data')} FROM records WHERE app_id = ?1 AND owner = ?2 AND (?3 IS NULL OR updated < ?3 OR (updated = ?3 AND id < ?4)) ORDER BY updated DESC, id DESC LIMIT ?5`,
        ),
      )
      .bind(appId, owner, after?.[0] ?? null, after?.[1] ?? '', PAGE + 1, PAGE)
      .all<RecordRow & { found: number }>();
    const { rows, more } = pageOf(results);
    for (const { owner: _owner, created_by, updated_by, ...r } of rows)
      yield { ...r, ...(created_by && { created_by }), ...(updated_by && { updated_by }), data: JSON.parse(r.data) } as RecordView;
    if (!more) return;
    const last = rows[rows.length - 1]!;
    after = [last.updated, last.id];
  }
}

type EventRow = Omit<EventView, 'before' | 'after'> & { owner: string; before: string | null; after: string | null };

/** Every event of the app, newest first. */
async function* eventsOf(env: Env, owner: string, appId: string) {
  let before = Number.MAX_SAFE_INTEGER;
  for (;;) {
    const { results } = await owned(env, owner)
      .prepare(
        pageSql('events', `SELECT id AS at, ${rowBytes('before', 'after')} FROM events WHERE owner = ? AND app_id = ? AND id < ? ORDER BY id DESC LIMIT ?`),
      )
      .bind(owner, appId, before, PAGE + 1, PAGE)
      .all<EventRow & { found: number }>();
    const { rows, more } = pageOf(results);
    for (const { owner: _owner, ...e } of rows) yield { ...e, before: e.before && JSON.parse(e.before), after: e.after && JSON.parse(e.after) } as EventView;
    if (!more) return;
    before = rows[rows.length - 1]!.id;
  }
}

type RunRow = Omit<ScriptRunView, 'dry_run' | 'ok' | 'logs' | 'usage'> & { rid: number; dry_run: number; ok: number; logs: string; usage: string };

/** Every kept run of the app's script, newest first, as `ScriptState.last_runs` shows them. */
async function* runsOf(env: Env, owner: string, appId: string) {
  let before = Number.MAX_SAFE_INTEGER;
  for (;;) {
    const { results } = await owned(env, owner)
      .prepare('SELECT rowid AS rid, * FROM script_runs WHERE app_id = ? AND owner = ? AND rowid < ? ORDER BY rowid DESC LIMIT ?')
      .bind(appId, owner, before, PAGE)
      .all<RunRow>();
    for (const { rid: _rid, ...r } of results)
      yield { ...r, dry_run: !!r.dry_run, ok: !!r.ok, logs: JSON.parse(r.logs), usage: JSON.parse(r.usage) } as ScriptRunView;
    if (results.length < PAGE) return;
    before = results[results.length - 1]!.rid;
  }
}

/** Every row of the app's outbound request log, newest first, as its page lists them. */
async function* egressOf(env: Env, owner: string, appId: string) {
  let before = Number.MAX_SAFE_INTEGER;
  for (;;) {
    const { results } = await owned(env, owner)
      .prepare('SELECT id, method, host, path, allowed, status, created FROM egress_log WHERE owner = ? AND app_id = ? AND id < ? ORDER BY id DESC LIMIT ?')
      .bind(owner, appId, before, 500)
      .all<Omit<EgressLogView, 'allowed'> & { allowed: number }>();
    for (const r of results) yield { ...r, allowed: !!r.allowed } as EgressLogView;
    if (results.length < 500) return;
    before = results[results.length - 1]!.id;
  }
}

type AppRow = {
  id: string;
  slug: string;
  name: string;
  about: string;
  brief: string | null;
  shortcuts: string;
  icon: string;
  accent: string;
  grants: string;
  layers: string;
  live_version: number | null;
  draft_version: number | null;
  deleted: number | null;
  review_mode: number;
};

/**
 * An app in the trash as its page showed it before it was removed. `apps.get` refuses it, but its versions, files,
 * records and events are still the owner's, so they are exported. It has no pending approvals, no devices, no repository state and no giver.
 */
async function removedDetail(env: Env, session: Session, row: AppRow, username: string): Promise<AppDetail> {
  const shown = row.draft_version ?? row.live_version;
  const db = owned(env, session.owner);
  const [kinds, counts, versions, files] = await db.batch([
    db.prepare('SELECT name, schema, search_fields, file_fields FROM kinds WHERE app_id = ? ORDER BY name').bind(row.id),
    db.prepare('SELECT kind, COUNT(*) AS n FROM records WHERE app_id = ? AND deleted IS NULL GROUP BY kind').bind(row.id),
    db.prepare('SELECT version, note, created, created_by, published, "commit" FROM app_versions WHERE app_id = ? ORDER BY version').bind(row.id),
    db.prepare('SELECT path, blob, size, content_type FROM app_files WHERE app_id = ? AND version = ? ORDER BY path').bind(row.id, shown),
  ]);
  const count = new Map((counts!.results as { kind: string; n: number }[]).map((c) => [c.kind, c.n]));
  return {
    brief: row.brief ? (JSON.parse(row.brief) as AppBrief) : null,
    ...(await summary(env, row, username)),
    attention: [],
    review_mode: row.review_mode === 1,
    icon: row.icon,
    kinds: (kinds!.results as { name: string; schema: string; search_fields: string; file_fields: string }[]).map((k) => ({
      name: k.name,
      schema: JSON.parse(k.schema),
      search_fields: JSON.parse(k.search_fields),
      file_fields: JSON.parse(k.file_fields),
      record_count: count.get(k.name) ?? 0,
    })),
    grants: appGrantsOf(row.grants),
    versions: versions!.results as AppDetail['versions'],
    files: files!.results as AppDetail['files'],
    script: await scriptState(env, session, row),
    git: null,
    pending_approvals: [],
    devices: { installed: 0, notifications: 0 },
    routines: [],
    shortcuts: JSON.parse(row.shortcuts) as AppDetail['shortcuts'],
    usage: await appUsage.view(env, session, row.id),
    copied_from: null,
    layers: JSON.parse(row.layers) as LayerPin[],
  };
}

/** Every app of the owner, those in the trash after the others. */
async function* appsOf(env: Env, session: Session): Text {
  const owner = session.owner;
  const username = await users.usernameOf(env, owner);
  const rows = (
    await owned(env, owner)
      .prepare(
        'SELECT id, slug, name, about, brief, shortcuts, icon, accent, grants, layers, live_version, draft_version, deleted, review_mode FROM apps WHERE owner = ? ORDER BY deleted IS NOT NULL, name, id',
      )
      .bind(owner)
      .all<AppRow>()
  ).results;
  yield* array(rows, async function* (row) {
    const app = row.deleted === null ? await apps.get(env, session, row.id) : await removedDetail(env, session, row, username);
    // The people who have been in the app, whose ids `created_by` and `updated_by` name; left out when nobody has.
    const people = await sharing.names(env, app.id);
    yield* object([
      ['app', json(app)],
      ['files', files(env, owner, app.id)],
      ['records', array(recordsOf(env, owner, app.id))],
      ['attachments', attachmentsOf(env, owner, app.id)],
      ['events', array(eventsOf(env, owner, app.id))],
      ['runs', array(runsOf(env, owner, app.id))],
      ['egress', array(egressOf(env, owner, app.id))],
      ...unlessEmpty('people', people),
    ]);
  });
}

const rows = async <T>(handle: Pick<Handle<Store>, 'prepare'>, sql: string, owner: string) => (await handle.prepare(sql).bind(owner).all<T>()).results;

type RequestRow = { id: string; text: string; source: 'ask' | 'app'; app_id: string | null; created: number; evidence: string | null; pictured: number };

/**
 * Every request of the owner, newest first, a report's evidence beside it while it is kept. Each picture is read when
 * its turn comes, so the export holds one at a time.
 */
async function* requestsOf(env: Env, owner: Owner): Text {
  const db = owned(env, owner);
  const found = await rows<RequestRow>(
    db,
    `SELECT r.id, r.text, r.source, r.app_id, r.created, e.evidence, e.picture IS NOT NULL AS pictured
       FROM requests r LEFT JOIN report_evidence e ON e.request_id = r.id AND e.owner = r.owner
      WHERE r.owner = ? ORDER BY r.created DESC, r.rowid DESC`,
    owner,
  );
  yield* array(found, async function* ({ evidence, pictured, ...r }) {
    const picture = pictured
      ? await db
          .prepare('SELECT picture FROM report_evidence WHERE request_id = ? AND owner = ?')
          .bind(r.id, owner)
          .first<ArrayBuffer | number[] | null>('picture')
      : null;
    yield JSON.stringify({ ...r, evidence: evidence === null ? null : JSON.parse(evidence), picture: picture ? new Uint8Array(picture).toBase64() : null });
  });
}

/** The owner's agents, those disconnected too. `only_apps` holds the slugs of the apps a limited one may reach; null for every app. */
const agentsOf = async (env: Env, owner: Owner) =>
  (
    await rows<{ name: string; created: number; revoked: number | null; only_apps: string | null }>(
      owned(env, owner),
      `SELECT g.name, g.created, g.revoked, CASE g.limited WHEN 1 THEN
         (SELECT json_group_array(a.slug) FROM agent_apps x JOIN apps a ON a.id = x.app_id WHERE x.agent_id = g.id) END AS only_apps
       FROM agents g WHERE g.owner = ? ORDER BY g.created`,
      owner,
    )
  ).map((g) => ({ ...g, only_apps: g.only_apps && (JSON.parse(g.only_apps) as string[]) }));

async function* account(env: Env, session: Session, now: number): Text {
  const { owner } = session;
  const user = await directory(env)
    .prepare('SELECT username, created FROM users WHERE id = ?')
    .bind(owner)
    .first<{ username: string | null; created: number }>();
  // The apps of other people the owner is in, named and not their records, which are those owners' to export.
  const joined = (await sharing.joined(env, session)).apps.map(({ name, url, owner_name }) => ({ name, url, owner_name }));
  yield* object([
    ['exported', json(now)],
    ['user', json({ username: user?.username ?? '', created: user?.created ?? 0 })],
    ['apps', appsOf(env, session)],
    ...unlessEmpty('joined_apps', joined),
    ['approvals', json(await approvals.list(env, session))],
    ['requests', requestsOf(env, owner)],
    ['agents', json(await agentsOf(env, owner))],
    ['passkeys', json(await rows(directory(env), 'SELECT name, created, last_used FROM passkeys WHERE owner = ? ORDER BY created', owner))],
    ['connector_keys', json(await secrets.list(env, session))],
    ['gates', json(await gatesOf(env, owner))],
    ['preferences', json(await preferences.get(env, session))],
    // The plan, without Stripe's ids: those are Stripe's, and say nothing the owner needs. A row whose `until` is 0 keeps
    // only a checkout, and never was a plan.
    ['plan', json(await owned(env, owner).prepare('SELECT plan, until, source FROM plans WHERE owner = ? AND until > 0').bind(owner).first())],
    [
      'feedback',
      json(
        await rows<TesterFeedback>(
          directory(env),
          'SELECT f.id, u.username, f.app_id, f.text, f.device, f.created, f.status FROM tester_feedback f JOIN users u ON u.id = f.owner WHERE f.owner = ? ORDER BY f.created DESC',
          owner,
        ),
      ),
    ],
    [
      'agent_feedback',
      json(
        await rows<AgentFeedback>(
          crossing(env, 'export.agent-feedback'),
          `SELECT f.id, f.type, f.message, f.status, f.created, f.agent_name, f.app_id, a.name AS app_name
             FROM feedback f LEFT JOIN apps a ON a.id = f.app_id WHERE f.owner = ? ORDER BY f.status DESC, f.created DESC`,
          owner,
        ),
      ),
    ],
  ]);
}

const utf8 = new TextEncoder();

/** Text as bytes, in pieces of at most `CHUNK`, so no chunk of the download is large whatever one row holds. */
function* bytesOf(text: string) {
  const bytes = utf8.encode(text);
  for (let i = 0; i < bytes.length; i += CHUNK) yield bytes.subarray(i, i + CHUNK);
}

export const accountExport: ExportCore = {
  stream(env, session) {
    const source = account(env, session, Date.now())[Symbol.asyncIterator]();
    return new ReadableStream<Uint8Array>(
      {
        // A pull that enqueues nothing is not asked again, so it goes on until a piece has bytes.
        async pull(controller) {
          for (;;) {
            const { done, value } = await source.next();
            if (done) return controller.close();
            let sent = false;
            for (const chunk of bytesOf(value)) {
              controller.enqueue(chunk);
              sent = true;
            }
            if (sent) return;
          }
        },
        async cancel() {
          await source.return?.();
        },
      },
      { highWaterMark: 0 },
    );
  },

  filename(session, now) {
    return `handroll-${session.username || 'export'}-${new Date(now).toISOString().slice(0, 10)}.json`;
  },
};

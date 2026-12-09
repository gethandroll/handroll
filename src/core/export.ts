// An owner's whole account as one JSON file (`AccountExport`), written as it is read: rows a page at a time, and each
// file from R2 one at a time, its bytes passed on as base64 as they arrive, so the Worker never holds a whole body or
// the whole account. Everything is scoped by the session's owner.
import type { AgentFeedback, AppDetail, AppGrants, EgressLogView, EventView, ExportCore, RecordView, ScriptRunView, TesterFeedback } from '../contract';
import { apps, appOrigin, gatesOf, iconVersion } from './apps';
import { approvals } from './approvals';
import { preferences } from './preferences';
import { scriptState } from './scripts';
import { secrets } from './secrets';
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

/** Base64 of a stream of bytes, in pieces, holding at most the bytes of one read of it and a remainder of two. */
export async function* base64(body: ReadableStream<Uint8Array>): Text {
  const reader = body.getReader();
  // The runtime's own encoder. Building a binary string for `btoa` cost seconds of CPU per hundred MB, enough for a
  // full account to pass the Worker's CPU limit and end its download short.
  const encode = (bytes: Uint8Array) => bytes.toBase64();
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
      for (let i = 0; i < whole; i += STEP) yield encode(bytes.subarray(i, Math.min(i + STEP, whole)));
    }
    if (rest.length) yield encode(rest);
  } finally {
    await reader.cancel().catch(() => {});
  }
}

/** Every file of every version the app keeps, each read from R2 when its turn comes. */
async function* files(env: Env, appId: string): Text {
  const rows = (
    await env.DB.prepare('SELECT version, path, content_type, blob FROM app_files WHERE app_id = ? ORDER BY version, path').bind(appId).all<{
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

type Session = Parameters<ExportCore['stream']>[1];

type RecordRow = Omit<RecordView, 'data'> & { owner: string; data: string };

/** Every record of the app, trashed ones too, newest first. Read from the table, so an app in the trash is covered. */
async function* recordsOf(env: Env, owner: string, appId: string) {
  let after = null as [number, string] | null;
  for (;;) {
    const { results }: { results: RecordRow[] } = await env.DB.prepare(
      `SELECT * FROM records WHERE app_id = ?1 AND owner = ?2 AND (?3 IS NULL OR updated < ?3 OR (updated = ?3 AND id < ?4)) ORDER BY updated DESC, id DESC LIMIT ?5`,
    )
      .bind(appId, owner, after?.[0] ?? null, after?.[1] ?? '', PAGE)
      .all<RecordRow>();
    for (const { owner: _owner, ...r } of results) yield { ...r, data: JSON.parse(r.data) } as RecordView;
    if (results.length < PAGE) return;
    const last = results[results.length - 1]!;
    after = [last.updated, last.id];
  }
}

type EventRow = Omit<EventView, 'before' | 'after'> & { owner: string; before: string | null; after: string | null };

/** Every event of the app, newest first. */
async function* eventsOf(env: Env, owner: string, appId: string) {
  let before = Number.MAX_SAFE_INTEGER;
  for (;;) {
    const { results } = await env.DB.prepare('SELECT * FROM events WHERE owner = ? AND app_id = ? AND id < ? ORDER BY id DESC LIMIT ?')
      .bind(owner, appId, before, PAGE)
      .all<EventRow>();
    for (const { owner: _owner, ...e } of results) yield { ...e, before: e.before && JSON.parse(e.before), after: e.after && JSON.parse(e.after) } as EventView;
    if (results.length < PAGE) return;
    before = results[results.length - 1]!.id;
  }
}

type RunRow = Omit<ScriptRunView, 'dry_run' | 'ok' | 'logs' | 'usage'> & { rid: number; dry_run: number; ok: number; logs: string; usage: string };

/** Every kept run of the app's script, newest first, as `ScriptState.last_runs` shows them. */
async function* runsOf(env: Env, owner: string, appId: string) {
  let before = Number.MAX_SAFE_INTEGER;
  for (;;) {
    const { results } = await env.DB.prepare('SELECT rowid AS rid, * FROM script_runs WHERE app_id = ? AND owner = ? AND rowid < ? ORDER BY rowid DESC LIMIT ?')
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
    const { results } = await env.DB.prepare(
      'SELECT id, method, host, path, allowed, status, created FROM egress_log WHERE owner = ? AND app_id = ? AND id < ? ORDER BY id DESC LIMIT ?',
    )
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
  icon: string;
  accent: string;
  grants: string;
  live_version: number | null;
  draft_version: number | null;
  deleted: number | null;
};

/**
 * An app in the trash as its page showed it before it was removed. `apps.get` refuses it, but its versions, files,
 * records and events are still the owner's, so they are exported. It has no pending approvals and no repository state.
 */
async function removedDetail(env: Env, row: AppRow, username: string): Promise<AppDetail> {
  const shown = row.draft_version ?? row.live_version;
  const [kinds, counts, versions, files] = await env.DB.batch([
    env.DB.prepare('SELECT name, schema, search_fields FROM kinds WHERE app_id = ? ORDER BY name').bind(row.id),
    env.DB.prepare('SELECT kind, COUNT(*) AS n FROM records WHERE app_id = ? AND deleted IS NULL GROUP BY kind').bind(row.id),
    env.DB.prepare('SELECT version, note, created, created_by, published, "commit" FROM app_versions WHERE app_id = ? ORDER BY version').bind(row.id),
    env.DB.prepare('SELECT path, blob, size, content_type FROM app_files WHERE app_id = ? AND version = ? ORDER BY path').bind(row.id, shown),
  ]);
  const count = new Map((counts!.results as { kind: string; n: number }[]).map((c) => [c.kind, c.n]));
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    accent: row.accent,
    icon_url: `/s/apps/${row.id}/icon.svg?v=${await iconVersion(row.icon)}`,
    url: appOrigin(env, row.slug, username),
    live_version: row.live_version,
    draft_version: row.draft_version,
    attention: [],
    icon: row.icon,
    kinds: (kinds!.results as { name: string; schema: string; search_fields: string }[]).map((k) => ({
      name: k.name,
      schema: JSON.parse(k.schema),
      search_fields: JSON.parse(k.search_fields),
      record_count: count.get(k.name) ?? 0,
    })),
    grants: JSON.parse(row.grants) as AppGrants,
    versions: versions!.results as AppDetail['versions'],
    files: files!.results as AppDetail['files'],
    script: await scriptState(env, row),
    git: null,
    pending_approvals: [],
    routines: [],
  };
}

/** Every app of the owner, those in the trash after the others. */
async function* appsOf(env: Env, session: Session): Text {
  const owner = session.owner;
  const username = await users.usernameOf(env, owner);
  const rows = (
    await env.DB.prepare(
      'SELECT id, slug, name, icon, accent, grants, live_version, draft_version, deleted FROM apps WHERE owner = ? ORDER BY deleted IS NOT NULL, name, id',
    )
      .bind(owner)
      .all<AppRow>()
  ).results;
  yield* array(rows, async function* (row) {
    const app = row.deleted === null ? await apps.get(env, session, row.id) : await removedDetail(env, row, username);
    yield* object([
      ['app', json(app)],
      ['files', files(env, app.id)],
      ['records', array(recordsOf(env, owner, app.id))],
      ['events', array(eventsOf(env, owner, app.id))],
      ['runs', array(runsOf(env, owner, app.id))],
      ['egress', array(egressOf(env, owner, app.id))],
    ]);
  });
}

const rows = async <T>(env: Env, sql: string, owner: string) => (await env.DB.prepare(sql).bind(owner).all<T>()).results;

async function* account(env: Env, session: Session, now: number): Text {
  const { owner } = session;
  const user = await env.DB.prepare('SELECT username, created FROM users WHERE id = ?').bind(owner).first<{ username: string | null; created: number }>();
  yield* object([
    ['exported', json(now)],
    ['user', json({ username: user?.username ?? '', created: user?.created ?? 0 })],
    ['apps', appsOf(env, session)],
    ['approvals', json(await approvals.list(env, session))],
    ['requests', json(await rows(env, 'SELECT id, text, app_id, created FROM requests WHERE owner = ? ORDER BY created DESC, rowid DESC', owner))],
    ['agents', json(await rows(env, 'SELECT name, created, revoked FROM agents WHERE owner = ? ORDER BY created', owner))],
    ['passkeys', json(await rows(env, 'SELECT name, created, last_used FROM passkeys WHERE owner = ? ORDER BY created', owner))],
    ['connector_keys', json(await secrets.list(env, session))],
    ['gates', json(await gatesOf(env, owner))],
    ['preferences', json(await preferences.get(env, session))],
    [
      'feedback',
      json(
        await rows<TesterFeedback>(
          env,
          'SELECT f.id, u.username, f.app_id, f.text, f.device, f.created, f.status FROM tester_feedback f JOIN users u ON u.id = f.owner WHERE f.owner = ? ORDER BY f.created DESC',
          owner,
        ),
      ),
    ],
    [
      'agent_feedback',
      json(
        await rows<AgentFeedback>(
          env,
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

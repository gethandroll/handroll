import type { Batchable, Crossing, Handle, Owner, Statement, Store } from '../contract';

/**
 * The one module that touches the D1 binding. Every statement is prepared through a handle that says whose data it is
 * for: one person's (`owned`), the directory's, read before the owner is known or listed for everyone (`directory`), or
 * a named crossing between people (`crossing`). `prepare` reads the tables out of the SQL and checks each against
 * `TABLES`. With the var STORE_CHECK set to "throw" a statement of the wrong class is refused; empty, it is logged once
 * and runs, so a mistake here costs a log line and never a request.
 */

export type { Batchable, Crossing, Handle, Statement, Store } from '../contract';

const DIRECTORY = [
  'users',
  'passkeys',
  'challenges',
  'sessions',
  'invites',
  // Who is in an app that is not theirs (src/core/sharing.ts): read to know whether a token still works.
  'members',
  'waitlist',
  'app_tokens',
  'grant_codes',
  'copies',
  'oauth_flows',
  'feedback',
  'tester_feedback',
  'push_subscriptions',
  'native_push_devices',
  'signup',
  // Found by its name before anyone knows whose it is (src/core/try-pages.ts).
  'try_pages',
  'try_names',
] as const;
const OWNED = [
  // The apps a limited agent may reach (src/core/reach.ts).
  'agent_apps',
  'agents',
  'app_errors',
  'app_files',
  'app_repos',
  'app_versions',
  'approvals',
  // Blobs that may be named by no app file, for the cron's sweep of R2 (src/core/blobs.ts). One blob may be shared by
  // apps of several owners, so it has no owner column and is read and written only through a crossing.
  'blob_marks',
  // Which libraries each stored page and script names (src/core/libraries.ts): a blob's, so no owner's, as the marks.
  'blob_libraries',
  // The one row of the sweep's pass over the bucket and its stop switch: no owner's, read and written through a crossing.
  'blob_sweep',
  'billing_start',
  'apps',
  'connector_keys',
  'egress_log',
  'events',
  // The Android app an owner made of an app (src/core/exported-apps.ts).
  'exported_apps',
  // A record's file waiting to be deleted from R2. Written in its owner's batch (a purge, a removal); keyed by
  // `att/<owner>/<id>`, with no owner column so it outlasts the account. The cron's sweep reads it across owners
  // through a crossing.
  'file_removals',
  'idempotency',
  'kinds',
  // An account's plan (src/core/plans.ts), and the one row that says billing was turned on, which is no owner's.
  'plans',
  'record_files',
  'record_totals',
  'records',
  'records_fts',
  // What a report from an app in Review mode carried beside its words (src/core/reports.ts).
  'report_evidence',
  'requests',
  'routines',
  'runs_in_flight',
  // An app's scratch: its own set of records for its draft's preview (src/core/scratch.ts).
  'scratch_events',
  'scratch_idempotency',
  'scratch_records',
  'scratch_records_fts',
  'scratches',
  'script_runs',
  'scripts',
  'settings',
  'usage',
] as const;

/**
 * Each table, by whose rows it holds. A row that is looked up before the owner is known, or that an admin lists for
 * everyone, is the directory's; every other table holds one person's rows, each with its owner.
 */
export const TABLES: Record<string, 'owned' | 'directory'> = Object.fromEntries([
  ...DIRECTORY.map((t) => [t, 'directory'] as const),
  ...OWNED.map((t) => [t, 'owned'] as const),
]);

/** Table-valued functions, read like tables after FROM and JOIN. */
const FUNCTIONS = new Set(['json_each', 'json_tree']);

/** The tables a statement names, or an error saying why it could not be read. */
export function tablesOf(sql: string): { tables: string[] } | { unreadable: string } {
  // Strings and comments never name a table, and their words must not be read as keywords.
  const text = sql
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    // A name in double quotes, such as the column "commit", is read as the bare name.
    .replace(/"(\w+)"/g, '$1');
  if (/["`[]/.test(text)) return { unreadable: 'a quoted name' };
  const defined = new Set<string>();
  // WITH name AS (, and each further `, name AS (` of the same WITH.
  for (const found of text.matchAll(/(?:\bWITH(?:\s+RECURSIVE)?|,)\s+([A-Za-z_]\w*)(?:\s*\([^)]*\))?\s+AS\s*(?:NOT\s+)?(?:MATERIALIZED\s*)?\(/gi))
    defined.add(found[1]!.toLowerCase());
  const tables = new Set<string>();
  for (const found of text.matchAll(/\b(FROM|JOIN|INTO|UPDATE)\s+([A-Za-z_][\w.]*|\()/gi)) {
    const keyword = found[1]!.toUpperCase();
    const name = found[2]!.toLowerCase();
    if (name === '(') continue;
    // The UPDATE of an upsert, `ON CONFLICT ... DO UPDATE SET`, names no table.
    if (keyword === 'UPDATE' && /\bDO\s*$/i.test(text.slice(0, found.index))) continue;
    if (FUNCTIONS.has(name) || defined.has(name)) continue;
    tables.add(name);
  }
  return { tables: [...tables] };
}

/** Per SQL text: the first table of the wrong class, or a reason it cannot be checked; null when it passes. */
type Verdict = { problem: string } | null;
const verdicts = new Map<string, Verdict>();
const logged = new Set<string>();

const key = (store: Store, sql: string) => `${store}\u0000${sql}`;

function verdictOf(store: Store, sql: string): Verdict {
  const read = tablesOf(sql);
  if ('unreadable' in read) return { problem: `SQL it cannot read (${read.unreadable})` };
  for (const table of read.tables) {
    const of = TABLES[table];
    if (!of) return { problem: `a table it does not know, ${table}` };
    if (store !== 'crossing' && of !== store) return { problem: `the ${of} table ${table}` };
  }
  return null;
}

function check(env: Env, store: Store, whose: string, sql: string) {
  const at = key(store, sql);
  let verdict = verdicts.get(at);
  if (verdict === undefined) {
    verdict = verdictOf(store, sql);
    verdicts.set(at, verdict);
  }
  if (!verdict) return;
  const message = `The ${store} handle was given ${verdict.problem} (${whose}): ${sql.replace(/\s+/g, ' ').trim().slice(0, 80)}`;
  if (env.STORE_CHECK === 'throw') throw new Error(message);
  if (logged.has(at)) return;
  logged.add(at);
  console.error(message);
}

function handle<S extends Store>(env: Env, store: S, whose: string): Handle<S> {
  return {
    prepare(sql) {
      check(env, store, whose, sql);
      return env.DB.prepare(sql) as unknown as Statement<S>;
    },
    batch<T = unknown>(statements: Batchable<S>[]) {
      return env.DB.batch<T>(statements as unknown as D1PreparedStatement[]);
    },
  };
}

/** One person's tables. The owner is what the move to a store per person addresses; here it only names whose they are. */
export const owned = (env: Env, owner: Owner): Handle<'owned'> => handle(env, 'owned', `owner ${owner}`);
/** The tables read before the owner is known, or listed for everyone. */
export const directory = (env: Env): Handle<'directory'> => handle(env, 'directory', 'directory');
/** A statement or batch that cannot be one person's or the directory's alone. `why` names it, as `<file>.<what>`. */
export const crossing = (env: Env, why: Crossing): Handle<'crossing'> => handle(env, 'crossing', why);

// App scripts: when they run and what is kept of each run. All script SQL is here; the sandbox is src/scripts.
//
// Three ways in. `run` is the agent's `dry_run_script` and `run_script`. `tick` is the cron: it claims each due schedule by
// compare-and-set on `next_run`, then sweeps every app whose record events were left undelivered. `deliver` is the
// outbox: the events table is the queue, `scripts.cursor` the last event handed to `onRecord`, and
// `delivering_until` a lease so a kick and a tick never run one batch together.
//
// What delivery promises, and what it does not:
// - A batch is handed over once its run settles, whatever the outcome: a failed run still moves the cursor, so one
//   bad event cannot be retried into a pause. Only a delivery that died (its lease ran out) is handed over again.
// - A script with no live script.js, or over `LIMITS.record_runs_per_day`, skips everything pending: the cursor
//   moves to the present so a backlog cannot build.
// - Paused triggers leave the cursor alone. Resuming delivers what happened meanwhile.
// - A trigger whose handler the script does not export is no run at all: no row, no event, no failure.
// - A script that is held, because a host in its grants names a key the owner has not saved there or a connection
//   that has lapsed, is not run by its triggers: a due time is claimed and passes, pending changes are skipped like
//   those over the allowance, and nothing is written or counted toward the pause. Saving the key is the whole fix.
//   A paused script is left to its pause; it is asked about once resumed. A run the agent starts is never held.
// - A run the agent starts is real only for the live script.js. A draft runs only as a dry run, and sends no key unless
//   its script.js is the live one. Such runs share `LIMITS.manual_runs_per_day` per app.
// - A series is dry runs only, made by the same code as one dry run. It is never a trigger: no run of it counts toward the
//   failures that pause a script, and it keeps one `script_runs` row, the last. Its allowance is its own.
import { waitUntil } from 'cloudflare:workers';
import {
  CoreError,
  LIMITS,
  NEW_ACCOUNT,
  type Actor,
  type EventAction,
  type HeldAnswer,
  type ScriptActor,
  type ScriptEvent,
  type ScriptGrants,
  type ScriptBrief,
  type ScriptOutcome,
  type ScriptRunView,
  type ScriptState,
  type ScriptTrigger,
  type ScriptsCore,
  type Owner,
} from '../contract';
import { runtime } from '../scripts';
import { agentsOff, keptFromAgents } from './access';
import { apps, checkScriptGrants } from './apps';
import { attention } from './attention';
import { blobs } from './blobs';
import { count } from './counters';
import { cronWords, nextTime } from './cron';
import { crossing, owned, type Batchable, type Handle } from './db';
import { historyGuard, historyRefused, jsonBytes, untilMidnight } from './history';
import { newcomerGuard, newcomers } from './newcomers';
import { lockedWords } from './plan-sql';
import { plans } from './plans';
import { push } from './push';
import { appNotFound, reaches } from './reach';

const LEASE_MS = 60_000; // well past LIMITS.script_wall_ms: a live delivery never loses its lease
const DAY = 86_400_000;
const BATCH_EVENTS = 100; // events handed to one onRecord call
const BATCH_CHARS = 1_000_000; // and of their stored JSON, so one call's arguments stay small
const ROUNDS = 5; // batches one deliver call works through before leaving the rest to the next kick or tick
const SWEEP = 50; // scripts one tick takes on, of each sort
/** What a dry run's held writes are answered with, JSON the sandbox can build a reply from: one answer per write, each a status from 200 to 599 and any body. */
function checkAnswers(answers: unknown): HeldAnswer[] {
  const bad = (why: string) => new CoreError(400, 'bad_request', `answers ${why}`);
  if (!Array.isArray(answers) || answers.length > LIMITS.script_subrequests)
    throw bad(`is a list of at most ${LIMITS.script_subrequests} answers, one for each held write`);
  if (JSON.stringify(answers).length > LIMITS.egress_body_bytes) throw bad(`may hold at most ${LIMITS.egress_body_bytes} characters of JSON`);
  for (const a of answers as unknown[]) {
    const { status } = (a ?? {}) as { status?: unknown };
    if (typeof a !== 'object' || a === null || Array.isArray(a)) throw bad('holds an answer that is not an object like { status, body }');
    if (status !== undefined && !(Number.isInteger(status) && (status as number) >= 200 && (status as number) <= 599))
      throw bad('holds a status that is not a whole number from 200 to 599');
  }
  return answers as HeldAnswer[];
}

const RECORD_ACTIONS = "'record.create', 'record.update', 'record.delete', 'record.restore'";
const NO_HANDLER = 'script.js does not export a function named'; // how the sandbox reports a handler that is not there

type AppRow = {
  id: string;
  owner: string;
  slug: string;
  name: string;
  live_version: number | null;
  draft_version: number | null;
  agent_records: number;
  agents_kept_out: number | null;
};
type RunRow = {
  id: string;
  version: number;
  trigger: ScriptTrigger['type'];
  dry_run: number;
  ok: number;
  error: string | null;
  logs: string;
  usage: string;
  started: number;
  ms: number;
};
type Who = Pick<Actor, 'type' | 'id' | 'name'>;

const APP = 'SELECT id, owner, slug, name, live_version, draft_version, agent_records, agents_kept_out FROM apps';
/** The tick skips the scripts of a suspended owner. */
const UNSUSPENDED = 'app_id NOT IN (SELECT a.id FROM apps a JOIN users u ON u.id = a.owner WHERE u.suspended IS NOT NULL)';
const scriptOf = (app: AppRow): Who => ({ type: 'script', id: app.id, name: `${app.name} script` });
const runView = (r: RunRow): ScriptRunView => ({
  id: r.id,
  version: r.version,
  trigger: r.trigger,
  dry_run: !!r.dry_run,
  ok: !!r.ok,
  error: r.error,
  logs: JSON.parse(r.logs),
  usage: JSON.parse(r.usage),
  started: r.started,
  ms: r.ms,
});

/**
 * A run as `actor` is shown it. With the app's agent switch off an agent is not shown what the run met, its logs and its
 * error, which can quote the records; whether it went well, and what it did, it is.
 */
const shownTo = (actor: Actor, agentRecords: boolean, run: ScriptRunView): ScriptRunView =>
  keptFromAgents(actor, agentRecords) ? { ...run, error: null, logs: [] } : run;

// ---- the schedule ------------------------------------------------------------

/** When a schedule is next due strictly after `after`, in unix milliseconds; null without one. Throws a `RangeError` for one that cannot be read. */
export function nextDue(schedule: ScriptGrants['schedule'], after: number): number | null {
  return schedule ? nextTime(schedule.cron, schedule.tz, after) : null;
}

/** What the owner reads for a schedule, from `cronWords`; undefined without one. */
export function scheduleWords(schedule: ScriptGrants['schedule'], now = Date.now()): string | undefined {
  return schedule ? cronWords(schedule.cron, schedule.tz, now) : undefined;
}

// ---- reading -----------------------------------------------------------------

/** What the owner approved for this app's script; nothing when there is no row. Core checks a script actor against this, never against what it passes. */
export async function storedGrants(env: Env, owner: Owner, appId: string): Promise<ScriptGrants> {
  const grants = await owned(env, owner).prepare('SELECT grants FROM scripts WHERE app_id = ?').bind(appId).first<string>('grants');
  return grants ? JSON.parse(grants) : {};
}

/**
 * A script acts (writes, removes, notifies) only as a run that is in flight for its app, and never on trial grants.
 * So the run id on its events is always a run that `execute` is keeping, whatever the sandbox passed.
 */
export async function mustBeRunning(env: Env, actor: ScriptActor) {
  if (actor.trial) throw new CoreError(403, 'forbidden', 'a dry run with proposed grants changes nothing');
  const live = await owned(env, actor.owner)
    .prepare('SELECT 1 FROM runs_in_flight WHERE run_id = ? AND app_id = ? AND until > ?')
    .bind(actor.run, actor.appId, Date.now())
    .first();
  if (!live) throw new CoreError(403, 'forbidden', 'a script writes only as the run it is in');
}

/** Keep `actor.run` in flight while `fn` runs: core takes the script's writes and notifications for exactly that long. */
export async function inFlight<T>(env: Env, actor: ScriptActor, fn: () => Promise<T>): Promise<T> {
  const db = owned(env, actor.owner);
  // Past the wall-clock limit nothing is taken, even from a run whose worker died before it could clear its row.
  await db
    .prepare('INSERT INTO runs_in_flight (run_id, app_id, until) VALUES (?, ?, ?)')
    .bind(actor.run, actor.appId, Date.now() + LIMITS.script_wall_ms + 5000)
    .run();
  try {
    return await fn();
  } finally {
    await db.prepare('DELETE FROM runs_in_flight WHERE run_id = ? OR until < ?').bind(actor.run, Date.now()).run();
  }
}

/** The versions of an app that may hold its script. */
type Versions = { id: string; live_version: number | null; draft_version: number | null };

/** `AppDetail.script`: null while the app has neither a script.js (live or draft) nor grants. */
export async function scriptState(env: Env, actor: Actor, app: Versions): Promise<ScriptState | null> {
  const db = owned(env, actor.owner);
  const [row, files, runs, pause, agents] = await db.batch([
    db.prepare('SELECT grants, paused FROM scripts WHERE app_id = ?').bind(app.id),
    db.prepare("SELECT version FROM app_files WHERE app_id = ? AND path = 'script.js' AND version IN (?, ?)").bind(app.id, app.live_version, app.draft_version),
    db.prepare('SELECT * FROM script_runs WHERE app_id = ? ORDER BY started DESC, rowid DESC LIMIT ?').bind(app.id, LIMITS.last_runs),
    db.prepare("SELECT after FROM events WHERE app_id = ? AND action = 'script.pause' ORDER BY id DESC LIMIT 1").bind(app.id),
    db.prepare('SELECT agent_records FROM apps WHERE id = ? AND owner = ?').bind(app.id, actor.owner),
  ]);
  const agentRecords = (agents.results[0] as { agent_records: number } | undefined)?.agent_records === 1;
  const stored = row.results[0] as { grants: string; paused: number | null } | undefined;
  const versions = (files.results as { version: number }[]).map((f) => f.version);
  if (!stored && !versions.length) return null;
  const grants: ScriptGrants = stored ? JSON.parse(stored.grants) : {};
  const schedule_words = scheduleWords(grants.schedule);
  return {
    version: app.live_version !== null && versions.includes(app.live_version) ? app.live_version : null,
    grants,
    ...(schedule_words !== undefined && { schedule_words }),
    paused: stored?.paused ?? null,
    paused_reason: stored?.paused ? (JSON.parse((pause.results[0] as { after: string }).after) as { reason: 'owner' | 'failures' }).reason : null, // a pause and its event are written together
    last_runs: (runs.results as RunRow[]).map((r) => shownTo(actor, agentRecords, runView(r))),
  };
}

/** The app as the owner or their agent names it, by id or slug. */
async function authored(env: Env, actor: Actor, ref: string, what: string) {
  if (actor.type !== 'session' && actor.type !== 'agent') throw new CoreError(403, 'forbidden', `Only the owner or a connected agent can ${what}`);
  const app = await owned(env, actor.owner)
    .prepare(`${APP} WHERE owner = ? AND (id = ? OR slug = ?) AND deleted IS NULL`)
    .bind(actor.owner, ref, ref)
    .first<AppRow>();
  if (!app || !reaches(actor, app.id)) throw appNotFound(actor, `No app "${ref}"`);
  return app;
}

/** The app as `authored` finds it, for a run the owner or their agent starts: an agent's is refused while the agent switch is off. */
async function runnable(env: Env, actor: Actor, ref: string) {
  const app = await authored(env, actor, ref, 'run a script');
  if (keptFromAgents(actor, app.agent_records === 1)) throw agentsOff(app.agents_kept_out);
  return app;
}

/** The refusal when the agent switch was turned off while a run `actor` started went on: what it met is then not the agent's to read. */
async function turnedOff(env: Env, actor: Actor, app: AppRow) {
  if (actor.type !== 'agent') return null;
  const now = await owned(env, app.owner)
    .prepare('SELECT agent_records, agents_kept_out FROM apps WHERE id = ? AND owner = ?')
    .bind(app.id, app.owner)
    .first<Pick<AppRow, 'agent_records' | 'agents_kept_out'>>();
  return keptFromAgents(actor, now?.agent_records === 1) ? agentsOff(now?.agents_kept_out ?? null) : null;
}

async function source(env: Env, owner: Owner, appId: string, draft: boolean) {
  const entry = await apps.entry(env, owner, appId, 'script.js', draft);
  const body = entry && (await blobs.get(env, entry.blob));
  return body ? { text: await new Response(body).text(), blob: entry.blob } : null;
}

/** What the triggers run: the live version's script.js. */
async function live(env: Env, appId: string) {
  // Found by id alone, before the owner is known: the owner is read from the row.
  const app = await crossing(env, 'scripts.deliver').prepare(`${APP} WHERE id = ? AND deleted IS NULL`).bind(appId).first<AppRow>();
  const found = app && app.live_version !== null ? await source(env, app.owner, appId, false) : null;
  return found === null ? null : { app: app!, version: app!.live_version!, source: found.text };
}

// ---- one run -------------------------------------------------------------------

const event = (db: Handle<'owned'>, app: AppRow, by: Who, action: EventAction, after: unknown, runId: string | null = null) =>
  db
    .prepare('INSERT INTO events (owner, app_id, actor_type, actor_id, actor_name, action, after, run_id, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(app.owner, app.id, by.type, by.id, by.name, action, after === null ? null : JSON.stringify(after), runId, Date.now());

/** One more failure in a row. The one that reaches the limit pauses the triggers and tells the owner, once. */
async function failed(env: Env, app: AppRow, error: string | null) {
  const db = owned(env, app.owner);
  const now = Date.now();
  const by = scriptOf(app);
  // The pause and its event are one transaction: a paused script always has the event that says why.
  const [, paused] = await db.batch([
    db.prepare('UPDATE scripts SET failures = failures + 1 WHERE app_id = ?').bind(app.id),
    db.prepare('UPDATE scripts SET paused = ? WHERE app_id = ? AND paused IS NULL AND failures >= ?').bind(now, app.id, LIMITS.failures_to_pause),
    db
      .prepare('INSERT INTO events (owner, app_id, actor_type, actor_id, actor_name, action, after, created) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1')
      .bind(app.owner, app.id, by.type, by.id, by.name, 'script.pause', JSON.stringify({ reason: 'failures' }), now),
  ]);
  if (!paused.meta.changes) return;
  try {
    await push.send(env, app.owner, null, {
      title: `${app.name}'s script is paused`,
      body: `It failed ${LIMITS.failures_to_pause} times in a row. The last error: ${(error ?? 'none given').split('\n')[0]}`.slice(0, 240), // the first line: the rest is a stack
      url: `/apps/${app.slug}`,
    });
  } catch (e) {
    console.error('script pause push failed', e);
  }
}

/** One run to make: the script's text and version, the grants it runs with, and how it is started. `trial` marks grants that were proposed, `draft` a script.js the owner has not published. */
type Go = {
  version: number;
  text: string;
  grants: ScriptGrants;
  trigger: ScriptTrigger;
  dryRun: boolean;
  trial?: boolean;
  draft?: boolean;
  at?: number;
  answers?: HeldAnswer[];
};

/** Run the script once in the sandbox, and nothing else: no row, no event, no count. */
async function launch(env: Env, app: AppRow, go: Go) {
  const { version, text, grants, trigger, dryRun, trial, draft, at, answers } = go;
  const actor: ScriptActor = {
    type: 'script',
    owner: app.owner,
    id: app.id,
    name: scriptOf(app).name,
    appId: app.id,
    version,
    run: crypto.randomUUID(),
    ...(trial && { trial: grants }),
    ...(draft && { draft: true as const }),
  };
  const started = Date.now();
  const job = { actor, source: text, grants, trigger, dryRun, ...(at !== undefined && { at }), ...(answers && { answers }) };
  // A dry run never reaches core's write path, so only a real run is put in flight.
  const ran = dryRun ? await runtime.run(env, job) : await inFlight(env, actor, () => runtime.run(env, job));
  return { actor, started, ran };
}

/** The statement that keeps a run: its `script_runs` row. */
const runRow = (
  db: Handle<'owned'>,
  app: AppRow,
  version: number,
  trigger: ScriptTrigger['type'],
  dryRun: boolean,
  runId: string,
  started: number,
  outcome: ScriptOutcome,
) =>
  db
    .prepare(
      'INSERT INTO script_runs (id, app_id, owner, version, trigger, dry_run, ok, error, logs, usage, started, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(
      runId,
      app.id,
      app.owner,
      version,
      trigger,
      dryRun ? 1 : 0,
      outcome.ok ? 1 : 0,
      outcome.error,
      JSON.stringify(outcome.logs),
      JSON.stringify(outcome.usage),
      started,
      outcome.ms,
    );

/** The rows of one run, its Activity line among them, without what it logged. A new account's count (src/core/newcomers.ts) takes them before the run, so a run is always kept. */
const RUN_ROWS = 1_200;

/**
 * Runs the batch that keeps a run. What it logged counts towards the owner's history for the day, dry runs too, as does
 * its error; past that, or past what a new account may add, the run is kept without its logs.
 */
async function keep(env: Env, owner: Owner, rows: (kept: ScriptOutcome) => Batchable<'owned'>[], outcome: ScriptOutcome) {
  const db = owned(env, owner);
  const now = Date.now();
  const said = jsonBytes(JSON.stringify(outcome.logs)) + 2 * jsonBytes(outcome.error); // the error is in the run's row and in its Activity line
  await db.batch([...rows(outcome), historyGuard(env, owner, said, now), newcomerGuard(env, owner, said, now)]).catch(async (failure: unknown) => {
    if (!historyRefused(failure)) throw failure;
    await db.batch(rows({ ...outcome, error: outcome.error?.slice(0, 200) ?? null, logs: [] }));
  });
}

/** For a run no one waits for: false when a new account has used up what it may add. */
const usedUp = (error: unknown) => {
  if (error instanceof CoreError && error.code === 'rate_limited') return false;
  throw error;
};

/**
 * Run the script once and keep the run: its row, its Activity line if it wrote, notified or failed, and for a
 * trigger the count of failures in a row. Null when a trigger found no handler to call.
 */
async function execute(env: Env, app: AppRow, go: Go): Promise<(ScriptOutcome & { run_id: string }) | null> {
  const { version, trigger, dryRun } = go;
  const db = owned(env, app.owner);
  const { actor, started, ran } = await launch(env, app, go);
  const triggered = trigger.type !== 'manual';
  if (triggered && !ran.ok && ran.error?.startsWith(NO_HANDLER)) return null;

  // What a real run did is what the events table says it did: the sandbox's own count is a claim, and it counts a put
  // that only replayed an idempotency key as a write.
  const did = dryRun
    ? { changes: 0, notifications: 0 }
    : (await db
        .prepare(
          "SELECT COALESCE(SUM(action LIKE 'record.%'), 0) AS changes, COALESCE(SUM(action = 'app.notify'), 0) AS notifications FROM events WHERE run_id = ?",
        )
        .bind(actor.run)
        .first<{ changes: number; notifications: number }>())!;
  const outcome = dryRun ? ran : { ...ran, usage: { calls: ran.usage.calls, writes: did.changes, notifications: did.notifications } };
  const line = !dryRun && (did.changes > 0 || did.notifications > 0 || !outcome.ok);
  const rows = (kept: ScriptOutcome) => [
    runRow(db, app, version, trigger.type, dryRun, actor.run, started, kept),
    ...(line ? [event(db, app, actor, 'script.run', { trigger: trigger.type, ok: kept.ok, error: kept.error, ...did }, actor.run)] : []),
  ];
  await keep(env, app.owner, rows, outcome);
  if (!dryRun) count(env, 'script_run', app.owner, app.id);

  // A manual run is the agent trying something, often a draft: it neither pauses the triggers nor clears their failures.
  if (triggered && outcome.ok) await db.prepare('UPDATE scripts SET failures = 0 WHERE app_id = ? AND failures != 0').bind(app.id).run();
  if (triggered && !outcome.ok) await failed(env, app, outcome.error);
  return { ...outcome, run_id: actor.run };
}

// ---- the outbox ------------------------------------------------------------------

const today = () => new Date().toISOString().slice(0, 10);

/**
 * `n` runs of today's allowance of `counter` for the app, all in one statement, or false and nothing taken when they do not
 * fit. `n` is at most `limit`: the first insert of a day is not checked.
 */
async function spend(env: Env, owner: Owner, appId: string, counter: 'record_runs' | 'manual_runs' | 'series_runs', limit: number, n = 1) {
  await newcomers.charge(env, owner, RUN_ROWS);
  const taken = await owned(env, owner)
    .prepare(
      'INSERT INTO usage (app_id, day, counter, n) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + ?4 WHERE n + ?4 <= ?5',
    )
    .bind(appId, today(), counter, n, limit)
    .run();
  return taken.meta.changes > 0;
}

/** Hand over one batch. True when more is waiting. */
async function round(env: Env, appId: string): Promise<boolean> {
  // The apps and scripts of one id, before the owner is known: a delivery is kicked by an app's id alone.
  const db = crossing(env, 'scripts.deliver');
  const now = Date.now();
  const lease = now + LEASE_MS;
  const held = await db
    .prepare(
      `UPDATE scripts SET delivering_until = ?1 WHERE app_id = ?2 AND paused IS NULL AND (delivering_until IS NULL OR delivering_until < ?3)
       AND json_array_length(grants, '$.on_record') > 0 RETURNING grants, cursor`,
    )
    .bind(lease, appId, now)
    .first<{ grants: string; cursor: number }>();
  if (!held) return false;

  const grants = JSON.parse(held.grants) as ScriptGrants;
  // A change is only handed to a script that may read the kind, whatever on_record says.
  const kinds = (grants.on_record ?? []).filter((k) => grants.records?.[k]);
  // Never the script's own events: a script that writes what it listens to would otherwise run forever.
  const waiting = `FROM events WHERE app_id = ? AND id > ? AND actor_type != 'script' AND action IN (${RECORD_ACTIONS}) AND kind IN (${kinds.map(() => '?').join(',') || 'NULL'})`;
  const [found, top] = await db.batch([
    db
      .prepare(`SELECT id, action, record_id, kind, before, after, created ${waiting} ORDER BY id LIMIT ?`)
      .bind(appId, held.cursor, ...kinds, BATCH_EVENTS + 1),
    db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM events WHERE app_id = ?').bind(appId),
  ]);
  const rows = found.results as (Omit<ScriptEvent, 'before' | 'after'> & { before: string | null; after: string | null })[];
  const present = Math.max((top.results[0] as { id: number }).id, held.cursor);

  const batch: ScriptEvent[] = [];
  let chars = 0;
  for (const e of rows) {
    chars += (e.before?.length ?? 0) + (e.after?.length ?? 0);
    if (batch.length && (batch.length === BATCH_EVENTS || chars > BATCH_CHARS)) break;
    batch.push({ ...e, before: e.before && JSON.parse(e.before), after: e.after && JSON.parse(e.after) });
  }
  let cursor = batch.length < rows.length ? batch[batch.length - 1].id : present;
  if (batch.length) {
    const script = await live(env, appId);
    // Held is asked before the allowance is spent: a change that is not run must not use up a run of the day.
    const runs =
      script &&
      !(await attention.blocked(env, [appId])).has(appId) &&
      (await spend(env, script.app.owner, appId, 'record_runs', LIMITS.record_runs_per_day).catch(usedUp));
    if (runs)
      await execute(env, script.app, { version: script.version, text: script.source, grants, trigger: { type: 'records', events: batch }, dryRun: false });
    else cursor = present; // nothing to run it, held for a key, or today's runs or a new account's room are used up: skip what is pending
  }
  // Only the holder of this lease moves the cursor: a delivery that outlived its lease leaves it to whoever took over.
  await db.prepare('UPDATE scripts SET cursor = ?, delivering_until = NULL WHERE app_id = ? AND delivering_until = ?').bind(cursor, appId, lease).run();
  // A write that landed while the lease was held found it taken and gave up: look once more on its behalf.
  return !!(await db
    .prepare(`SELECT 1 ${waiting} LIMIT 1`)
    .bind(appId, cursor, ...kinds)
    .first());
}

// ---- the core ----------------------------------------------------------------------

/** Run `fn` over `items`, at most `LIMITS.script_concurrency` at a time. One that throws is logged and counts as null. */
async function pool<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<(R | null)[]> {
  const out: (R | null)[] = items.map(() => null);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(LIMITS.script_concurrency, items.length) }, async () => {
      while (next < items.length) {
        const at = next++;
        try {
          out[at] = await fn(items[at]);
        } catch (e) {
          console.error('script tick failed', e);
        }
      }
    }),
  );
  return out;
}

/**
 * What a dry or real run by the agent takes: the script.js, its version and the grants. The draft's script.js, or the live
 * one without a draft; the proposed grants, else the stored ones.
 */
async function aim(env: Env, actor: Actor, app: AppRow, draft: boolean, proposed?: ScriptGrants) {
  // A locked app runs nothing, whoever starts it.
  if (await plans.locked(env, app.owner, app.id)) throw new CoreError(403, 'plan', lockedWords(app.name));
  const trial = proposed === undefined ? null : await checkScriptGrants(env, actor.owner, app.id, proposed);
  const version = draft ? (app.draft_version ?? app.live_version) : app.live_version;
  const script = version === null ? null : await source(env, actor.owner, app.id, draft);
  if (script === null) {
    throw new CoreError(
      409,
      'conflict',
      draft
        ? 'This app has no script.js. Upload one with write_app_files, then run it.'
        : 'The live version of this app has no script.js. Dry-run the draft with dry_run_script, then publish it with publish_app.',
    );
  }
  // A draft whose script.js is not the live one is code the owner has not published, so it is sent no key.
  // Decided on the bytes alone, so a draft written after the app row was read is still found out.
  const unpublished = draft && script.blob !== (await apps.entry(env, actor.owner, app.id, 'script.js', false))?.blob;
  return {
    version: version!,
    text: script.text,
    grants: trial ?? (await storedGrants(env, actor.owner, app.id)),
    trial: !!trial,
    draft: unpublished,
  };
}

/** What a run keeps when its detail is dropped. */
export const brief = ({ ok, error, usage }: ScriptOutcome): ScriptBrief => ({ ok, error, usage });

export const scripts: ScriptsCore = {
  async run(env, actor, appId, input) {
    const app = await runnable(env, actor, appId);
    const { handler, events, dryRun = true, grants, at, answers } = input ?? ({} as typeof input);
    const draft = input?.draft ?? dryRun;
    if (handler !== 'scheduled' && handler !== 'onRecord') throw new CoreError(400, 'bad_request', 'handler is "scheduled" or "onRecord"');
    if (events !== undefined && (!Array.isArray(events) || events.length > BATCH_EVENTS))
      throw new CoreError(400, 'bad_request', `events is a list of at most ${BATCH_EVENTS} record events`);
    if (grants !== undefined && !dryRun)
      throw new CoreError(
        400,
        'bad_request',
        'Proposed grants are for a dry run only. A real run uses the grants the user approved: ask for them with change_script_grants, then run with run_script.',
      );
    if (at !== undefined && !dryRun) throw new CoreError(400, 'bad_request', 'A chosen time is for a dry run only. A real run happens now.');
    if (answers !== undefined && !dryRun)
      throw new CoreError(400, 'bad_request', "Answers to held writes are for a dry run only. A real run sends its writes and gets the services' own answers.");
    const held = answers === undefined ? undefined : checkAnswers(answers);
    // Approved grants act only through code the owner published: a draft is tried, never run for real.
    if (draft && !dryRun)
      throw new CoreError(
        400,
        'bad_request',
        'A real run takes only the live script.js. Dry-run the draft with dry_run_script, publish it with publish_app, then run it.',
      );
    const target = await aim(env, actor, app, draft, grants);
    // Counted before it runs, so an agent cannot spend a metered key or the owner's AI at the rate it can call.
    if (!(await spend(env, actor.owner, app.id, 'manual_runs', LIMITS.manual_runs_per_day))) {
      throw untilMidnight(`This app has used its ${LIMITS.manual_runs_per_day} runs started by hand today, dry runs included. Nothing was run.`, Date.now());
    }
    const outcome = (await execute(env, app, { ...target, trigger: { type: 'manual', handler, ...(events && { events }) }, dryRun, at, answers: held }))!;
    const off = await turnedOff(env, actor, app);
    if (off) throw off;
    return outcome;
  },

  async series(env, actor, appId, input) {
    const app = await runnable(env, actor, appId);
    const { handler, runs, draft = true, grants: proposed, at, answers } = input ?? ({} as typeof input);
    if (!Number.isInteger(runs) || runs < 1 || runs > LIMITS.series_runs)
      throw new CoreError(
        400,
        'bad_request',
        `runs is a whole number from 1 to ${LIMITS.series_runs}. For more, run again with at set to where the first series ended.`,
      );
    if (handler !== 'scheduled')
      throw new CoreError(
        400,
        'bad_request',
        'A series runs the schedule, so handler is "scheduled". To try onRecord, run it once without runs, with the events you want.',
      );
    const held = answers === undefined ? undefined : checkAnswers(answers);
    const target = await aim(env, actor, app, draft, proposed);
    const { schedule, ai } = target.grants;
    if (!schedule)
      throw new CoreError(
        400,
        'bad_request',
        'The grants have no schedule, so there are no due times to run at. Propose grants with a "schedule" ({cron, tz}) in script_grants, or ask for one with change_script_grants.',
      );
    if (ai && runs > LIMITS.series_ai_runs)
      throw new CoreError(
        400,
        'bad_request',
        `With ai in the grants a series is at most ${LIMITS.series_ai_runs} runs: each one makes real AI requests, and an app has ${LIMITS.ai_per_day} a day. Ask for ${LIMITS.series_ai_runs} or fewer, then go on from the last due time with at.`,
      );
    const began = Date.now();
    const reach = (due: number) => due - Date.now() > LIMITS.clock_days * DAY;
    let due = nextDue(schedule, at ?? began)!;
    if (reach(due))
      throw new CoreError(
        400,
        'bad_request',
        `The first due time is more than ${LIMITS.clock_days} days from now, which a dry run's clock does not reach. Give an earlier at.`,
      );
    // All of it, before the first run: a series that does not fit runs nothing.
    const db = owned(env, actor.owner);
    if (!(await spend(env, actor.owner, app.id, 'series_runs', LIMITS.series_runs_per_day, runs))) {
      const used =
        (await db.prepare('SELECT n FROM usage WHERE app_id = ? AND day = ? AND counter = ?').bind(app.id, today(), 'series_runs').first<number>('n')) ?? 0;
      throw untilMidnight(
        `This app has ${Math.max(0, LIMITS.series_runs_per_day - used)} of its ${LIMITS.series_runs_per_day} runs in series left today and this series is ${runs}. Nothing was run. Ask for fewer, or wait:`,
        Date.now(),
      );
    }

    const series: { at: number; outcome: ScriptOutcome | ScriptBrief }[] = [];
    const sizes: number[] = []; // characters of the detail each entry holds, 0 once it is cut
    let chars = 0;
    let oldest = 0; // the entries before this one are cut
    let ran = 0;
    for (;;) {
      const {
        actor: run,
        started,
        ran: outcome,
      } = await launch(env, app, { ...target, trigger: { type: 'scheduled', at: due }, dryRun: true, at: due, answers: held });
      ran++;
      if (!outcome.ok || outcome.writes.length || outcome.notifications.length || outcome.requests.length) {
        series.push({ at: due, outcome });
        sizes.push(JSON.stringify(outcome).length);
        chars += sizes[sizes.length - 1];
        // A report may be megabytes: what is over the limit is dropped now, oldest first, not at the end.
        for (; chars > LIMITS.series_chars && oldest < series.length; oldest++) {
          series[oldest].outcome = brief(series[oldest].outcome as ScriptOutcome);
          chars -= sizes[oldest];
        }
      }
      const off = await turnedOff(env, actor, app);
      const more = outcome.ok && ran < runs && !off;
      const late = more && Date.now() - began >= LIMITS.series_ms;
      const following = more && !late ? nextDue(schedule, due)! : null;
      if (following !== null && !reach(following)) {
        due = following;
        continue;
      }
      // A series keeps one row: that of the run it ended on.
      await keep(env, app.owner, (kept) => [runRow(db, app, target.version, 'manual', true, run.run, started, kept)], outcome);
      if (off) throw off;
      return { last: { ...outcome, run_id: run.run }, ran, next: late ? due : null, series };
    }
  },

  async tick(env, now) {
    // Every owner's scripts at once, and each claimed by its app id before its owner is known.
    const db = crossing(env, 'scripts.tick');
    const due = (
      await db
        .prepare(`SELECT app_id, grants, next_run FROM scripts WHERE next_run <= ? AND paused IS NULL AND ${UNSUSPENDED} ORDER BY next_run LIMIT ?`)
        .bind(now, SWEEP)
        .all<{ app_id: string; grants: string; next_run: number }>()
    ).results;
    // One question for every due script, whoever owns it: a held one is claimed below and then not run.
    const ids = due.map((r) => r.app_id);
    const held = ids.length ? await attention.blocked(env, ids) : new Set<string>();
    const ran = await pool(due, async (row) => {
      let next: number | null = null;
      try {
        next = nextDue((JSON.parse(row.grants) as ScriptGrants).schedule, now); // after now, so runs missed while the cron was away fold into this one
      } catch {} // a schedule that cannot be read stops being due
      // The claim: of two ticks that both saw this row due, one changes it and the other changes nothing. It runs with the
      // grants as they are now: the owner may have cut them back while the runs before this one took their time.
      const granted = await db
        .prepare(`UPDATE scripts SET next_run = ? WHERE app_id = ? AND next_run = ? AND paused IS NULL AND ${UNSUSPENDED} RETURNING grants`)
        .bind(next, row.app_id, row.next_run)
        .first<string>('grants');
      if (granted === null || next === null || held.has(row.app_id)) return false;
      const script = await live(env, row.app_id);
      return (
        !!script &&
        !!(await newcomers
          .charge(env, script.app.owner, RUN_ROWS)
          .then(() => true)
          .catch(usedUp)) &&
        !!(await execute(env, script.app, {
          version: script.version,
          text: script.source,
          grants: JSON.parse(granted) as ScriptGrants,
          trigger: { type: 'scheduled', at: row.next_run },
          dryRun: false,
        }))
      );
    });

    const lagging = (
      await db
        .prepare(
          `SELECT s.app_id FROM scripts s WHERE s.paused IS NULL AND ${UNSUSPENDED} AND json_array_length(s.grants, '$.on_record') > 0 AND EXISTS (
         SELECT 1 FROM events e WHERE e.app_id = s.app_id AND e.id > s.cursor AND e.actor_type != 'script' AND e.action IN (${RECORD_ACTIONS})
           AND e.kind IN (SELECT value FROM json_each(s.grants, '$.on_record'))) LIMIT ?`,
        )
        .bind(SWEEP)
        .all<{ app_id: string }>()
    ).results;
    await pool(lagging, (row) => scripts.deliver(env, row.app_id));
    return { scheduled: ran.filter(Boolean).length, delivered: lagging.length };
  },

  async deliver(env, appId) {
    try {
      for (let i = 0; i < ROUNDS && (await round(env, appId)); i++);
    } catch (e) {
      console.error('script delivery failed', e); // the lease runs out and the next tick takes over
    }
  },

  async setPaused(env, actor, appId, paused) {
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can pause or resume a script');
    const app = await authored(env, actor, appId, 'pause a script');
    const db = owned(env, app.owner);
    const grants = await db.prepare('SELECT grants FROM scripts WHERE app_id = ?').bind(app.id).first<string>('grants');
    if (grants === null) throw new CoreError(409, 'conflict', 'This app has no script to pause');
    await newcomers.charge(env, app.owner, 300, NEW_ACCOUNT.owner_bytes);
    const now = Date.now();
    // The event is written only when the state changed, in the same transaction.
    const then = (action: EventAction, after: unknown) =>
      db
        .prepare(
          'INSERT INTO events (owner, app_id, actor_type, actor_id, actor_name, action, after, created) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1',
        )
        .bind(app.owner, app.id, actor.type, actor.id, actor.name, action, after === null ? null : JSON.stringify(after), now);
    if (paused) {
      await db.batch([
        db.prepare('UPDATE scripts SET paused = ? WHERE app_id = ? AND paused IS NULL').bind(now, app.id),
        then('script.pause', { reason: 'owner' }),
      ]);
    } else {
      const next = nextDue((JSON.parse(grants) as ScriptGrants).schedule, now);
      await db.batch([
        db.prepare('UPDATE scripts SET paused = NULL, failures = 0, next_run = ? WHERE app_id = ? AND paused IS NOT NULL').bind(next, app.id),
        then('script.resume', null),
      ]);
      waitUntil(scripts.deliver(env, app.id)); // what changed while it was paused
    }
    return apps.get(env, actor, app.id);
  },

  async getRun(env, actor, appId, runId) {
    const app = await authored(env, actor, appId, 'read a script run');
    const row = await owned(env, actor.owner).prepare('SELECT * FROM script_runs WHERE id = ? AND app_id = ?').bind(runId, app.id).first<RunRow>();
    if (!row) throw new CoreError(404, 'not_found', `No run ${runId} in this app`);
    return shownTo(actor, app.agent_records === 1, runView(row));
  },
};

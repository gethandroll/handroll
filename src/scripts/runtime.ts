// The sandbox: one run of one script in a Dynamic Worker. It knows nothing of triggers, schedules, quotas or MCP
// and runs no SQL. Facts it rests on, each measured on Cloudflare in Nov 2026:
// - `get(id)` caches the code together with its env, so the id hashes everything in props and nothing per run is in them.
// - CPU, subrequest and memory limits, a hang and a failed load all reach the parent as an exception from the call.
// - Locally the limits are not enforced, and a spinning script freezes the runtime.
import { exports } from 'cloudflare:workers';
import * as Cause from 'effect/Cause';
import * as Clock from 'effect/Clock';
import * as Context from 'effect/Context';
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import {
  LIMITS,
  type EgressProps,
  type HeldAnswer,
  type HeldRequest,
  type ScriptJob,
  type ScriptOutcome,
  type ScriptRuntime,
  type ScriptTrigger,
  type ScriptWrite,
} from '../contract';
import { sha256Hex } from '../core/auth';
import { run as runEffect } from '../core/effect';
import { checkNotification } from '../core/push';
import type { CapabilityProps } from './capabilities';
import { BINDING, CLOCK, CLOCK_MODULE, MAIN_MODULE, MAX_LOG_CHARS, MAX_LOG_LINES, MAX_RESULT_CHARS, SCRIPT_MODULE, WRAPPER } from './wrapper';

const MAX_ERROR_CHARS = 4000;
const MAX_URL_CHARS = 2000;
const MAX_METHOD_CHARS = 20;
const MAX_TYPE_CHARS = 200;
// Everything the wrapper returns, as JSON. Far above an honest run (100 puts of 100 records are refused by the
// subrequest limit long before); it only bounds what a script that rewrites its own report can hand the parent.
const MAX_REPORT_CHARS = 2_000_000;

type Handler = 'scheduled' | 'onRecord';
/** What `ctx.trigger` holds. A manual run looks to the script like the trigger it stands in for. */
type SeenTrigger = Exclude<ScriptTrigger, { type: 'manual' }>;
export interface Entry {
  /** `now` and a manual trigger's `at` are on the run's clock, which is `clock` milliseconds from real time. `answers` is a dry run's, null for a real run, which holds nothing. */
  run(call: { runId: string; handler: Handler; trigger: SeenTrigger; now: number; clock: number; answers: HeldAnswer[] | null }): Promise<unknown>;
}

const NO_USAGE = { calls: 0, writes: 0, notifications: 0 };
const count = (n: unknown) => (typeof n === 'number' && n > 0 ? Math.trunc(n) : 0);
const list = (x: unknown, max: number): unknown[] => (Array.isArray(x) ? x.slice(0, max) : []);

const text = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : null);

/** One held write as the contract has it, or nothing when the report's entry is not one. */
function heldRequest(x: unknown): HeldRequest[] {
  const r = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  const method = text(r.method, MAX_METHOD_CHARS);
  const url = text(r.url, MAX_URL_CHARS);
  if (method === null || url === null) return [];
  return [{ method, url, content_type: text(r.content_type, MAX_TYPE_CHARS), body: text(r.body, LIMITS.held_body_chars) ?? '' }];
}

/**
 * The wrapper runs beside the script, so its report is untrusted: keep the contract's shape and bounds whatever came back.
 * A real run holds nothing, whatever the report says.
 */
function clean(raw: unknown, dryRun: boolean): Omit<ScriptOutcome, 'ms'> {
  const json = JSON.stringify(raw); // throws on a cycle or a BigInt: the caller reports it
  if (json === undefined || json.length > MAX_REPORT_CHARS) throw new Error('the run reported more than the platform accepts');
  const r = (JSON.parse(json) ?? {}) as Record<string, unknown>;
  const ok = r.ok === true;
  const usage = (r.usage ?? {}) as Record<string, unknown>;
  return {
    ok,
    result: ok && JSON.stringify(r.result ?? null).length <= MAX_RESULT_CHARS ? (r.result ?? null) : null,
    error: ok ? null : typeof r.error === 'string' && r.error ? r.error.slice(0, MAX_ERROR_CHARS) : 'the script failed without a message',
    logs: list(r.logs, MAX_LOG_LINES).map((l) => String(l).slice(0, MAX_LOG_CHARS)),
    writes: list(r.writes, LIMITS.script_subrequests) as ScriptWrite[],
    // Each one checked again here, as a real run would check it: what the script rewrote into something unsendable is left out.
    notifications: list(r.notifications, LIMITS.script_subrequests).flatMap((n) => {
      try {
        return [checkNotification(n)];
      } catch {
        return [];
      }
    }),
    requests: dryRun ? list(r.requests, LIMITS.script_subrequests).flatMap(heldRequest) : [],
    usage: { calls: count(usage.calls), writes: count(usage.writes), notifications: count(usage.notifications) },
  };
}

const message = (e: unknown) => {
  const { name, message } = e instanceof Error ? e : { name: '', message: String(e) };
  return (name && name !== 'Error' ? `${name}: ${message}` : message).slice(0, MAX_ERROR_CHARS);
};

/** Loads a job's script in its Dynamic Worker and hands back the entry to call. A service, so a test can give `run` an entry of its own. */
export class Sandbox extends Context.Service<Sandbox, { load(job: ScriptJob): Promise<Entry> }>()('handroll/scripts/Sandbox') {}

/** The script could not be loaded or called, or reported what `clean` refuses; `cause` is what was thrown. */
class RunFailed extends Data.TaggedError('RunFailed')<{ cause: unknown }> {}
class WallReached extends Data.TaggedError('WallReached') {}

const failed = (error: string, ms: number): ScriptOutcome => ({
  ok: false,
  result: null,
  error,
  logs: [],
  writes: [],
  notifications: [],
  requests: [],
  usage: { ...NO_USAGE },
  ms,
});

/**
 * One run, as an Effect that never fails: every failure is an outcome with `ok: false`. The call is given up after
 * `LIMITS.script_wall_ms` ("timed out after 25 s"). An RPC call into the sandbox takes no signal, so a run given up
 * on is abandoned, not stopped; the sandbox's own CPU limit and the request's end stop it.
 */
export const run = (job: ScriptJob): Effect.Effect<ScriptOutcome, never, Sandbox> =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis;
    // A real run has no clock, whatever the job says: only a dry run's writes land where a time can be chosen.
    const clock = job.dryRun && job.at !== undefined ? job.at - started : 0;
    const sandbox = yield* Sandbox;
    const t = job.trigger;
    const handler: Handler = t.type === 'manual' ? t.handler : t.type === 'scheduled' ? 'scheduled' : 'onRecord';
    const trigger: SeenTrigger =
      handler === 'scheduled'
        ? { type: 'scheduled', at: t.type === 'scheduled' ? t.at : started + clock }
        : { type: 'records', events: (t.type !== 'scheduled' && t.events) || [] };

    const reported = yield* Effect.gen(function* () {
      const entry = yield* Effect.tryPromise({ try: () => sandbox.load(job), catch: (cause) => new RunFailed({ cause }) });
      const raw = yield* Effect.tryPromise({
        try: () => entry.run({ runId: job.actor.run, handler, trigger, now: started + clock, clock, answers: job.dryRun ? (job.answers ?? []) : null }),
        catch: (cause) => new RunFailed({ cause }),
      }).pipe(Effect.timeoutOrElse({ duration: LIMITS.script_wall_ms, orElse: () => Effect.fail(new WallReached()) }));
      return yield* Effect.try({ try: () => clean(raw, job.dryRun), catch: (cause) => new RunFailed({ cause }) });
    }).pipe(Effect.exit);
    const ms = (yield* Clock.currentTimeMillis) - started;
    if (reported._tag === 'Success') return { ...reported.value, ms };
    const why = Cause.squash(reported.cause);
    return failed(why instanceof WallReached ? `timed out after ${LIMITS.script_wall_ms / 1000} s` : message(why instanceof RunFailed ? why.cause : why), ms);
  });

/** The Dynamic Worker for a job: its id hashes everything in props, so `get(id)` never hands back a worker loaded for other grants. */
async function load(env: Env, job: ScriptJob): Promise<Entry> {
  const { run: _, ...actor } = job.actor;
  const props: CapabilityProps = { actor, grants: job.grants, dryRun: job.dryRun };
  // Outbound requests go to `Egress` when the grants name hosts, and nowhere otherwise. Its props repeat what `props` holds, so the id covers them.
  const hosts = job.grants.hosts ?? [];
  const egress: EgressProps = {
    appId: actor.appId,
    owner: actor.owner,
    hosts,
    dryRun: job.dryRun,
    trial: actor.trial !== undefined,
    draft: actor.draft === true,
  };
  const worker = env.LOADER.get(`${actor.appId}:${actor.version}:${await sha256Hex(JSON.stringify([job.source, props]))}`, () => ({
    compatibilityDate: '2026-11-01',
    compatibilityFlags: ['nodejs_als'], // the wrapper's AsyncLocalStorage, nothing else of Node
    mainModule: MAIN_MODULE,
    modules: { [MAIN_MODULE]: WRAPPER, [CLOCK_MODULE]: CLOCK, [SCRIPT_MODULE]: job.source },
    env: { [BINDING]: exports.Capabilities({ props }) },
    globalOutbound: hosts.length ? exports.Egress({ props: egress }) : null,
  }));
  return worker.getEntrypoint(undefined, { limits: { cpuMs: LIMITS.script_cpu_ms, subRequests: LIMITS.script_subrequests } }) as unknown as Entry;
}

export const runtime: ScriptRuntime = {
  run: (env, job) => runEffect(run(job).pipe(Effect.provideService(Sandbox, { load: (j) => load(env, j) }))),
};

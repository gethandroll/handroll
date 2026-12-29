// The one binding a script gets. Each method checks the grants fixed in props, then calls core as the script.
// Core is the authority on scope; the checks here are the sandbox's own, so a refusal costs no query.
//
// Every public method of this class is callable by the script, so helpers live outside it. Nothing here throws
// across RPC: a throw would be logged by the runtime as an uncaught exception in the parent even when the script
// catches it. A refusal or a CoreError goes back as `{ error }`, in the shape of `CoreError.toJSON()`.
import { WorkerEntrypoint } from 'cloudflare:workers';
import { z } from 'zod';
import { CoreError, LIMITS, kindsGranted, type NotificationInput, type PushResult, type ScriptActor, type ScriptGrants, type ScriptWrite } from '../contract';
import { checkNotification, push } from '../core/push';
import { records, scratchRecords } from '../core/records';
import { askAi } from './ai';
import { asCoreError } from '../core/errors';

/**
 * Fixed by the parent when it loads a script; the script never sees or changes them. Nothing per run goes here:
 * `get(id)` caches them with the code. The actor carries `trial` for a dry run with proposed grants, so such a
 * worker has an id of its own and is never the one a real run gets.
 */
export type CapabilityProps = { actor: Omit<ScriptActor, 'run'>; grants: ScriptGrants; dryRun: boolean };

/** What a call did, for the wrapper's `usage`, and in a dry run what it would have done. */
type Done<T> = { value: T; wrote?: number; notified?: number; write?: ScriptWrite; notification?: { title: string; body: string } };
export type Reply<T> = Done<T> | { error: { code: string; message: string; [detail: string]: unknown } };

// The shapes of the MCP record tools, without `app`.
const kind = z.string().optional();
const limit = z.number().int().min(1).max(200).optional();
// Any other unknown argument is dropped. These would then answer a script that asked for some records with all of them.
const noQuestion = z
  .never('ctx.records.list takes no where, sort or total: page through the kind with cursor, and filter, sort or add up in the script')
  .optional();
const Input = {
  list: z.object({ kind, cursor: z.string().optional(), limit, where: noQuestion, sort: noQuestion, total: noQuestion }),
  search: z.object({ query: z.string(), kind, cursor: z.string().optional(), limit }),
  get: z.object({ id: z.string() }),
  put: z.object({
    records: z
      .array(z.object({ kind: z.string(), data: z.record(z.string(), z.unknown()), id: z.string().optional(), version: z.number().int().optional() }))
      .min(1)
      .max(100),
    idempotency_key: z.string().optional(),
  }),
  remove: z.object({ id: z.string(), version: z.number().int(), idempotency_key: z.string().optional() }),
  notify: z.looseObject({ title: z.string(), body: z.string() }), // url, ttl and urgency are checked by push.notify
};

const refuse = (what: string) => new CoreError(403, 'forbidden', `this script may not ${what}`);
const readable = (grants: ScriptGrants) => new Set(Object.keys(grants.records ?? {}));
const writable = (grants: ScriptGrants) => new Set(kindsGranted(grants.records, 'write'));

/**
 * What the script claims for its clock. It counts only in a dry run, whose writes land in a scratch, and only as a whole
 * number of milliseconds within `LIMITS.clock_days`: the most it can change is a time in a scratch. A run begins some
 * milliseconds after its time was checked against the limit, and the clock it reads grows by the length of the run, so
 * one run's length (`LIMITS.script_wall_ms`) more is allowed: a time at the limit keeps its stamps.
 */
const clockOf = (props: CapabilityProps, claim: unknown) =>
  props.dryRun && typeof claim === 'number' && Number.isInteger(claim) && Math.abs(claim) <= LIMITS.clock_days * 86_400_000 + LIMITS.script_wall_ms
    ? { clock: claim }
    : {};

/** Parse the input, run `fn` as the script, and turn every failure into a value. */
async function reply<S extends z.ZodType, T>(
  props: CapabilityProps,
  run: unknown,
  schema: S,
  input: unknown,
  clock: unknown,
  fn: (actor: ScriptActor, input: z.output<S>, props: CapabilityProps) => Promise<Done<T>>,
): Promise<Reply<T>> {
  try {
    // The sandbox passes the run id, so it is only a claim: core takes a write or a notification under it only
    // while that run is in flight for this app (`mustBeRunning`).
    if (typeof run !== 'string' || !run || run.length > 100) throw new CoreError(400, 'bad_request', 'the run id is missing');
    const parsed = schema.safeParse(input);
    if (!parsed.success) throw new CoreError(400, 'bad_request', z.prettifyError(parsed.error));
    return await fn({ ...props.actor, run, ...clockOf(props, clock) }, parsed.data, props);
  } catch (e) {
    const known = asCoreError(e);
    if (known) return known.toJSON();
    console.error('script capability failed', e);
    return { error: { code: 'internal', message: 'Something went wrong on our side. Try again.' } };
  }
}

/** A dry run reads and writes the app's scratch, the records its preview uses; a real run reads and writes the app's own. */
const storeOf = (dryRun: boolean) => (dryRun ? scratchRecords : records);

export class Capabilities extends WorkerEntrypoint<Env, CapabilityProps> {
  list(run: unknown, input: unknown, clock?: unknown) {
    return reply(this.ctx.props, run, Input.list, input, clock, async (actor, q, { grants, dryRun }) => {
      const can = readable(grants);
      if (q.kind !== undefined && !can.has(q.kind)) throw refuse(`read ${q.kind}`);
      const page = await storeOf(dryRun).list(this.env, actor, actor.appId, q);
      // Without a kind, core answers for every kind the actor may read; the filter is a no-op once core knows the script actor.
      return { value: { records: page.records.filter((r) => can.has(r.kind)), cursor: page.cursor } };
    });
  }

  search(run: unknown, input: unknown, clock?: unknown) {
    return reply(this.ctx.props, run, Input.search, input, clock, async (actor, q, { grants, dryRun }) => {
      const can = readable(grants);
      if (q.kind !== undefined && !can.has(q.kind)) throw refuse(`read ${q.kind}`);
      const found = await storeOf(dryRun).search(this.env, actor, actor.appId, q);
      return { value: { records: found.records.filter((r) => can.has(r.kind)), cursor: found.cursor } };
    });
  }

  get(run: unknown, input: unknown, clock?: unknown) {
    return reply(this.ctx.props, run, Input.get, input, clock, async (actor, q, { grants, dryRun }) => {
      const record = await storeOf(dryRun).get(this.env, actor, actor.appId, q.id);
      if (!readable(grants).has(record.kind)) throw refuse(`read ${record.kind}`);
      return { value: record };
    });
  }

  put(run: unknown, input: unknown, clock?: unknown) {
    return reply(this.ctx.props, run, Input.put, input, clock, async (actor, q, { grants, dryRun }) => {
      const can = writable(grants);
      for (const r of q.records) if (!can.has(r.kind)) throw refuse(`write ${r.kind}`);
      const value = await storeOf(dryRun).put(this.env, actor, actor.appId, q.records, q.idempotency_key);
      return { value, wrote: value.records.length, ...(dryRun && { write: { op: 'put', records: q.records } as const }) };
    });
  }

  remove(run: unknown, input: unknown, clock?: unknown) {
    return reply(this.ctx.props, run, Input.remove, input, clock, async (actor, q, { grants, dryRun }) => {
      const store = storeOf(dryRun);
      // The grant is by kind, and only the record says which kind it is.
      const cur = await store.get(this.env, actor, actor.appId, q.id);
      if (!writable(grants).has(cur.kind)) throw refuse(`write ${cur.kind}`);
      const value = await store.remove(this.env, actor, actor.appId, q.id, q.version, q.idempotency_key);
      return { value, wrote: 1, ...(dryRun && { write: { op: 'remove', id: q.id, version: q.version } as const }) };
    });
  }

  notify(run: unknown, input: unknown, clock?: unknown) {
    return reply(this.ctx.props, run, Input.notify, input, clock, async (actor, q, { grants, dryRun }) => {
      if (!grants.notify) throw refuse('send notifications');
      if (dryRun) return { value: { devices: 0, sent: 0, failed: 0, removed: 0 } satisfies PushResult, notified: 1, notification: checkNotification(q) };
      const value = await push.notify(this.env, actor, actor.appId, q as NotificationInput);
      // No devices subscribed: nothing was sent and nothing counts.
      return { value, notified: value.devices ? 1 : 0 };
    });
  }

  /** `ctx.ai.decide`. Everything about it, the grant included, is `askAi`'s (./ai.ts). */
  ai(run: unknown, input: unknown, clock?: unknown) {
    return reply(this.ctx.props, run, z.unknown(), input, clock, async (actor, request, { grants }) => ({
      value: await askAi(this.env, actor, grants, request),
    }));
  }
}

import { z } from 'zod';
import { LIMITS, type HeldAnswer, type ScriptBrief, type ScriptEvent, type ScriptGrants, type ScriptOutcome } from '../../contract';
import { apps } from '../../core/apps';
import { scratch, scratchAge } from '../../core/scratch';
import { brief, scripts } from '../../core/scripts';
import { clockAt } from '../../preview-run';
import { gated } from '../gated';
import { gated as gatedOutput, reason, scriptGrants, slug } from '../schemas';
import { ADDS, CHANGES, appOf, ok, tool, type Call } from '../tool';
import { visiting } from './records';

// An app's server-side script: what it may do (grants, gated), and running it by hand, dry or for real.

tool({
  name: 'change_script_grants',
  title: 'Change what a script may do',
  description:
    'Set what an app\'s script.js may do: its schedule, the kinds it reads and writes (records) and listens to, notifications, AI, and the outside hosts its fetch may reach. The set is whole: what you leave out is removed, and {} removes every grant. Adding anything (access to a kind, notify, ai, a new or different schedule, a host, a method or a key on a host, a token_path set or changed) waits for the user\'s approval, shown to them in plain words, unless they switched that off: until they approve, the result is "pending" and nothing has changed. A change that only removes applies at once. Kinds must already exist. Try a set first with dry_run_script.',
  input: z.strictObject({ app: slug, script_grants: scriptGrants.describe('Everything the script may do, as the full set.'), reason }),
  output: gatedOutput,
  annotations: CHANGES,
  run: async ({ app, script_grants, reason }, call) =>
    gated(call, async () => apps.changeScriptGrants(call.env, call.actor, (await appOf(call.env, call.actor, app)).id, script_grants as ScriptGrants, reason)),
});

const data = z.record(z.string(), z.unknown());
const scriptEvent = z.strictObject({
  action: z.enum(['record.create', 'record.update', 'record.delete', 'record.restore']).describe('What happened to the record.'),
  kind: z.string().describe("The record's kind."),
  after: data.describe(
    'The record after the change, whole: {id, kind, data, version, created, updated, deleted}, as list_app_records returns it. After a delete, "deleted" is a time, not null.',
  ),
  before: data.nullable().optional().describe('The record before the change, in the same shape; null for a create. Default null.'),
  record_id: z.string().optional().describe("The record's id. Default: after.id."),
  id: z.number().int().optional().describe("The event's id. Default: its place in this list, from 1."),
  created: z.number().optional().describe('When it happened, in unix milliseconds. Default: now.'),
});

const run = {
  app: slug,
  handler: z
    .enum(['scheduled', 'onRecord'])
    .describe('Which exported function to call: "scheduled" as scheduled(ctx), or "onRecord" as onRecord(events, ctx).'),
  events: z
    .array(scriptEvent)
    .max(100)
    .optional()
    .describe(
      'For "onRecord": the record events to hand it, as if those changes had just happened. Nothing is changed by listing them. Default: an empty list. The simplest realistic event is {"action": "record.create", "kind": "<kind>", "after": <a record copied from list_app_records>}.',
    ),
};

const outcome = z.looseObject({
  ok: z.boolean().describe('false: the script failed. That is this result, not a tool error: see "error" and "logs".'),
  result: z.unknown().describe('What the handler returned.'),
  error: z.string().nullable(),
  logs: z.array(z.string()).describe('Console output and ctx.log, in full.'),
  writes: z.array(z.unknown()).describe('After a dry run: the writes a real run would have made. Empty after a real run, whose changes are in the records.'),
  notifications: z.array(z.looseObject({ title: z.string(), body: z.string() })).describe('After a dry run: the notifications a real run would have sent.'),
  requests: z
    .array(z.object({ method: z.string(), url: z.string(), content_type: z.string().nullable(), body: z.string() }))
    .describe(
      `After a dry run: the outside writes it held, not sent, in order, each body cut at ${LIMITS.held_body_chars} characters. Empty after a real run, which sends them.`,
    ),
  usage: z
    .looseObject({ calls: z.number().int(), writes: z.number().int(), notifications: z.number().int() })
    .describe(`Capability calls (at most ${LIMITS.script_subrequests} a run), records written and notifications sent.`),
  ms: z.number().describe(`Wall time. A run is cut off after about ${LIMITS.script_wall_ms / 1000} seconds.`),
  run_id: z.string().describe("What undo takes to reverse a real run's writes."),
  message: z.string().describe('What happened and what to do next.'),
});

type RunArgs = { app: string; handler: 'scheduled' | 'onRecord'; events?: z.infer<typeof scriptEvent>[]; draft?: boolean; answers?: HeldAnswer[] };

/** Runs the handler once and says in a sentence what came of it. `age` is a dry run's scratch's, and `at` the time the script has, when it was given one. */
async function runOnce({ env, actor }: Call, { app, handler, events, draft, answers }: RunArgs, dryRun: boolean, age = '', trial?: ScriptGrants, at?: number) {
  const now = Date.now();
  const { id } = await appOf(env, actor, app);
  const filled = events?.map((e, i): ScriptEvent => ({
    id: e.id ?? i + 1,
    action: e.action,
    record_id: e.record_id ?? String(e.after.id ?? ''),
    kind: e.kind,
    before: e.before ?? null,
    after: e.after,
    created: e.created ?? now,
  }));
  // A real run is the agent working for the app, as get_app is, unless the app's agent switch refuses it. A dry run is building.
  const go = () =>
    scripts.run(env, actor, id, {
      handler,
      events: filled,
      draft,
      dryRun,
      ...(trial && { grants: trial }),
      ...(at !== undefined && { at }),
      ...(answers && { answers }),
    });
  const { ok: passed, result, error, logs, writes, notifications, requests, usage, ms, run_id } = await (dryRun ? go() : visiting(env, actor, id, go));
  const outside = /forbidden|may not/.test(error ?? '')
    ? trial
      ? ' A "may not" error means the call is outside the script_grants you passed.'
      : ' A "may not" error means the call is outside the script\'s approved grants: get_app shows them, change_script_grants asks for more, and dry_run_script with script_grants tries a set before you ask.'
    : '';
  const message = !passed
    ? `The script failed: see "error" and "logs". ${dryRun ? "No write or notification was sent, and the app's records are unchanged (a dry run)." : 'Writes it made before failing stay; undo with this run_id reverses them.'}${outside}`
    : trial
      ? 'Dry run with the grants you proposed: it read the scratch and wrote only to it, the app\'s records are unchanged, no notification was sent and the grants were not stored. "writes" and "notifications" are what a real run would do. For a real run the user must approve this set: send it with change_script_grants.'
      : dryRun
        ? 'Dry run: it read the scratch and wrote only to it, the app\'s records are unchanged, and no notification was sent. "writes" and "notifications" are what a real run would do. run_script applies it once the script.js is live: publish a draft first.'
        : `Done for real: ${usage.writes} ${usage.writes === 1 ? 'record' : 'records'} written, ${usage.notifications} ${usage.notifications === 1 ? 'notification' : 'notifications'} sent. undo with run_id "${run_id}" reverses the record writes.`;
  const had = at === undefined ? '' : ` The script had the time ${new Date(at).toISOString()} when it started, and its clock moved on from there.`;
  const held = requests.length
    ? ` ${requests.length} outside ${requests.length === 1 ? 'write was' : 'writes were'} held and not sent: "requests" shows ${requests.length === 1 ? 'it' : 'them'}. The script went on with the answers you gave, else 200 and {}.`
    : '';
  return ok({ ok: passed, result, error, logs, writes, notifications, requests, usage, ms, run_id, message: `${message}${held}${had} ${age}`.trimEnd() });
}

const ANSWER_CHARS = 150_000; // a tool's whole result on the wire, which holds its answer twice: as text and as structured content
const OUTCOME_DETAIL = ['result', 'logs', 'requests', 'writes', 'notifications'] as const;
type SeriesEntry = { at: string; outcome: ScriptOutcome | ScriptBrief };

/**
 * A series' answer cut to fit `ANSWER_CHARS`, with room left for the sentence that says what was cut. The oldest runs in
 * `series` give up their detail first, as `scripts.series` has already done for some; only if that is not enough does the
 * last run lose its own detail, one field at a time.
 */
function fitted(answer: Record<string, unknown> & { series: SeriesEntry[] }) {
  const room = ANSWER_CHARS - 1_300;
  const wire = (a: object) => JSON.stringify(ok(a)).length;
  const without = (k: number) => ({
    ...answer,
    series: answer.series.map((e, i) => (i < k && 'logs' in e.outcome ? { at: e.at, outcome: brief(e.outcome) } : e)),
  });
  // The least number of oldest runs whose detail goes: a cut never makes an answer longer, so this is a search.
  let [few, many] = [0, answer.series.length];
  while (few < many) {
    const mid = (few + many) >> 1;
    if (wire(without(mid)) <= room) many = mid;
    else few = mid + 1;
  }
  let shown: Record<string, unknown> = without(few);
  const dropped: string[] = [];
  for (const field of OUTCOME_DETAIL) {
    if (wire(shown) <= room) break;
    shown = { ...shown, [field]: field === 'result' ? null : [] };
    dropped.push(field);
  }
  return { shown, cut: (shown.series as SeriesEntry[]).filter((e) => !('logs' in e.outcome)).length, dropped };
}

/** `runs` runs of the schedule, as `scripts.series` makes them, and in a sentence what came of them. */
async function runSeries({ env, actor }: Call, { app, handler, draft, answers }: RunArgs, runs: number, age: string, trial?: ScriptGrants, at?: number) {
  const done = await scripts.series(env, actor, (await appOf(env, actor, app)).id, {
    handler,
    runs,
    draft,
    ...(trial && { grants: trial }),
    ...(at !== undefined && { at }),
    ...(answers && { answers }),
  });
  const { last, ran, next, series } = done;
  const when = (ms: number) => new Date(ms).toISOString();
  const stop = !last.ok
    ? `Run ${ran} failed, due ${when(series[series.length - 1]!.at)}: see "error" and "logs". It stopped there.`
    : next !== null
      ? `It ran out of time (${LIMITS.series_ms / 1000} s) after ${ran} of ${runs} runs. Go on with at: "${when(next)}".`
      : ran < runs
        ? `It stopped after ${ran} of ${runs} runs: the next due time is more than ${LIMITS.clock_days} days from now, which a dry run's clock does not reach.`
        : `All ${ran} ran.`;
  const { run_id, ...outcome } = last;
  const { shown, cut, dropped } = fitted({
    ...outcome,
    run_id,
    ran,
    next: next === null ? null : when(next),
    series: series.map((e) => ({ at: when(e.at), outcome: e.outcome })),
  });
  const left = [
    cut ? ` To fit, the ${cut} oldest ${cut === 1 ? 'run' : 'runs'} in "series" keep only ok, error and usage.` : '',
    dropped.length ? ` The last run's ${dropped.join(', ')} ${dropped.length === 1 ? 'was' : 'were'} left out too.` : '',
  ].join('');
  const message =
    `Dry run of the schedule at its next ${ran} due ${ran === 1 ? 'time' : 'times'}, each under its own clock, on one scratch: the app's records are unchanged, no notification or outside write was sent (GET requests and AI are real)${trial ? ', and the grants you proposed were not stored' : ''}. ` +
    `The top level is the last run; "series" lists the ${series.length} that wrote, notified, held a request or failed, each with its due time "at". ${stop}${left} ${age}`;
  return ok({ ...shown, message });
}

tool({
  name: 'dry_run_script',
  title: 'Dry-run a script',
  description: `Dry-run a handler of script.js on the preview's scratch: the app's records are not changed, no notification is sent, "writes" and "notifications" list what a real run would do. "script_grants" tries a proposed set before approval, stored and asked of no one; reads follow it, and only approved hosts and, with "ai", AI are reached. Else the approved grants apply, and a call outside throws in the script. Only GET goes out, plus Handroll's POST trading a key for a token at a host's token_path (approved grants, never an unpublished draft). A POST, PUT, PATCH or DELETE the grants allow is held, not sent: "requests" lists it, and the script goes on with the next of "answers". "runs" makes a series on one scratch, stopping at the first failure or after ${LIMITS.series_ms / 1000} s, with ${LIMITS.series_runs_per_day} runs a day of its own. Shows in get_app's last runs; AI counts toward the daily limit; dry and real runs share ${LIMITS.manual_runs_per_day} a day per app.`,
  input: z.strictObject({
    ...run,
    draft: z
      .boolean()
      .optional()
      .describe(
        "true (the default): the draft's script.js, or the live one without a draft. A draft that differs from the live script.js is sent no connector key. false: the live script.js.",
      ),
    script_grants: scriptGrants
      .optional()
      .describe(
        'A proposed grant set to run with in place of the approved one, in the shape change_script_grants takes (the full set; kinds must exist). A proposed set reaches AI only if the user has approved it and, for a GET, no host they have not approved or one that needs a connector key; it trades no key for a token. Such a request is refused inside the script. A write the set allows is held. Ask for the grants with change_script_grants, and test the real request in a dry run once the user has approved them and the script.js is published.',
      ),
    answers: z
      .array(
        z.strictObject({
          status: z.number().int().min(200).max(599).optional().describe('Default 200.'),
          body: z.unknown().optional().describe('Any JSON. Default {}.'),
        }),
      )
      .max(LIMITS.script_subrequests)
      .optional()
      .describe('What the services answer to the held writes, in order.'),
    records: z
      .enum(['copy', 'empty'])
      .optional()
      .describe("Start the preview's records again before the run: from a copy of the app's records, or with none. Leave it out to keep them as they are."),
    at: z
      .string()
      .optional()
      .describe(
        `The time the script has, as a date and time with an offset or Z, like 2026-12-25T07:00:00+01:00, within ${LIMITS.clock_days} days of now. ctx.now, Date and the scratch's times follow it. Default: now.`,
      ),
    runs: z
      .number()
      .int()
      .min(1)
      .max(LIMITS.series_runs)
      .optional()
      .describe(
        `Run "scheduled" this many times, at the schedule's next due times after "at", each on its own clock. At most ${LIMITS.series_ai_runs} with ai.`,
      ),
  }),
  output: outcome,
  // Nothing of the user's is changed; the script may still read from the services it is granted.
  annotations: { ...ADDS, openWorldHint: true },
  run: async ({ script_grants, records, at, runs, ...args }, call) => {
    // Before anything starts or is counted: a time that cannot be used is refused whole.
    const time = at === undefined ? undefined : clockAt(at, Date.now());
    const { id } = await appOf(call.env, call.actor, args.app);
    // A first copy is made here, for the agent, and not by the script, so that it counts as read (src/core/scratch.ts).
    const age = scratchAge(await (records ? scratch.start(call.env, call.actor, id, records) : scratch.state(call.env, call.actor, id)));
    const proposed = script_grants as ScriptGrants | undefined;
    return runs === undefined ? runOnce(call, args, true, age, proposed, time) : runSeries(call, args, runs, age, proposed, time);
  },
});

tool({
  name: 'run_script',
  title: 'Run a script',
  description: `Run one handler of the live script.js once, for real: its writes and notifications happen, within what the user has approved. A draft runs only in dry_run_script: publish it first. The writes are attributed to the script, show in the user's Activity, and undo with the returned run_id reverses them; a notification it sends cannot be taken back, and counts toward the app's ${LIMITS.notifications_per_day} in 24 hours.`,
  input: z.strictObject(run),
  output: outcome,
  annotations: { ...CHANGES, openWorldHint: true },
  run: async (args, call) => runOnce(call, args, false),
});

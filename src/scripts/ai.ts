// `ctx.ai.run(model, input)`: one Workers AI request for a script, through the AI Gateway named in `env.AI_GATEWAY`.
// SQL outside src/core is allowed here for the `ai` counters in `usage` alone: the app's and its owner's.
import * as Clock from 'effect/Clock';
import * as Context from 'effect/Context';
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import { z } from 'zod';
import { count } from '../core/counters';
import { owned, type Handle } from '../core/db';
import { runPromise } from '../core/effect';
import { storedGrants } from '../core/scripts';
import { AI_MODELS, CoreError, LIMITS, type AiAnswer, type AiInput, type AiModel, type ScriptActor, type ScriptGrants } from '../contract';

/**
 * The one place that touches `env.AI`. Workers AI has no local simulator, so tests replace this method
 * (`vi.spyOn(model, 'run')`): the Worker under test and the test share one module graph, so `askAi` sees the fake.
 * Resolves to what Workers AI returned, `{ response, ... }`, and rejects with its error. `signal` gives the request up.
 */
export const model = {
  run: (env: Env, name: AiModel, input: AiInput, signal?: AbortSignal): Promise<unknown> =>
    env.AI.run(name, input as never, { gateway: { id: env.AI_GATEWAY }, signal }),
};

const DAY = 86_400_000;
const MESSAGE_CHARS = 300;

// Strict everywhere: a field the contract does not name (tools, stream, raw, lora) is refused, not dropped.
const Request = z.strictObject({
  model: z.enum(AI_MODELS),
  input: z
    .strictObject({
      messages: z
        .array(z.strictObject({ role: z.enum(['system', 'user', 'assistant']), content: z.string() }))
        .min(1)
        .optional(),
      prompt: z.string().optional(),
      response_format: z.strictObject({ type: z.literal('json_schema'), json_schema: z.record(z.string(), z.unknown()) }).optional(),
      max_tokens: z.number().int().min(1).max(LIMITS.ai_max_tokens).optional(),
      temperature: z.number().min(0).max(5).optional(),
    })
    .refine((i) => (i.messages === undefined) !== (i.prompt === undefined), 'give exactly one of messages and prompt'),
});

const COUNT = "INSERT INTO usage (app_id, day, counter, n) VALUES (?, ?, 'ai', 1) ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + 1 WHERE n < ?";
/** Fails its batch, naming whose cap it was, unless the count just before it took a place. */
const took = (db: Handle<'owned'>, whose: 'app' | 'owner') => db.prepare(`SELECT CASE changes() WHEN 1 THEN 1 ELSE json_extract('{}', 'spent:${whose}') END`);

/**
 * One of the day's requests for the app and one of its owner's, taken in one batch, so requests arriving together
 * cannot pass either cap and a request one cap refuses takes nothing from the other. The owner's count is the `usage`
 * row keyed `owner:<owner id>`. True when both were taken; false at the app's cap; 'owner' at the owner's.
 */
async function spend(env: Env, appId: string, day: string, owner: string): Promise<boolean | 'owner'> {
  try {
    const db = owned(env, owner);
    await db.batch([
      db.prepare(COUNT).bind(appId, day, LIMITS.ai_per_day),
      took(db, 'app'),
      db.prepare(COUNT).bind(`owner:${owner}`, day, LIMITS.user_ai_per_day),
      took(db, 'owner'),
    ]);
    count(env, 'ai_call', owner, appId);
    return true;
  } catch (error) {
    const whose = /spent:(app|owner)/.exec(String(error))?.[1];
    if (!whose) throw error;
    return whose === 'owner' ? 'owner' : false;
  }
}

/** Workers AI for `ask`. The live one is `model.run`, so a test that replaces that method still reaches every request. */
export class AiRunner extends Context.Service<AiRunner, { run(name: AiModel, input: AiInput, signal: AbortSignal): Promise<unknown> }>()(
  'handroll/scripts/AiRunner',
) {}
/**
 * The `ai` counters in `usage`. `spend` takes one of the app's requests and one of its owner's for `day` (YYYY-MM-DD,
 * UTC); it answers false at the app's cap and 'owner' at the owner's, and then takes neither.
 */
export class AiCounter extends Context.Service<AiCounter, { spend(appId: string, day: string, owner: string): Promise<boolean | 'owner'> }>()(
  'handroll/scripts/AiCounter',
) {}

/** Why `ctx.ai.run` gave no answer. Each becomes one `CoreError` at the boundary (`toCoreError`). */
export class AiForbidden extends Data.TaggedError('AiForbidden') {}
/** A trial proposed `ai`, but the grants the owner approved do not have it. */
export class AiUnapproved extends Data.TaggedError('AiUnapproved') {}
export class AiBadRequest extends Data.TaggedError('AiBadRequest')<{ message: string }> {}
/** A day's cap was reached: the app's, or with `owner` set the owner's across all their apps. */
export class AiSpent extends Data.TaggedError('AiSpent')<{ resets: number; owner?: boolean }> {}
export class AiTimedOut extends Data.TaggedError('AiTimedOut') {}
/** The model failed or answered something unusable. `cause` is the provider's error, or a sentence saying what was wrong. */
export class AiUpstream extends Data.TaggedError('AiUpstream')<{ cause: unknown }> {}
export type AiFailure = AiForbidden | AiUnapproved | AiBadRequest | AiSpent | AiTimedOut | AiUpstream;

/**
 * The refusal a script sees for each failure. An upstream one is logged, and its provider message is written for
 * the account holder: the gateway's name and anything shaped like an account id are taken out before it is cut.
 */
export function toCoreError(failure: AiFailure, gateway: string): CoreError {
  switch (failure._tag) {
    case 'AiForbidden':
      return new CoreError(403, 'forbidden', 'this script may not use AI');
    case 'AiUnapproved':
      return new CoreError(
        403,
        'forbidden',
        'the owner has not approved AI for this script, and a trial run uses AI only once they have: ask for it with change_script_grants',
      );
    case 'AiBadRequest':
      return new CoreError(400, 'bad_request', failure.message);
    case 'AiSpent':
      if (failure.owner)
        return new CoreError(
          409,
          'quota',
          `this account's apps have used the ${LIMITS.user_ai_per_day} AI requests one account may make in a day; the count starts again at 00:00 UTC`,
          { limit: LIMITS.user_ai_per_day, used: LIMITS.user_ai_per_day, resets: failure.resets },
        );
      return new CoreError(409, 'conflict', `this app has used its ${LIMITS.ai_per_day} AI requests for today; the count starts again at 00:00 UTC`, {
        resets: failure.resets,
      });
    case 'AiTimedOut':
      return new CoreError(
        502,
        'upstream',
        `The AI model took longer than ${LIMITS.ai_call_ms / 1000} seconds and was given up on. Ask for a shorter answer: a lower max_tokens, a schema whose lists have a maxItems.`,
      );
    case 'AiUpstream': {
      const e = failure.cause;
      console.error('script AI request failed', e);
      const said = (e instanceof Error ? e.message : typeof e === 'string' ? e : '')
        .replaceAll(gateway, '…')
        .replace(/[0-9a-f]{32,}/gi, '…')
        .trim();
      return new CoreError(502, 'upstream', `The AI model failed${said ? `: ${said.slice(0, MESSAGE_CHARS)}` : ''}`);
    }
  }
}

/**
 * One request, as an Effect: `request` is whatever the script passed as `{ model, input }`, untrusted, so it is
 * validated here. Fails with `AiForbidden` without the `ai` grant; `AiUnapproved` in a trial (`actor.trial`) unless
 * `stored`, the grants the owner approved, has `ai` too, because a proposed grant is not an approval and AI is paid for; `AiBadRequest` for a model outside `AI_MODELS` or
 * an input that is not an `AiInput` within `LIMITS`; `AiSpent` with `resets` (unix ms) once the app has made
 * `LIMITS.ai_per_day` requests this UTC day, or its owner's apps together `LIMITS.user_ai_per_day`; `AiUpstream` when the model fails or cannot meet the `response_format`;
 * `AiTimedOut` when it takes longer than `LIMITS.ai_call_ms`, which interrupts the call and so aborts its signal.
 * The request is counted before the model is asked, in a dry run and an approved trial too. A refused request is not counted;
 * one that reached the model is, whatever came back: the model was paid for either way, and a count given back on
 * failure would make a script that always fails free to retry without end.
 */
export const ask = (
  actor: ScriptActor,
  grants: ScriptGrants,
  request: unknown,
  stored: ScriptGrants = {},
): Effect.Effect<AiAnswer, AiFailure, AiRunner | AiCounter> =>
  Effect.gen(function* () {
    if (!grants.ai) return yield* new AiForbidden();
    if (actor.trial && !stored.ai) return yield* new AiUnapproved();
    if ((request as { model?: unknown } | null)?.model !== undefined && !AI_MODELS.includes((request as { model: never }).model)) {
      return yield* new AiBadRequest({ message: `unknown model: ctx.ai.run takes one of ${AI_MODELS.join(', ')}` });
    }
    const parsed = Request.safeParse(request);
    if (!parsed.success) return yield* new AiBadRequest({ message: z.prettifyError(parsed.error) });
    const input: AiInput = parsed.data.input;
    const bytes = new TextEncoder().encode(JSON.stringify(input)).length;
    if (bytes > LIMITS.ai_input_bytes) return yield* new AiBadRequest({ message: `the input is ${bytes} bytes as JSON; the most is ${LIMITS.ai_input_bytes}` });

    const now = yield* Clock.currentTimeMillis;
    const usage = yield* AiCounter;
    const taken = yield* Effect.promise(() => usage.spend(actor.appId, new Date(now).toISOString().slice(0, 10), actor.owner));
    if (taken !== true) return yield* new AiSpent({ resets: Math.floor(now / DAY) * DAY + DAY, ...(taken === 'owner' && { owner: true }) });

    // The model writes an answer at a speed of its own (measured on Nov 28, 2026: 26 to 32 tokens a second to a
    // `response_format`, 35 to 75 as text), so a long answer on a slow day would otherwise outlast the run, which then
    // dies with nothing for the script to catch. Interruption aborts the signal, so the request itself is dropped.
    const ai = yield* AiRunner;
    const answered = yield* Effect.tryPromise({ try: (signal) => ai.run(parsed.data.model, input, signal), catch: (cause) => new AiUpstream({ cause }) }).pipe(
      Effect.timeoutOrElse({ duration: LIMITS.ai_call_ms, orElse: () => Effect.fail(new AiTimedOut()) }),
    );
    const response = (answered as { response?: unknown } | null)?.response;
    if (response === undefined || response === null || response === '') return yield* new AiUpstream({ cause: 'it answered nothing' });
    if (!input.response_format) return { response: typeof response === 'string' ? response : JSON.stringify(response) };
    // With a schema Workers AI answers the parsed value; a model that answers its text instead is parsed here.
    if (typeof response !== 'string') return { response };
    return yield* Effect.try({ try: () => ({ response: JSON.parse(response) as unknown }), catch: () => new AiUpstream({ cause: 'its answer was not JSON' }) });
  });

/**
 * What `Capabilities.ai` does once the run id is checked: `ask` against Workers AI and D1. Rejects with the
 * `CoreError` for each failure (`toCoreError`): 403 `forbidden` (also for a trial whose `ai` the owner has not approved), 400 `bad_request`, 409 `conflict` with `resets` at
 * the app's cap, 409 `quota` with `limit`, `used` and `resets` at the owner's, 502 `upstream`. The caller turns it into a refusal value.
 */
export async function askAi(env: Env, actor: ScriptActor, grants: ScriptGrants, request: unknown): Promise<AiAnswer> {
  const stored = actor.trial && grants.ai ? await storedGrants(env, actor.owner, actor.appId) : {};
  const program = ask(actor, grants, request, stored).pipe(
    Effect.provideService(AiRunner, { run: (name, input, signal) => model.run(env, name, input, signal) }),
    Effect.provideService(AiCounter, { spend: (appId, day, owner) => spend(env, appId, day, owner) }),
  );
  return runPromise(program, (failure) => toCoreError(failure, env.AI_GATEWAY));
}

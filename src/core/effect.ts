// Where Effect meets the Promise-shaped code around it, and the one place an Effect is run. Inside a module, work is
// an Effect with typed failures; what the module exports takes and returns ordinary values and Promises, so routes,
// MCP tools and the super app never see Effect and keep mapping `CoreError` as they always have. `call` brings a
// Promise in, as a typed failure that keeps what was thrown; `runPromise` and `run` take an Effect out.
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';

/** A Promise that rejected, or a function that threw. `cause` is exactly what was thrown. */
export class Thrown extends Data.TaggedError('Thrown')<{ cause: unknown }> {}

/** A Promise as an Effect. `signal` is aborted when the Effect is interrupted (a time limit, a sibling that failed), so pass it on to `fetch`. */
export const call = <A>(f: (signal: AbortSignal) => PromiseLike<A>) => Effect.tryPromise({ try: f, catch: (cause) => new Thrown({ cause }) });

/** What a failure says, as the code before Effect said it: the message of what was thrown, else the value itself. */
export const messageOf = (error: unknown): string =>
  error instanceof Thrown ? messageOf(error.cause) : error instanceof Error ? error.message : String(error);

/**
 * Run `effect` for a caller that expects a Promise. It resolves with the value; a typed failure rejects as whatever
 * `toError` makes of it (a `CoreError`, so a refusal reads exactly as it would from Promise code); a defect, something
 * thrown that the effect did not expect, rejects with the value that was thrown.
 */
export const runPromise = <A, E>(effect: Effect.Effect<A, E>, toError: (failure: E) => unknown): Promise<A> =>
  Effect.runPromise(Effect.mapError(effect, toError));

/** `runPromise` for an Effect whose failures are already what its caller expects, rejecting with `cause` for a `Thrown`. */
export const run = <A, E>(effect: Effect.Effect<A, E>): Promise<A> => runPromise(effect, (error) => (error instanceof Thrown ? error.cause : error));

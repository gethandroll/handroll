import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { jsonBody } from '../body';
import type { Actor } from '../contract';
import { requestOrigin } from '../core/auth';

/** What a route under /s has once its session check has passed. */
export type SessionEnv = { Bindings: Env; Variables: { me: Extract<Actor, { type: 'session' }> } };

/**
 * What the super app sends in a route's JSON body or query. Types only what the super app's client lets it send: the route
 * still reads every field as `unknown` and checks it itself, so its refusals stay its own. The JSON body is `{}` when
 * there is none or it is no object (src/body.ts), which the route's own checks then refuse.
 */
export const sends = {
  json: <T extends object>() =>
    createMiddleware<SessionEnv, string, { in: { json: T }; out: { json: { [K in keyof T]?: unknown } } }>(async (c, next) => {
      c.req.addValidatedData('json', await jsonBody(c));
      await next();
    }),
  query: <T extends Record<string, string | undefined>>() =>
    createMiddleware<SessionEnv, string, { in: { query: T }; out: { query: { [K in keyof T]?: string } } }>(async (c, next) => {
      c.req.addValidatedData('query', c.req.query());
      await next();
    }),
};

/** What the super app asks one of the admin's lists for (`Find` in src/contract.ts). */
export type Asked = { q?: string; show?: string; cursor?: string };

/** The fresh passkey touch, as the super app sends it: what `freshTouch` in src/core/auth.ts checks, and removing a passkey. */
export type Proof = { challengeId: string; response: unknown };
export const proof = (c: Context, b: { challengeId?: unknown; response?: unknown }) => ({
  challengeId: String(b.challengeId ?? ''),
  response: b.response,
  origin: requestOrigin(c.req.raw),
});

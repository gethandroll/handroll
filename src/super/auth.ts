import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Context } from 'hono';
import { CoreError } from '../contract';
import { overLimit, tooMany } from '../core/ratelimit';
import {
  ENROLL_PURPOSE,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  auth,
  createSession,
  endSession,
  enrollOptions,
  enrollVerify,
  requestOrigin,
  sha256Hex,
} from '../core/auth';
import { review } from '../core/review';
import { joinVerify, recoverVerify, users } from '../core/users';
import { widgetKeys } from '../core/widget-keys';
import { ASKED_COOKIE } from '../core/demos';
import { answerCoreError } from './errors';

type C = Context<{ Bindings: Env }>;

// /auth/* on the super host: passkey enrollment, sign-up with an invite or through the open door, recovery, sign-in and
// sign-out.
export const authRoutes = new Hono<{ Bindings: Env }>();

authRoutes.onError(answerCoreError);

// Every route here changes state, so a request from another site is refused.
authRoutes.post('*', async (c, next) => {
  if (c.req.header('origin') !== requestOrigin(c.req.raw)) throw new CoreError(403, 'forbidden', 'Cross-site request refused');
  await next();
});

/** The JSON object body; an empty body is `{}`, anything else that is not an object is a 400. */
async function body(c: C): Promise<Record<string, unknown>> {
  const text = await c.req.text();
  if (!text.trim()) return {};
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new CoreError(400, 'bad_request', 'The body is not valid JSON');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new CoreError(400, 'bad_request', 'The body must be a JSON object');
  return value as Record<string, unknown>;
}

/**
 * Names this browser for the home screen widgets added from it, whose keys carry its hash. A widget outlives the session
 * it was added in, so signing out finds it by this instead.
 */
export const PHONE_COOKIE = '__Host-phone';

/** Sets the cookie, new or again with the value it has: a browser keeps one 400 days at most, and a widget may last longer. */
export const setPhone = (c: Context, value: string) =>
  setCookie(c, PHONE_COOKIE, value, { httpOnly: true, secure: true, sameSite: 'Lax', path: '/', maxAge: 400 * 86_400 });

/**
 * Starts a session for `owner` in this browser, and ends any it had, with the widgets anyone else added from it. The
 * caller has the person's proof.
 */
export async function signIn(c: C, owner: string, passkeyId?: string, review = false) {
  const token = await createSession(c.env, owner, passkeyId, review);
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  });
  await endSession(c.env, c.req.raw, token); // the one the request came with
  const phone = getCookie(c, PHONE_COOKIE);
  if (!phone) return;
  setPhone(c, phone);
  await widgetKeys.endPhone(c.env, await sha256Hex(phone), owner);
}

/** RATE_JOIN, per address, on what takes a code: an invited join's start, recovery, setup and the reviewer. */
const joinLimited = (c: C) => overLimit(c.env, c.req.raw, 'join');

// Adding a passkey while signed in starts with a touch of one the owner already has.
authRoutes.post('/enroll/step-up', async (c) => {
  const session = await auth.session(c.env, c.req.raw);
  if (!session) throw new CoreError(401, 'unauthenticated', 'Sign in first');
  const { challengeId, options } = await auth.assertionOptions(c.env, ENROLL_PURPOSE, session.owner);
  return c.json({ challenge_id: challengeId, options });
});

// Enrolling without a session takes the setup secret, which can be guessed at: limited like a join. A signed-in owner
// adding a passkey is not.
const setupLimited = async (c: C) => !(await auth.session(c.env, c.req.raw)) && (await joinLimited(c));

authRoutes.post('/enroll/options', async (c) => {
  if (await setupLimited(c)) return tooMany();
  return c.json(await enrollOptions(c.env, c.req.raw, await body(c)));
});

authRoutes.post('/enroll/verify', async (c) => {
  if (await setupLimited(c)) return tooMany();
  const { owner, signedIn, passkeyId } = await enrollVerify(c.env, c.req.raw, await body(c));
  if (!signedIn) await signIn(c, owner, passkeyId);
  return c.json({ ok: true });
});

// A start with a code is limited as a guess at it. An open sign-up's start, with none, is limited as a sign-in is, so
// several people joining from one home or office in a minute are not refused.
authRoutes.post('/join/options', async (c) => {
  const { code, username, turnstile } = await body(c);
  if (code === undefined ? await overLimit(c.env, c.req.raw, 'open') : await joinLimited(c)) return tooMany();
  return c.json(await users.joinOptions(c.env, c.req.raw, { code, username, turnstile, ip: c.req.header('cf-connecting-ip') }));
});

// Finishing is not limited: it spends a challenge that only a limited start issued, for this same invite or for an open
// sign-up, before it reads a code, so it is never a way to guess one.
authRoutes.post('/join/verify', async (c) => {
  const { owner, recovery_code, passkeyId } = await joinVerify(c.env, c.req.raw, await body(c));
  await signIn(c, owner, passkeyId);
  return c.json({ recovery_code });
});

authRoutes.post('/recover/options', async (c) => {
  if (await joinLimited(c)) return tooMany();
  const { username, code, invite } = await body(c);
  return c.json(await users.recoverOptions(c.env, c.req.raw, { username, code, invite }));
});

authRoutes.post('/recover/verify', async (c) => {
  if (await joinLimited(c)) return tooMany();
  const { owner, recovery_code, passkeyId } = await recoverVerify(c.env, c.req.raw, await body(c));
  await signIn(c, owner, passkeyId);
  return c.json({ recovery_code });
});

authRoutes.post('/login/options', async (c) => {
  if (await overLimit(c.env, c.req.raw, 'auth')) return tooMany();
  const { challengeId, options } = await auth.assertionOptions(c.env, 'login');
  return c.json({ challenge_id: challengeId, options, signal_unknown: c.env.PASSKEY_SIGNAL === 'on' });
});

authRoutes.post('/login/verify', async (c) => {
  const { challenge_id, response } = await body(c);
  const { owner, passkeyId } = await auth.verifyAssertion(c.env, String(challenge_id), 'login', response, requestOrigin(c.req.raw));
  await signIn(c, owner, passkeyId);
  return c.json({ ok: true });
});

// The reviewer's sign-in: a username and a code, where a deployment has set them. Limited like an invite, since a code
// can be guessed at.
authRoutes.post('/review', async (c) => {
  if (!review.enabled(c.env)) throw new CoreError(404, 'not_found', 'No such page');
  if (await joinLimited(c)) return tooMany();
  const { username, code } = await body(c);
  const { owner } = await review.signIn(c.env, { username, code });
  await signIn(c, owner, undefined, true);
  return c.body(null, 204);
});

authRoutes.post('/logout', async (c) => {
  await endSession(c.env, c.req.raw);
  // Whether or not that session was still live: the widgets added from here do not end with one that runs out.
  const phone = getCookie(c, PHONE_COOKIE);
  if (phone) await widgetKeys.endPhone(c.env, await sha256Hex(phone), null);
  // The app asked for in a demo goes too: on a shared browser it is not for whoever signs in next.
  for (const name of [SESSION_COOKIE, ASKED_COOKIE]) deleteCookie(c, name, { secure: true, path: '/' });
  return c.json({ ok: true });
});

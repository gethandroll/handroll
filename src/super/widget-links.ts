import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { jsonBody } from '../body';
import { SESSION_COOKIE, sessionPasskey, sha256Hex } from '../core/auth';
import { overLimit, tooMany } from '../core/ratelimit';
import { widgetKeys } from '../core/widget-keys';
import { PHONE_COOKIE, setPhone } from './auth';
import { answerCoreError } from './errors';
import type { SessionEnv } from './sends';

// How a home screen widget gets its key and gives it back: a signed-in person asks for a one-time code, their phone
// exchanges it, and ends the key when the widget is taken off.

/** Under `/s`, behind the session. */
export const widgetLinks = new Hono<SessionEnv>().post('/apps/:id/widget', async (c) => {
  // The first name a browser gets is made from its session, so that two requests at once give it the same one: it would
  // keep only the later cookie, and signing out would miss the other's widget.
  const phone = getCookie(c, PHONE_COOKIE) || (await sha256Hex(`phone:${getCookie(c, SESSION_COOKIE)}`));
  const passkey = await sessionPasskey(c.env, c.req.raw);
  const link = await widgetKeys.link(c.env, c.var.me, c.req.param('id'), passkey, await sha256Hex(phone));
  // Signing out ends the session, then the codes stored so far, and a suspension the codes. So while the session is still
  // good, neither has missed this one; and when it is not, nobody is told the code.
  await sessionPasskey(c.env, c.req.raw);
  setPhone(c, phone);
  return c.json(link);
});

/** On Handroll's own address, with no session: the code or the key is what the caller has, and no cookie is read. */
export const widgetClaims = new Hono<{ Bindings: Env }>();
widgetClaims.onError(answerCoreError);

// A code can be guessed at, so this is limited as a sign-in is.
widgetClaims.post('/widget/claim', async (c) => {
  if (await overLimit(c.env, c.req.raw, 'auth')) return tooMany();
  const { code } = await jsonBody(c);
  return c.json(await widgetKeys.claim(c.env, String(code)), 200, { 'Cache-Control': 'no-store' });
});

// The same answer whatever the key was: the widget is gone from the phone either way.
widgetClaims.delete('/widget', async (c) => {
  const key = /^Bearer (.+)$/i.exec(c.req.header('authorization') ?? '')?.[1];
  if (key) await widgetKeys.end(c.env, key);
  return c.body(null, 204);
});

import { Hono } from 'hono';
import { crossing } from '../core/db';
import { TOO_MANY, overLimit, tooManyHeaders } from '../core/ratelimit';

// The public face of the super host: the landing page at `/` for anyone without a session, and its waitlist form.
// A browser holding a session cookie gets the super app at `/` as before; signing in lives at `/signin`.
// The page is static (web/public/landing.html). Its one script, for a Copy button and to keep the waitlist's
// confirmation in view, is a file from the same origin, so the super host's CSP holds unchanged.

// The email inputs carry the same rule as a `pattern`, so a browser stops an address this would refuse before sending it.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * New addresses the waitlist takes in a UTC day, across everyone, so the table cannot grow without end. It is above
 * what one address can send in a day at the `signup` limit, so no one address can close it.
 */
const WAITLIST_PER_DAY = 20_000;

/**
 * The asset request to answer `/` with when there is no session, or null when the super app should answer. The iOS
 * app, which names itself `HandrollApp` in its user agent, gets a redirect to sign-in instead: the landing page names
 * a price, and nothing in that app may.
 */
export function landingRequest(req: Request, signedIn: boolean) {
  const url = new URL(req.url);
  if (url.pathname !== '/' || signedIn) return null;
  if (req.headers.get('user-agent')?.includes('HandrollApp')) return Response.redirect(new URL('/signin', url), 302);
  url.pathname = '/landing'; // the assets binding serves landing.html here (auto trailing slash drops `.html`)
  return new Request(url, req);
}

export const landingRoutes = new Hono<{ Bindings: Env }>();

// A plain form post, answered with a redirect back to the page, whose CSS shows the outcome from the fragment.
// The page has a form at the top and one at the end (`from=end`); each has its own outcome, so the browser comes back
// to the form that was used rather than jumping to the top.
landingRoutes.post('/waitlist', async (c) => {
  if (await overLimit(c.env, c.req.raw, 'signup')) return c.text(TOO_MANY, 429, tooManyHeaders);
  const form = await c.req.parseBody();
  const end = form.from === 'end' ? '-end' : '';
  // The hidden "fax_number" field is for bots: a person never sees or fills it, and its name avoids browser profile
  // autofill (which often populates fields named "website"). Answer as if it worked.
  if (typeof form.fax_number === 'string' && form.fax_number !== '') return c.redirect(`/#joined${end}`, 303);
  const email = typeof form.email === 'string' ? form.email.trim().toLowerCase() : '';
  if (email.length > 254 || !EMAIL.test(email)) return c.redirect(`/#invalid${end}`, 303);
  const day = new Date().toISOString().slice(0, 10);
  // Only a new address counts toward the day, and none is stored once the day's count is reached.
  const db = crossing(c.env, 'landing.waitlist');
  const added = await db
    .prepare(
      `INSERT INTO waitlist (email, created) SELECT ?1, ?2
     WHERE COALESCE((SELECT n FROM usage WHERE app_id = 'waitlist' AND day = ?3 AND counter = 'joins'), 0) < ?4
       AND NOT EXISTS (SELECT 1 FROM waitlist WHERE email = ?1)
     ON CONFLICT DO NOTHING`,
    )
    .bind(email, Date.now(), day, WAITLIST_PER_DAY)
    .run();
  const full = async () =>
    ((await db.prepare(`SELECT n FROM usage WHERE app_id = 'waitlist' AND day = ? AND counter = 'joins'`).bind(day).first<number>('n')) ?? 0) >=
    WAITLIST_PER_DAY;
  // A full day answers alike for an address already listed, so the answer never says who is on the list.
  if (added.meta.changes === 0 && (await full()))
    return c.text('The waitlist is full for today. Try again tomorrow.', 429, { 'Retry-After': '3600', 'Cache-Control': 'no-store' });
  if (added.meta.changes > 0)
    await db
      .prepare(`INSERT INTO usage (app_id, day, counter, n) VALUES ('waitlist', ?1, 'joins', 1) ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + 1`)
      .bind(day)
      .run();
  return c.redirect(`/#joined${end}`, 303);
});

import { waitUntil } from 'cloudflare:workers';
import { Hono } from 'hono';
import type { SignupDoor } from '../contract';
import { crossing } from '../core/db';
import { TOO_MANY, overLimit, tooManyHeaders } from '../core/ratelimit';
import { doorOf, signup } from '../core/signup';

// The public face of the super host: the landing page at `/` for anyone without a session, and its waitlist form.
// A browser holding a session cookie gets the super app at `/` as before; signing in lives at `/signin`.
// The page is a file (web/public/landing.html), served with only what goes with the door as it is now. Its one script, for a Copy button and to keep the waitlist's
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

/** How old an answer may be before a visit has it read again, once its page is on the way. */
const DOOR_FRESH = 5_000;
/** How old an answer may be to serve it without reading first, so an admin's switch shows on every page within this. */
const DOOR_KEPT = 30_000;
/** How long a page waits for a read. */
const DOOR_WAIT = 1_000;
// This isolate's last answer and when its read began, and when it last began a read and last waited for one in vain.
let known: { door: SignupDoor; at: number } | undefined;
let asked = 0;
let failed = 0;

/**
 * The door as `/s/me` tells it. Visitors and crawlers get the kept answer, and then make at most one read in
 * `DOOR_FRESH`. Only visits that find none younger than `DOOR_KEPT` wait, each for a read of its own. While the state cannot be read the last answer stands,
 * however old, and with none it is `invite`.
 */
async function doorNow(env: Env): Promise<SignupDoor> {
  const now = Date.now();
  const kept = known !== undefined && now - known.at < DOOR_KEPT;
  if (now - (kept ? asked : failed) >= DOOR_FRESH) {
    asked = now;
    const read = signup.state(env).then(
      (state) => {
        if (!known || known.at <= now) known = { door: doorOf(state), at: now }; // a slow read never replaces a newer one
      },
      (error) => console.error('landing: the state of sign-up could not be read', error),
    );
    waitUntil(read);
    if (!kept) {
      await Promise.race([read, new Promise((done) => setTimeout(done, DOOR_WAIT))]);
      if (!known || known.at < now) failed = now;
    }
  }
  return known?.door ?? 'invite';
}

/**
 * The hosted landing page for `req`. The file holds both what is shown while sign-up is open (`only-open`) and the
 * waitlist, shown otherwise (`only-waitlist`); the one that does not apply is left out, so the page says one thing to
 * a reader that runs no script too. With all the spots taken it has the waitlist. A Handroll of one's own has another page, which has neither, and gets it as it is.
 */
export async function landingPage(env: Env, req: Request) {
  if (env.POLICIES !== 'true') return env.ASSETS.fetch(req);
  // The file's ETag stands for both versions, so it is neither asked about nor passed on.
  const whole = new Request(req);
  whole.headers.delete('If-None-Match');
  // Back from the waitlist's form (`?waitlist`): the outcome is in that version, whatever the door is by now.
  const toWaitlist = new URL(req.url).searchParams.has('waitlist');
  const [file, door] = await Promise.all([env.ASSETS.fetch(whole), toWaitlist ? 'invite' : doorNow(env)]);
  const page = new HTMLRewriter().on(door === 'open' ? '.only-waitlist' : '.only-open', { element: (e) => void e.remove() }).transform(file);
  const out = new Response(page.body, page);
  out.headers.delete('ETag');
  return out;
}

export const landingRoutes = new Hono<{ Bindings: Env }>();

// A plain form post, answered with a redirect back to the page, whose CSS shows the outcome from the fragment. The
// query has it served with the waitlist, which holds the outcomes.
// The page has a form at the top and one at the end (`from=end`); each has its own outcome, so the browser comes back
// to the form that was used rather than jumping to the top.
landingRoutes.post('/waitlist', async (c) => {
  if (await overLimit(c.env, c.req.raw, 'signup')) return c.text(TOO_MANY, 429, tooManyHeaders);
  const form = await c.req.parseBody();
  // The iOS app's sheet has a form of its own, on `/join`. `/signin` closes the sheet (native/ios/README.md).
  const app = form.from === 'app';
  const joined = app ? '/signin?listed' : `/?waitlist#joined${form.from === 'end' ? '-end' : ''}`;
  // The hidden "fax_number" field is for bots: a person never sees or fills it, and its name avoids browser profile
  // autofill (which often populates fields named "website"). Answer as if it worked.
  if (typeof form.fax_number === 'string' && form.fax_number !== '') return c.redirect(joined, 303);
  const email = typeof form.email === 'string' ? form.email.trim().toLowerCase() : '';
  if (email.length > 254 || !EMAIL.test(email)) return c.redirect(app ? '/join?app=ios' : `/?waitlist#invalid${form.from === 'end' ? '-end' : ''}`, 303);
  const day = new Date().toISOString().slice(0, 10);
  // Only a new address counts toward the day, and none is stored once the day's count is reached. The rowid is the time,
  // or one past the last where that is later: SQLite's own choice reuses that of a removed last entry, which the admin's
  // paging (src/core/waitlist.ts) may already be past.
  const db = crossing(c.env, 'landing.waitlist');
  const added = await db
    .prepare(
      `INSERT INTO waitlist (rowid, email, created) SELECT MAX(?2, (SELECT COALESCE(MAX(rowid), 0) + 1 FROM waitlist)), ?1, ?2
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
  return c.redirect(joined, 303);
});

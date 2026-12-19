// A run of a draft in a browser of the platform's: Cloudflare Browser Run, reached through the BROWSER binding. The
// draft is code an agent wrote, so the session is made for one run, may reach the draft's preview host and no other,
// and is handed one preview token, as a cookie on that host.
import type { Page } from '@cloudflare/playwright';
import { CoreError, LIMITS, type BrowserCore, type BrowserRun } from '../contract';
import { appHost } from '../host';
import { ownedAppBySlug } from './apps';
import { APP_COOKIE, auth, originOf } from './auth';
import { count } from './counters';
import { crossing, owned, type Handle } from './db';
import { player } from './play';
import { scratch } from './scratch';
import { users } from './users';

/** The hosts a session may reach: the draft's preview host, alone. */
export const BROWSER_HOSTS = (host: string) => [host];

/**
 * The one place that touches `env.BROWSER`. Browser Run has no simulator in tests, so they replace these methods; the
 * Worker under test and the test share one module graph.
 */
export const driver = {
  /** Whether this Handroll has a browser at all. */
  has: (env: Env): boolean => Boolean(env.BROWSER),

  /** Browser sessions open now, as the binding counts them. */
  async openNow(env: Env): Promise<number> {
    const { sessions } = await import('@cloudflare/playwright');
    return (await sessions(env.BROWSER!)).length;
  },

  /**
   * A new session that may reach `host` alone, with one page the size of a phone that holds `token` as the app cookie
   * of that host. `lab` asks for a session that draws WebGL: a standard one has none. `close` ends the session.
   */
  async open(env: Env, o: { host: string; lab: boolean; token: string }): Promise<{ page: Page; close(): Promise<void> }> {
    // Loaded here, so no other request pays for it.
    const { launch } = await import('@cloudflare/playwright');
    const session = await launch(env.BROWSER!, { lab: o.lab, guardrails: { allowedDomains: BROWSER_HOSTS(o.host) } });
    try {
      const context = await session.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      await context.addCookies([{ name: APP_COOKIE, value: o.token, url: originOf(o.host), httpOnly: true, secure: true, sameSite: 'Lax' }]);
      return { page: await context.newPage(), close: () => session.close() };
    } catch (error) {
      await session.close();
      throw error;
    }
  },
};

const DAY_MS = 86_400_000;

const COUNT =
  "INSERT INTO usage (app_id, day, counter, n) VALUES (?, ?, 'browser', 1) ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + 1 WHERE n < ? RETURNING n";
/** Fails its batch, naming whose cap it was, unless the count just before it took a place. */
const took = (db: Handle<'crossing'>, whose: 'owner' | 'all') =>
  db.prepare(`SELECT CASE changes() WHEN 1 THEN 1 ELSE json_extract('{}', 'spent:${whose}') END`);

/**
 * Takes one of the owner's runs for `day` (YYYY-MM-DD, UTC) and one of everyone's in one batch, so runs arriving
 * together cannot pass either cap. D1 rolls a failed batch back whole: a run that one cap refuses takes nothing from
 * the other, and no code here gives a count back. Answers how many of the owner's runs are left, or whose cap refused.
 */
async function spend(env: Env, owner: string, day: string): Promise<{ left: number } | { refused: 'owner' | 'all' }> {
  const db = crossing(env, 'browser.day');
  const mine = owned(env, owner);
  try {
    const [taken] = await db.batch<{ n: number }>([
      mine.prepare(COUNT).bind(`owner:${owner}`, day, LIMITS.browser_runs_per_day),
      took(db, 'owner'),
      db.prepare(COUNT).bind('all', day, LIMITS.browser_runs_all_per_day),
      took(db, 'all'),
    ]);
    return { left: Math.max(0, LIMITS.browser_runs_per_day - taken.results[0].n) };
  } catch (error) {
    const whose = /spent:(owner|all)/.exec(String(error))?.[1];
    if (whose !== 'owner' && whose !== 'all') throw error;
    return { refused: whose };
  }
}

const upstream = (message: string) => new CoreError(502, 'upstream', message);

/** A failure of the platform's browser or of the play as the 502 an agent can read; a refusal already in words passes. */
function asUpstream(error: unknown): CoreError {
  if (error instanceof CoreError) return error;
  console.error('browser run failed', error);
  return upstream(
    "The platform's browser failed while it ran the draft. Nothing in the app changed. Try the run again; if it fails again, the page may be crashing the browser, so check it for an endless loop or a very large image.",
  );
}

type Session = Awaited<ReturnType<typeof driver.open>>;

/** The 429 for a day's count that is used up. The count starts again at the next UTC midnight. */
function spentError(whose: 'owner' | 'all', now: number): CoreError {
  const seconds = Math.max(1, Math.ceil((DAY_MS - (now % DAY_MS)) / 1000));
  const hours = Math.ceil(seconds / 3600);
  const when = `Nothing was run. The count starts again at 00:00 UTC, in ${hours} ${hours === 1 ? 'hour' : 'hours'}.`;
  return new CoreError(
    429,
    'rate_limited',
    whose === 'owner'
      ? `This account has started its ${LIMITS.browser_runs_per_day} browser runs for today. ${when}`
      : `Everyone on this Handroll has started the ${LIMITS.browser_runs_all_per_day} browser runs it allows in a day. ${when}`,
    { retry_after: seconds },
  );
}

const WEBGL_UNAVAILABLE =
  "The platform's browser cannot draw WebGL at present, so the page ran without it; its console and frames are below. Test WebGL in your own browser.";

export const browser: BrowserCore = {
  async run(env, actor, appSlug, input) {
    if (actor.type !== 'session' && actor.type !== 'agent')
      throw new CoreError(403, 'forbidden', 'only the owner or a connected agent can run a draft in a browser');
    if (!driver.has(env))
      throw new CoreError(
        409,
        'conflict',
        'This Handroll has no browser to run a draft in. To add one, add a `browser` binding named BROWSER (Cloudflare Browser Run) to wrangler.jsonc and deploy again. Until then, open the preview_app link in your own browser.',
      );
    const play = player.check(input);
    const app = await ownedAppBySlug(env, actor.owner, appSlug);
    if (!app) throw new CoreError(404, 'not_found', `No app "${appSlug}". Call list_apps to see the apps that exist.`);
    if (app.draft_version === null)
      throw new CoreError(409, 'conflict', 'This app has no draft to run. Upload files with write_app_files first; that starts a draft.');

    // Read before anything is counted, so a full house refuses without taking a run.
    let open: number;
    try {
      open = await driver.openNow(env);
    } catch (error) {
      throw asUpstream(error);
    }
    if (open >= LIMITS.browser_at_once)
      throw new CoreError(
        429,
        'rate_limited',
        `${open} browser sessions are open on this Handroll, the most it runs at once. Nothing was run. Try again in a minute.`,
        { retry_after: 60 },
      );

    const now = Date.now();
    const spent = await spend(env, actor.owner, new Date(now).toISOString().slice(0, 10));
    if ('refused' in spent) throw spentError(spent.refused, now);

    if (input.records) await scratch.start(env, actor, app.id, input.records);
    const host = appHost(env, app.slug, await users.usernameOf(env, actor.owner), true);
    const token = await auth.issueAppToken(env, {
      owner: actor.owner,
      appId: app.id,
      type: 'preview',
      actorId: actor.id,
      actorName: actor.name,
      ttlMs: LIMITS.browser_token_ms,
    });

    const started = Date.now();
    const url = `${originOf(host)}${play.page ?? '/'}`;
    const opened: Session[] = [];
    let over = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const close = async (session: Session) => {
      try {
        await session.close();
      } catch (error) {
        console.error('browser session did not close', error);
      }
    };
    /** A session for this run. One that finishes opening after the run is over is closed at once, never left open. */
    const openSession = async (lab: boolean): Promise<Session> => {
      const session = await driver.open(env, { host, lab, token });
      if (over) {
        void close(session);
        throw new Error('the run was over before its session opened');
      }
      opened.push(session);
      return session;
    };
    const closeOne = async (session: Session) => {
      opened.splice(opened.indexOf(session), 1);
      await close(session);
    };

    try {
      const steps = (async () => {
        let session: Session;
        try {
          session = await openSession(false);
        } catch (error) {
          throw asUpstream(error);
        }
        let webgl: BrowserRun['webgl'] = 'none';
        let page = await player.open(session.page, url, play);
        if (page.wanted_webgl) {
          webgl = 'standard';
          if (!page.webgl) {
            await closeOne(session);
            try {
              session = await openSession(true);
              webgl = 'lab';
            } catch (error) {
              if (over) throw error;
              console.error('browser lab session did not open', error);
              webgl = 'unavailable';
              session = await openSession(false).catch((again) => {
                throw asUpstream(again);
              });
            }
            page = await player.open(session.page, url, play);
            if (webgl === 'lab' && !page.webgl) webgl = 'unavailable';
          }
        }
        const played = await player.play(session.page, play);
        // On the same page, after the steps, so the checks count against the run's time like the steps do.
        const checks = input.checks?.length ? await player.runChecks(session.page, input.checks, { console: played.console, refused: played.refused }) : [];
        return { webgl, played, checks };
      })();
      // The steps may fail after the time ran out and the race is settled: that failure is already answered.
      steps.catch(() => {});
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          over = true;
          reject(
            upstream(
              `The run took longer than ${LIMITS.browser_run_ms / 1000} seconds and was ended. Shorten it: fewer or shorter steps, shorter waits, or a page that loads less.`,
            ),
          );
        }, LIMITS.browser_run_ms);
      });
      late.catch(() => {});
      const { webgl, played, checks } = await Promise.race([steps, late]).catch((error) => {
        throw asUpstream(error);
      });
      const ms = Date.now() - started;
      const { sheet, ...result } = played;
      return {
        ...result,
        sheet,
        webgl,
        ms,
        runs_left: spent.left,
        checks,
        message: [
          `The draft ran for ${(ms / 1000).toFixed(1)} s on a phone-sized screen, and ${result.frames.length} frames are in the sheet.`,
          webgl === 'lab' ? 'The page asked for WebGL, which the standard browser lacks, so it ran again in a browser that draws it.' : '',
          webgl === 'unavailable' ? WEBGL_UNAVAILABLE : '',
          result.refused.length
            ? `The page asked for ${result.refused.join(', ')}, which the browser would not reach: only the draft's own address is open to it.`
            : '',
          input.checks?.length === 0 ? 'The app is built on no layer, so there are no checks to run.' : '',
          checks.length ? `${checks.filter((c) => c.pass).length} of ${checks.length} layer checks passed.` : '',
          `You have ${spent.left} ${spent.left === 1 ? 'run' : 'runs'} left today.`,
        ]
          .filter(Boolean)
          .join(' '),
      };
    } finally {
      clearTimeout(timer);
      over = true;
      // Each step is tried whatever the one before it did: a session that will not close must not leave the token alive.
      await Promise.all(opened.splice(0).map(close));
      try {
        await auth.revokeAppToken(env, actor.owner, token);
      } catch (error) {
        console.error('browser token was not revoked', error);
      }
      count(env, 'browser_run', actor.owner, app.id);
    }
  },
};

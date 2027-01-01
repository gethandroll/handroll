// A run of a draft in a browser of the platform's: Cloudflare Browser Run, reached through the BROWSER binding. The
// draft is code an agent wrote, so the session is made for one run, may reach the draft's preview host and no other,
// and is handed one preview token, as a cookie on that host.
import { waitUntil } from 'cloudflare:workers';
import type { Page } from '@cloudflare/playwright';
import { CoreError, IMAGE_SITES, LIMITS, type BrowserCore, type BrowserRun, type WidthCheck } from '../contract';
import { appHost } from '../host';
import { RUN_COOKIE, clockAt, runCookie } from '../preview-run';
import { reachedAppBySlug } from './apps';
import { APP_COOKIE, auth, originOf } from './auth';
import { count } from './counters';
import { crossing, owned, type Handle } from './db';
import { WIDTHS, deviceOf, orNull, player, unchecked } from './play';
import { scratch } from './scratch';
import { appNotFound } from './reach';
import { users } from './users';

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
   * A new session that may reach `host` alone, with one page the size of a phone, or with `computer` of a computer, that holds `token` as the app cookie
   * of that host and `run`, the value of the run cookie, beside it. `timezone` is the zone of the page; the browser's own
   * when left out. `lab` asks for a session that draws WebGL: a standard one has none. `close` ends the session.
   */
  async open(
    env: Env,
    o: { host: string; lab: boolean; token: string; run: string; timezone?: string; computer?: boolean },
  ): Promise<{ page: Page; close(): Promise<void> }> {
    // Loaded here, so no other request pays for it.
    const { launch } = await import('@cloudflare/playwright');
    const session = await launch(env.BROWSER!, { lab: o.lab, guardrails: { allowedDomains: [o.host] } });
    try {
      const context = await session.newContext({
        ...deviceOf(o.computer),
        deviceScaleFactor: 1,
        ...(o.timezone && { timezoneId: o.timezone }),
      });
      // https on localhost too: the cookie's `__Host-` name wants a secure address, and Chrome then sends it to http://…localhost.
      const url = `https://${o.host}`;
      await context.addCookies(
        [
          { name: APP_COOKIE, value: o.token },
          { name: RUN_COOKIE, value: o.run },
        ].map((cookie) => ({ ...cookie, url, httpOnly: true, secure: true, sameSite: 'Lax' as const })),
      );
      return { page: await context.newPage(), close: () => session.close() };
    } catch (error) {
      await session.close();
      throw error;
    }
  },

  /** Gives every page of the session, and its service worker, another run cookie. */
  async setRun(page: Page, host: string, run: string): Promise<void> {
    await page.context().addCookies([{ name: RUN_COOKIE, value: run, url: `https://${host}`, httpOnly: true, secure: true, sameSite: 'Lax' }]);
  },
};

const DAY_MS = 86_400_000;
const SPARE_MS = 1_000; // what the play and the checks of the widths leave of a run's time, so that running out of it is theirs alone
const LOOK_MS = 2_000; // the longest a look at the played page's width takes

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

/** The zone, if the runtime knows it. An offset such as +01:00 is a valid zone to `Intl` but not to the browser's `timezoneId`. */
function checkZone(zone: unknown): string {
  const known = (): boolean => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone as string });
      return typeof zone === 'string' && !/^[+-]/.test(zone);
    } catch {
      return false;
    }
  };
  if (!known())
    throw new CoreError(
      400,
      'bad_request',
      `"${String(zone).slice(0, 40)}" is not a time zone this browser knows. Give an IANA name such as Europe/London or America/New_York.`,
    );
  return zone as string;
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

/** `work`, or a refusal once `ends` has passed, whether or not it ever answers. */
async function inTime<T>(work: Promise<T>, ends: number, within: number): Promise<T> {
  // It may fail after the time ran out: that failure is already answered.
  work.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          upstream(
            `The run took longer than ${within / 1000} seconds and was ended. Shorten it: fewer or shorter steps, shorter waits, or a page that loads less.`,
          ),
        ),
      Math.max(0, ends - Date.now()),
    );
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

type Session = Awaited<ReturnType<typeof driver.open>>;

/** The zone the page is in, or null when it cannot say. */
async function zoneOf(page: Page): Promise<string | null> {
  try {
    const zone = await page.evaluate('Intl.DateTimeFormat().resolvedOptions().timeZone');
    return typeof zone === 'string' ? zone : null;
  } catch {
    return null;
  }
}

const listed = (widths: WidthCheck[]) => new Intl.ListFormat('en').format(widths.map((w) => String(w.width)));

/** What the checks of the widths found, in sentences. What sticks out is the page's own words, so it is left to `widths`. */
function widthsSaid(widths: WidthCheck[]): string[] {
  const wide = widths.filter((w) => w.page_width !== null);
  const fits = widths.filter((w) => w.checked && w.page_width === null && w.scroller === null);
  const inside = widths.filter((w) => w.scroller !== null);
  const missed = widths.filter((w) => !w.checked);
  return [
    wide.length ? `The page scrolls sideways at ${listed(wide)} pixels wide: "widths" says how wide it is and, where that is sure, what sticks out.` : '',
    fits.length ? `The page does not scroll sideways at ${listed(fits)} pixels wide.` : '',
    inside.length
      ? `At ${listed(inside)} pixels wide the page stays, but a scroller that fills most of the window moves sideways: right for a board, a wide table or swiped pages; otherwise make what "element" names in "widths" fit.`
      : '',
    missed.length ? `Not checked for sideways scrolling: ${listed(missed)} pixels wide, where the page did not open or the time ran out.` : '',
  ];
}

const SITES_NAMED = 10; // a page may ask any number of sites; the rest are counted

const named = (hosts: string[]) =>
  new Intl.ListFormat('en').format(hosts.length > SITES_NAMED ? [...hosts.slice(0, SITES_NAMED), `${hosts.length - SITES_NAMED} more`] : hosts);

/** What became of the pictures a page asked other sites for, in sentences: `PlayResult.pictures`, sorted by whether a person will see them. */
export function picturesSaid(pictures: string[]): string[] {
  const listed = pictures.filter((host) => IMAGE_SITES.includes(host));
  const blank = pictures.filter((host) => !IMAGE_SITES.includes(host));
  return [
    blank.length ? `Pictures from ${named(blank)} stay blank, for people too: save copies with import_pictures and show those.` : '',
    listed.length ? `Pictures from ${named(listed)} were refused in this run, which opens only the draft; on a phone they load.` : '',
  ].filter(Boolean);
}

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
    // Both are checked before anything is counted or the scratch started again.
    const at = input.at === undefined ? undefined : clockAt(input.at, Date.now());
    const timezone = input.timezone === undefined ? undefined : checkZone(input.timezone);
    const app = await reachedAppBySlug(env, actor, appSlug);
    if (!app) throw appNotFound(actor, `No app "${appSlug}". Call list_apps to see the apps that exist.`);
    if (app.draft_version === null)
      throw new CoreError(409, 'conflict', 'This app has no draft to run. Upload files with write_app_files first; that starts a draft.');

    // The browser service may fail to answer at all, so the time starts before the first thing asked of it.
    const within = input.within ?? LIMITS.browser_run_ms;
    const ends = Date.now() + within;
    // Read before anything is counted, so a full house refuses without taking a run.
    let open: number;
    try {
      open = await inTime(driver.openNow(env), ends, within);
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
    // The page's clock is an offset from real time, taken once here: a run that opens a second session keeps it. Only a
    // play that cuts the network asks for a service worker; the rest run as a preview always has, with none.
    const cookie = (readOnly: boolean) => runCookie(at === undefined ? 0 : at - started, Boolean(play.steps?.some((step) => 'offline' in step)), readOnly);
    const run = cookie(false);
    const url = `${originOf(host)}${play.page ?? '/'}`;
    const opened: Session[] = [];
    let over = false;
    const close = async (session: Session) => {
      try {
        await session.close();
      } catch (error) {
        console.error('browser session did not close', error);
      }
    };
    /** A session for this run. One that finishes opening after the run is over is closed at once, never left open. */
    const openSession = async (lab: boolean): Promise<Session> => {
      const session = await driver.open(env, { host, lab, token, run, ...(timezone && { timezone }), ...(play.computer && { computer: true }) });
      if (over) {
        waitUntil(close(session));
        throw new Error('the run was over before its session opened');
      }
      opened.push(session);
      return session;
    };
    const closeOne = (session: Session) => {
      opened.splice(opened.indexOf(session), 1);
      waitUntil(close(session));
    };

    try {
      const steps = (async () => {
        let session: Session;
        try {
          session = await openSession(false);
        } catch (error) {
          throw asUpstream(error);
        }
        let webgl = 'none' as BrowserRun['webgl']; // `inLab` changes it
        /** Opens the page again in a session that draws WebGL, or in another without it when there is none to be had. */
        const inLab = async () => {
          closeOne(session);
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
          return player.open(session.page, url, play);
        };
        const page = await player.open(session.page, url, play);
        if (page.wanted_webgl) {
          webgl = 'standard';
          if (!page.webgl && !(await inLab()).webgl) webgl = 'unavailable';
        }
        let played = await player.play(session.page, play, ends - SPARE_MS);
        // A page may ask only once its files are in, after it loaded. One played with steps is left as it ran: the steps
        // would do to its records again what they did, and a long play has no time for a second.
        if (webgl === 'none' && !play.steps?.length) {
          const late = await player.webgl(session.page);
          if (late.wanted_webgl) {
            webgl = 'standard';
            if (!late.webgl) {
              await inLab();
              played = await player.play(session.page, play, ends - SPARE_MS);
              if (!(await player.webgl(session.page)).webgl) webgl = 'unavailable';
            }
          }
        }
        const played_ms = Date.now() - started;
        // A check page reports on the app and is no screen of it; opened again, it would run its checks again.
        const measured = input.widths === true && !(play.page && !play.steps?.length && played.result);
        const { width } = deviceOf(play.computer).viewport;
        // Before the checks, which may set a size of their own.
        const here = measured ? await orNull(player.sideways(session.page), Math.min(Date.now() + LOOK_MS, ends - SPARE_MS)) : null;
        // On the same page, after the steps, so the checks count against the run's time like the steps do.
        const checks = input.checks?.length ? await player.runChecks(session.page, input.checks, { console: played.console, refused: played.refused }) : [];
        // The browser's own zone is asked of the page only when the message will say it.
        const own = at !== undefined && timezone === undefined ? await zoneOf(session.page) : null;
        const widths = measured ? [here ?? unchecked(width)] : [];
        if (measured) {
          // Last, for it closes the played page. Without the cookie that stops writes, nothing is opened.
          const until = Math.min(Date.now() + LIMITS.widths_ms, ends - SPARE_MS);
          const others = WIDTHS.filter((w) => w !== width);
          const held = await orNull(
            driver.setRun(session.page, host, cookie(true)).then(() => true),
            until,
          );
          widths.push(...(held ? await player.widths(session.page, url, play, others, until) : others.map(unchecked)));
          widths.sort((a, b) => a.width - b.width);
        }
        return { webgl, played, played_ms, widths, checks, own };
      })();
      const { webgl, played, played_ms, widths, checks, own } = await inTime(steps, ends, within).catch((error) => {
        throw asUpstream(error);
      });
      const ms = Date.now() - started;
      const refused = played.refused.filter((host) => !played.pictures.includes(host));
      return {
        ...played,
        webgl,
        ms,
        runs_left: spent.left,
        checks,
        widths,
        message: [
          `The draft ran for ${(played_ms / 1000).toFixed(1)} s on a ${play.computer ? 'computer' : 'phone'}-sized screen, and ${played.frames.length} frames are in the sheet.`,
          ...widthsSaid(widths),
          webgl === 'lab' ? 'The page asked for WebGL, which the standard browser lacks, so it ran again in a browser that draws it.' : '',
          webgl === 'unavailable' ? WEBGL_UNAVAILABLE : '',
          refused.length ? `The page asked for ${refused.join(', ')}, which the browser would not reach: only the draft's own address is open to it.` : '',
          ...picturesSaid(played.pictures),
          at === undefined && timezone === undefined
            ? ''
            : `${input.at === undefined ? 'The page had the real time' : `The page's clock started at ${input.at} and moved on at real speed`}, in ${timezone ? `the time zone ${timezone}` : `the browser's own time zone${own ? ` (${own})` : ''}`}.`,
          input.checks?.length === 0 ? 'The app is built on no layer, so there are no checks to run.' : '',
          checks.length ? `${checks.filter((c) => c.pass).length} of ${checks.length} layer checks passed.` : '',
          `You have ${spent.left} ${spent.left === 1 ? 'run' : 'runs'} left today.`,
        ]
          .filter(Boolean)
          .join(' '),
      };
    } finally {
      over = true;
      // Nobody waits for a session to close: one that never does must hold up neither the answer nor the end of the token.
      waitUntil(Promise.all(opened.splice(0).map(close)));
      try {
        await auth.revokeAppToken(env, actor.owner, token);
      } catch (error) {
        console.error('browser token was not revoked', error);
      }
      count(env, 'browser_run', actor.owner, app.id);
    }
  },
};

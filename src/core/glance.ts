import { LIMITS, type AdminFeedback, type Glance, type GlanceCore, type InviteView, type SignupState } from '../contract';
import { crossing, directory } from './db';
import { NOTES } from './feedback';
import { asked, num, sizeWords } from './find';
import { libraries } from './libraries';
import { signup } from './signup';
import { INVITES_SHOWN, USERNAME_HOLD_MS, asAdmin, joinedHow } from './users';

// The admin's overview, a card at a time. Every read here is of a table of people, invites, notes or the waitlist, or of
// the few counts everyone shares: never of records, events or runs, which grow with use. What a day's runs come to is
// kept as they end, by the cron (`keep`).

/** The cards, by the names of their addresses. */
export const GLANCES = ['people', 'spots', 'waitlist', 'production', 'feedback', 'invites'] as const;

const DAY_MS = 86_400_000;
/** The size at which D1 stops taking writes, and those its operator plans by (src/core/health.ts). */
const D1_BYTES = 10e9;
const D1_MARKS = [
  { bytes: 3e9, next: 'Time to move people’s data out of it.' },
  { bytes: 1e9, next: 'Time to build the stores people’s data will move to.' },
];
/** Today is far above the usual at this many times the average of the days before, and never under the floor beside it. */
const FAR_ABOVE = 3;
const FLOOR = { runs: 500, failures: 50 };
/** How long after a run starts it is counted: it is kept once it has ended, and none lasts longer (`LIMITS.script_wall_ms`). */
const SETTLED_MS = 5 * 60_000;

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const some = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
/** The start of a note, whole words of it: enough to know it by. */
const start = (text: string) => (text.length > 80 ? `${text.slice(0, 80).replace(/\s+\S*$/, '')}…` : text);
/** "12 new in 7 days, 8 in the 7 before". */
const weeks = (week: number, before: number) => `${num(week)} new in 7 days, ${num(before)} in the 7 before`;

/** How many of the counted rows are from the last seven days, and from the seven before; its binds are `weekBinds`. */
const weeksOf = (counted: string) =>
  `COUNT(*) FILTER (WHERE ${counted} AND created >= ?1) AS week, COUNT(*) FILTER (WHERE ${counted} AND created >= ?2 AND created < ?1) AS before`;
const weekBinds = (now = Date.now()) => [now - 7 * DAY_MS, now - 14 * DAY_MS];

/** What the door means for whoever comes now, for the screen that opens and closes it. */
export const doorSays = ({ open, spots, taken }: SignupState) =>
  `${
    !open
      ? 'Only an invite, or a link to a shared app, lets someone join.'
      : taken < spots
        ? 'Anyone can join from the sign-in screen, after a check that they are a person.'
        : 'Whoever comes without an invite is offered the waitlist.'
  } ${num(taken)} of ${some(spots, 'spot')} ${taken === 1 ? 'is' : 'are'} taken. Joining by a link to a shared app takes one too.`;

export const glance: GlanceCore = {
  async people(env, admin) {
    await asAdmin(env, admin);
    const db = directory(env);
    const [counts, newest] = await db.batch<any>([
      db
        .prepare(
          `SELECT COUNT(*) FILTER (WHERE removed IS NULL) AS n, ${weeksOf('removed IS NULL')},
           COUNT(*) FILTER (WHERE removed <= ?3 AND username IS NOT NULL) AS names FROM users`,
        )
        .bind(...weekBinds(), Date.now() - USERNAME_HOLD_MS),
      db.prepare(
        `SELECT u.username, u.created, u.joined_via, i.username AS invited_by_username FROM users u LEFT JOIN users i ON i.id = u.invited_by
         WHERE u.removed IS NULL ORDER BY u.rowid DESC LIMIT 2`,
      ),
    ]);
    const { n, week, before, names } = counts!.results[0];
    return {
      value: num(n),
      of: n === 1 ? 'person' : 'people',
      trend: weeks(week, before),
      needs: names
        ? [
            {
              text: names === 1 ? '1 removed username can be released.' : `${num(names)} removed usernames can be released.`,
              to: '/admin/people?show=removed',
            },
          ]
        : [],
      rows: newest!.results.map((p) => ({
        label: p.username || 'No username yet',
        detail: joinedHow(p) ? `Joined ${joinedHow(p)},` : 'Joined',
        at: p.created,
      })),
    };
  },

  async spots(env, admin) {
    await asAdmin(env, admin);
    const { open, spots, taken } = await signup.state(env);
    const left = Math.max(0, spots - taken);
    // From where the cron tells the admin's devices (`watchSpots` in src/core/health.ts). With the door closed on purpose, a last spot is no news.
    const needs =
      !open || taken < 0.8 * spots
        ? []
        : [
            {
              text: left ? `${num(left)} of ${some(spots, 'spot')} ${left === 1 ? 'is' : 'are'} left.` : `All ${num(spots)} spots are taken.`,
              to: '/admin/signup',
            },
          ];
    return {
      value: num(left),
      of: `of ${some(spots, 'spot')} left`,
      trend: open ? 'Sign-up is open' : 'Sign-up is closed',
      part: Math.min(1, taken / spots),
      needs,
      rows: [],
    };
  },

  async waitlist(env, admin) {
    await asAdmin(env, admin);
    const row = await directory(env)
      .prepare(`SELECT COUNT(*) AS n, ${weeksOf('1')} FROM waitlist`)
      .bind(...weekBinds())
      .first<{ n: number; week: number; before: number }>();
    const { n, week, before } = row!;
    return { value: num(n), of: 'waiting for a spot', trend: weeks(week, before), needs: [], rows: [] };
  },

  async production(env, admin) {
    await asAdmin(env, admin);
    const now = Date.now();
    const today = dayOf(now);
    // The day of a row kept for good is a word (src/core/health.ts), which sorts after every date.
    const { results, meta } = await crossing(env, 'glance.keep')
      .prepare("SELECT day, counter, n FROM usage WHERE app_id = 'all' AND day BETWEEN ? AND ? ORDER BY day")
      .bind(dayOf(now - 7 * DAY_MS), today)
      .all<{ day: string; counter: string; n: number }>();
    const on = (counter: string) => results.filter((r) => r.counter === counter);
    const day = (counter: string) => on(counter).find((r) => r.day === today)?.n ?? 0;
    const sizes = on('d1_bytes');
    // The usual is an average of the days before today that were counted, those with no failure too.
    const days = sizes.filter((r) => r.day < today).length;
    const usual = (counter: string) => on(counter).reduce((sum, r) => sum + (r.day < today ? r.n : 0), 0) / days;
    const runs = day('runs_ok') + day('runs_failed');
    const failures = day('runs_failed');
    const checks = day('browser');
    const most = LIMITS.browser_runs_all_per_day;
    const bytes = meta.size_after;
    const [first] = sizes;
    const span = first ? Math.round((Date.parse(today) - Date.parse(first.day)) / DAY_MS) : 0;
    const grew = first ? bytes - first.n : 0;

    const needs: Glance['needs'] = [];
    const mark = D1_MARKS.find((m) => bytes >= m.bytes);
    if (mark) needs.push({ text: `The database is at ${sizeWords(bytes)} of ${sizeWords(D1_BYTES)}. ${mark.next}`, to: null });
    if (checks >= most * 0.8) needs.push({ text: `${num(checks)} of today’s ${num(most)} app checks are used.`, to: null });
    for (const [what, n, avg, floor] of [
      ['script runs failed today', failures, usual('runs_failed'), FLOOR.failures],
      ['script runs today', runs, usual('runs_ok') + usual('runs_failed'), FLOOR.runs],
    ] as const)
      if (days && n >= floor && n > avg * FAR_ABOVE) needs.push({ text: `${num(n)} ${what}, usually ${num(Math.round(avg))}.`, to: null });

    return {
      value: sizeWords(bytes),
      of: `of the database’s ${sizeWords(D1_BYTES)}`,
      trend: span ? `${grew < 0 ? 'Shrank' : 'Grew'} ${sizeWords(Math.abs(grew))} in ${some(span, 'day')}` : 'Growth shows from tomorrow',
      part: Math.min(1, bytes / D1_BYTES),
      needs,
      rows: [
        { label: num(checks), detail: `of ${num(most)} app checks today` },
        { label: num(runs), detail: `script ${runs === 1 ? 'run' : 'runs'} today` },
        { label: num(failures), detail: `script ${failures === 1 ? 'run' : 'runs'} failed today` },
      ],
    };
  },

  async feedback(env, admin) {
    await asAdmin(env, admin);
    // The count comes with the newest, so the notes are read once.
    const { results } = await directory(env)
      .prepare(`SELECT *, COUNT(*) OVER () AS n FROM (${NOTES}) WHERE NOT done ORDER BY created DESC, id DESC LIMIT 2`)
      .all<AdminFeedback & { n: number }>();
    const n = results[0]?.n ?? 0;
    return {
      value: num(n),
      of: 'open',
      trend: '',
      needs: n
        ? [{ text: n === 1 ? '1 piece of feedback waits for you.' : `${num(n)} pieces of feedback wait for you.`, to: '/admin/feedback?show=open' }]
        : [],
      rows: results.map((f) => ({ label: start(f.text), detail: `${f.username || 'A removed account'}, ${f.from},`, at: f.created })),
    };
  },

  async invites(env, admin) {
    await asAdmin(env, admin);
    const { results } = await directory(env)
      .prepare(`SELECT i.note, i.expires, COUNT(*) OVER () AS n FROM invites i WHERE i.kind <> 'share' AND ${INVITES_SHOWN.open} ORDER BY i.rowid DESC LIMIT 2`)
      .all<Pick<InviteView, 'note' | 'expires'> & { n: number }>();
    return {
      value: num(results[0]?.n ?? 0),
      of: 'open',
      trend: '',
      needs: [],
      rows: results.map((i) => ({ label: i.note || 'No note', detail: 'Open until', at: i.expires })),
    };
  },

  async libraries(env, admin, served, find) {
    const { q } = asked(find);
    const [{ apps, waiting }, affected] = await Promise.all([libraries.counts(env, admin), libraries.affected(env, admin)]);
    return {
      items: [
        ...(waiting ? [{ id: `${some(waiting, 'file')} not read yet`, detail: 'So a count below may be low.' }] : []),
        // Counts alone, but for a version with a known problem: then each app on it too, by address.
        ...served.flatMap((id) => [
          { id, detail: `${some(apps[id] ?? 0, 'live app')}${affected[id] ? '. It has a known problem.' : ''}` },
          ...(affected[id] ?? []).map(({ address, reached }) => ({ id: address, detail: `On ${id}. ${reached ? 'A' : 'No'} notification went out.` })),
        ]),
      ].filter(({ id, detail }) => `${id} ${detail}`.toLowerCase().includes(q)),
      cursor: null,
    };
  },

  async keep(env, now) {
    const db = crossing(env, 'glance.keep');
    const { size_after } = (await db.prepare('SELECT 1').run()).meta;
    const until = now - SETTLED_MS;
    const since = "(SELECT n FROM usage WHERE app_id = 'all' AND day = 'once' AND counter = 'runs_until')";
    await db.batch([
      // Each run is read once, by the tick after it ended; the first tick ever reads its own day's. Trials are left out.
      db
        .prepare(
          `INSERT INTO usage (app_id, day, counter, n)
           SELECT 'all', date(started / 1000, 'unixepoch'), IIF(ok, 'runs_ok', 'runs_failed'), COUNT(*) FROM script_runs
           WHERE started >= COALESCE(${since}, ?2) AND started < ?1 AND dry_run = 0 GROUP BY 2, 3
           ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + excluded.n`,
        )
        .bind(until, Date.parse(dayOf(until))),
      // In the same batch, so that of two ticks at once each run is counted by one. It never goes back.
      db
        .prepare(
          `INSERT INTO usage (app_id, day, counter, n) VALUES ('all', 'once', 'runs_until', ?)
           ON CONFLICT (app_id, day, counter) DO UPDATE SET n = MAX(n, excluded.n)`,
        )
        .bind(until),
      ...(typeof size_after === 'number'
        ? [db.prepare("INSERT OR IGNORE INTO usage (app_id, day, counter, n) VALUES ('all', ?, 'd1_bytes', ?)").bind(dayOf(now), size_after)]
        : []),
    ]);
  },
};

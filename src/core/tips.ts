// Tips in a new person's first four weeks: which of eight is true of them now, told as a card on Home or, for five of
// them and only to someone who asked, as a notification in their daytime. At most 6 in 28 days, at
// least 64 hours apart, and notifications at least 7 days apart, in the order of `Tip` when more than one is true.
//
// Days are UTC days as src/core/week-one.ts counts them: the day the account was made is day 1. Everything a tip
// needs is read from rows that exist already (apps, the `opened` days in `usage`, agents, requests, routines, copy
// links, approvals), from whether Review mode is on or a report was sent, and from whether the note "How I like my apps"
// is empty: SQL says only that, and neither a report nor the note is ever selected. The facts of any number of owners
// are one statement, as src/core/attention.ts reads its reasons, and a plain function of those facts, the stored state
// and the time decides. Home (`next`) and the cron (`sweep`) both call it, so a card and a notification can never
// disagree.
//
// The state is one JSON text, `settings.tips`. Every change of it is one write that holds only while the text is still
// what was read, and only the call whose write changed a row counts the step and sends the push: two sweeps, or a sweep
// and Home, tell one tip once. If the Worker stops between the write and the push, the tip is lost and never doubled.
import { CoreError, type Owner, type Tip, type TipAnswer, type TipState, type TipView, type TipsCore } from '../contract';
import { appOrigin } from './apps';
import { attention } from './attention';
import { DEFAULT_GATES } from './auth';
import { tip as counted } from './counters';
import { crossing, directory, owned } from './db';
import { push } from './push';
import { OPEN_TODAY, turnstileReady, utcDayStart } from './signup';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** A tip is open for this long from `at`, and what it suggests counts as done if it is done in that time. */
const WINDOW = 72 * HOUR_MS;
/**
 * The next tip waits this long from the last one's `at` and from the week-one answer: 3 days, less 8 hours, so that a
 * notification at noon does not hold back the card of someone who opens Home in the morning 3 days later.
 */
const NEXT_AFTER = 64 * HOUR_MS;
/** An app is only asked to be put on a phone this long after it was made. */
const INSTALL_AFTER = 20 * HOUR_MS;
/** The last day of the account on which a tip is told or shown. */
const LAST_DAY = 28;
/** From this day nothing is kept: a tip told on the last day has been settled by then. */
const EMPTY_DAY = LAST_DAY + 4;
const MOST_TOLD = 6;
const MOST_PUSHED = 4;
/** A notification waits this long after the one before it. */
const PUSH_AFTER = 7 * DAY_MS;
/** Notifications one tick sends: the rest go on the next. */
const MOST_SENT = 50;
/** A lost race is read again this many times. */
const ATTEMPTS = 5;

const TIPS: readonly Tip[] = ['install', 'agent', 'unused', 'change', 'note', 'routine', 'friend', 'review'];
const ANSWERS: readonly TipAnswer[] = ['tapped', 'not_now'];
/** While the week-one question is open, only these are told, and only on days 2 and 3. */
const FIRST: readonly Tip[] = ['install', 'agent'];
/** Those that can be a notification. The cron passes over the others, which stay due and are told on Home. */
const PUSHED: readonly Tip[] = ['install', 'agent', 'change', 'routine', 'review'];

/** Those whose button opens the ask box with the words, which the iOS app does not have. */
const ASKS: readonly Tip[] = ['change', 'routine'];

const WORDS = {
  install: { title: 'Put your new app on your phone', body: 'Add it once and it opens like any other app.' },
  agent: { title: 'Make your app your own', body: 'Connect Claude, ChatGPT or another AI, then ask for any change.' },
  change: { title: 'Anything you’d change?', body: 'Tell your agent in your own words, and it changes your app.' },
  routine: { title: 'Let your agent look after your app', body: 'Ask it to look in once a week and tell you what stands out.' },
  review: { title: 'Show your agent what you mean', body: 'Turn on Review mode for your app and leave feedback with a picture of the screen.' },
};

type Told = NonNullable<TipState['told']>[number];

/** One of the owner's live apps, with what a tip reads of it. `days` are its `opened` UTC days, `YYYY-MM-DD`. */
interface App {
  id: string;
  slug: string;
  name: string;
  created: number;
  days: string[];
  published: number | null;
  requested: number | null;
  by_agent: 0 | 1;
  /** Whether the owner's agents may work with it: with the switch off, no tip suggests that one does. */
  agents: 0 | 1;
}

interface Facts {
  owner: Owner;
  username: string;
  created: number;
  removed: 0 | 1;
  suspended: 0 | 1;
  asked: number | null;
  /** The text of `settings.tips` as read, '{}' with no row: what the next write holds to. */
  tips: string;
  /** For each entry of `told`, in order, whether the thing it suggested was done within 72 hours of its `at`. */
  did: (0 | 1)[];
  agents: number;
  agents_ever: 0 | 1;
  any_app: 0 | 1;
  pending: 0 | 1;
  reviewed: 0 | 1;
  routines: 0 | 1;
  copies: 0 | 1;
  note_empty: 0 | 1;
  last_opened: string | null;
  device: 0 | 1;
  apps: App[];
}

type Row = Omit<Facts, 'did' | 'apps'> & { did: string; apps: string };

const dayOf = (at: number) => Math.floor(at / DAY_MS);
/** The UTC day a `YYYY-MM-DD` names, as a day since the epoch. */
const dayIndex = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
/** The account's day: the UTC day it was made is day 1. */
const dayNumber = (created: number, now: number) => dayOf(now) - dayOf(created) + 1;

// ---- the facts ---------------------------------------------------------------------------------------------------

// What was done within 72 hours of an entry's `at`. A day of `usage` counts when it overlaps the 72 hours; a row with a
// time counts when the time is inside them; the note and Review mode, which have no time, count only while the 72 hours
// last. `e` is the entry and `u` the owner.
const AT = "(e.value ->> 'at')";
const inside = (time: string) => `${time} >= ${AT} AND ${time} < ${AT} + ${WINDOW}`;
const opened = `EXISTS (SELECT 1 FROM apps a CROSS JOIN usage x ON x.app_id = a.id WHERE a.owner = u.id AND x.counter = 'opened'
    AND x.day >= date(${AT} / 1000, 'unixepoch') AND x.day <= date((${AT} + ${WINDOW} - 1) / 1000, 'unixepoch'))`;
const published = `EXISTS (SELECT 1 FROM app_versions v WHERE v.app_id = e.value ->> 'app_id' AND ${inside('v.published')})`;
const requested = `EXISTS (SELECT 1 FROM requests r WHERE r.app_id = e.value ->> 'app_id' AND r.owner = u.id AND ${inside('r.created')})`;
const reviewMode = 'EXISTS (SELECT 1 FROM apps a WHERE a.owner = u.id AND a.deleted IS NULL AND a.review_mode = 1)';
const DID = `CASE e.value ->> 'tip'
  WHEN 'install' THEN ${opened}
  WHEN 'agent' THEN EXISTS (SELECT 1 FROM agents g WHERE g.owner = u.id AND ${inside('g.created')})
  WHEN 'unused' THEN ${opened} OR ${published} OR ${requested}
    OR EXISTS (SELECT 1 FROM apps a WHERE a.id = e.value ->> 'app_id' AND a.owner = u.id AND ${inside('a.deleted')})
  WHEN 'change' THEN ${published} OR ${requested}
  WHEN 'note' THEN COALESCE(s.preferences != '' AND CAST(?1 AS INTEGER) < ${AT} + ${WINDOW}, 0)
  WHEN 'routine' THEN EXISTS (SELECT 1 FROM apps a CROSS JOIN routines r ON r.app_id = a.id WHERE a.owner = u.id AND ${inside('r.created')})
  WHEN 'friend' THEN EXISTS (SELECT 1 FROM apps a CROSS JOIN copies c ON c.app_id = a.id WHERE a.owner = u.id AND ${inside('c.created')})
  WHEN 'review' THEN (${reviewMode} AND CAST(?1 AS INTEGER) < ${AT} + ${WINDOW})
    OR EXISTS (SELECT 1 FROM requests r WHERE r.owner = u.id AND r.source = 'app' AND ${inside('r.created')})
  ELSE 0 END`;

// Each live app, once, with its opened days and the latest time a version of it went live and a request was made for
// it: a tip compares those with the day the app was first opened. `by_agent`: a version whose `published` is after its
// `created`, which an agent's draft has and a ready-made app or a copy, written and published in one step, has not.
const APPS = `SELECT json_group_array(json_object(
    'id', a.id, 'slug', a.slug, 'name', a.name, 'created', a.created, 'agents', a.agent_records,
    'days', json((SELECT json_group_array(x.day) FROM usage x WHERE x.app_id = a.id AND x.counter = 'opened')),
    'published', (SELECT MAX(v.published) FROM app_versions v WHERE v.app_id = a.id),
    'requested', (SELECT MAX(r.created) FROM requests r WHERE r.owner = u.id AND r.app_id = a.id),
    'by_agent', EXISTS (SELECT 1 FROM app_versions v WHERE v.app_id = a.id AND v.published > v.created)))
  FROM apps a WHERE a.owner = u.id AND a.deleted IS NULL AND a.live_version IS NOT NULL`;

// The apps are joined on the owner, so no owner's rows reach another's facts. CROSS JOIN is SQLite's way to say which
// table is read first: the owner's few apps, then their rows by app, and never the whole of `usage`. `preferences` is compared with
// '' and never selected. A native device counts while its session lasts, as src/core/apns.ts counts it.
const FACTS = (from: string, where: string) => `
SELECT u.id AS owner, u.username, u.created, u.removed IS NOT NULL AS removed, u.suspended IS NOT NULL AS suspended, u.week_one_asked AS asked,
  COALESCE(s.tips, '{}') AS tips,
  (SELECT json_group_array(${DID}) FROM json_each(COALESCE(s.tips, '{}'), '$.told') e) AS did,
  (SELECT COUNT(*) FROM agents g WHERE g.owner = u.id AND g.revoked IS NULL) AS agents,
  EXISTS (SELECT 1 FROM agents g WHERE g.owner = u.id) AS agents_ever,
  EXISTS (SELECT 1 FROM apps a WHERE a.owner = u.id AND a.deleted IS NULL) AS any_app,
  EXISTS (SELECT 1 FROM approvals p WHERE p.owner = u.id AND p.status = 'pending') AS pending,
  (${reviewMode} OR EXISTS (SELECT 1 FROM requests r WHERE r.owner = u.id AND r.source = 'app')) AS reviewed,
  EXISTS (SELECT 1 FROM apps a CROSS JOIN routines r ON r.app_id = a.id WHERE a.owner = u.id) AS routines,
  EXISTS (SELECT 1 FROM apps a CROSS JOIN copies c ON c.app_id = a.id WHERE a.owner = u.id) AS copies,
  (s.owner IS NULL OR s.preferences = '') AS note_empty,
  (SELECT MAX(x.day) FROM apps a CROSS JOIN usage x ON x.app_id = a.id WHERE a.owner = u.id AND x.counter = 'opened') AS last_opened,
  (EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.owner = u.id AND p.app_id IS NULL)
    OR EXISTS (SELECT 1 FROM native_push_devices d JOIN sessions n ON n.token_hash = d.session WHERE d.owner = u.id AND n.expires > CAST(?1 AS INTEGER))) AS device,
  (${APPS}) AS apps
FROM ${from}
WHERE ${where}
ORDER BY u.id`;

/** Asked for these owners, which Home does for one. The ids go in as one JSON text, as src/core/attention.ts sends them. */
const OWNERS = FACTS('users u LEFT JOIN settings s ON s.owner = u.id', 'u.id IN (SELECT value FROM json_each(?2))');
/**
 * The cron's: whoever has something to settle, a time zone to send in, or a state to empty, from `EMPTY_DAY` on. Nothing
 * is read for an account that holds no state, and one with only settled tips and no zone is read until then.
 */
const EVERYONE = FACTS(
  'settings s CROSS JOIN users u ON u.id = s.owner',
  `s.tips != '{}' AND (json_extract(s.tips, '$.zone') IS NOT NULL
  OR EXISTS (SELECT 1 FROM json_each(s.tips, '$.told') t WHERE t.value ->> 'result' IS NULL)
  OR CAST(?1 AS INTEGER) / ${DAY_MS} - u.created / ${DAY_MS} >= ${EMPTY_DAY - 1})`,
);

/** The two reads, for the test that neither walks a whole table. */
export const TIP_READS = [OWNERS, EVERYONE];

/** The facts of `owners`, or of everyone the cron has something for. One statement, whoever and however many. */
async function read(env: Env, owners: Owner[] | null, now: number): Promise<Facts[]> {
  const db = crossing(env, 'tips.facts');
  const rows = owners ? await db.prepare(OWNERS).bind(now, JSON.stringify(owners)).all<Row>() : await db.prepare(EVERYONE).bind(now).all<Row>();
  return rows.results.map((r) => ({ ...r, did: JSON.parse(r.did), apps: JSON.parse(r.apps ?? '[]') }));
}

/** Whether a stranger may join Handroll now: the door is open, has its Turnstile keys, and today's number is not reached. */
async function door(env: Env, now: number): Promise<boolean> {
  const row = await directory(env)
    .prepare(`SELECT open, daily_cap, ${OPEN_TODAY} AS joined FROM signup WHERE id = 1`)
    .bind(utcDayStart(now))
    .first<{ open: number; daily_cap: number; joined: number }>();
  return row?.open === 1 && turnstileReady(env) && row.joined < row.daily_cap;
}

// ---- the rule ----------------------------------------------------------------------------------------------------

/** An app with its first and last opened day, as days since the epoch. */
interface Seen extends App {
  n: number;
  first: number;
  last: number;
}

const seen = (app: App): Seen => {
  const days = app.days.map(dayIndex);
  return { ...app, n: days.length, first: Math.min(...days), last: Math.max(...days) };
};

/** Of the apps that fit, the one made last. */
const latest = <A extends { created: number }>(apps: A[]): A | undefined =>
  apps.reduce<A | undefined>((a, b) => (a && a.created >= b.created ? a : b), undefined);

interface Pick {
  tip: Tip;
  app: App | null;
}

/**
 * The first of the eight that is true of this owner now and has not been told, with the app it is about. `only` is the
 * tips the week-one question lets through while it is open. Each tip is the page's "Who", the apps that fit being those
 * the tip names: "opened on 3 days" is three different UTC days, the last within the past 3.
 */
function due(f: Facts, told: Told[], now: number, open: boolean, only: readonly Tip[]): Pick | null {
  const today = dayOf(now);
  const apps = f.apps.map(seen).filter((a) => a.n > 0);
  const recent = (days: number) => apps.filter((a) => a.n >= days && a.last >= today - 3);
  const agent = f.agents > 0;
  // When an app was last changed or asked about since the day it was first opened, 0 if never: a version that went live
  // on a later UTC day, which only an agent's does, or any request since that day began.
  const changed = (a: Seen) =>
    Math.max(
      a.published !== null && a.published >= (a.first + 1) * DAY_MS ? a.published : 0,
      a.requested !== null && a.requested >= a.first * DAY_MS ? a.requested : 0,
    );
  const fits = (tip: Tip): { app: App | null } | null => {
    const one = (list: App[]) => {
      const app = latest(list);
      return app ? { app } : null;
    };
    switch (tip) {
      case 'install':
        return f.last_opened !== null ? null : one(f.apps.filter((a) => a.created <= now - INSTALL_AFTER));
      case 'agent':
        return f.agents_ever ? null : !f.any_app ? { app: null } : one(recent(2));
      case 'unused':
        return f.last_opened !== null && dayIndex(f.last_opened) <= today - 7 ? one(apps) : null;
      case 'change':
        return agent && !told.some((t) => t.tip === 'agent') ? one(recent(3).filter((a) => !changed(a))) : null;
      case 'note':
        return agent && f.note_empty && f.apps.some((a) => a.by_agent) ? { app: null } : null;
      case 'routine':
        return agent && !f.routines ? one(recent(3).filter((a) => a.agents)) : null;
      case 'friend':
        return open && !f.copies ? one(recent(5)) : null;
      case 'review':
        // Opened on a day after that change, so they may have seen what came of it.
        return agent && !f.reviewed ? one(recent(1).filter((a) => a.agents && changed(a) && a.last > dayOf(changed(a)))) : null;
    }
  };
  for (const tip of TIPS) {
    if (!only.includes(tip) || told.some((t) => t.tip === tip)) continue;
    const fit = fits(tip);
    if (fit) return { tip, app: fit.app };
  }
  return null;
}

/** Whether this entry may still be answered, or shown again: not answered, not done, and under 72 hours old. */
const isOpen = (e: Told, now: number) => e.answer === undefined && e.result === undefined && now < e.at + WINDOW;

/** "Ignored": settled with no answer, or "Not now", and not done. A tip that reached no device was never seen. */
const ignored = (e: Told) => e.result !== 'did' && e.answer !== 'tapped' && !e.unreached && (e.answer === 'not_now' || e.result === 'did_not');

/** Whether a tip for the agents, not answered, is about an app whose agents were switched off since: it is not shown. */
const hidden = (f: Facts, e: Told) =>
  e.answer === undefined && (e.tip === 'routine' || e.tip === 'review') && f.apps.find((a) => a.id === e.app_id)?.agents === 0;

/** An entry whose thing is seen done, or whose 72 hours are over, is given its result. One hidden as they end is as one that
 * reached nobody, so it is not taken for ignored. Returns the steps it made, for the counts. */
function settle(f: Facts, told: Told[], now: number) {
  const steps: { tip: Tip; step: 'did' | 'did_not' }[] = [];
  const out = told.map((e, i) => {
    if (e.result) return e;
    const result = f.did[i] ? 'did' : now >= e.at + WINDOW ? 'did_not' : null;
    if (!result) return e;
    steps.push({ tip: e.tip, step: result });
    return { ...e, result, ...(result === 'did_not' && hidden(f, e) && { unreached: true as const }) } satisfies Told;
  });
  return { told: out, steps };
}

interface Plan {
  /** `told` after settling. */
  told: Told[];
  steps: { tip: Tip; step: 'did' | 'did_not' }[];
  /** The tip still open, which Home draws again. */
  open: Told | null;
  /** The tip to tell now. */
  pick: Pick | null;
}

/**
 * What this owner is to be told or shown now, from the facts, the state and the time: settles what can be settled, then
 * gives the open tip, or else the one now due. Whether something waits for them that matters more is asked after, by the
 * callers, since it costs a statement and most calls have no tip.
 * `may` is the tips the caller can tell.
 */
function plan(f: Facts, state: TipState, now: number, friend: boolean, may: readonly Tip[]): Plan {
  const { told, steps } = settle(f, state.told ?? [], now);
  const none: Plan = { told, steps, open: null, pick: null };
  const day = dayNumber(f.created, now);
  if (f.removed || f.suspended || state.off || day < 2 || day > LAST_DAY) return none;
  // While the week-one question is open it goes first: days 2 and 3 for the first two tips, and nothing on days 4 to 7,
  // a tip still open included. From day 8 it is as if it were closed.
  const question = f.asked === null && day <= 7;
  if (question && day >= 4) return none;
  const last = told.filter((e) => !hidden(f, e)).at(-1); // one that is not shown holds nothing back
  if (last && isOpen(last, now)) return { ...none, open: last.tip === 'friend' && !friend ? null : last };
  if (told.length >= MOST_TOLD || told.filter(ignored).length >= 2) return none;
  if ((last && now < last.at + NEXT_AFTER) || (f.asked !== null && now < f.asked + NEXT_AFTER)) return none;
  return { ...none, pick: due(f, told, now, friend, question ? FIRST : may) };
}

/** Something waits for the owner that matters more: an approval, or a live app that needs them. */
async function held(env: Env, f: Facts): Promise<boolean> {
  if (f.pending) return true;
  const ids = f.apps.map((a) => a.id);
  return ids.length > 0 && (await attention.forApps(env, f.owner, ids)).size > 0;
}

// ---- the state ---------------------------------------------------------------------------------------------------

/**
 * Writes `to` over `from`, the text as it was read, and says whether it changed a row: false means someone else wrote
 * first, and the caller reads again. An owner with no row of `settings` gets one, with the default rules, as
 * src/core/preferences.ts makes it; `from` is then '{}', which a row made meanwhile still holds unless it was written.
 */
async function swap(env: Env, owner: Owner, from: string, to: TipState): Promise<boolean> {
  const done = await owned(env, owner)
    .prepare('INSERT INTO settings (owner, gates, tips) VALUES (?1, ?2, ?3) ON CONFLICT (owner) DO UPDATE SET tips = excluded.tips WHERE settings.tips IS ?4')
    .bind(owner, JSON.stringify(DEFAULT_GATES), JSON.stringify(to), from)
    .run();
  return done.meta.changes === 1;
}

/** When the account was made and the state as stored. */
async function stateOf(env: Env, owner: Owner) {
  return crossing(env, 'tips.state')
    .prepare("SELECT u.created, COALESCE(s.tips, '{}') AS tips FROM users u LEFT JOIN settings s ON s.owner = u.id WHERE u.id = ?")
    .bind(owner)
    .first<{ created: number; tips: string }>();
}

const lost = () => new CoreError(409, 'conflict', 'Your tips changed just now. Look again and try once more.');

/** Counts what `settle` did, once its write took. */
const settled = (env: Env, owner: Owner, steps: Plan['steps']) => steps.forEach(({ tip, step }) => counted(env, owner, tip, step));

const entry = (pick: Pick, at: number, by: Told['by']): Told => ({ tip: pick.tip, ...(pick.app && { app_id: pick.app.id }), at, by });

/** What Home draws for a told entry; null when its app is gone, or it is hidden. */
function view(env: Env, f: Facts, told: Told): TipView | null {
  const app = told.app_id === undefined ? null : f.apps.find((a) => a.id === told.app_id);
  if (app === undefined || hidden(f, told)) return null;
  return {
    tip: told.tip,
    app: app && { id: app.id, slug: app.slug, name: app.name, url: appOrigin(env, app.slug, f.username) },
    agent: f.agents > 0,
  };
}

/** Whether `zone` is a time zone this runtime knows. */
function known(zone: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

const hours = new Map<string, Intl.DateTimeFormat>();

/** Whether it is from 10 in the morning to 6 in the evening in `zone`. */
function daytime(zone: string, now: number) {
  let format = hours.get(zone);
  if (!format) hours.set(zone, (format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' })));
  const hour = Number(format.formatToParts(now).find((p) => p.type === 'hour')?.value);
  return hour >= 10 && hour < 18;
}

/** What to send for a pick, or null when it may not be a notification: `unused`, `note`, `friend` and `agent` with no app. */
function words(pick: Pick) {
  const { tip, app } = pick;
  if (tip === 'agent' && app) return { ...WORDS.agent, url: '/settings?tip=agent#connect' };
  if ((tip === 'install' || tip === 'change' || tip === 'routine' || tip === 'review') && app) return { ...WORDS[tip], url: `/apps/${app.slug}?tip=${tip}` };
  return null;
}

/** Whether a notification of a tip may go now to someone told these: at most 4, 7 days apart, and none after one went unanswered. */
const pushable = (told: Told[], now: number) => {
  const pushed = told.filter((e) => e.by === 'push');
  return pushed.length < MOST_PUSHED && !pushed.some((e) => ignored(e) || now < e.at + PUSH_AFTER);
};

/** A push that reached no device is noted on its entry, so it is not tried again and is never counted as ignored. */
async function unreached(env: Env, owner: Owner, at: number) {
  for (let i = 0; i < ATTEMPTS; i++) {
    const row = await stateOf(env, owner);
    const state = JSON.parse(row?.tips ?? '{}') as TipState;
    if (!row || !state.told?.some((e) => e.at === at)) return;
    if (await swap(env, owner, row.tips, { ...state, told: state.told.map((e) => (e.at === at ? { ...e, unreached: true as const } : e)) })) return;
  }
}

/** Sends the notification of an entry just written, and counts it as sent or as one that reached no device. */
async function send(env: Env, owner: Owner, told: Told, pick: Pick) {
  const { title, body, url } = words(pick)!;
  let sent = 0;
  try {
    sent = (await push.send(env, owner, null, { title, body, url }, { ttl: 7200, urgency: 'normal' })).sent;
  } catch (error) {
    console.error('tip push failed', error);
  }
  if (sent > 0) return counted(env, owner, told.tip, 'push');
  counted(env, owner, told.tip, 'unreached');
  await unreached(env, owner, told.at);
}

/** One owner's turn in a tick: settles, empties from `EMPTY_DAY` on, and sends what is due while `room`. Answers whether it sent. */
async function turn(env: Env, f: Facts, now: number, friend: boolean, room: boolean): Promise<boolean> {
  // Nothing is kept from here on. This does not wait for the owner, who may be gone.
  if (dayNumber(f.created, now) >= EMPTY_DAY) {
    await swap(env, f.owner, f.tips, {});
    return false;
  }
  const state = JSON.parse(f.tips) as TipState;
  const p = plan(f, state, now, friend, PUSHED);
  // A notification only to someone who asked and has a device, in their daytime, for a tip that may be one.
  const pick =
    room && p.pick && state.zone && f.device && words(p.pick) && pushable(p.told, now) && daytime(state.zone, now) && !(await held(env, f)) ? p.pick : null;
  const told = pick && entry(pick, now, 'push');
  if (!p.steps.length && !told) return false;
  if (!(await swap(env, f.owner, f.tips, { ...state, told: [...p.told, ...(told ? [told] : [])] }))) return false;
  settled(env, f.owner, p.steps);
  if (!told) return false;
  await send(env, f.owner, told, pick);
  return true;
}

export const tips: TipsCore = {
  async choice(env, owner, now) {
    const row = await stateOf(env, owner);
    if (!row || dayNumber(row.created, now) > LAST_DAY) return null;
    const state = JSON.parse(row.tips) as TipState;
    return { on: !state.off, push: state.zone !== undefined };
  },

  async next(env, owner, now, ios = false) {
    const may = ios ? TIPS.filter((t) => !ASKS.includes(t)) : TIPS;
    now = Math.floor(now);
    for (let i = 0; i < ATTEMPTS; i++) {
      const [[f], friend] = await Promise.all([read(env, [owner], now), door(env, now)]);
      if (!f) return null;
      const state = JSON.parse(f.tips) as TipState;
      const p = plan(f, state, now, friend, may);
      // An open tip that asks for something waits for the browser.
      if (p.open && !may.includes(p.open.tip)) p.open = null;
      // What matters more is asked only when there is something to show or tell, and only then is anything told.
      const quiet = (p.open || p.pick) && (await held(env, f));
      const told = !quiet && p.pick ? entry(p.pick, now, 'card') : null;
      if (p.steps.length || told) {
        if (!(await swap(env, owner, f.tips, { ...state, told: [...p.told, ...(told ? [told] : [])] }))) continue;
        settled(env, owner, p.steps);
        if (told) counted(env, owner, told.tip, 'card');
      }
      const shown = quiet ? null : (told ?? p.open);
      return shown && view(env, f, shown);
    }
    return null;
  },

  async answer(env, owner, tip, answer, now) {
    if (!TIPS.includes(tip) || !ANSWERS.includes(answer))
      throw new CoreError(400, 'bad_request', `Send {tip, answer} with tip one of ${TIPS.join(', ')} and answer one of ${ANSWERS.join(', ')}`);
    for (let i = 0; i < ATTEMPTS; i++) {
      const row = await stateOf(env, owner);
      const state = JSON.parse(row?.tips ?? '{}') as TipState;
      const at = state.told?.findIndex((e) => e.tip === tip) ?? -1;
      if (!row || !state.told || at < 0 || !isOpen(state.told[at]!, now))
        throw new CoreError(409, 'conflict', 'That tip is not open: it was answered already, or it is done');
      if (await swap(env, owner, row.tips, { ...state, told: state.told.map((e, k) => (k === at ? { ...e, answer } : e)) }))
        return counted(env, owner, tip, answer);
    }
    throw lost();
  },

  async choose(env, owner, input, now) {
    const keys = Object.keys(input ?? {})
      .sort()
      .join(',');
    if (keys !== 'on,zone' || typeof input.on !== 'boolean' || (input.zone !== null && typeof input.zone !== 'string'))
      throw new CoreError(400, 'bad_request', 'Send {on, zone} with on true or false and zone a time zone or null');
    if (input.zone !== null && (input.zone.length > 100 || !known(input.zone)))
      throw new CoreError(422, 'invalid', 'zone is a time zone such as "America/Los_Angeles"', { field: 'zone' });
    for (let i = 0; i < ATTEMPTS; i++) {
      const row = await stateOf(env, owner);
      if (!row || dayNumber(row.created, now) > LAST_DAY) throw new CoreError(409, 'conflict', 'Tips are for the first four weeks of an account');
      const { off, zone, ...rest } = JSON.parse(row.tips) as TipState;
      // Off ends notifications with the cards; on again restores the cards only, and a zone is stored only when sent.
      const to: TipState = { ...rest, ...(!input.on && { off: true as const }), ...(input.on && input.zone !== null && { zone: input.zone }) };
      if (off === to.off && zone === to.zone) return;
      if (!(await swap(env, owner, row.tips, to))) continue;
      if (!off && to.off) counted(env, owner, '', 'off');
      return;
    }
    throw lost();
  },

  async sweep(env, now) {
    now = Math.floor(now);
    const [everyone, friend] = await Promise.all([read(env, null, now), door(env, now)]);
    let sends = 0;
    // One owner's trouble, such as an account removed since the read, is theirs alone: the others still get their turn.
    for (const f of everyone) {
      try {
        if (await turn(env, f, now, friend, sends < MOST_SENT)) sends++;
      } catch (error) {
        console.error('tips sweep failed for one owner', error);
      }
    }
  },
};

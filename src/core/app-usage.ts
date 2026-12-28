// The counts an app keeps about its own use, for its owner's agents to read in get_app and improve the app: the days
// and devices it was opened on, the writes the server refused, the searches that found nothing, and the uses its pages
// name with `handroll.count`. Each is a row of `usage` keyed by app, UTC day and count, holding labels only: a kind, a
// field and a code, never a value, a search's words or anything else a record holds. All SQL for them is here.
import { CoreError, LIMITS, type Actor, type AppUsage, type AppUsageCore } from '../contract';
import { keptFromAgents, readAccess } from './access';
import { appErrors } from './app-errors';
import { crossing, owned } from './db';
import { appNotFound, reaches } from './reach';

const DAY_MS = 86_400_000;
const PRUNE_BATCH = 500;
const NAME = /^[a-z0-9-]{1,32}$/;
const NAMES_PER_CALL = 20;
const MOST_PER_NAME = 10_000;

const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const invalid = (message: string) => new CoreError(422, 'invalid', message, { field: 'counts' });

/**
 * Adds `n` to the app's count `<type>:<label>` for the UTC day of `now`. A count the app does not have yet today is
 * added only while it has fewer than `LIMITS.usage_counters` of that type that day, so no page can grow its rows without
 * bound, and a page that names many uses cannot crowd out its refusals or empty searches.
 */
function add(env: Env, owner: string, appId: string, type: 'refused' | 'empty' | 'action', label: string, n: number, now: number) {
  return (
    owned(env, owner)
      .prepare(
        `INSERT INTO usage (app_id, day, counter, n) SELECT ?1, ?2, ?3, ?4
       WHERE EXISTS (SELECT 1 FROM usage WHERE app_id = ?1 AND day = ?2 AND counter = ?3)
          OR (SELECT count(*) FROM usage WHERE app_id = ?1 AND day = ?2 AND counter >= ?5 AND counter < ?6) < ?7
       ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + excluded.n`,
      )
      // `type:` up to `type;`, the next character, is every count of that type, read by the key's range.
      .bind(appId, dayOf(now), `${type}:${label}`, n, `${type}:`, `${type};`, LIMITS.usage_counters)
  );
}

/**
 * The statement that counts one more device opening the app today, for the batch that writes the first time in a UTC
 * day that a page of the app says it came into view on an installed device (`auth.opened`): it adds only when the
 * statement before it in the batch changed a row, so two requests from one device that race count once.
 */
export const openedStatement = (db: ReturnType<typeof crossing>, appId: string, now: number) =>
  db
    .prepare(
      `INSERT INTO usage (app_id, day, counter, n) SELECT ?1, ?2, 'opened', 1 WHERE changes() = 1
       ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + 1`,
    )
    .bind(appId, dayOf(now));

/**
 * The kind and the top-level field a refusal is counted under: only names the app's schema declares, since a page
 * chooses what it sends and an undeclared key (a map's key, a field that does not exist) can be what a record holds.
 */
async function labelsOf(env: Env, actor: Extract<Actor, { type: 'app' }>, appId: string, kind: unknown, field: unknown) {
  const access = actor.access ?? (await readAccess(env, actor.owner, appId));
  const def = access.kinds.find((k) => k.name === kind);
  if (!def) return { kind: '', field: '' };
  const top = typeof field === 'string' ? field.split('.')[0]! : '';
  const declared = Object.keys((def.schema as { properties?: Record<string, unknown> }).properties ?? {});
  return { kind: def.name, field: declared.includes(top) ? top : '' };
}

/** The `limit` rows with the highest count. */
const top = <T extends { count: number }>(rows: T[], limit = LIMITS.usage_counters) => rows.sort((a, b) => b.count - a.count).slice(0, limit);

/** What an installed app or a preview is shown of its own use: nothing. */
export const NO_USAGE: AppUsage = { errors: [], opened: { days: 0, devices: 0, last: null }, refused_writes: [], empty_searches: [], actions: {} };

export const appUsage: AppUsageCore = {
  async refused(env, actor, appId, kind, error) {
    if (actor.type !== 'app' || actor.appId !== appId) return;
    const labels = await labelsOf(env, actor, appId, kind, error.detail.field);
    await add(env, actor.owner, appId, 'refused', `${labels.kind}:${error.code}:${labels.field}`, 1, Date.now()).run();
  },

  async emptySearch(env, actor, appId, kind) {
    if (actor.type !== 'app' || actor.appId !== appId) return;
    // records.search has already refused a kind the app does not have.
    await add(env, actor.owner, appId, 'empty', kind ?? '', 1, Date.now()).run();
  },

  async count(env, actor, appId, counts) {
    if (actor.type !== 'app' && actor.type !== 'preview') throw new CoreError(403, 'forbidden', "Only the app's own pages count its uses");
    if (actor.appId !== appId) throw new CoreError(404, 'not_found', 'No such app');
    if (!counts || typeof counts !== 'object' || Array.isArray(counts)) throw invalid('counts is an object of names and numbers');
    const entries = Object.entries(counts as Record<string, unknown>);
    if (entries.length === 0 || entries.length > NAMES_PER_CALL) throw invalid(`counts holds 1 to ${NAMES_PER_CALL} names`);
    for (const [name, n] of entries) {
      if (!NAME.test(name)) throw invalid(`${JSON.stringify(name.slice(0, 40))} is not a name: up to 32 lowercase letters, digits and hyphens`);
      if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > MOST_PER_NAME)
        throw invalid(`counts.${name} is a whole number from 1 to ${MOST_PER_NAME}`);
    }
    // A preview is the agent trying the app: its uses are not the owner's.
    if (actor.type === 'preview') return;
    const now = Date.now();
    // One at a time in one batch, so each insert sees the rows the ones before it added when it checks the day's cap.
    await owned(env, actor.owner).batch(entries.map(([name, n]) => add(env, actor.owner, appId, 'action', name, n as number, now)));
  },

  async view(env, actor, appId, now = Date.now()) {
    const { owner } = actor;
    if (!reaches(actor, appId)) throw appNotFound(actor, 'No such app');
    const since = dayOf(now - (LIMITS.usage_days - 1) * DAY_MS);
    // With the app's agent switch off an agent is shown no page error and no use a page named: both are text a page
    // chooses, and so can carry what a member wrote. Only an agent asks whether it is.
    const kept =
      actor.type === 'agent' &&
      keptFromAgents(
        actor,
        (await owned(env, owner).prepare('SELECT agent_records FROM apps WHERE id = ? AND owner = ?').bind(appId, owner).first<number>('agent_records')) === 1,
      );
    const [errors, { results }] = await Promise.all([
      kept ? [] : appErrors.list(env, owner, appId),
      owned(env, owner)
        .prepare(
          `SELECT u.day, u.counter, u.n FROM usage u JOIN apps a ON a.id = u.app_id
           WHERE u.app_id = ? AND a.owner = ? AND u.day >= ? AND (u.counter = 'opened' OR u.counter LIKE 'refused:%' OR u.counter LIKE 'empty:%' OR u.counter LIKE 'action:%')`,
        )
        .bind(appId, owner, since)
        .all<{ day: string; counter: string; n: number }>(),
    ]);
    const usage: AppUsage = { errors, opened: { days: 0, devices: 0, last: null }, refused_writes: [], empty_searches: [], actions: {} };
    const refused = new Map<string, AppUsage['refused_writes'][number]>();
    const empty = new Map<string, AppUsage['empty_searches'][number]>();
    const actions = new Map<string, number>();
    for (const { day, counter, n } of results) {
      const [type, ...rest] = counter.split(':');
      if (type === 'opened') {
        usage.opened.days += 1;
        usage.opened.devices += n;
        if (!usage.opened.last || day > usage.opened.last) usage.opened.last = day;
      } else if (type === 'refused') {
        const [kind = '', code = '', ...field] = rest;
        const key = rest.join(':');
        const row = refused.get(key) ?? { kind, field: field.join(':'), code, count: 0 };
        row.count += n;
        refused.set(key, row);
      } else if (type === 'empty') {
        const kind = rest.join(':');
        const row = empty.get(kind) ?? { kind, count: 0 };
        row.count += n;
        empty.set(kind, row);
      } else if (!kept) {
        const name = rest.join(':');
        actions.set(name, (actions.get(name) ?? 0) + n);
      }
    }
    usage.refused_writes = top([...refused.values()]);
    usage.empty_searches = top([...empty.values()]);
    usage.actions = Object.fromEntries(top([...actions].map(([name, count]) => ({ name, count }))).map((a) => [a.name, a.count]));
    return usage;
  },

  async prune(env, now) {
    // Every app's rows: a crossing, as the cron is no one's.
    const done = await crossing(env, 'usage.prune')
      .prepare(`DELETE FROM usage WHERE rowid IN (SELECT rowid FROM usage WHERE day < ? LIMIT ${PRUNE_BATCH})`)
      .bind(dayOf(now - (LIMITS.usage_days - 1) * DAY_MS))
      .run();
    return done.meta.changes;
  },
};

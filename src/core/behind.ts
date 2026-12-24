import { waitUntil } from 'cloudflare:workers';
import { LIMITS, type Actor, type BehindCore } from '../contract';
import { distance, nextTime } from './cron';
import { crossing, owned } from './db';
import { push } from './push';

// A routine is work an agent does on its own schedule, and Handroll sees it only when the agent comes to the app for
// it. So Handroll keeps when that last happened, `routines.seen`, and tells the owner when a routine has gone a day
// past a time it was due with no visit. Where the rule could err it errs towards silence: a false notice sent to a
// phone teaches the owner to ignore the true one.
//
// The sign of life of a routine is the latest of `seen`, `since` (when its count last started
// again: a new cadence, a suspended owner let back, or the app's agents switched off or on) and `created`, so one that
// was just approved, given a faster cadence or claimed after days with nobody is counted from then. It is behind when
// `behind`, the time the sweep found it so, is later than that: a visit clears it, with nothing written to clear it.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** The sweep runs on the first tick of an hour: the cron ticks every five minutes on the clock (wrangler.jsonc). */
const TICK = 5 * MINUTE;
/** An agent may start early: Claude's cloud scheduler moves a round time up to 29 minutes earlier. A visit that much before a time is for it. */
const EARLY = 30 * MINUTE;
/** A day, the hour a day gains when the clocks go back, and an hour for an agent that starts late. */
const WAIT = 26 * HOUR;
/** Names are cut so that a notification is within its limits: 80 characters of title and 240 of body. */
export const NAME = 40;

/** The latest sign of life of a routine, in SQL: `t` is the routine's table or alias. */
const sign = (t: string) => `MAX(COALESCE(${t}.seen, 0), COALESCE(${t}.since, 0), ${t}.created)`;
/** Whether a routine is behind, in SQL: the sweep marked it and nothing has come for it since. */
export const behindSql = (t: string) => `(${t}.behind IS NOT NULL AND ${t}.behind > ${sign(t)})`;

type Cadence = { cron: string; tz: string };

type Judged = {
  id: string;
  owner: string;
  app_id: string;
  agent_id: string;
  name: string;
  cadence: string;
  seen: number | null;
  since: number | null;
  created: number;
  agent: string;
  app: string;
  slug: string;
};

/** The text, or its start and an ellipsis when it is longer. Never a broken character, though a joined emoji or a flag can lose a part. */
export const cut = (text: string, chars: number) => (text.length > chars ? `${text.slice(0, chars - 1).replace(/[\uD800-\uDBFF]$/, '')}…` : text);

/** When the routine falls behind: 26 hours after the first of its times more than 30 minutes after its last sign of life. */
function behindFrom(r: Pick<Judged, 'cadence' | 'seen' | 'since' | 'created'>): number {
  const { cron, tz } = JSON.parse(r.cadence) as Cadence;
  const last = Math.max(r.seen ?? 0, r.since ?? 0, r.created);
  return nextTime(cron, tz, last + EARLY) + WAIT;
}

/** "Dec 18", on the clock of the routine's own zone. */
const day = (time: number, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric' }).format(time);

/** The notification for the routines of one agent that fell behind, the one that fell behind first leading. */
function notice(group: Judged[]) {
  const [first] = group;
  const agent = cut(first!.agent, NAME);
  const name = `“${cut(first!.name, NAME)}”`;
  const url = group.every((r) => r.app_id === first!.app_id) ? `/apps/${first!.slug}` : '/';
  if (group.length > 1)
    return {
      title: `${group.length} routines may have stopped`,
      body: `${agent} has not come for ${name} and ${group.length - 1} more. Tap to see what to do.`,
      url,
    };
  const since = first!.seen === null ? 'in over a day' : `since ${day(first!.seen, (JSON.parse(first!.cadence) as Cadence).tz)}`;
  return {
    title: `${name} may have stopped`,
    body: `${agent} has not opened ${cut(first!.app, NAME)} for it ${since}. Tap to see what to do.`,
    url,
  };
}

export const behind: BehindCore = {
  async came(env, actor, appId, opened, now) {
    const db = owned(env, actor.owner);
    const { results } = await db
      .prepare(
        `SELECT id, cadence, seen FROM routines WHERE app_id = ? AND owner = ? AND agent_id = ? AND cadence IS NOT NULL LIMIT ${LIMITS.routines_per_app}`,
      )
      .bind(appId, actor.owner, actor.id)
      .all<{ id: string; cadence: string; seen: number | null }>();
    if (!results.length) return;
    // A record call of a prompt that carries its own instructions counts once an hour: the writes of one routine's run
    // would otherwise be credited to the next routine of the app.
    if (!opened && results.some((r) => r.seen !== null && now - r.seen < HOUR)) return;
    const near = results.flatMap((r) => {
      try {
        const { cron, tz } = JSON.parse(r.cadence) as Cadence;
        return [{ id: r.id, away: distance(cron, tz, now) }];
      } catch (error) {
        console.error('behind.came: a stored cadence cannot be read', r.id, error);
        return [];
      }
    });
    if (!near.length) return;
    const closest = Math.min(...near.map((r) => r.away));
    // Two equally close are both counted; a routine another agent has taken since the read is not.
    await db
      .prepare('UPDATE routines SET seen = ?1 WHERE owner = ?2 AND agent_id = ?3 AND id IN (SELECT value FROM json_each(?4))')
      .bind(now, actor.owner, actor.id, JSON.stringify(near.filter((r) => r.away === closest).map((r) => r.id)))
      .run();
  },

  async sweep(env, now) {
    if (now % HOUR >= TICK) return 0;
    const db = crossing(env, 'behind.sweep');
    // Every owner's held, scheduled routines of a live app: the tick knows no owner. Not of an app whose agents are
    // switched off: they cannot reach its records, so a routine may not come and its owner chose that. An agent can still
    // publish it or send its notifications. Its count starts again with the switch (src/core/sharing.ts). Nor those of a
    // paused agent, whose owner was told of the pause: their count starts again when it is over (src/core/reads.ts).
    const { results } = await db
      .prepare(
        `SELECT r.id, r.owner, r.app_id, r.agent_id, r.name, r.cadence, r.seen, r.since, r.created, g.name AS agent, a.name AS app, a.slug
         FROM routines r
         JOIN agents g ON g.id = r.agent_id AND g.owner = r.owner AND g.paused IS NULL
         JOIN apps a ON a.id = r.app_id AND a.deleted IS NULL AND a.live_version IS NOT NULL AND a.agent_records = 1
         JOIN users u ON u.id = r.owner AND u.suspended IS NULL AND u.removed IS NULL
         WHERE r.agent_id IS NOT NULL AND r.cadence IS NOT NULL AND NOT ${behindSql('r')}`,
      )
      .all<Judged>();
    const fresh = new Map<string, { at: number; routine: Judged }[]>();
    for (const routine of results) {
      let at: number;
      try {
        at = behindFrom(routine);
      } catch (error) {
        console.error('behind.sweep: a stored cadence cannot be read', routine.id, error);
        continue;
      }
      if (now >= at) fresh.set(routine.agent_id, [...(fresh.get(routine.agent_id) ?? []), { at, routine }]);
    }
    if (!fresh.size) return 0;

    // One update for each agent, holding only for the rows as they were read: still held by it, not behind, with the
    // same `seen` and `since`. A second sweep at the same time changes nothing, and a routine its agent came for
    // between the read and the write is left out, of the mark and of the notice.
    const agents = [...fresh.keys()];
    const written = await db.batch<{ id: string }>(
      agents.map((agent) =>
        db
          .prepare(
            `UPDATE routines SET behind = ?1
             WHERE agent_id = ?2 AND NOT ${behindSql('routines')}
               AND EXISTS (SELECT 1 FROM json_each(?3) j
                           WHERE j.value ->> 'id' = routines.id AND (j.value ->> 'seen') IS routines.seen AND (j.value ->> 'since') IS routines.since)
             RETURNING id`,
          )
          .bind(now, agent, JSON.stringify(fresh.get(agent)!.map(({ routine }) => ({ id: routine.id, seen: routine.seen, since: routine.since })))),
      ),
    );
    const marked = new Set(written.flatMap((w) => w.results.map((r) => r.id)));
    const changed = agents.filter((agent) => fresh.get(agent)!.some(({ routine }) => marked.has(routine.id)));
    if (!changed.length) return 0;

    // An agent that was already behind on another routine, and has come for nothing since, is simply still gone: the
    // owner was told then.
    const told = new Set(
      (
        await db
          .prepare(
            `SELECT DISTINCT e.agent_id AS id FROM routines e
             WHERE e.agent_id IN (SELECT value FROM json_each(?1)) AND e.behind < ?2 AND ${behindSql('e')}
               AND NOT EXISTS (SELECT 1 FROM routines o WHERE o.agent_id = e.agent_id AND o.seen > e.behind)`,
          )
          .bind(JSON.stringify(changed), now)
          .all<{ id: string }>()
      ).results.map((r) => r.id),
    );
    // The routines are marked before anyone is told, and a notice is sent at most once: if this stops in between, the
    // owner is not told, since a repeated notice is worse.
    await Promise.all(
      changed
        .filter((agent) => !told.has(agent))
        .map(async (agent) => {
          const group = fresh
            .get(agent)!
            .filter(({ routine }) => marked.has(routine.id))
            .sort((a, b) => a.at - b.at || a.routine.name.localeCompare(b.routine.name))
            .map(({ routine }) => routine);
          try {
            await push.send(env, group[0]!.owner, null, notice(group), { urgency: 'normal' });
          } catch (error) {
            console.error('behind.sweep: the notice was not sent', error);
          }
        }),
    );
    return marked.size;
  },
};

/**
 * Notes that the agent came to an app, for a tool of the MCP server to call. The write is kept alive with `waitUntil`, so
 * the call neither waits for it nor fails with it, and a failure is logged. `opened` is true for `get_app` alone.
 */
export const visit = (env: Env, actor: Extract<Actor, { type: 'agent' }>, appId: string, opened: boolean) =>
  waitUntil(behind.came(env, actor, appId, opened, Date.now()).catch((error) => console.error('behind.came failed', error)));

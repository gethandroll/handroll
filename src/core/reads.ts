// How much of an owner's Handroll their connected agents read, and the pause of one that reads far more than agents do.
//
// The unit is a read: one record, or 2,000 characters of an answer, whichever makes more of it (src/mcp/counted.ts). The
// counts are rows of `usage` under `owner:<owner id>`, one for each agent, hour and app, named
// `reads:<agent id>:<resumed>:<hour>:<app slug>`; the slug is empty for what is not an app's records. An hour is one of
// the clock and a day one of UTC, so both start again by themselves.
//
// Reading the same records again tells an agent nothing new, and a routine may read its whole app every hour. So an
// app's records count, in each hour and each day, for no more than the app holds, and so do its files, named
// `<app slug>/files`. It takes a read of all the app's records, so it is worked out only once the plain count nears a
// limit, and kept for a minute.
//
// A count that fails is logged and the agent gets its answer: these limits hold back a sign-in in the wrong hands, and a
// fault here must not stop an honest one.
import { waitUntil } from 'cloudflare:workers';
import { CoreError, LIMITS, type Actor, type FreshAssertion } from '../contract';
import { superHost } from '../host';
import { auth, freshTouch, originOf } from './auth';
import { NAME, cut } from './behind';
import { owned } from './db';
import { push } from './push';

type Agent = Extract<Actor, { type: 'agent' }>;

/** How long an agent has only the limit of a day once its owner lets it go on: as long whatever the time of day in UTC. */
const LIFT_MS = 24 * 3_600_000;

/** Whose limit paused an agent, as `agents.paused` has it: its own, or that of all the owner's agents together. */
export type Limit = 'own' | 'all';

/** Everything the owner reads about a paused agent, in one place: the notification, Home's line, and its card in Settings. */
export const pausedWords = (name: string, limit: Limit) => ({
  title: `${cut(name, NAME)} is paused`,
  ...(limit === 'own'
    ? {
        body: 'It read far more from your Handroll than agents usually do. Tap to let it go on or disconnect it.',
        home: `${name} is paused: it read far more than usual`,
        card: 'Paused: it read far more than agents usually do. If you asked for something big, let it go on. If not, disconnect it.',
      }
    : {
        body: 'Your agents together read far more than usual. Tap to let it go on or disconnect it.',
        home: `${name} is paused: your agents read far more than usual`,
        card: 'Paused: your agents together read far more than usual. If you asked for something big, let it go on. If not, disconnect it.',
      }),
  yes: 'Let it go on',
  cancelled: 'it is still paused',
});

/**
 * What a paused agent is told, whatever it calls. `done`: the call that took it past its limit was carried out, and only
 * its answer is kept back.
 */
export function agentPaused(env: Env, limit: Limit, done = false) {
  const url = `${originOf(superHost(env))}/settings`;
  const why = limit === 'own' ? 'it read far more than agents usually do' : "the user's agents together read far more than usual";
  return new CoreError(
    403,
    'paused',
    `The user's Handroll has paused this agent, because ${why}. No tool works until the user lets it go on. Tell them, and give them this link: ${url} . Do not try again before they have.${done ? ' This last call was carried out; only its answer is kept back.' : ''}`,
    { url },
  );
}

/** What an agent past four fifths of a limit reads beside an answer. */
const near = (limit: Limit) =>
  `Note from Handroll: ${limit === 'own' ? 'this agent has read most of what an agent may read in an hour or a day' : "the user's agents together have read most of what they may read in a day"}. Past that, Handroll pauses this agent until the user lets it go on. Read only what you need: search_app_records finds records by their words, and list_app_records gives the most recently changed first.`;
const NEAR_SHARE = 0.8;

/**
 * An answer of fewer reads than this is not written each time: it is counted as this many, with the chance that makes
 * the count right on average. So reading records one at a time costs a write in twenty calls, and an agent's hour is
 * known to within a few hundred reads.
 */
const CHUNK = 20;

type Row = { agent: string; resumed: number; hour: string; app: string; n: number };

/** The reads in `rows`, each agent's of each app at most what `sizes` says the app holds; in full for an app it does not name. */
function total(rows: Row[], sizes?: Map<string, number>) {
  const sums = new Map<string, { app: string; n: number }>();
  for (const { agent, resumed, app, n } of rows) {
    const key = `${agent}:${resumed}:${app}`;
    sums.set(key, { app, n: n + (sums.get(key)?.n ?? 0) });
  }
  return [...sums.values()].reduce((sum, { app, n }) => sum + Math.min(n, sizes?.get(app) ?? n), 0);
}

/** What the last owner's counted apps held, by what `usage` names them, so that answers close together read their records once. */
let held: { key: string; at: number; sizes: Map<string, number> } | undefined;

async function sizesOf(env: Env, owner: string, rows: Row[], now: number) {
  const apps = JSON.stringify([...new Set(rows.map((r) => r.app))].sort());
  const key = `${owner}:${apps}`;
  if (held?.key === key && Math.abs(now - held.at) < 60_000) return held.sizes;
  // Every record of an app, the trash too, as list_app_records would count them at the most; and the files of its draft
  // and its live version.
  const { results } = await owned(env, owner)
    .prepare(
      `SELECT a.slug AS app, SUM(1 + length(r.data) / ${LIMITS.read_chars}.0) AS n FROM apps a JOIN records r ON r.app_id = a.id
       WHERE a.owner = ?1 AND a.deleted IS NULL AND a.slug IN (SELECT value FROM json_each(?2)) GROUP BY a.id
       UNION ALL
       SELECT app, SUM(size) / ${LIMITS.read_chars}.0 FROM (
         SELECT DISTINCT a.slug || '/files' AS app, f.blob, f.size FROM apps a JOIN app_files f ON f.app_id = a.id AND f.version IN (a.live_version, a.draft_version)
         WHERE a.owner = ?1 AND a.deleted IS NULL AND a.slug || '/files' IN (SELECT value FROM json_each(?2))
       ) GROUP BY app`,
    )
    .bind(owner, apps)
    .all<{ app: string; n: number }>();
  held = { key, at: now, sizes: new Map(results.map((r) => [r.app, r.n])) };
  return held.sizes;
}

export const reads = {
  /**
   * Counts an answer of `n` reads before the agent gets it. `app` is what it is of: an app's records by its slug, its
   * files as `<slug>/files`, '' for anything else. `paused` is the limit that was passed, and the refusal is given in the
   * answer's place; `note` goes with the answer when one is near. Calls sent together are counted one after the other by
   * the database, so they cannot pass a limit together.
   */
  async count(env: Env, actor: Pick<Agent, 'owner' | 'id' | 'name'>, n: number, app: string, now = Date.now()): Promise<{ paused?: Limit; note?: string }> {
    if (n < CHUNK) {
      if (Math.random() * CHUNK >= n) return {};
      n = CHUNK;
    }
    try {
      const db = owned(env, actor.owner);
      const [day, hour] = [new Date(now).toISOString().slice(0, 10), new Date(now).toISOString().slice(11, 13)];
      const [, state, counted] = await db.batch<never>([
        db
          .prepare(
            `INSERT INTO usage (app_id, day, counter, n)
             SELECT 'owner:' || owner, ?3, 'reads:' || id || ':' || COALESCE(resumed, 0) || ':' || ?4, ?5 FROM agents WHERE id = ?1 AND owner = ?2 AND paused IS NULL
             ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + excluded.n`,
          )
          .bind(actor.id, actor.owner, day, `${hour}:${app}`, Math.ceil(n)),
        db.prepare('SELECT paused, COALESCE(resumed, 0) AS resumed FROM agents WHERE id = ? AND owner = ?').bind(actor.id, actor.owner),
        db
          .prepare("SELECT counter, n FROM usage WHERE app_id = ? AND day = ? AND counter >= 'reads:' AND counter < 'reads;'")
          .bind(`owner:${actor.owner}`, day),
      ]);
      const [agent] = state!.results as { paused: Limit | null; resumed: number }[];
      if (!agent) return {};
      // Another of its calls paused it while this one ran.
      if (agent.paused !== null) return { paused: agent.paused };
      const all = (counted!.results as { counter: string; n: number }[]).map(({ counter, n }): Row => {
        const [, id, resumed, hour, app] = counter.split(':') as [string, string, string, string, string];
        return { agent: id, resumed: Number(resumed), hour, app, n };
      });
      const mine = all.filter((r) => r.agent === actor.id && r.resumed === agent.resumed);
      // For a day from when its owner let it go on, an agent has only the limit of a day: the owner said that what it does
      // is big, and it would meet the limit of an hour again at the same place. The limit of all the owner's agents
      // holds back one that connects again and again, and leaves alone an agent that read little itself.
      const lifted = now - agent.resumed < LIFT_MS;
      const shares = (sizes?: Map<string, number>) => {
        const today = total(mine, sizes);
        const inHour = lifted
          ? 0
          : total(
              mine.filter((r) => r.hour === hour),
              sizes,
            );
        return {
          own: Math.max(inHour / LIMITS.agent_reads_per_hour, today / LIMITS.agent_reads_per_day),
          all: !lifted && today > LIMITS.agent_reads_small ? total(all, sizes) / LIMITS.user_reads_per_day : 0,
        };
      };
      /** The limit of which more than `share` is used, its own first. */
      const past = ({ own, all }: ReturnType<typeof shares>, share: number): Limit | null => (own > share ? 'own' : all > share ? 'all' : null);
      if (!past(shares(), NEAR_SHARE)) return {};
      const used = shares(await sizesOf(env, actor.owner, all, now));
      const limit = past(used, 1);
      if (!limit) {
        const close = past(used, NEAR_SHARE);
        return close ? { note: near(close) } : {};
      }
      const done = await db
        .prepare('UPDATE agents SET paused = ? WHERE id = ? AND owner = ? AND paused IS NULL AND COALESCE(resumed, 0) = ?')
        .bind(limit, actor.id, actor.owner, agent.resumed)
        .run();
      // Whichever call paused it tells the owner, so they are told once.
      if (done.meta.changes) {
        const { title, body } = pausedWords(actor.name, limit);
        waitUntil(
          Promise.all([push.send(env, actor.owner, null, { title, body, url: '/settings' }), auth.endGitTokens(env, actor.owner, actor.id)]).catch((error) =>
            console.error('reads: the owner was not told of a pause', error),
          ),
        );
      }
      return { paused: limit };
    } catch (error) {
      console.error('reads.count failed', error);
      return {};
    }
  },

  /**
   * The owner lets a paused agent go on: for 24 hours it has only the limit of a day, counted from none, and the
   * silence of the routines it does is counted from now (src/core/behind.ts). It takes a fresh touch of a passkey: an
   * agent may be driving the browser the owner is signed in with. An agent that is not paused is left as it is, its count
   * too.
   */
  async resume(env: Env, actor: Actor, agentId: string, assertion: FreshAssertion | undefined, now = Date.now()) {
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can let a paused agent go on');
    await freshTouch(env, actor.owner, assertion);
    const db = owned(env, actor.owner);
    await db.batch([
      db.prepare('UPDATE agents SET paused = NULL, resumed = ?1 WHERE id = ?2 AND owner = ?3 AND paused IS NOT NULL').bind(now, agentId, actor.owner),
      db.prepare('UPDATE routines SET since = ?1 WHERE agent_id = ?2 AND owner = ?3 AND changes() > 0').bind(now, agentId, actor.owner),
    ]);
  },
};

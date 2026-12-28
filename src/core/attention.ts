import retiring from '../../client/lib/retiring.json' with { type: 'json' };
import type { AttentionCore, AttentionReason, RetiringLibraries } from '../contract';
import { behindSql } from './behind';
import { crossing, directory, type Batchable, type Handle } from './db';
import { READ } from './library-sql';
import { billingOn, lockedSql } from './plan-sql';

// Why an app needs its owner, read from what the tables already hold: nothing about it is stored.
//
// One statement answers for any number of apps. The ids go in as one JSON text read with json_each, since D1 binds
// at most 100 parameters a statement. Only a live app can need anything, and only one whose live version holds
// script.js can need anything of its script: a script that is not live runs nothing, whatever its grants and keys.
//
// "Missing" and "lapsed" mean what the check of a proposed grant means: the owner has no key of that name saved for
// that host, or has one whose service has stopped accepting it (`broken`). Keys are joined on the app's own owner,
// so one owner's keys never raise or clear another's reasons.
//
// With billing on, an app the owner's plan has no room for is `locked` (src/core/plans.ts), and an app of a free account
// that nobody opened for a while is `asleep` (src/core/idle.ts). Either holds its script's schedule and record triggers.
//
// A routine nobody holds is work the owner expects and no agent does, script or no script: one reason each, by name.
// So is one whose agent holds it and has stopped coming for it (src/core/behind.ts), in the same place and by the same name:
// one term reads both, since D1 allows five terms in one compound SELECT and this has them. A routine nobody holds is
// unheld, whatever its `behind` says. An app whose agents are switched off raises neither.
//
// A notification that reached no device (a script's or an agent's) holds until one is sent, or until a device turns the
// app's notifications on. Those devices are the directory's rows, so a second statement drops the reason for any app
// that has one now.
//
// Each app is read once, in `app`, with its script's row. Its reasons are then looked up from that one row: a UNION
// ALL whose branches each began from the apps would read every app again in each branch (five times over, with the
// same lookups in `apps`, `app_files` and `scripts`), which is what this shape avoids. The branches sit inside a
// subquery of `app`'s row, and json_each turns what they found back into rows.
//
// `rank` puts the reasons in the order of `AttentionReason`, `ord` the hosts in the order of the grants, and
// `routine` the routines in the order of their names. `agent` and `seen` are a routine that is behind's.
const REASONS = `
WITH app AS (
  SELECT a.id, a.owner, a.agent_records AS agents, s.app_id IS NOT NULL AS set_up, s.paused, s.grants,
         EXISTS (SELECT 1 FROM app_files f WHERE f.app_id = a.id AND f.version = a.live_version AND f.path = 'script.js') AS live_script
  FROM json_each(?1) i
  JOIN apps a ON a.id = i.value AND a.deleted IS NULL AND a.live_version IS NOT NULL AND (?2 IS NULL OR a.owner = ?2)
  LEFT JOIN scripts s ON s.app_id = a.id
)
SELECT app.id, r.value ->> 'reason' AS reason, r.value ->> 'secret' AS secret, r.value ->> 'host' AS host, r.value ->> 'routine' AS routine,
       r.value ->> 'agent' AS agent, r.value ->> 'seen' AS seen
FROM app, json_each((
  SELECT json_group_array(json_object('rank', rank, 'ord', ord, 'reason', reason, 'secret', secret, 'host', host, 'routine', routine, 'agent', agent, 'seen', seen)) FROM (
    SELECT 0 AS rank, 0 AS ord, 'script_stopped' AS reason, NULL AS secret, NULL AS host, NULL AS routine, NULL AS agent, NULL AS seen
      WHERE app.live_script AND app.paused IS NOT NULL
        AND (SELECT e.after ->> 'reason' FROM events e WHERE e.app_id = app.id AND e.action = 'script.pause' ORDER BY e.id DESC LIMIT 1) = 'failures'
    UNION ALL
    SELECT CASE WHEN k.owner IS NULL THEN 1 ELSE 2 END, CAST(h.key AS INTEGER),
           CASE WHEN k.owner IS NULL THEN 'script_needs_key' ELSE 'connection_lapsed' END, h.value ->> 'secret', h.value ->> 'host', NULL, NULL, NULL
      FROM json_each(app.grants, '$.hosts') h
      LEFT JOIN connector_keys k ON k.owner = app.owner AND k.name = h.value ->> 'secret' AND k.host = h.value ->> 'host'
      WHERE app.live_script AND h.value ->> 'secret' IS NOT NULL AND (k.owner IS NULL OR k.broken IS NOT NULL)
    UNION ALL
    SELECT 3, 0, 'script_not_set_up', NULL, NULL, NULL, NULL, NULL WHERE app.live_script AND NOT app.set_up
    UNION ALL
    SELECT 4, 0, CASE WHEN rt.agent_id IS NULL THEN 'routine_unheld' ELSE 'routine_behind' END, NULL, NULL, rt.name, g.name, rt.seen
      FROM routines rt LEFT JOIN agents g ON g.id = rt.agent_id AND g.owner = rt.owner
      WHERE app.agents AND rt.app_id = app.id AND rt.owner = app.owner AND (rt.agent_id IS NULL OR ${behindSql('rt')})
    UNION ALL
    SELECT 5, 0, 'notify_reaches_no_device', NULL, NULL, NULL, NULL, NULL
      WHERE (SELECT e.action FROM events e WHERE e.app_id = app.id AND e.action IN ('app.notify', 'app.notify_unreached') ORDER BY e.id DESC LIMIT 1)
        = 'app.notify_unreached'
  )
)) r
ORDER BY r.value ->> 'rank', r.value ->> 'ord', r.value ->> 'routine'`;

// The plan's two reasons, last in the order, in a statement of their own: D1 allows five terms in one compound SELECT,
// and REASONS has five.
const PLAN_REASONS = `
SELECT a.id, ${lockedSql('a', '?3')} AS locked, a.idle IS NOT NULL AS asleep
FROM json_each(?1) i
JOIN apps a ON a.id = i.value AND a.deleted IS NULL AND a.live_version IS NOT NULL AND (?2 IS NULL OR a.owner = ?2)`;

// The pages of an app's live version keep failing: the errors last seen within 7 days were seen 3 times or more in
// all. Each holds how many times it was ever seen, so one that repeats raises this alone. One only its previews met is no
// fault of the live app, and a write that lost to a newer one (client/client.js reports it as `Queued write refused:
// 409 ...`) is not a fault: both are left out. Read by the index on (app_id, last), each app once. Only the owner's own
// list asks: what blocks a script does not depend on it.
const PAGES_FAILING = `
SELECT a.id
FROM json_each(?1) i
JOIN apps a ON a.id = i.value AND a.deleted IS NULL AND a.live_version IS NOT NULL AND a.owner = ?2
WHERE (SELECT SUM(e.count) FROM app_errors e
       WHERE e.app_id = a.id AND e.version = a.live_version AND NOT e.preview AND e.last >= ?3 AND e.message NOT GLOB 'Queued write refused: 409*') >= 3`;

const RETIRING: RetiringLibraries = retiring;

// The retiring libraries the live version of each app names. What a file names is no owner's, so this is a crossing, but
// it reads one owner's apps. Asked only while something is retiring, and only for the owner's own list: it holds back no
// script, since the app goes on working.
const LIBRARIES = `
SELECT DISTINCT a.id, j.value AS library
FROM json_each(?1) i
JOIN apps a ON a.id = i.value AND a.deleted IS NULL AND a.live_version IS NOT NULL AND a.owner = ?2
JOIN app_files f ON f.app_id = a.id AND f.version = a.live_version AND ${READ}
JOIN blob_libraries l ON l.blob = f.blob
JOIN json_each(l.ids) j ON j.value IN (SELECT value FROM json_each(?3))`;

/** The apps that need a safety update, each with its one reason. */
async function unsafe(env: Env, owner: string, appIds: string[]) {
  const out = new Map<string, AttentionReason[]>();
  const ids = Object.keys(RETIRING);
  if (!ids.length) return out;
  const { results } = await crossing(env, 'attention.libraries')
    .prepare(LIBRARIES)
    .bind(JSON.stringify(appIds), owner, JSON.stringify(ids))
    .all<{ id: string; library: string }>();
  for (const appId of new Set(results.map((r) => r.id))) {
    const named = ids.filter((id) => results.some((r) => r.id === appId && r.library === id));
    // Two ids with one problem between them, two versions of a library say, are told once.
    const problems = [...new Map(named.map((id) => [RETIRING[id]!.risk + RETIRING[id]!.until, RETIRING[id]!])).values()];
    out.set(appId, [{ reason: 'safety_update', problems: problems.map(({ risk, until }) => ({ risk, until })) }]);
  }
  return out;
}

const WEEK = 7 * 24 * 60 * 60 * 1000;

type Row = {
  id: string;
  reason: AttentionReason['reason'];
  secret: string | null;
  host: string | null;
  routine: string | null;
  agent: string | null;
  seen: number | null;
};

// A crossing for one owner's apps too: whether one is locked asks if its owner is an admin.
async function read(env: Env, db: Handle<'crossing'>, owner: string | null, appIds: string[]): Promise<Row[]> {
  const ids = JSON.stringify(appIds);
  const now = Date.now();
  // One call to D1, whichever of the statements are asked. With billing off no app is locked or asleep.
  const statements = {
    reasons: db.prepare(REASONS).bind(ids, owner),
    ...(billingOn(env) && { plan: db.prepare(PLAN_REASONS).bind(ids, owner, now) }),
    ...(owner !== null && { failing: db.prepare(PAGES_FAILING).bind(ids, owner, now - WEEK) }),
  };
  const answers = await db.batch<never>(Object.values(statements) as Batchable<'crossing'>[]);
  const rows = <T>(name: 'reasons' | 'plan' | 'failing'): T[] => answers[Object.keys(statements).indexOf(name)]?.results ?? [];
  const none = { secret: null, host: null, routine: null, agent: null, seen: null };
  return [
    ...rows<Row>('reasons'),
    ...rows<{ id: string; locked: number; asleep: number }>('plan').flatMap((r) => [
      ...(r.locked ? [{ id: r.id, reason: 'locked' as const, ...none }] : []),
      ...(r.asleep ? [{ id: r.id, reason: 'asleep' as const, ...none }] : []),
    ]),
    ...rows<{ id: string }>('failing').map((r) => ({ id: r.id, reason: 'pages_failing' as const, ...none })),
  ];
}

/** Which of these apps have one of the owner's own devices with notifications on: a member's device is not the owner's. */
const reachable = async (env: Env, owner: string, appIds: string[]) =>
  new Set(
    (
      await directory(env)
        .prepare('SELECT DISTINCT app_id FROM push_subscriptions WHERE owner = ?2 AND member IS NULL AND app_id IN (SELECT value FROM json_each(?1))')
        .bind(JSON.stringify(appIds), owner)
        .all<{ app_id: string }>()
    ).results.map((r) => r.app_id),
  );

/** The reasons that hold a script's triggers: a key it cannot send, or an app its owner's plan has locked or that sleeps. */
const BLOCKING = new Set<AttentionReason['reason']>(['script_needs_key', 'connection_lapsed', 'locked', 'asleep']);

export const attention: AttentionCore = {
  async forApps(env, owner, appIds) {
    const [out, rows] = await Promise.all([unsafe(env, owner, appIds), read(env, crossing(env, 'attention.apps'), owner, appIds)]);
    const unreached = rows.filter((r) => r.reason === 'notify_reaches_no_device').map((r) => r.id);
    const reached = unreached.length ? await reachable(env, owner, unreached) : new Set<string>();
    for (const { id, reason, secret, host, routine, agent, seen } of rows) {
      if (reason === 'notify_reaches_no_device' && reached.has(id)) continue;
      const entry = (
        reason === 'script_needs_key' || reason === 'connection_lapsed'
          ? { reason, secret, host }
          : reason === 'routine_unheld'
            ? { reason, routine }
            : reason === 'routine_behind'
              ? { reason, routine, agent, seen }
              : { reason }
      ) as AttentionReason;
      out.set(id, [...(out.get(id) ?? []), entry]);
    }
    return out;
  },

  // Called with the apps of many owners at once: each app's keys are read under its own owner, in the statement.
  async blocked(env, appIds) {
    const rows = await read(env, crossing(env, 'attention.blocked'), null, appIds);
    return new Set(rows.filter((r) => BLOCKING.has(r.reason)).map((r) => r.id));
  },
};

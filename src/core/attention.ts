import type { AttentionCore, AttentionReason } from '../contract';
import { crossing, directory, owned } from './db';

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
// A routine nobody holds is work the owner expects and no agent does, script or no script: one reason each, by name.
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
// `routine` the routines in the order of their names.
const REASONS = `
WITH app AS (
  SELECT a.id, a.owner, s.app_id IS NOT NULL AS set_up, s.paused, s.grants,
         EXISTS (SELECT 1 FROM app_files f WHERE f.app_id = a.id AND f.version = a.live_version AND f.path = 'script.js') AS live_script
  FROM json_each(?1) i
  JOIN apps a ON a.id = i.value AND a.deleted IS NULL AND a.live_version IS NOT NULL AND (?2 IS NULL OR a.owner = ?2)
  LEFT JOIN scripts s ON s.app_id = a.id
)
SELECT app.id, r.value ->> 'reason' AS reason, r.value ->> 'secret' AS secret, r.value ->> 'host' AS host, r.value ->> 'routine' AS routine
FROM app, json_each((
  SELECT json_group_array(json_object('rank', rank, 'ord', ord, 'reason', reason, 'secret', secret, 'host', host, 'routine', routine)) FROM (
    SELECT 0 AS rank, 0 AS ord, 'script_stopped' AS reason, NULL AS secret, NULL AS host, NULL AS routine
      WHERE app.live_script AND app.paused IS NOT NULL
        AND (SELECT e.after ->> 'reason' FROM events e WHERE e.app_id = app.id AND e.action = 'script.pause' ORDER BY e.id DESC LIMIT 1) = 'failures'
    UNION ALL
    SELECT CASE WHEN k.owner IS NULL THEN 1 ELSE 2 END, CAST(h.key AS INTEGER),
           CASE WHEN k.owner IS NULL THEN 'script_needs_key' ELSE 'connection_lapsed' END, h.value ->> 'secret', h.value ->> 'host', NULL
      FROM json_each(app.grants, '$.hosts') h
      LEFT JOIN connector_keys k ON k.owner = app.owner AND k.name = h.value ->> 'secret' AND k.host = h.value ->> 'host'
      WHERE app.live_script AND h.value ->> 'secret' IS NOT NULL AND (k.owner IS NULL OR k.broken IS NOT NULL)
    UNION ALL
    SELECT 3, 0, 'script_not_set_up', NULL, NULL, NULL WHERE app.live_script AND NOT app.set_up
    UNION ALL
    SELECT 4, 0, 'routine_unheld', NULL, NULL, rt.name FROM routines rt WHERE rt.app_id = app.id AND rt.owner = app.owner AND rt.agent_id IS NULL
    UNION ALL
    SELECT 5, 0, 'notify_reaches_no_device', NULL, NULL, NULL
      WHERE (SELECT e.action FROM events e WHERE e.app_id = app.id AND e.action IN ('app.notify', 'app.notify_unreached') ORDER BY e.id DESC LIMIT 1)
        = 'app.notify_unreached'
  )
)) r
ORDER BY r.value ->> 'rank', r.value ->> 'ord', r.value ->> 'routine'`;

type Row = { id: string; reason: AttentionReason['reason']; secret: string | null; host: string | null; routine: string | null };

// One owner's apps are read on that owner's handle; the apps of many owners at once, with no owner, are a crossing.
const read = async (env: Env, owner: string | null, appIds: string[]) =>
  (await (owner === null ? crossing(env, 'attention.blocked') : owned(env, owner)).prepare(REASONS).bind(JSON.stringify(appIds), owner).all<Row>()).results;

/** Which of these apps have a device with notifications on. */
const reachable = async (env: Env, owner: string, appIds: string[]) =>
  new Set(
    (
      await directory(env)
        .prepare('SELECT DISTINCT app_id FROM push_subscriptions WHERE owner = ?2 AND app_id IN (SELECT value FROM json_each(?1))')
        .bind(JSON.stringify(appIds), owner)
        .all<{ app_id: string }>()
    ).results.map((r) => r.app_id),
  );

export const attention: AttentionCore = {
  async forApps(env, owner, appIds) {
    const out = new Map<string, AttentionReason[]>();
    const rows = await read(env, owner, appIds);
    const unreached = rows.filter((r) => r.reason === 'notify_reaches_no_device').map((r) => r.id);
    const reached = unreached.length ? await reachable(env, owner, unreached) : new Set<string>();
    for (const { id, reason, secret, host, routine } of rows) {
      if (reason === 'notify_reaches_no_device' && reached.has(id)) continue;
      const entry = (
        reason === 'script_needs_key' || reason === 'connection_lapsed'
          ? { reason, secret, host }
          : reason === 'routine_unheld'
            ? { reason, routine }
            : { reason }
      ) as AttentionReason;
      out.set(id, [...(out.get(id) ?? []), entry]);
    }
    return out;
  },

  // Called with the apps of many owners at once: each app's keys are read under its own owner, in the statement.
  async blocked(env, appIds) {
    const rows = await read(env, null, appIds);
    return new Set(rows.filter((r) => r.reason === 'script_needs_key' || r.reason === 'connection_lapsed').map((r) => r.id));
  },
};

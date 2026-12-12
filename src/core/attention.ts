import type { AttentionCore, AttentionReason } from '../contract';
import { crossing, owned } from './db';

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
// `rank` puts the reasons in the order of `AttentionReason`, `ord` the hosts in the order of the grants, and
// `routine` the routines in the order of their names.
const REASONS = `
WITH published AS (
  SELECT a.id, a.owner, a.live_version FROM json_each(?1) i
  JOIN apps a ON a.id = i.value AND a.deleted IS NULL AND a.live_version IS NOT NULL AND (?2 IS NULL OR a.owner = ?2)
),
live AS (
  SELECT p.id, p.owner FROM published p
  JOIN app_files f ON f.app_id = p.id AND f.version = p.live_version AND f.path = 'script.js'
),
hosts AS (
  SELECT l.id, CAST(h.key AS INTEGER) AS ord, h.value ->> 'secret' AS secret, h.value ->> 'host' AS host,
         k.owner IS NULL AS missing, k.broken IS NOT NULL AS lapsed
  FROM live l
  JOIN scripts s ON s.app_id = l.id
  JOIN json_each(s.grants, '$.hosts') h
  LEFT JOIN connector_keys k ON k.owner = l.owner AND k.name = h.value ->> 'secret' AND k.host = h.value ->> 'host'
  WHERE h.value ->> 'secret' IS NOT NULL
)
SELECT l.id, 0 AS rank, 0 AS ord, 'script_stopped' AS reason, NULL AS secret, NULL AS host, NULL AS routine
  FROM live l JOIN scripts s ON s.app_id = l.id
  WHERE s.paused IS NOT NULL
    AND (SELECT e.after ->> 'reason' FROM events e WHERE e.app_id = l.id AND e.action = 'script.pause' ORDER BY e.id DESC LIMIT 1) = 'failures'
UNION ALL
SELECT id, 1, ord, 'script_needs_key', secret, host, NULL FROM hosts WHERE missing
UNION ALL
SELECT id, 2, ord, 'connection_lapsed', secret, host, NULL FROM hosts WHERE lapsed
UNION ALL
SELECT l.id, 3, 0, 'script_not_set_up', NULL, NULL, NULL FROM live l WHERE NOT EXISTS (SELECT 1 FROM scripts s WHERE s.app_id = l.id)
UNION ALL
SELECT p.id, 4, 0, 'routine_unheld', NULL, NULL, r.name FROM published p JOIN routines r ON r.app_id = p.id AND r.owner = p.owner WHERE r.agent_id IS NULL
ORDER BY rank, ord, routine`;

type Row = { id: string; reason: AttentionReason['reason']; secret: string | null; host: string | null; routine: string | null };

// One owner's apps are read on that owner's handle; the apps of many owners at once, with no owner, are a crossing.
const read = async (env: Env, owner: string | null, appIds: string[]) =>
  (await (owner === null ? crossing(env, 'attention.blocked') : owned(env, owner)).prepare(REASONS).bind(JSON.stringify(appIds), owner).all<Row>()).results;

export const attention: AttentionCore = {
  async forApps(env, owner, appIds) {
    const out = new Map<string, AttentionReason[]>();
    for (const { id, reason, secret, host, routine } of await read(env, owner, appIds)) {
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

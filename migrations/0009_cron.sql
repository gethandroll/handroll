-- A script's schedule was once written "hourly" or {"daily": <hour>, "tz": <zone>}. It is now a cron expression and a
-- time zone, and nothing has written an old form since the Worker that reads both. This rewrites what is still stored
-- in one: a script's grants, and the grants an approval asked for, whatever became of the approval.
--
-- It changes rows, where a migration otherwise only adds. That is safe here because the Worker before this one, which
-- a failed release is rolled back to, already reads the new form, and a rewritten schedule means the same times:
-- "hourly" is the top of every hour, and a daily hour is that hour on the clock of its zone. `next_run` is left alone.

UPDATE scripts
SET grants = json_set(grants, '$.schedule', json_object('cron', '0 * * * *', 'tz', 'UTC'))
WHERE json_extract(grants, '$.schedule') = 'hourly';

UPDATE scripts
SET grants = json_set(
  grants,
  '$.schedule',
  json_object('cron', '0 ' || json_extract(grants, '$.schedule.daily') || ' * * *', 'tz', json_extract(grants, '$.schedule.tz'))
)
WHERE json_extract(grants, '$.schedule.daily') IS NOT NULL;

UPDATE approvals
SET payload = json_set(payload, '$.grants.schedule', json_object('cron', '0 * * * *', 'tz', 'UTC'))
WHERE type = 'change_script_grants' AND json_extract(payload, '$.grants.schedule') = 'hourly';

UPDATE approvals
SET payload = json_set(
  payload,
  '$.grants.schedule',
  json_object('cron', '0 ' || json_extract(payload, '$.grants.schedule.daily') || ' * * *', 'tz', json_extract(payload, '$.grants.schedule.tz'))
)
WHERE type = 'change_script_grants' AND json_extract(payload, '$.grants.schedule.daily') IS NOT NULL;

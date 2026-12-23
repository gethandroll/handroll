-- When a routine's agent last came to the app for it, when the routine started to be counted, and when it was found
-- to have fallen behind (src/core/behind.ts). All three are unix milliseconds and null until something sets them.
--   seen    the agent's last visit for this routine; null until one is known, so no screen gives a date that is a guess.
--   since   its count last started again: a new cadence, or its owner let back after a suspension; null until then,
--           when it counts from `created`.
--   behind  the sweep found it behind; it stays behind only while it is later than the routine's latest sign of life.
ALTER TABLE routines ADD COLUMN seen INTEGER;
ALTER TABLE routines ADD COLUMN since INTEGER;
ALTER TABLE routines ADD COLUMN behind INTEGER;

-- Every routine there is counts from this release, so no owner is told on the first day about a silence nobody measured.
UPDATE routines SET since = unixepoch() * 1000;

-- The pause of a connected agent that read far more than agents usually do (src/core/reads.ts): the limit that paused it,
-- 'own' or 'all', or NULL while it may work; and when its owner last let it go on, from which its reads are counted
-- afresh. What it read is in `usage`, whose rows are a day's and are deleted after LIMITS.usage_days; a pause holds until
-- the owner answers it.
ALTER TABLE agents ADD COLUMN paused TEXT;
ALTER TABLE agents ADD COLUMN resumed INTEGER;

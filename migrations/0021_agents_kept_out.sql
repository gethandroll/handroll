-- Why the owner's agents are kept out of an app (`agent_records` 0): 1 when the owner switched them off, 0 when making
-- the app's first link did, and null when they were out before this was kept, so nobody can say.
ALTER TABLE apps ADD COLUMN agents_kept_out INTEGER;

-- "How I like my apps": the owner's own words, which every agent they connect reads beside the list of their apps.
-- Only the owner writes it, signed in to the super app. Empty means none. At most LIMITS.preferences_chars characters
-- (src/contract.ts), which src/core/preferences.ts enforces. It goes with the owner's `settings` row when the account
-- is removed.
ALTER TABLE settings ADD COLUMN preferences TEXT NOT NULL DEFAULT '';

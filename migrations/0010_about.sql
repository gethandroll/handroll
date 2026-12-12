-- An app's one sentence on what it does, written by the agent that made it and changed like its name (an identity
-- change). Empty means none. One line of at most LIMITS.about_chars characters (src/contract.ts), which
-- src/core/apps.ts enforces. It goes with the app's row when the app or the account is removed.
ALTER TABLE apps ADD COLUMN about TEXT NOT NULL DEFAULT '';

-- An installed app's sign-in now ends when it is not used for 90 days (INSTALLED_TTL_MS in src/contract.ts), and each
-- use starts the 90 days again. A token from before had no expiry: it gets 90 days from now.
UPDATE app_tokens SET expires = unixepoch() * 1000 + 7776000000 WHERE type = 'installed' AND expires IS NULL;

-- `usage` also counts per owner from here on: for the counters `ai` and `notify`, a row whose `app_id` is
-- `owner:<owner id>` holds that owner's count for the day across all their apps. No new column.

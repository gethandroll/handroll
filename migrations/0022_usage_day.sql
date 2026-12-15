-- An app's counts in `usage` are kept LIMITS.usage_days (src/core/app-usage.ts). The cron deletes older rows by day,
-- across every app, so it reads them through this index rather than the whole table.
CREATE INDEX usage_day ON usage (day);

-- 1 for an error only previews of its version have met, 0 once a page of the installed app has. A draft is published under
-- the number it had, so the number alone does not say whether the live app meets the error (src/core/app-errors.ts).
ALTER TABLE app_errors ADD COLUMN preview INTEGER NOT NULL DEFAULT 0;

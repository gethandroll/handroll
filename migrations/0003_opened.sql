-- When a page of the app last said it came into view on this device: written at most once a UTC day per token
-- (`auth.opened`, src/core/auth.ts). Until now any request counted as opening the app, so `last_used` is the last day
-- each device was counted, and starting from it keeps the day this is applied from being counted twice.
ALTER TABLE app_tokens ADD COLUMN opened INTEGER;
UPDATE app_tokens SET opened = last_used;

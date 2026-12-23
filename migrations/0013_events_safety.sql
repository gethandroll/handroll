-- The notices of a safety update an app's owner was sent (src/core/libraries.ts), which the cron counts for each app on a
-- library version with a known problem. Without this it reads every event of the app each time.
CREATE INDEX events_safety ON events (app_id) WHERE action = 'app.safety_notice';

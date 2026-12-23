-- The sign-in a browser turned notifications on with: `sessions.token_hash` for the super app, `app_tokens.token_hash` for
-- an app. Ending that sign-in ends its notifications (src/core/push.ts). NULL on a row from before this column, until the
-- browser next opens Handroll or the app.
ALTER TABLE push_subscriptions ADD COLUMN signin TEXT;

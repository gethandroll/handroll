-- A removed account keeps its `users` row, so its username stays taken, and loses every other row. A request that was
-- already past its checks when the account was removed could still write a row for it afterwards. These triggers make
-- the database refuse that: an insert into any table with an `owner` column aborts with 'owner removed' when that owner
-- is removed, and src/core/errors.ts turns the abort into a 401. A new table with an `owner` column needs its own.
-- No statement updates `owner` on an existing row, so only inserts are covered.

CREATE TRIGGER passkeys_owner_removed BEFORE INSERT ON passkeys
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER sessions_owner_removed BEFORE INSERT ON sessions
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER settings_owner_removed BEFORE INSERT ON settings
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER agents_owner_removed BEFORE INSERT ON agents
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER apps_owner_removed BEFORE INSERT ON apps
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER kinds_owner_removed BEFORE INSERT ON kinds
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER records_owner_removed BEFORE INSERT ON records
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER idempotency_owner_removed BEFORE INSERT ON idempotency
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER events_owner_removed BEFORE INSERT ON events
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER approvals_owner_removed BEFORE INSERT ON approvals
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER app_tokens_owner_removed BEFORE INSERT ON app_tokens
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER feedback_owner_removed BEFORE INSERT ON feedback
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER push_subscriptions_owner_removed BEFORE INSERT ON push_subscriptions
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER requests_owner_removed BEFORE INSERT ON requests
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER scripts_owner_removed BEFORE INSERT ON scripts
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER script_runs_owner_removed BEFORE INSERT ON script_runs
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER connector_keys_owner_removed BEFORE INSERT ON connector_keys
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER egress_log_owner_removed BEFORE INSERT ON egress_log
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER oauth_flows_owner_removed BEFORE INSERT ON oauth_flows
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER app_repos_owner_removed BEFORE INSERT ON app_repos
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER invites_owner_removed BEFORE INSERT ON invites
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER grant_codes_owner_removed BEFORE INSERT ON grant_codes
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER copies_owner_removed BEFORE INSERT ON copies
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER tester_feedback_owner_removed BEFORE INSERT ON tester_feedback
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

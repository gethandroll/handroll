-- The last errors an app's pages met, for its owner's agent to read in get_app (src/core/app-errors.ts). The data
-- client reports each one from the page; a repeat of the same message at the same place in the same version adds to
-- `count` and moves `last`. At most LIMITS.app_errors rows an app: each report drops the ones last seen longest ago.
-- `message` is cut to LIMITS.app_error_chars and `at` is a file, line and column, never a query string.
CREATE TABLE app_errors (
  id      INTEGER PRIMARY KEY,
  owner   TEXT NOT NULL REFERENCES users(id),
  app_id  TEXT NOT NULL REFERENCES apps(id),
  version INTEGER NOT NULL,
  message TEXT NOT NULL,
  at      TEXT NOT NULL,  -- '' when the page gave no place
  count   INTEGER NOT NULL,
  first   INTEGER NOT NULL,
  last    INTEGER NOT NULL,
  UNIQUE (app_id, version, message, at)
);
CREATE INDEX app_errors_last ON app_errors (app_id, last);
CREATE INDEX app_errors_owner ON app_errors (owner);

-- As in 0006_removed.sql: a removed owner gets no new row.
CREATE TRIGGER app_errors_owner_removed BEFORE INSERT ON app_errors
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

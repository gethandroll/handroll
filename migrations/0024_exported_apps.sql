-- One row for each app that has an Android app of its own, made in its owner's browser (src/core/exported-apps.ts). The key
-- that signs it is never here: only the digests of the certificates the app's address vouches for.
CREATE TABLE exported_apps (
  app_id      TEXT PRIMARY KEY REFERENCES apps(id),
  owner       TEXT NOT NULL REFERENCES users(id),
  package     TEXT NOT NULL,               -- the Android app's ID, the same for good
  upload_cert TEXT NOT NULL,               -- SHA-256, 64 lower-case hex digits
  store_certs TEXT NOT NULL DEFAULT '[]',  -- JSON list of the same, at most LIMITS.exported_app_certs
  version     INTEGER NOT NULL,            -- of the last one made
  made        INTEGER NOT NULL,            -- when that was
  ended       INTEGER                      -- when the owner ended it; making one again clears it
);
CREATE INDEX exported_apps_owner ON exported_apps (owner);
CREATE TRIGGER exported_apps_owner_removed BEFORE INSERT ON exported_apps
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

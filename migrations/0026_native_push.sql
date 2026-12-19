-- The iOS app's devices that get notifications through Apple's push service. A device is reached only while the session
-- that registered it lives (`session` is that session's `sessions.token_hash`), so ending the session stops its
-- notifications with no call from the device. `token` is the APNs device token, as lowercase hex; one device, one row.
CREATE TABLE native_push_devices (
  id          TEXT PRIMARY KEY,
  owner       TEXT NOT NULL REFERENCES users(id),
  session     TEXT NOT NULL,
  token       TEXT NOT NULL UNIQUE,
  bundle_id   TEXT NOT NULL,
  environment TEXT NOT NULL,   -- 'production' or 'sandbox': which of Apple's hosts the device is reached through
  created     INTEGER NOT NULL,
  last_ok     INTEGER,
  failed      INTEGER,
  failure     TEXT
);
CREATE INDEX native_push_devices_owner ON native_push_devices (owner);

-- As every owner table: nothing is written for an owner whose account is being removed.
CREATE TRIGGER native_push_devices_owner_removed BEFORE INSERT ON native_push_devices
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

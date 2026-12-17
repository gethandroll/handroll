-- A scratch: one app's own set of records for its draft's preview, so that a preview never reads or writes the records
-- the owner keeps. The four tables below hold what `records`, `records_fts`, `events` and `idempotency` hold, column
-- for column, and src/core/records.ts runs the same statements on either set. A record copied from the app keeps its
-- id, so `scratch_records` is keyed by app and id: the same id is in `records` too.

-- One row per app that has a scratch. `source` is what it started from, `copy` or `empty`; `records` and `of` are how
-- many records the start took and how many the app had; `written` is the bytes written to it since, which
-- LIMITS.scratch_written_bytes bounds; `touched` is its last start or write, which the cron's sweep reads.
CREATE TABLE scratches (
  app_id  TEXT PRIMARY KEY REFERENCES apps(id),
  owner   TEXT NOT NULL,
  source  TEXT NOT NULL,
  records INTEGER NOT NULL,
  of      INTEGER NOT NULL,
  created INTEGER NOT NULL,
  touched INTEGER NOT NULL,
  written INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX scratches_touched ON scratches (touched);
CREATE INDEX scratches_owner ON scratches (owner);

CREATE TABLE scratch_records (
  id      TEXT NOT NULL,
  owner   TEXT NOT NULL,
  app_id  TEXT NOT NULL REFERENCES apps(id),
  kind    TEXT NOT NULL,
  data    TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  deleted INTEGER,
  PRIMARY KEY (app_id, id)
);
CREATE INDEX scratch_records_list ON scratch_records (app_id, kind, deleted, updated DESC);
CREATE INDEX scratch_records_owner ON scratch_records (owner);

-- Maintained by src/core/records.ts in the same batch as the record write, as `records_fts` is.
CREATE VIRTUAL TABLE scratch_records_fts USING fts5 (
  record_id UNINDEXED,
  app_id UNINDEXED,
  kind UNINDEXED,
  text
);

CREATE TABLE scratch_idempotency (
  owner    TEXT NOT NULL,
  app_id   TEXT NOT NULL,
  key      TEXT NOT NULL,
  status   INTEGER NOT NULL,
  response TEXT NOT NULL,
  created  INTEGER NOT NULL,
  PRIMARY KEY (owner, app_id, key)
);

CREATE TABLE scratch_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  owner      TEXT NOT NULL,
  app_id     TEXT,
  actor_type TEXT NOT NULL,
  actor_id   TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action     TEXT NOT NULL,
  record_id  TEXT,
  kind       TEXT,
  before     TEXT,
  after      TEXT,
  undoes     INTEGER REFERENCES scratch_events(id),
  undone_by  INTEGER REFERENCES scratch_events(id),
  created    INTEGER NOT NULL,
  run_id     TEXT
);
CREATE INDEX scratch_events_app ON scratch_events (app_id, id DESC);
CREATE INDEX scratch_events_owner ON scratch_events (owner);
CREATE INDEX scratch_events_run ON scratch_events (run_id) WHERE run_id IS NOT NULL;

-- A scratch event's id is never an app event's: its counter starts far past any id `events` will reach, so an undo
-- sent to the wrong one of the two finds no such event and changes nothing.
INSERT INTO sqlite_sequence (name, seq) VALUES ('scratch_events', 999999999999);

-- As on every table with an owner column: no row for an account that has been removed.
CREATE TRIGGER scratches_owner_removed BEFORE INSERT ON scratches
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER scratch_records_owner_removed BEFORE INSERT ON scratch_records
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER scratch_events_owner_removed BEFORE INSERT ON scratch_events
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER scratch_idempotency_owner_removed BEFORE INSERT ON scratch_idempotency
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

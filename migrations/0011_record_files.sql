-- Files on records. A kind names the fields whose values are file ids; each file is a
-- row here and an object in the FILES bucket at `att/<owner>/<id>` (src/core/files.ts). `record_id` is null until a
-- record write claims the file, and `stored` is null until the bytes are in R2. A record's purge, and the owner's
-- removal, delete its rows and write one `file_removals` row a file in the same batch; the cron deletes each object and
-- then its removal. `file_removals` has no owner column, so it outlasts the account it came from.

CREATE TABLE record_files (
  id TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL,
  app_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  record_id TEXT,
  size INTEGER NOT NULL,
  content_type TEXT NOT NULL,
  sha256 TEXT,
  stored INTEGER,
  created INTEGER NOT NULL
);
CREATE INDEX record_files_owner ON record_files (owner);
CREATE INDEX record_files_record ON record_files (record_id);

CREATE TABLE file_removals (key TEXT PRIMARY KEY NOT NULL, at INTEGER NOT NULL);

-- A JSON array of the kind's file fields, as `search_fields` is.
ALTER TABLE kinds ADD COLUMN file_fields TEXT NOT NULL DEFAULT '[]';

-- As in 0006_removed.sql: a removed owner gets no new row.
CREATE TRIGGER record_files_owner_removed BEFORE INSERT ON record_files
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

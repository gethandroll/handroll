-- App-file bytes in R2 (`blobs/<sha-256>`) are deleted once no `app_files` row names them, after a grace period
-- (src/core/blobs.ts, `blobs.sweep`). A mark says "this blob may be named by nothing since `at`": the sweep looks only
-- at marks; bytes stored before this migration get theirs from the pass below.
--
-- Marks are set by `blobs.put` before it stores bytes, so bytes whose batch then fails are found, and by the triggers
-- below whenever a row stops naming a blob. A put sets `at` to now, so bytes being written again are safe for the
-- whole grace period. `claimed` is the time until which a sweep may still be deleting the blob: a put that finds it
-- later than now waits until then before storing, so the delete cannot land after its bytes.
--
-- Not an owner's data: one blob may be named by apps of several owners. The export leaves it out.

CREATE TABLE blob_marks (
  blob    TEXT PRIMARY KEY NOT NULL,           -- sha-256 hex, as app_files.blob
  at      INTEGER NOT NULL,                    -- unix ms: last put, when a row stopped naming it, or when the pass found it
  claimed INTEGER,                             -- unix ms: a sweep may delete the blob until then
  size    INTEGER,                             -- bytes, as stored
  found   INTEGER                              -- 1 when the pass below marked it; a put or a trigger since sets it NULL
);
CREATE INDEX blob_marks_at ON blob_marks (at);

-- Bytes stored before this migration carry no mark, nor do bytes an older Worker stores during a deploy or after a
-- rollback. The sweep passes over the bucket's `blobs/` again and again, a page a tick, and marks each blob no file
-- names and no mark covers with the time it found it (`found` = 1), so each gets the whole grace period too. `cursor`
-- is where the pass goes on; `passes` counts the passes that have listed everything. `paused` = 1 stops the pass and
-- every delete until it is set back to 0.
CREATE TABLE blob_sweep (
  id      INTEGER PRIMARY KEY CHECK (id = 1),
  cursor  TEXT,
  passes  INTEGER NOT NULL DEFAULT 0,
  paused  INTEGER NOT NULL DEFAULT 0
);
INSERT INTO blob_sweep (id) VALUES (1);

-- What the sweep asks of every marked blob: does any file still name it.
CREATE INDEX app_files_blob ON app_files (blob);

CREATE TRIGGER app_files_blob_deleted AFTER DELETE ON app_files
BEGIN
  INSERT INTO blob_marks (blob, at, size) VALUES (OLD.blob, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER), OLD.size)
  ON CONFLICT (blob) DO UPDATE SET at = excluded.at, size = excluded.size, found = NULL;
END;

CREATE TRIGGER app_files_blob_replaced AFTER UPDATE OF blob ON app_files
WHEN OLD.blob != NEW.blob
BEGIN
  INSERT INTO blob_marks (blob, at, size) VALUES (OLD.blob, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER), OLD.size)
  ON CONFLICT (blob) DO UPDATE SET at = excluded.at, size = excluded.size, found = NULL;
END;

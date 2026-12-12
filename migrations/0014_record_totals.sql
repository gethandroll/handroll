-- Running totals for the record quotas. One row per owner holds how many live records the owner has (`deleted IS NULL`)
-- and their bytes (`octet_length(data)`). Each record write's batch ends with a guard that checks both against the
-- owner's limits; reading one row is what lets a write cost the same for an owner with ten records and one with a
-- hundred thousand, where counting the records would read every one of them.
--
-- Triggers on `records` keep the row, so no statement that writes a record has to know of it, and the totals cannot drift
-- from the records they count: they change in the same transaction as the record. The row of an owner with records, live
-- or trashed, exists from the first record on, so a restore from the trash finds the row it updates. An update or a
-- delete never inserts a row: account removal marks the owner removed and then deletes the records, and an insert
-- here would be refused by the `owner removed` trigger below.
--
-- The totals are derived, so the export leaves them out.

CREATE TABLE record_totals (
  owner TEXT PRIMARY KEY NOT NULL,
  records INTEGER NOT NULL,
  bytes INTEGER NOT NULL
);

-- As in 0006_removed.sql: a removed owner gets no new row.
CREATE TRIGGER record_totals_owner_removed BEFORE INSERT ON record_totals
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TRIGGER records_totals_insert AFTER INSERT ON records
BEGIN
  INSERT INTO record_totals (owner, records, bytes)
  VALUES (NEW.owner, NEW.deleted IS NULL, CASE WHEN NEW.deleted IS NULL THEN octet_length(NEW.data) ELSE 0 END)
  ON CONFLICT (owner) DO UPDATE SET records = records + excluded.records, bytes = bytes + excluded.bytes;
END;

CREATE TRIGGER records_totals_update AFTER UPDATE OF data, deleted ON records
WHEN OLD.deleted IS NULL OR NEW.deleted IS NULL
BEGIN
  UPDATE record_totals
  SET records = records - (OLD.deleted IS NULL) + (NEW.deleted IS NULL),
      bytes = bytes - CASE WHEN OLD.deleted IS NULL THEN octet_length(OLD.data) ELSE 0 END
                    + CASE WHEN NEW.deleted IS NULL THEN octet_length(NEW.data) ELSE 0 END
  WHERE owner = OLD.owner;
END;

CREATE TRIGGER records_totals_delete AFTER DELETE ON records
WHEN OLD.deleted IS NULL
BEGIN
  UPDATE record_totals SET records = records - 1, bytes = bytes - octet_length(OLD.data) WHERE owner = OLD.owner;
END;

-- The backfill comes after the triggers. The Worker keeps writing while a migration applies: a record written between
-- the triggers and this statement is counted by the trigger and again by this scan, and the scan sets the totals
-- rather than adding to them, so it is counted once. `WHERE true` keeps SQLite from reading `ON CONFLICT` as the
-- `ON` of a join.
INSERT INTO record_totals (owner, records, bytes)
SELECT owner, SUM(deleted IS NULL), COALESCE(SUM(CASE WHEN deleted IS NULL THEN octet_length(data) END), 0)
FROM records
WHERE true
GROUP BY owner
ON CONFLICT (owner) DO UPDATE SET records = excluded.records, bytes = excluded.bytes;

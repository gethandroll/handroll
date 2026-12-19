-- The layers an app is built on, each pinned to the version it was made with: a JSON array of {name, version}.
ALTER TABLE apps ADD COLUMN layers TEXT NOT NULL DEFAULT '[]';

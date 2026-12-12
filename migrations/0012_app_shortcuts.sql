-- An app's long-press shortcuts, as JSON: a list of at most four {name, url}, set with its identity (src/core/apps.ts).
ALTER TABLE apps ADD COLUMN shortcuts TEXT NOT NULL DEFAULT '[]';

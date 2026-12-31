-- 0: none. 1: may ask for a try page, which an admin lets through. 2: its pages go live without asking.
ALTER TABLE users ADD COLUMN try_pages INTEGER NOT NULL DEFAULT 0;
-- One row for each time an account asked for one of its apps to be at /try/<name> (src/core/try-pages.ts).
CREATE TABLE try_pages (
  id      TEXT PRIMARY KEY,            -- random. Never told to the account that asked
  name    TEXT NOT NULL,               -- /try/<name>
  owner   TEXT NOT NULL REFERENCES users(id),
  app_id  TEXT NOT NULL,               -- no foreign key: the version before must still be able to delete the app
  version INTEGER NOT NULL,            -- the live version it was copied from
  page    TEXT NOT NULL,               -- JSON: all that is served. Empty once ended
  asked   INTEGER NOT NULL,
  live    INTEGER,                     -- since when; null while it waits
  let_by  TEXT,                        -- the admin who let it through; null when it went live without asking
  ended   INTEGER,                     -- taken down, refused, replaced, or its role ended
  look    TEXT,                        -- the host of an admin's last look while it waits: made for that look
  look_until INTEGER                   -- when that host stops answering
);
CREATE UNIQUE INDEX try_pages_live ON try_pages (name) WHERE live IS NOT NULL AND ended IS NULL;
CREATE UNIQUE INDEX try_pages_waiting ON try_pages (name) WHERE live IS NULL AND ended IS NULL;
CREATE UNIQUE INDEX try_pages_look ON try_pages (look) WHERE look IS NOT NULL;
CREATE INDEX try_pages_owner ON try_pages (owner);
-- Which app a name belongs to, from the first time it is live there until an admin frees it. It outlives the page, the app
-- and the account: the address is in videos, and visitors' browsers keep what they added under it.
CREATE TABLE try_names (
  name TEXT PRIMARY KEY,
  held_by TEXT NOT NULL,               -- the app's id
  since INTEGER NOT NULL
);
CREATE TRIGGER try_pages_owner_removed BEFORE INSERT ON try_pages
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

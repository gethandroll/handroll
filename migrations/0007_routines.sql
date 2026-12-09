-- A routine is work an agent keeps doing for an app, declared by the agent and listed for the owner: one row each.
-- The agent runs it on its own schedule; Handroll stores what it is and who holds it.
CREATE TABLE routines (
  id           TEXT PRIMARY KEY,                 -- uuid
  app_id       TEXT NOT NULL REFERENCES apps(id),
  owner        TEXT NOT NULL,
  name         TEXT NOT NULL,                    -- the label the owner reads, unique in the app
  does         TEXT NOT NULL,                    -- one sentence: what it does
  cadence      TEXT,                             -- JSON {"cron", "tz"}; null for work done when asked
  reads        TEXT NOT NULL,                    -- JSON array of the app's kinds it reads
  writes       TEXT NOT NULL,                    -- JSON array of the app's kinds it writes
  needs        TEXT NOT NULL,                    -- JSON array of what it needs from outside the app, in words
  instructions TEXT NOT NULL,                    -- what the agent that holds it follows; empty on a copy given to another person
  -- The agents.id of the agent that holds it, or null when nobody does. No REFERENCES, as approvals.agent_id has none:
  -- when an agent connects again, its routines move to the new row in a statement that runs before that row is inserted.
  agent_id     TEXT,
  created      INTEGER NOT NULL,
  UNIQUE (app_id, name)
);

-- A removed owner's writes are refused, as on every table with an owner column (see 0006_removed.sql).
CREATE TRIGGER routines_owner_removed BEFORE INSERT ON routines
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

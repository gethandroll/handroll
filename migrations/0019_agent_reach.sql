-- Which of the owner's apps a connected agent may reach (src/core/reach.ts). `limited` is 0 for an agent with every app,
-- as every agent from before this is, and 1 for one held to its rows in `agent_apps`: with no row, it reaches no app and
-- may still make one.
ALTER TABLE agents ADD COLUMN limited INTEGER NOT NULL DEFAULT 0;

CREATE TABLE agent_apps (
  agent_id TEXT NOT NULL,                 -- agents.id
  app_id   TEXT NOT NULL,                 -- apps.id; a removed app keeps its row until it is deleted for good
  owner    TEXT NOT NULL,
  PRIMARY KEY (agent_id, app_id)
);

CREATE INDEX agent_apps_app ON agent_apps (app_id);

CREATE TRIGGER agent_apps_owner_removed BEFORE INSERT ON agent_apps
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

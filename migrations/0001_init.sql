-- The schema. Times are unix milliseconds. JSON columns hold JSON text.
-- Every row carries an owner so nothing assumes a single user.
--
-- A removed account keeps its `users` row, so its username stays taken, and loses every other row. A request that was
-- already past its checks when the account was removed could still write a row for it afterwards. So every table with
-- an `owner` column has a BEFORE INSERT trigger `<table>_owner_removed` that aborts with 'owner removed' when that owner
-- is removed, and src/core/errors.ts turns the abort into a 401. A new table with an `owner` column needs its own.
-- No statement updates `owner` on an existing row, so only inserts are covered.

CREATE TABLE users (
  id             TEXT PRIMARY KEY,
  created        INTEGER NOT NULL,
  username       TEXT,                    -- src/host.ts USERNAME; the <user> in every app host. Null on a removed account whose name the admin released
  admin          INTEGER NOT NULL DEFAULT 0, -- 1: may use /s/admin/*
  suspended      INTEGER,                 -- when; null when not
  invited_by     TEXT,                    -- users.id of the admin whose invite was used
  recovery_hash  TEXT,                    -- sha-256 hex of the recovery code
  terms          TEXT,                    -- TERMS_VERSION accepted at join
  removed        INTEGER,                 -- when the account was removed; the row stays so the username stays taken
  joined_via     TEXT,                    -- 'invite' or 'open'; null for the first account, made with the setup secret
  week_one_asked INTEGER                  -- when the week-one card was answered or dismissed; null until then
);

CREATE UNIQUE INDEX users_username ON users (username);

-- The count of open sign-ups in the current UTC day.
CREATE INDEX users_joined ON users (joined_via, created);

CREATE TABLE passkeys (
  id         TEXT PRIMARY KEY,            -- credential id, base64url
  owner      TEXT NOT NULL REFERENCES users(id),
  public_key BLOB NOT NULL,
  counter    INTEGER NOT NULL DEFAULT 0,
  transports TEXT,                        -- JSON array
  name       TEXT NOT NULL,
  created    INTEGER NOT NULL,
  last_used  INTEGER
);

CREATE TRIGGER passkeys_owner_removed BEFORE INSERT ON passkeys
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- One-time WebAuthn challenges (enroll, sign-in, app grant, approval).
CREATE TABLE challenges (
  id        TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  purpose   TEXT NOT NULL,
  expires   INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,            -- sha-256 hex of the cookie value
  owner      TEXT NOT NULL REFERENCES users(id),
  created    INTEGER NOT NULL,
  expires    INTEGER NOT NULL,
  passkey_id TEXT                         -- the passkey it signed in with, so removing that passkey ends the session too
);

CREATE TRIGGER sessions_owner_removed BEFORE INSERT ON sessions
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TABLE settings (
  owner       TEXT PRIMARY KEY REFERENCES users(id),
  gates       TEXT NOT NULL,              -- JSON Gates, see src/contract.ts
  -- "How I like my apps": the owner's own words, which every agent they connect reads beside the list of their apps.
  -- Only the owner writes it, signed in to the super app. Empty means none. At most LIMITS.preferences_chars
  -- characters (src/contract.ts), which src/core/preferences.ts enforces.
  preferences TEXT NOT NULL DEFAULT ''
);

CREATE TRIGGER settings_owner_removed BEFORE INSERT ON settings
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- A connected agent. The OAuth grant itself lives in KV; this row is what the
-- super app lists and what events point at. Its id is stored in the grant's props.
CREATE TABLE agents (
  id        TEXT PRIMARY KEY,
  owner     TEXT NOT NULL REFERENCES users(id),
  name      TEXT NOT NULL,
  client_id TEXT NOT NULL,
  grant_id  TEXT NOT NULL,
  created   INTEGER NOT NULL,
  revoked   INTEGER,
  -- The web app the agent works in, when that app opens with a first message already typed: 'claude' for an agent
  -- connected from claude.ai, 'chatgpt' for one connected from chatgpt.com, null for any other. Set when the agent
  -- connects, from the host the consent page sends the browser back to, never from the name the agent gives itself.
  opens     TEXT,
  -- Where the agent's client sent the owner's browser after consent. A client that names itself with a metadata
  -- document (its client_id is an https URL) shares that client_id with every installation of it, so connecting again
  -- retires only the earlier agent that used the same redirect URI.
  redirect_uri TEXT
);

CREATE TRIGGER agents_owner_removed BEFORE INSERT ON agents
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TABLE idempotency (
  owner    TEXT NOT NULL,
  app_id   TEXT NOT NULL,
  key      TEXT NOT NULL,
  status   INTEGER NOT NULL,
  response TEXT NOT NULL,                 -- JSON body returned the first time
  created  INTEGER NOT NULL,
  PRIMARY KEY (owner, app_id, key)
);

CREATE INDEX idempotency_created ON idempotency (created);

CREATE TRIGGER idempotency_owner_removed BEFORE INSERT ON idempotency
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- Append-only. Gives undo and the activity feed.
CREATE TABLE events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  owner      TEXT NOT NULL,
  app_id     TEXT,
  actor_type TEXT NOT NULL,               -- session | app | agent | preview | script
  actor_id   TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action     TEXT NOT NULL,               -- EventAction, see src/contract.ts
  record_id  TEXT,
  kind       TEXT,
  before     TEXT,                        -- JSON or null
  after      TEXT,                        -- JSON or null
  undoes     INTEGER REFERENCES events(id),
  undone_by  INTEGER REFERENCES events(id),
  created    INTEGER NOT NULL,
  run_id     TEXT                         -- script_runs.id, for what a script run wrote
);

CREATE INDEX events_feed ON events (owner, id DESC);

CREATE INDEX events_app ON events (app_id, id DESC);

CREATE INDEX events_run ON events (run_id) WHERE run_id IS NOT NULL;

-- The cron prunes the change history past its retention (LIMITS.history_days), oldest first and a bounded batch a
-- tick (src/core/history.ts). These indexes let it find the oldest rows of each table without reading the rest.
-- The events index holds only the rows it may prune, so the events it keeps for good are never read again; its terms
-- are repeated word for word by the query, which is how SQLite knows it may use a partial index.
CREATE INDEX events_prunable ON events (created)
  WHERE (action LIKE 'record.%' OR action = 'script.run') AND (action != 'record.delete' OR undone_by IS NOT NULL);

-- Whether an app's last notification reached a device (src/core/attention.ts) is read from its newest notification
-- event. This index holds only those events, so the read never walks the app's other history. Its terms are repeated
-- word for word by the query, which is how SQLite knows it may use a partial index.
CREATE INDEX events_notify ON events (app_id, id DESC) WHERE action IN ('app.notify', 'app.notify_unreached');

CREATE TRIGGER events_owner_removed BEFORE INSERT ON events
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TABLE approvals (
  id         TEXT PRIMARY KEY,
  owner      TEXT NOT NULL,
  agent_id   TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  type       TEXT NOT NULL,               -- ApprovalType, see src/contract.ts
  app_id     TEXT,                        -- null for create_app until approved
  payload    TEXT NOT NULL,               -- JSON: the exact change to apply
  reason     TEXT NOT NULL,               -- the agent's words
  status     TEXT NOT NULL DEFAULT 'pending', -- pending | approved | denied
  result     TEXT,                        -- JSON: what applying it produced
  created    INTEGER NOT NULL,
  decided    INTEGER
);

CREATE INDEX approvals_pending ON approvals (owner, status);

CREATE TRIGGER approvals_owner_removed BEFORE INSERT ON approvals
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TABLE feedback (
  id         TEXT PRIMARY KEY,
  owner      TEXT NOT NULL,
  agent_id   TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  app_id     TEXT,
  type       TEXT NOT NULL,               -- blocker | pitfall | dead_end | idea
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'new', -- new | triaged
  created    INTEGER NOT NULL
);

CREATE TRIGGER feedback_owner_removed BEFORE INSERT ON feedback
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- The managed-service waitlist, filled from the landing page. Times are unix milliseconds.
-- Only the address and when it arrived: no IP, no user agent.
CREATE TABLE waitlist (
  email   TEXT PRIMARY KEY,               -- trimmed and lower-cased
  created INTEGER NOT NULL
);

-- Daily counters per app. `day` is the UTC date, YYYY-MM-DD. For the counters `ai` and `notify`, a row whose `app_id`
-- is `owner:<owner id>` holds that owner's count for the day across all their apps.
CREATE TABLE usage (
  app_id  TEXT NOT NULL,
  day     TEXT NOT NULL,
  counter TEXT NOT NULL,                       -- record_runs | ai
  n       INTEGER NOT NULL,
  PRIMARY KEY (app_id, day, counter)
);

-- An app's counts in `usage` are kept LIMITS.usage_days (src/core/app-usage.ts). The cron deletes older rows by day,
-- across every app, so it reads them through this index rather than the whole table.
CREATE INDEX usage_day ON usage (day);

CREATE TABLE runs_in_flight (
  run_id TEXT PRIMARY KEY,                     -- the id the run's script_runs row will have
  app_id TEXT NOT NULL,
  until  INTEGER NOT NULL
);

-- A key the owner saved for one host. The value is AES-GCM under the platform secret SECRETS_KEY, with
-- "<owner>\n<name>\n<host>" as additional authenticated data, so a row moved to another owner, name or host does not decrypt.
CREATE TABLE connector_keys (
  owner      TEXT NOT NULL,
  name       TEXT NOT NULL,                    -- what the owner called it; a grant's hosts[].secret names it
  host       TEXT NOT NULL,                    -- the one host it is ever sent to
  header     TEXT NOT NULL,                    -- lowercase header name, 'authorization' by default
  scheme     TEXT,                             -- 'Bearer' by default; null sends the value alone
  iv         TEXT NOT NULL,                    -- base64, 96 random bits, fresh for every save
  ciphertext TEXT NOT NULL,                    -- base64, with the GCM tag
  created    INTEGER NOT NULL,
  last_used  INTEGER,
  -- A connection is a row with `oauth` set: a second kind of connector key, whose access token Handroll keeps fresh.
  -- Its `iv` and `ciphertext` hold the access token; `header` is 'authorization' and `scheme` 'Bearer'. Every sealed
  -- value is AES-GCM under SECRETS_KEY with "<owner>\n<name>\n<host>\n<field>" as additional authenticated data
  -- (field: access_token, refresh_token, client_secret), so none decrypts as another, nor as a key's value.
  oauth            TEXT,                       -- JSON, in the clear: authorization_url, token_url, client_id, scopes, client_auth. Null for a key
  client_secret    TEXT,                       -- sealed, "<iv>.<ciphertext>" in base64; null for a public client
  refresh_token    TEXT,                       -- sealed likewise; null when the service gave none
  expires          INTEGER,                    -- when the access token runs out; null when the service did not say
  refreshed        INTEGER,                    -- when the access token was last obtained
  refreshing_until INTEGER,                    -- the lease of the one request that is refreshing it
  broken           INTEGER,                    -- when the service refused a refresh: the owner must reconnect
  -- A pasted key traded for a short-lived token (a script grant's hosts[].token_path): the token Handroll bought with
  -- the key, kept on the key's row so that saving the key again, removing it or replacing it with a connection takes
  -- the token with it. Sealed as the other values are, with field 'token' in the additional authenticated data.
  token            TEXT,                       -- sealed, "<iv>.<ciphertext>" in base64; null when none is kept
  token_path       TEXT,                       -- the path it was bought at; a grant with another path trades again
  token_expires    INTEGER,                    -- when it runs out: a JWT's exp, the answer's expires_in, or 15 minutes
  PRIMARY KEY (owner, name)
);

CREATE TRIGGER connector_keys_owner_removed BEFORE INSERT ON connector_keys
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- One row for every request a script made, allowed or not. No query string, no headers, no body.
CREATE TABLE egress_log (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  owner   TEXT NOT NULL,
  app_id  TEXT NOT NULL,
  method  TEXT NOT NULL,
  host    TEXT NOT NULL,
  path    TEXT NOT NULL,                       -- the URL's path, at most 500 characters
  allowed INTEGER NOT NULL,                    -- 0 when Egress refused it
  status  INTEGER,                             -- the host's answer; 403 when refused; null when the host could not be reached
  created INTEGER NOT NULL
);

CREATE INDEX egress_log_app ON egress_log (app_id, created DESC);

CREATE INDEX egress_log_created ON egress_log (created);

CREATE TRIGGER egress_log_owner_removed BEFORE INSERT ON egress_log
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- A connection being set up: between the owner's passkey touch and the service sending them back. Single use.
CREATE TABLE oauth_flows (
  state         TEXT PRIMARY KEY,                -- sha-256 hex of the `state` sent to the service
  owner         TEXT NOT NULL,
  session       TEXT NOT NULL,                   -- sessions.token_hash of the browser session that started it
  name          TEXT NOT NULL,
  host          TEXT NOT NULL,
  oauth         TEXT NOT NULL,                   -- as connector_keys.oauth
  client_secret TEXT,                            -- as connector_keys.client_secret
  verifier      TEXT NOT NULL,                   -- the PKCE code verifier
  expires       INTEGER NOT NULL
);

CREATE TRIGGER oauth_flows_owner_removed BEFORE INSERT ON oauth_flows
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- App versions as git commits in Cloudflare Artifacts, one repo per app. The manifest (app_files) and R2 stay what
-- is served, published and rolled back. A repo is a mirror: everything about it is null or absent for an app while
-- the var ARTIFACTS is "off", and nothing is backfilled when it is turned on.
-- One row once an app has a repo. No row: no repo yet (it is made on the first version write with Artifacts on).
CREATE TABLE app_repos (
  app_id   TEXT PRIMARY KEY,
  owner    TEXT NOT NULL,
  name     TEXT NOT NULL,                      -- the repo's name in the env's namespace: 'app-<app id>'
  created  INTEGER NOT NULL,
  error    TEXT,                               -- why the last commit or repo call failed, at most 500 characters; null after a success
  failed   INTEGER,                            -- when it failed; null after a success
  -- A commit that failed is tried again by the cron tick with a backoff. Tries at a commit since the last one that
  -- succeeded: a try adds one before it starts; a success sets it to 0.
  attempts INTEGER NOT NULL DEFAULT 0,
  -- When the tick tries next: booked before each try as if it will fail (five minutes, doubled with every attempt, at
  -- most a day), and cleared by a success. Null: nothing to try.
  retry_at INTEGER
);

-- The repair step: repos with a retry booked, the earliest first.
CREATE INDEX app_repos_retry ON app_repos (retry_at) WHERE retry_at IS NOT NULL;

CREATE TRIGGER app_repos_owner_removed BEFORE INSERT ON app_repos
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- A single-use link made by an admin. 'join' creates a user; 'recover' adds a passkey to `owner`.
CREATE TABLE invites (
  id         TEXT PRIMARY KEY,
  code_hash  TEXT NOT NULL UNIQUE,        -- sha-256 hex of the code in /join/<code>
  kind       TEXT NOT NULL,               -- join | recover
  owner      TEXT REFERENCES users(id),   -- recover: whose passkey it adds; null for join
  created_by TEXT NOT NULL REFERENCES users(id),
  note       TEXT NOT NULL,               -- who it is for, in the admin's words
  created    INTEGER NOT NULL,
  expires    INTEGER NOT NULL,
  used       INTEGER,
  used_by    TEXT REFERENCES users(id),
  revoked    INTEGER
);

CREATE TRIGGER invites_owner_removed BEFORE INSERT ON invites
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- Slugs are unique per owner, not across everyone.
CREATE TABLE apps (
  id            TEXT PRIMARY KEY,
  owner         TEXT NOT NULL REFERENCES users(id),
  slug          TEXT NOT NULL,
  name          TEXT NOT NULL,
  icon          TEXT NOT NULL,            -- SVG source
  accent        TEXT NOT NULL,            -- #rrggbb
  grants        TEXT NOT NULL,            -- JSON AppGrants, see src/contract.ts: what the installed app may do
  live_version  INTEGER,                  -- null until first publish
  draft_version INTEGER,                  -- null when there is no draft
  created       INTEGER NOT NULL,
  deleted       INTEGER,
  -- The app's one sentence on what it does, written by the agent that made it and changed like its name (an identity
  -- change). Empty means none. One line of at most LIMITS.about_chars characters (src/contract.ts), which
  -- src/core/apps.ts enforces.
  about         TEXT NOT NULL DEFAULT '',
  shortcuts     TEXT NOT NULL DEFAULT '[]', -- long-press shortcuts: JSON list of at most four {name, url}, set with its identity
  -- Whose copy link made the app (src/core/copies.ts), kept so get_app can say so for as long as it runs that person's
  -- code: after the link, the giver's app or the giver's account is gone, and in a duplicate of the copy.
  copied_from   TEXT,
  brief         TEXT,                     -- what the app is for, as its owner and their agents agreed it: JSON AppBrief (src/contract.ts), or null
  layers        TEXT NOT NULL DEFAULT '[]' -- the layers it is built on, each pinned to the version it was made with: JSON [{name, version}]
);

CREATE UNIQUE INDEX apps_owner_slug ON apps (owner, slug) WHERE deleted IS NULL;

CREATE TRIGGER apps_owner_removed BEFORE INSERT ON apps
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TABLE app_versions (
  app_id     TEXT NOT NULL REFERENCES apps(id),
  version    INTEGER NOT NULL,
  note       TEXT,
  created    INTEGER NOT NULL,
  created_by TEXT NOT NULL,               -- actor name
  published  INTEGER,                     -- first time it went live
  -- The sha-1 of the commit on the app repo's main whose tree is exactly this version's files. Null: not mirrored
  -- (written while Artifacts was off, or the commit failed). COMMIT is an SQL keyword: always write it "commit".
  "commit"   TEXT,
  PRIMARY KEY (app_id, version)
);

CREATE TABLE app_files (
  app_id       TEXT NOT NULL,
  version      INTEGER NOT NULL,
  path         TEXT NOT NULL,             -- no leading slash, e.g. "index.html"
  content_type TEXT NOT NULL,
  blob         TEXT NOT NULL,             -- sha-256 hex of the bytes, which live in R2 under blobs/<blob>
  size         INTEGER NOT NULL DEFAULT 0,
  git          TEXT,                      -- the git blob id (sha-1) of the bytes, once they are in the app's repo; null until then
  PRIMARY KEY (app_id, version, path),
  FOREIGN KEY (app_id, version) REFERENCES app_versions(app_id, version)
);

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

CREATE TABLE kinds (
  app_id        TEXT NOT NULL REFERENCES apps(id),
  name          TEXT NOT NULL,            -- ^[a-z][a-z0-9_]{0,30}$
  owner         TEXT NOT NULL,
  schema        TEXT NOT NULL,            -- JSON Schema, type object
  search_fields TEXT NOT NULL,            -- JSON array of top-level field names
  created       INTEGER NOT NULL,
  updated       INTEGER NOT NULL,
  file_fields   TEXT NOT NULL DEFAULT '[]', -- JSON array of the kind's file fields, as `search_fields` is
  PRIMARY KEY (app_id, name)
);

CREATE TRIGGER kinds_owner_removed BEFORE INSERT ON kinds
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TABLE records (
  id      TEXT PRIMARY KEY,               -- uuid; a client may supply it on create
  owner   TEXT NOT NULL,
  app_id  TEXT NOT NULL REFERENCES apps(id),
  kind    TEXT NOT NULL,
  data    TEXT NOT NULL,                  -- JSON object
  version INTEGER NOT NULL DEFAULT 1,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  deleted INTEGER
);

-- Maintained by src/core/records.ts in the same batch as the record write.
-- A soft-deleted record has no row here.
CREATE VIRTUAL TABLE records_fts USING fts5 (
  record_id UNINDEXED,
  app_id UNINDEXED,
  kind UNINDEXED,
  text
);

CREATE INDEX records_list ON records (app_id, kind, deleted, updated DESC);

-- The record quota counts one owner's records that are not in the trash.
CREATE INDEX records_owner ON records (owner, deleted);

CREATE TRIGGER records_owner_removed BEFORE INSERT ON records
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

CREATE TABLE app_tokens (
  token_hash TEXT PRIMARY KEY,
  owner      TEXT NOT NULL,
  app_id     TEXT NOT NULL REFERENCES apps(id),
  type       TEXT NOT NULL,               -- installed | preview
  actor_id   TEXT NOT NULL,               -- passkey id (installed) or agent id (preview)
  actor_name TEXT NOT NULL,
  created    INTEGER NOT NULL,
  expires    INTEGER,
  revoked    INTEGER,
  last_used  INTEGER                      -- written at most once a day per token
);

CREATE INDEX app_tokens_app ON app_tokens (app_id, type);

CREATE TRIGGER app_tokens_owner_removed BEFORE INSERT ON app_tokens
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- One row per browser subscription. `app_id` NULL is the super app (approvals reach the owner);
-- an app's id is that app's own notifications. Only what the push service needs is kept.
CREATE TABLE push_subscriptions (
  id       TEXT PRIMARY KEY,
  owner    TEXT NOT NULL REFERENCES users(id),
  app_id   TEXT REFERENCES apps(id),
  endpoint TEXT NOT NULL UNIQUE,          -- https URL on the browser's push service; a capability, never returned
  p256dh   TEXT NOT NULL,                 -- the browser's public key, base64url
  auth     TEXT NOT NULL,                 -- its auth secret, base64url
  created  INTEGER NOT NULL,
  last_ok  INTEGER,                       -- the last time the push service took a message
  failed   INTEGER,                       -- when the last send failed; NULL after a success
  failure  TEXT                           -- what went wrong then
);

CREATE INDEX push_owner ON push_subscriptions (owner, app_id);

CREATE TRIGGER push_subscriptions_owner_removed BEFORE INSERT ON push_subscriptions
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- What the owner asked for from the super app's ask boxes, saved before the words go to an agent.
-- An agent reads them with list_user_requests. Times are unix milliseconds.
CREATE TABLE requests (
  id      TEXT PRIMARY KEY,
  owner   TEXT NOT NULL,
  app_id  TEXT REFERENCES apps(id),        -- the app a change is for; NULL for a new app
  text    TEXT NOT NULL,
  created INTEGER NOT NULL
);

CREATE INDEX requests_owner ON requests (owner, created DESC);

CREATE TRIGGER requests_owner_removed BEFORE INSERT ON requests
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TABLE scripts (
  app_id           TEXT PRIMARY KEY REFERENCES apps(id),
  owner            TEXT NOT NULL,
  grants           TEXT NOT NULL,              -- JSON ScriptGrants, see src/contract.ts
  cursor           INTEGER NOT NULL DEFAULT 0, -- the last events.id handed to onRecord: the events table is the outbox
  delivering_until INTEGER,                    -- lease on the cursor, so a kick and a tick never run one batch together
  next_run         INTEGER,                    -- when the schedule is next due; null without a schedule
  failures         INTEGER NOT NULL DEFAULT 0, -- failed runs in a row
  paused           INTEGER                     -- when triggers were paused, else null
);

CREATE INDEX scripts_due ON scripts (next_run) WHERE next_run IS NOT NULL AND paused IS NULL;

CREATE TRIGGER scripts_owner_removed BEFORE INSERT ON scripts
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TABLE script_runs (
  id      TEXT PRIMARY KEY,                    -- uuid; events.run_id points here
  app_id  TEXT NOT NULL REFERENCES apps(id),
  owner   TEXT NOT NULL,
  version INTEGER NOT NULL,                    -- the app version whose script.js ran
  trigger TEXT NOT NULL,                       -- scheduled | records | manual
  dry_run INTEGER NOT NULL DEFAULT 0,
  ok      INTEGER NOT NULL,
  error   TEXT,
  logs    TEXT NOT NULL,                       -- JSON array of lines
  usage   TEXT NOT NULL,                       -- JSON ScriptUsage
  started INTEGER NOT NULL,
  ms      INTEGER NOT NULL
);

CREATE INDEX script_runs_app ON script_runs (app_id, started DESC);

CREATE INDEX script_runs_started ON script_runs (started);

CREATE TRIGGER script_runs_owner_removed BEFORE INSERT ON script_runs
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- One-time codes of the grant: the super host makes one once the owner has confirmed, the app host trades it for
-- its cookie. A row lives 60 seconds.
CREATE TABLE grant_codes (
  code_hash  TEXT PRIMARY KEY,            -- sha-256 hex of the code
  app_id     TEXT NOT NULL REFERENCES apps(id),
  owner      TEXT NOT NULL REFERENCES users(id),
  actor_id   TEXT NOT NULL,               -- who confirmed: the passkey id, or the session's
  actor_name TEXT NOT NULL,
  state_hash TEXT NOT NULL,               -- sha-256 hex of the app host's __Host-grant cookie
  path       TEXT NOT NULL,               -- where on the app host to land
  expires    INTEGER NOT NULL
);

CREATE TRIGGER grant_codes_owner_removed BEFORE INSERT ON grant_codes
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- "Give a friend a copy": a single-use link to one published version of an app. Files and kinds are copied, never records.
CREATE TABLE copies (
  id          TEXT PRIMARY KEY,
  code_hash   TEXT NOT NULL UNIQUE,       -- sha-256 hex of the code in /copy/<code>
  owner       TEXT NOT NULL REFERENCES users(id),
  app_id      TEXT NOT NULL REFERENCES apps(id),
  version     INTEGER NOT NULL,           -- the live version when the link was made
  created     INTEGER NOT NULL,
  expires     INTEGER NOT NULL,
  used        INTEGER,
  used_by_app TEXT REFERENCES apps(id),   -- the receiver's new app
  revoked     INTEGER                     -- when the giver cancelled it
);

CREATE INDEX copies_app ON copies (app_id);

CREATE TRIGGER copies_owner_removed BEFORE INSERT ON copies
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- What a person typed in the super app's feedback box, for the admin. Agent feedback stays in `feedback`.
CREATE TABLE tester_feedback (
  id      TEXT PRIMARY KEY,
  owner   TEXT NOT NULL REFERENCES users(id),
  app_id  TEXT REFERENCES apps(id),
  text    TEXT NOT NULL,
  device  TEXT NOT NULL,                  -- Android | iPad | iPhone | computer
  created INTEGER NOT NULL,
  status  TEXT NOT NULL DEFAULT 'new'     -- new | triaged
);

CREATE TRIGGER tester_feedback_owner_removed BEFORE INSERT ON tester_feedback
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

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

CREATE TRIGGER routines_owner_removed BEFORE INSERT ON routines
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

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

CREATE TRIGGER record_files_owner_removed BEFORE INSERT ON record_files
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

CREATE TABLE file_removals (key TEXT PRIMARY KEY NOT NULL, at INTEGER NOT NULL);

-- Open sign-up. The admin opens or closes the door from the admin screen, and caps how many people may join without an
-- invite in one UTC day. The state is one row, read on every join, so closing the door takes effect at once, with no
-- deploy. A new Handroll starts closed: invite-only.
CREATE TABLE signup (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  open       INTEGER NOT NULL DEFAULT 0,
  daily_cap  INTEGER NOT NULL DEFAULT 100,
  changed    INTEGER,                    -- when the admin last set it
  changed_by TEXT REFERENCES users(id)
);
INSERT INTO signup (id) VALUES (1);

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

CREATE TRIGGER record_totals_owner_removed BEFORE INSERT ON record_totals
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- The last errors an app's pages met, for its owner's agent to read in get_app (src/core/app-errors.ts). The data
-- client reports each one from the page; a repeat of the same message at the same place in the same version adds to
-- `count` and moves `last`. At most LIMITS.app_errors rows an app: each report drops the ones last seen longest ago.
-- `message` is cut to LIMITS.app_error_chars and `at` is a file, line and column, never a query string.
CREATE TABLE app_errors (
  id      INTEGER PRIMARY KEY,
  owner   TEXT NOT NULL REFERENCES users(id),
  app_id  TEXT NOT NULL REFERENCES apps(id),
  version INTEGER NOT NULL,
  message TEXT NOT NULL,
  at      TEXT NOT NULL,  -- '' when the page gave no place
  count   INTEGER NOT NULL,
  first   INTEGER NOT NULL,
  last    INTEGER NOT NULL,
  UNIQUE (app_id, version, message, at)
);

CREATE INDEX app_errors_last ON app_errors (app_id, last);

CREATE INDEX app_errors_owner ON app_errors (owner);

CREATE TRIGGER app_errors_owner_removed BEFORE INSERT ON app_errors
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- App-file bytes in R2 (`blobs/<sha-256>`) are deleted once no `app_files` row names them, after a grace period
-- (src/core/blobs.ts, `blobs.sweep`). A mark says "this blob may be named by nothing since `at`": the sweep looks only
-- at marks; bytes stored before the marks existed get theirs from the pass of `blob_sweep`.
--
-- Marks are set by `blobs.put` before it stores bytes, so bytes whose batch then fails are found, and by the triggers
-- on `app_files` whenever a row stops naming a blob. A put sets `at` to now, so bytes being written again are safe for
-- the whole grace period. `claimed` is the time until which a sweep may still be deleting the blob: a put that finds it
-- later than now waits until then before storing, so the delete cannot land after its bytes.
--
-- Not an owner's data: one blob may be named by apps of several owners. The export leaves it out.
CREATE TABLE blob_marks (
  blob    TEXT PRIMARY KEY NOT NULL,           -- sha-256 hex, as app_files.blob
  at      INTEGER NOT NULL,                    -- unix ms: last put, when a row stopped naming it, or when the pass found it
  claimed INTEGER,                             -- unix ms: a sweep may delete the blob until then
  size    INTEGER,                             -- bytes, as stored
  found   INTEGER                              -- 1 when the pass of `blob_sweep` marked it; a put or a trigger since sets it NULL
);

CREATE INDEX blob_marks_at ON blob_marks (at);

-- Bytes stored before the marks existed carry no mark, nor do bytes an older Worker stores during a deploy or after a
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

-- A scratch: one app's own set of records for its draft's preview, so that a preview never reads or writes the records
-- the owner keeps. The four tables below hold what `records`, `records_fts`, `events` and `idempotency` hold, column
-- for column, and src/core/records.ts runs the same statements on either set. A record copied from the app keeps its
-- id, so `scratch_records` is keyed by app and id: the same id is in `records` too.
--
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

CREATE TRIGGER scratches_owner_removed BEFORE INSERT ON scratches
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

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

CREATE TRIGGER scratch_records_owner_removed BEFORE INSERT ON scratch_records
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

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

CREATE TRIGGER scratch_idempotency_owner_removed BEFORE INSERT ON scratch_idempotency
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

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

-- A scratch event's id is never an app event's: its counter starts far past any id `events` will reach, so an undo
-- sent to the wrong one of the two finds no such event and changes nothing.
INSERT INTO sqlite_sequence (name, seq) VALUES ('scratch_events', 999999999999);

CREATE INDEX scratch_events_app ON scratch_events (app_id, id DESC);

CREATE INDEX scratch_events_owner ON scratch_events (owner);

CREATE INDEX scratch_events_run ON scratch_events (run_id) WHERE run_id IS NOT NULL;

CREATE TRIGGER scratch_events_owner_removed BEFORE INSERT ON scratch_events
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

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

CREATE TRIGGER native_push_devices_owner_removed BEFORE INSERT ON native_push_devices
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

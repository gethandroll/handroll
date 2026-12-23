-- An app's records used by more than its owner (src/core/sharing.ts). A shared app stays one app with one owner; a
-- member is a person let in to it. `member` in every table here is that person's users.id, and null means the owner.

CREATE TABLE members (
  app_id TEXT NOT NULL REFERENCES apps(id),
  owner  TEXT NOT NULL REFERENCES users(id),  -- the app's owner
  member TEXT NOT NULL REFERENCES users(id),
  joined INTEGER NOT NULL,                    -- the last time they joined
  ended  INTEGER,                             -- when they left or were removed; null while they are in
  PRIMARY KEY (app_id, member),
  CHECK (member <> owner)
);

CREATE INDEX members_member ON members (member);
CREATE INDEX members_owner ON members (owner);

-- As every table with an owner has, and the same for the member: neither's account may be a removed one.
CREATE TRIGGER members_owner_removed BEFORE INSERT ON members
WHEN EXISTS (SELECT 1 FROM users WHERE id IN (NEW.owner, NEW.member) AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- The app a link of kind 'share' lets a person in to. Its `owner` and `created_by` are both the app's owner.
ALTER TABLE invites ADD COLUMN app_id TEXT REFERENCES apps(id);
CREATE INDEX invites_app ON invites (app_id) WHERE app_id IS NOT NULL;

-- Whose sign-in, code or device it is. `owner` stays the app's owner, whose records it reaches.
ALTER TABLE app_tokens ADD COLUMN member TEXT REFERENCES users(id);
ALTER TABLE grant_codes ADD COLUMN member TEXT REFERENCES users(id);
ALTER TABLE push_subscriptions ADD COLUMN member TEXT REFERENCES users(id);
CREATE INDEX app_tokens_member ON app_tokens (member) WHERE member IS NOT NULL;
CREATE INDEX push_subscriptions_member ON push_subscriptions (member) WHERE member IS NOT NULL;

-- A row naming a member is written only while that person is in that app. Each request checks the membership again: this
-- keeps one that was past its checks when the membership ended from leaving a row behind. A preview is only ever the
-- owner's side, so its token names no member.
CREATE TRIGGER app_tokens_member_in BEFORE INSERT ON app_tokens
WHEN NEW.member IS NOT NULL
 AND (NEW.type <> 'installed'
  OR NOT EXISTS (SELECT 1 FROM members WHERE app_id = NEW.app_id AND member = NEW.member AND owner = NEW.owner AND ended IS NULL))
BEGIN SELECT RAISE(ABORT, 'not a member'); END;

CREATE TRIGGER grant_codes_member_in BEFORE INSERT ON grant_codes
WHEN NEW.member IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM members WHERE app_id = NEW.app_id AND member = NEW.member AND owner = NEW.owner AND ended IS NULL)
BEGIN SELECT RAISE(ABORT, 'not a member'); END;

CREATE TRIGGER push_subscriptions_member_in BEFORE INSERT ON push_subscriptions
WHEN NEW.member IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM members WHERE app_id = NEW.app_id AND member = NEW.member AND owner = NEW.owner AND ended IS NULL)
BEGIN SELECT RAISE(ABORT, 'not a member'); END;

-- The member who made a record and the one who last changed it; null for the owner's side: the owner, their agents and
-- the app's script. An id and never a name, which is looked up, so it goes when the member's account does.
ALTER TABLE records ADD COLUMN created_by TEXT;
ALTER TABLE records ADD COLUMN updated_by TEXT;
ALTER TABLE scratch_records ADD COLUMN created_by TEXT;
ALTER TABLE scratch_records ADD COLUMN updated_by TEXT;

-- 1 while the owner's agents may use the app's records. The owner chooses when they first share the app.
ALTER TABLE apps ADD COLUMN agent_records INTEGER NOT NULL DEFAULT 1;

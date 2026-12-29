-- The key a home screen widget holds, and the one-time code it is made from: rows of `app_tokens` with the types `widget`
-- and `widget_link`, whose `token_hash` is `widget:<sha-256>`, which no lookup of an app's token finds (src/core/widget-keys.ts).
-- `phone` is the hash of a cookie of the browser that asked for it, so that signing out there ends it.
ALTER TABLE app_tokens ADD COLUMN phone TEXT;
CREATE INDEX app_tokens_phone ON app_tokens (phone) WHERE phone IS NOT NULL;

-- As it was made in 0009_sharing.sql, and for these two types as for an installed app: a person in the app may hold one.
DROP TRIGGER app_tokens_member_in;
CREATE TRIGGER app_tokens_member_in BEFORE INSERT ON app_tokens
WHEN NEW.member IS NOT NULL
 AND (NEW.type NOT IN ('installed', 'widget', 'widget_link')
  OR NOT EXISTS (SELECT 1 FROM members WHERE app_id = NEW.app_id AND member = NEW.member AND owner = NEW.owner AND ended IS NULL))
BEGIN SELECT RAISE(ABORT, 'not a member'); END;

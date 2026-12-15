-- Whose copy link made an app (src/core/copies.ts), kept on the app so get_app can say so for as long as it runs that
-- person's code: after the link, the giver's app or the giver's account is gone, and in a duplicate of the copy.
ALTER TABLE apps ADD COLUMN copied_from TEXT;

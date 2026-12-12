-- Open sign-up. The admin opens or closes the door from the admin screen, and caps how many people may join without an
-- invite in one UTC day. The state is one row, read on every join, so closing the door takes effect at once, with no
-- deploy. A new Handroll starts closed: invite-only, as before.

CREATE TABLE signup (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  open       INTEGER NOT NULL DEFAULT 0,
  daily_cap  INTEGER NOT NULL DEFAULT 100,
  changed    INTEGER,                    -- when the admin last set it
  changed_by TEXT REFERENCES users(id)
);
INSERT INTO signup (id) VALUES (1);

-- How each person joined: 'invite' or 'open'. NULL for the first account, made with the setup secret. Every account
-- before this migration joined by invite or is that first account; both read as 'invite'.
ALTER TABLE users ADD COLUMN joined_via TEXT;
UPDATE users SET joined_via = 'invite';
-- The count of open sign-ups in the current UTC day.
CREATE INDEX users_joined ON users (joined_via, created);

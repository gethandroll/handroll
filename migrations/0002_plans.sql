-- Paid plans (src/core/plans.ts, src/core/billing.ts) and the sleep of idle free apps (src/core/idle.ts).

-- At most one row per account: the plan it holds and until when. No row, or a row whose `until` has passed, is Free.
-- A Stripe subscription and an admin's grant write the same row, so a lapse, a grant running out and a cancel at the
-- period's end all come down to `until` passing. `customer` stays after a lapse, so a returning person keeps one
-- Stripe customer. Handroll keeps no email and no card: Stripe holds those.
CREATE TABLE plans (
  owner        TEXT PRIMARY KEY REFERENCES users(id),
  plan         TEXT NOT NULL,             -- a key of PLANS in src/contract.ts other than 'free'
  until        INTEGER NOT NULL,          -- unix ms; the plan holds while this is in the future
  source       TEXT NOT NULL,             -- 'stripe' or 'grant'
  customer     TEXT,                      -- Stripe's customer id
  subscription TEXT,                      -- Stripe's id of the subscription that still exists there, paid or not; null when none does
  note         TEXT NOT NULL DEFAULT '',  -- the admin's note on a grant
  updated      INTEGER NOT NULL
);

CREATE UNIQUE INDEX plans_subscription ON plans (subscription);

CREATE TRIGGER plans_owner_removed BEFORE INSERT ON plans
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

-- The moment billing was first turned on, in one row written once (`plans.start`, src/core/plans.ts) with a grant to every
-- account there was. Until it is there no account is held to Free, so turning billing on never locks an app before the
-- grants are written, and turning it off and on again gives nothing twice.
CREATE TABLE billing_start (id INTEGER PRIMARY KEY CHECK (id = 1), at INTEGER NOT NULL);

-- When the owner's installed app or a preview last opened the app (written at most once a day, whether or not billing
-- is on), and when it fell asleep (null while awake). Every app that exists now counts as opened now.
ALTER TABLE apps ADD COLUMN active INTEGER;
ALTER TABLE apps ADD COLUMN idle INTEGER;
UPDATE apps SET active = unixepoch() * 1000;

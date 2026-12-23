-- The tips a new person is shown in their first two weeks (src/core/tips.ts): JSON `TipState` of src/contract.ts, which
-- tips were told, how, what the person did about each, whether they turned tips off, and the time zone of someone who
-- asked for tips as notifications. The cron empties it from day 18 of the account on. It goes with the account, as the
-- rest of `settings` does.
ALTER TABLE settings ADD COLUMN tips TEXT NOT NULL DEFAULT '{}';

-- What a tip is chosen from is read by owner, for one person at a time on Home and for each the cron has something for:
-- their apps, removed ones too (`apps_owner_slug` leaves those out), and their agents. The last holds only the accounts
-- with a state to look at, so a tick of the cron reads none of the others.
CREATE INDEX apps_owner ON apps (owner);
CREATE INDEX agents_owner ON agents (owner);
CREATE INDEX settings_tips ON settings (owner) WHERE tips != '{}';

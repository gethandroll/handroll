-- How many accounts may be made without an invite of the admin's, in all: the admin raises the number to let more people
-- in (src/core/signup.ts). `daily_cap`, the most there could be in a day, is read by nothing since; it stays for the
-- version before.
ALTER TABLE signup ADD COLUMN spots INTEGER NOT NULL DEFAULT 100;

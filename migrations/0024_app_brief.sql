-- What the app is for, as its owner and their agents agreed it: JSON `AppBrief` (src/contract.ts), or null for none.
ALTER TABLE apps ADD COLUMN brief TEXT;

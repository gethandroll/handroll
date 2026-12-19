-- When the week-one card was answered or dismissed; null until then.
ALTER TABLE users ADD COLUMN week_one_asked INTEGER;

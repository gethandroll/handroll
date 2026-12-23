-- What an owner sends from inside an app in Review mode (src/core/reports.ts).

-- Where the words came from: 'ask', an ask box of the super app, or 'app', a report sent from inside the app they are about.
ALTER TABLE requests ADD COLUMN source TEXT NOT NULL DEFAULT 'ask';

-- 1 while the owner has the app in Review mode: only then does it offer to send a report, and only then is one taken.
ALTER TABLE apps ADD COLUMN review_mode INTEGER NOT NULL DEFAULT 0;

-- What a report carried beside its words. In a table of its own so that it can go sooner than the words do: the cron
-- deletes it after LIMITS.report_days, and an app keeps that of its newest LIMITS.reports_kept reports.
CREATE TABLE report_evidence (
  request_id TEXT PRIMARY KEY REFERENCES requests(id),
  owner      TEXT NOT NULL,
  app_id     TEXT NOT NULL,
  evidence   TEXT NOT NULL,                -- JSON: ReportEvidence in src/contract.ts
  picture    BLOB,                         -- a JPEG of the screen, or null when it was left out or could not be drawn
  created    INTEGER NOT NULL              -- the request's
);

CREATE INDEX report_evidence_app ON report_evidence (app_id, created);
CREATE INDEX report_evidence_owner ON report_evidence (owner);

CREATE TRIGGER report_evidence_owner_removed BEFORE INSERT ON report_evidence
WHEN EXISTS (SELECT 1 FROM users WHERE id = NEW.owner AND removed IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'owner removed'); END;

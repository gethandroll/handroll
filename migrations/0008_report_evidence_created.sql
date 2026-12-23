-- The cron deletes old evidence every few minutes (reports.sweep): without this it would read every row each time.
CREATE INDEX report_evidence_created ON report_evidence (created);

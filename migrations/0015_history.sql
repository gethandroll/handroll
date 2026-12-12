-- The cron prunes the change history past its retention (LIMITS.history_days), oldest first and a bounded batch a
-- tick (src/core/history.ts). These indexes let it find the oldest rows of each table without reading the rest.
-- The events index holds only the rows it may prune, so the events it keeps for good are never read again; its terms
-- are repeated word for word by the query, which is how SQLite knows it may use a partial index.
CREATE INDEX events_prunable ON events (created)
  WHERE (action LIKE 'record.%' OR action = 'script.run') AND (action != 'record.delete' OR undone_by IS NOT NULL);
CREATE INDEX script_runs_started ON script_runs (started);
CREATE INDEX egress_log_created ON egress_log (created);
CREATE INDEX idempotency_created ON idempotency (created);

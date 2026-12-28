-- The addresses of pictures that agents asked for (src/core/picture-import.ts) are pruned with the change history
-- (src/core/history.ts). This index holds only those events, so the cron finds the oldest without reading the rest; its
-- term is repeated word for word by the query, which is how SQLite knows it may use a partial index.
CREATE INDEX events_imports ON events (created) WHERE action = 'file.import';

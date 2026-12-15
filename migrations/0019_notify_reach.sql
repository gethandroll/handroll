-- Whether an app's last notification reached a device (src/core/attention.ts) is read from its newest notification
-- event. This index holds only those events, so the read never walks the app's other history. Its terms are repeated
-- word for word by the query, which is how SQLite knows it may use a partial index.
CREATE INDEX events_notify ON events (app_id, id DESC) WHERE action IN ('app.notify', 'app.notify_unreached');

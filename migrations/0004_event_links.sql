-- An event and the undo that reverses it point at each other (`undoes`, `undone_by`), with foreign keys. With foreign
-- keys on, deleting an event looks for the events that point at it, and with no index on either column each delete reads
-- the whole table twice: pruning a batch beside a large history, or removing an account, held the database for seconds.
-- Only events that are part of an undo have a link, so the indexes hold just those.

CREATE INDEX events_undoes ON events (undoes) WHERE undoes IS NOT NULL;

CREATE INDEX events_undone_by ON events (undone_by) WHERE undone_by IS NOT NULL;

CREATE INDEX scratch_events_undoes ON scratch_events (undoes) WHERE undoes IS NOT NULL;

CREATE INDEX scratch_events_undone_by ON scratch_events (undone_by) WHERE undone_by IS NOT NULL;

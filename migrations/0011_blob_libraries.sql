-- Which of the libraries under /_handroll/lib/ each page and script of an app names (src/core/libraries.ts). Files are
-- stored by hash, so a row never goes out of date, and one stands for every version and app that holds the file. A
-- trigger makes the row when a file is stored, whoever stores it, and the cron reads the file and fills in `ids`. A file
-- not read yet gets its tries back when it is stored again, since its bytes may have been missing until then. No
-- owner column: several owners can share a blob. The sweep of blobs deletes a row with its bytes.
CREATE TABLE blob_libraries (
  blob  TEXT PRIMARY KEY NOT NULL,  -- sha-256 hex, as app_files.blob
  ids   TEXT,                       -- JSON array of the library ids the file names, served or not. NULL until a tick has read it
  tried INTEGER NOT NULL DEFAULT 0  -- times a tick took it to read since it was last stored: the least tried go first
);
CREATE INDEX blob_libraries_unread ON blob_libraries (tried) WHERE ids IS NULL;

-- The kinds of file the service worker looks in too (client/sw.js). GLOB minds case, as it does.
CREATE TRIGGER app_files_library_added AFTER INSERT ON app_files
WHEN NEW.path GLOB '*.html' OR NEW.path GLOB '*.js' OR NEW.path GLOB '*.mjs'
BEGIN
  INSERT INTO blob_libraries (blob) VALUES (NEW.blob) ON CONFLICT (blob) DO UPDATE SET tried = 0 WHERE ids IS NULL;
END;

CREATE TRIGGER app_files_library_replaced AFTER UPDATE OF blob ON app_files
WHEN NEW.path GLOB '*.html' OR NEW.path GLOB '*.js' OR NEW.path GLOB '*.mjs'
BEGIN
  INSERT INTO blob_libraries (blob) VALUES (NEW.blob) ON CONFLICT (blob) DO UPDATE SET tried = 0 WHERE ids IS NULL;
END;

INSERT INTO blob_libraries (blob)
SELECT DISTINCT blob FROM app_files WHERE path GLOB '*.html' OR path GLOB '*.js' OR path GLOB '*.mjs'
ON CONFLICT (blob) DO NOTHING;

CREATE TABLE IF NOT EXISTS workshop_version (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner INTEGER NOT NULL,
  name TEXT NOT NULL,
  archive_id INTEGER,
  created INTEGER NOT NULL,
  design TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS workshop_version_owner ON workshop_version(owner,id);

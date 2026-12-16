ALTER TABLE contest_archive_entry ADD COLUMN source_key TEXT;
CREATE UNIQUE INDEX contest_archive_source ON contest_archive_entry(source_key);

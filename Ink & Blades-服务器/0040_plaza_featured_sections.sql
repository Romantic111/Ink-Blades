CREATE TABLE plaza_featured_section (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE
);
CREATE TABLE plaza_featured_assignment (
  post_id INTEGER PRIMARY KEY REFERENCES feed_post(id) ON DELETE CASCADE,
  section_id INTEGER NOT NULL REFERENCES plaza_featured_section(id)
);
CREATE INDEX plaza_featured_assignment_section ON plaza_featured_assignment(section_id,post_id);

CREATE TABLE creator_column (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author TEXT NOT NULL REFERENCES platform_user(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  cover TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX creator_column_author ON creator_column(author, updated_at DESC);

CREATE TABLE creator_column_item (
  column_id INTEGER NOT NULL REFERENCES creator_column(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES feed_post(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  added_at INTEGER NOT NULL,
  PRIMARY KEY(column_id, post_id)
);
CREATE INDEX creator_column_item_post ON creator_column_item(post_id);
CREATE INDEX creator_column_item_col ON creator_column_item(column_id, position, added_at);

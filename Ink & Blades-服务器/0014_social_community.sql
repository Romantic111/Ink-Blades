ALTER TABLE feed_comment ADD COLUMN parent_id INTEGER REFERENCES feed_comment(id) ON DELETE CASCADE;

CREATE TABLE feed_image (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES feed_post(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  image TEXT NOT NULL
);
CREATE INDEX feed_image_post ON feed_image(post_id, position);

CREATE TABLE feed_bookmark (
  post_id INTEGER NOT NULL REFERENCES feed_post(id) ON DELETE CASCADE,
  author TEXT NOT NULL REFERENCES platform_user(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(post_id, author)
);
CREATE INDEX feed_bookmark_author ON feed_bookmark(author, created_at DESC);

CREATE TABLE platform_follow (
  follower TEXT NOT NULL REFERENCES platform_user(id),
  followee TEXT NOT NULL REFERENCES platform_user(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(follower, followee),
  CHECK(follower <> followee)
);
CREATE INDEX platform_follow_followee ON platform_follow(followee);

CREATE TABLE user_notification (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient TEXT NOT NULL REFERENCES platform_user(id),
  actor TEXT NOT NULL REFERENCES platform_user(id),
  kind TEXT NOT NULL CHECK(kind IN ('like','comment','reply','follow','friend_req','friend_ok','dm')),
  target_id INTEGER,
  snippet TEXT NOT NULL DEFAULT '',
  read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX user_notification_inbox ON user_notification(recipient, read, id DESC);

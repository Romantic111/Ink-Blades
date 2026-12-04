CREATE TABLE feed_post (
  id INTEGER PRIMARY KEY AUTOINCREMENT, author TEXT NOT NULL REFERENCES platform_user(id),
  scope TEXT NOT NULL CHECK(scope IN ('friends','blog')), body TEXT NOT NULL, image TEXT, posted INTEGER NOT NULL
);
CREATE INDEX feed_post_scope ON feed_post(scope,id);
CREATE TABLE feed_comment (
  id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL REFERENCES feed_post(id) ON DELETE CASCADE,
  author TEXT NOT NULL REFERENCES platform_user(id), body TEXT NOT NULL, image TEXT, posted INTEGER NOT NULL
);
CREATE INDEX feed_comment_post ON feed_comment(post_id,id);
CREATE TABLE feed_like (
  post_id INTEGER NOT NULL REFERENCES feed_post(id) ON DELETE CASCADE, author TEXT NOT NULL REFERENCES platform_user(id),
  PRIMARY KEY(post_id,author)
);

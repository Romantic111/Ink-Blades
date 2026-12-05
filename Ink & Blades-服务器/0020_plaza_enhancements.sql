-- 阶段 3 公开广场增强表：话题标签、转发引用、内容举报
CREATE TABLE plaza_topic (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

CREATE TABLE plaza_post_topic (
  topic_id INTEGER NOT NULL REFERENCES plaza_topic(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES feed_post(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(topic_id, post_id)
);
CREATE INDEX plaza_post_topic_post ON plaza_post_topic(post_id);

CREATE TABLE plaza_repost (
  post_id INTEGER PRIMARY KEY REFERENCES feed_post(id) ON DELETE CASCADE,
  source_post_id INTEGER NOT NULL REFERENCES feed_post(id) ON DELETE CASCADE,
  author TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX plaza_repost_source ON plaza_repost(source_post_id);

CREATE TABLE plaza_report (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target_type TEXT NOT NULL CHECK(target_type IN ('post','comment')),
  target_id INTEGER NOT NULL,
  reporter_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewed','dismissed')),
  created_at INTEGER NOT NULL,
  UNIQUE(target_type, target_id, reporter_id)
);
CREATE INDEX plaza_report_target ON plaza_report(target_type, target_id);

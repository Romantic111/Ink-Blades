-- 阶段 7 DIY 广场结构化快评、技能逐条批注与社区经验激励账本（仅新增表与索引，零破坏性变更）

CREATE TABLE IF NOT EXISTS post_strength_vote (
  post_id INTEGER NOT NULL REFERENCES feed_post(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  stance TEXT NOT NULL CHECK(stance IN ('weak', 'balanced', 'strong', 'op')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(post_id, user_id)
);
CREATE INDEX IF NOT EXISTS post_strength_vote_post ON post_strength_vote(post_id, stance);

CREATE TABLE IF NOT EXISTS post_skill_note (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES feed_post(id) ON DELETE CASCADE,
  skill_index INTEGER NOT NULL DEFAULT 0,
  skill_name TEXT NOT NULL,
  author_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  adopted INTEGER NOT NULL DEFAULT 0 CHECK(adopted IN (0, 1)),
  adopted_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS post_skill_note_post ON post_skill_note(post_id, skill_index, id ASC);
CREATE INDEX IF NOT EXISTS post_skill_note_author ON post_skill_note(author_id, adopted);

CREATE TABLE IF NOT EXISTS user_xp_event (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('daily', 'review', 'note_adopted')),
  ref_key TEXT NOT NULL,
  xp INTEGER NOT NULL CHECK(xp > 0),
  created_at INTEGER NOT NULL,
  UNIQUE(user_id, kind, ref_key)
);
CREATE INDEX IF NOT EXISTS user_xp_event_user ON user_xp_event(user_id, created_at DESC);

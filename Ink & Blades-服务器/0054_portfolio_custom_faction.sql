-- 放开个人作品集卡面的势力约束，支持自定义势力（1~8 个字符，如唐、汉、仙、魔等）
CREATE TABLE user_portfolio_card_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  general_name TEXT NOT NULL,
  faction TEXT NOT NULL DEFAULT '群' CHECK(length(trim(faction)) BETWEEN 1 AND 8),
  hp TEXT NOT NULL DEFAULT '4',
  skills TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  season_label TEXT NOT NULL DEFAULT '',
  image TEXT,
  post_id INTEGER REFERENCES feed_post(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT INTO user_portfolio_card_new(
  id, user_id, title, general_name, faction, hp, skills, notes, tags, season_label, image, post_id, created_at, updated_at
)
SELECT
  id, user_id, title, general_name, faction, hp, skills, notes, tags, season_label, image, post_id, created_at, updated_at
FROM user_portfolio_card;

DROP TABLE user_portfolio_card;
ALTER TABLE user_portfolio_card_new RENAME TO user_portfolio_card;
CREATE INDEX IF NOT EXISTS user_portfolio_card_user ON user_portfolio_card(user_id, updated_at DESC);

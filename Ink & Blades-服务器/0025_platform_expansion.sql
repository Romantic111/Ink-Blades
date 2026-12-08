-- 平台全面扩展迁移：设备会话元数据、聊天置顶、个人作品集与荣誉勋章、多届赛事档案、全站通知/公告与站内管理
CREATE TABLE IF NOT EXISTS platform_session_meta (
  digest TEXT PRIMARY KEY REFERENCES platform_session(digest) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  device_label TEXT NOT NULL DEFAULT '未知设备',
  platform TEXT NOT NULL DEFAULT 'web',
  ip TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS platform_session_meta_user ON platform_session_meta(user_id, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS chat_message_pin (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope TEXT NOT NULL CHECK(scope IN ('public','group','dm')),
  channel_id INTEGER NOT NULL DEFAULT 0,
  peer_low TEXT NOT NULL DEFAULT '',
  peer_high TEXT NOT NULL DEFAULT '',
  msg_id INTEGER NOT NULL,
  sender_name TEXT NOT NULL DEFAULT '',
  snippet TEXT NOT NULL DEFAULT '',
  pinned_by TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  pinned_at INTEGER NOT NULL,
  UNIQUE(scope, channel_id, peer_low, peer_high, msg_id)
);
CREATE INDEX IF NOT EXISTS chat_message_pin_lookup ON chat_message_pin(scope, channel_id, peer_low, peer_high, pinned_at DESC);

CREATE TABLE IF NOT EXISTS user_portfolio_card (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  general_name TEXT NOT NULL,
  faction TEXT NOT NULL DEFAULT '群' CHECK(faction IN ('魏','蜀','吴','群','神','晋')),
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
CREATE INDEX IF NOT EXISTS user_portfolio_card_user ON user_portfolio_card(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS user_medal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'gold' CHECK(tier IN ('gold','silver','bronze','judge','featured','special')),
  season_name TEXT NOT NULL DEFAULT '第一届 · 三角D行动',
  reason TEXT NOT NULL DEFAULT '',
  granted_by TEXT REFERENCES platform_user(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(user_id, code)
);
CREATE INDEX IF NOT EXISTS user_medal_user ON user_medal(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS contest_season (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('upcoming','active','archived')),
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  champion_summary TEXT NOT NULL DEFAULT '',
  rules_summary TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES platform_user(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS contest_archive_entry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id INTEGER NOT NULL REFERENCES contest_season(id) ON DELETE CASCADE,
  rank_label TEXT NOT NULL,
  award_title TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_uid INTEGER,
  work_title TEXT NOT NULL,
  faction TEXT NOT NULL DEFAULT '群',
  summary TEXT NOT NULL DEFAULT '',
  score TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS contest_archive_entry_season ON contest_archive_entry(season_id, id ASC);

INSERT OR IGNORE INTO contest_season(
  slug, name, subtitle, theme, status, start_date, end_date, champion_summary, rules_summary, created_at, updated_at
) VALUES (
  's1-sjd-action',
  '第一届 · 三角D行动',
  '大地图撤离 × 限时主题制卡赛',
  '干员探索、拉闸突围与多维度评审结合的三人小队赛季。',
  'active',
  '2026-11-28',
  '2026-12-20',
  '进行中（最终积分与带出榜单以赛后公示为准）',
  '每轮在地图选点行动，依据格位性质触发公开题/保险题/拉闸题，完成设计并成功撤离以带出现金结算名次。',
  CAST(strftime('%s', 'now') AS INTEGER) * 1000,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000
);

CREATE TABLE IF NOT EXISTS system_notification (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('system','contest','medal','moderation','team_invite','mention')),
  title TEXT NOT NULL,
  snippet TEXT NOT NULL DEFAULT '',
  link_tab TEXT NOT NULL DEFAULT '',
  link_target TEXT NOT NULL DEFAULT '',
  read INTEGER NOT NULL DEFAULT 0 CHECK(read IN (0,1)),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS system_notification_inbox ON system_notification(recipient_id, read, id DESC);

CREATE TABLE IF NOT EXISTS user_moderation (
  user_id TEXT PRIMARY KEY REFERENCES platform_user(id) ON DELETE CASCADE,
  muted_until INTEGER NOT NULL DEFAULT 0,
  banned INTEGER NOT NULL DEFAULT 0 CHECK(banned IN (0,1)),
  reason TEXT NOT NULL DEFAULT '',
  updated_by TEXT REFERENCES platform_user(id) ON DELETE SET NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS plaza_post_meta (
  post_id INTEGER PRIMARY KEY REFERENCES feed_post(id) ON DELETE CASCADE,
  pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0,1)),
  featured INTEGER NOT NULL DEFAULT 0 CHECK(featured IN (0,1)),
  updated_by TEXT REFERENCES platform_user(id) ON DELETE SET NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS site_announcement (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'info' CHECK(level IN ('info','warning','contest')),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  author_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS site_announcement_active ON site_announcement(active, created_at DESC);

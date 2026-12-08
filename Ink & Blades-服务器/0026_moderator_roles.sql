-- 平台管理员任命表（由版主任命/撤销，与赛事评委 account 表解耦）
CREATE TABLE IF NOT EXISTS platform_moderator (
  user_id TEXT PRIMARY KEY REFERENCES platform_user(id) ON DELETE CASCADE,
  granted_by TEXT REFERENCES platform_user(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);

-- 阶段 6 聊天图片与文件附件表（按会话范围隔离访问权限）
CREATE TABLE chat_attachment (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope TEXT NOT NULL CHECK(scope IN ('public','group','dm')),
  channel_id INTEGER NOT NULL DEFAULT 0,
  uploader_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('image','file')),
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  content BLOB NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX chat_attachment_scope ON chat_attachment(scope, channel_id, created_at);

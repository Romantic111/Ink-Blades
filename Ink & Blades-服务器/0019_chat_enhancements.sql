-- 阶段 2 消息增强表：撤回记录、私聊会话偏好/已读游标、@提及通知
CREATE TABLE chat_message_recall (
  scope TEXT NOT NULL CHECK(scope IN ('public','group','dm')),
  msg_id INTEGER NOT NULL,
  recalled_by TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  recalled_at INTEGER NOT NULL,
  PRIMARY KEY(scope, msg_id)
);

CREATE TABLE chat_dm_pref (
  user_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  peer_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0,1)),
  muted INTEGER NOT NULL DEFAULT 0 CHECK(muted IN (0,1)),
  dm_last_read_id INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(user_id, peer_id)
);

CREATE TABLE chat_mention (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope TEXT NOT NULL CHECK(scope IN ('public','group')),
  channel_id INTEGER NOT NULL,
  msg_id INTEGER NOT NULL,
  sender_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  read_at INTEGER
);
CREATE INDEX chat_mention_inbox ON chat_mention(recipient_id, read_at, scope, channel_id);

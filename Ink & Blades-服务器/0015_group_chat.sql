CREATE TABLE chat_group (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  owner TEXT NOT NULL REFERENCES platform_user(id),
  created_at INTEGER NOT NULL
);

CREATE TABLE chat_group_member (
  group_id INTEGER NOT NULL REFERENCES chat_group(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES platform_user(id),
  joined_at INTEGER NOT NULL,
  PRIMARY KEY(group_id, user_id)
);
CREATE INDEX chat_group_member_user ON chat_group_member(user_id);

CREATE TABLE chat_group_msg (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES chat_group(id) ON DELETE CASCADE,
  sender TEXT NOT NULL REFERENCES platform_user(id),
  body TEXT NOT NULL,
  posted INTEGER NOT NULL
);
CREATE INDEX chat_group_msg_group ON chat_group_msg(group_id, id DESC);

ALTER TABLE chat_group_member ADD COLUMN last_read_id INTEGER NOT NULL DEFAULT 0;
UPDATE chat_group_member SET last_read_id=COALESCE(
  (SELECT MAX(id) FROM chat_group_msg WHERE group_id=chat_group_member.group_id),0
);

CREATE TABLE chat_group_invite (
  group_id INTEGER NOT NULL REFERENCES chat_group(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES platform_user(id),
  inviter_id TEXT NOT NULL REFERENCES platform_user(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(group_id,user_id)
);
CREATE INDEX chat_group_invite_recipient ON chat_group_invite(user_id,created_at);

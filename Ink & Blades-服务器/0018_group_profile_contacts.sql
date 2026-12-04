ALTER TABLE chat_group ADD COLUMN group_no INTEGER;
ALTER TABLE chat_group ADD COLUMN avatar TEXT;
ALTER TABLE chat_group ADD COLUMN announcement TEXT NOT NULL DEFAULT '';
ALTER TABLE chat_group ADD COLUMN mute_all INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX chat_group_no_idx ON chat_group(group_no);

ALTER TABLE chat_group_member ADD COLUMN alias TEXT NOT NULL DEFAULT '';
ALTER TABLE chat_group_member ADD COLUMN remark TEXT NOT NULL DEFAULT '';
ALTER TABLE chat_group_member ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chat_group_member ADD COLUMN muted INTEGER NOT NULL DEFAULT 0;

CREATE TABLE friend_category (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE(user_id, name)
);
CREATE INDEX friend_category_user ON friend_category(user_id, position, id);

CREATE TABLE friend_category_member (
  user_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES friend_category(id) ON DELETE CASCADE,
  PRIMARY KEY(user_id, friend_id)
);
CREATE INDEX friend_category_member_cat ON friend_category_member(category_id);

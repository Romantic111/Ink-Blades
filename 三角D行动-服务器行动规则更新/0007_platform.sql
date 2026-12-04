CREATE TABLE platform_user (
  id TEXT PRIMARY KEY,
  qq TEXT NOT NULL UNIQUE,
  nickname TEXT NOT NULL,
  nickname_key TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  legacy_token TEXT UNIQUE,
  organizer INTEGER NOT NULL DEFAULT 0 CHECK(organizer IN (0,1))
);
CREATE UNIQUE INDEX platform_single_organizer ON platform_user(organizer) WHERE organizer=1;
CREATE TABLE platform_session (
  digest TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX platform_session_expiry ON platform_session(expires);
CREATE TABLE platform_chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES platform_user(id),
  body TEXT NOT NULL,
  posted INTEGER NOT NULL
);
CREATE INDEX platform_chat_user ON platform_chat(user_id,id);

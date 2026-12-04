CREATE TABLE contest_team (
 id INTEGER PRIMARY KEY, captain TEXT NOT NULL UNIQUE REFERENCES platform_user(id),
 name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 3),
 matching INTEGER NOT NULL DEFAULT 0 CHECK(matching IN(0,1))
);
CREATE TABLE contest_member (
 user_id TEXT PRIMARY KEY REFERENCES platform_user(id), team_id INTEGER NOT NULL REFERENCES contest_team(id) ON DELETE CASCADE,
 operator TEXT NOT NULL, UNIQUE(team_id,operator)
);
CREATE TABLE contest_invite (
 team_id INTEGER NOT NULL REFERENCES contest_team(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES platform_user(id),
 PRIMARY KEY(team_id,user_id)
);
CREATE TABLE platform_friend (
 low TEXT NOT NULL REFERENCES platform_user(id), high TEXT NOT NULL REFERENCES platform_user(id),
 sender TEXT NOT NULL REFERENCES platform_user(id), accepted INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(low,high), CHECK(low<high)
);
CREATE TABLE platform_dm (
 id INTEGER PRIMARY KEY, sender TEXT NOT NULL REFERENCES platform_user(id), recipient TEXT NOT NULL REFERENCES platform_user(id),
 body TEXT NOT NULL, posted INTEGER NOT NULL
);
CREATE INDEX platform_dm_conversation ON platform_dm(sender,recipient,id);
CREATE INDEX contest_member_team ON contest_member(team_id);
CREATE INDEX contest_invite_recipient ON contest_invite(user_id);

ALTER TABLE game_player ADD COLUMN team_name TEXT;

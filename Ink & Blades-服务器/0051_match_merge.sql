-- 本届第三轮五合二，原始轮次和玩家映射保留用于追溯。
CREATE TABLE match_merge (
 id INTEGER PRIMARY KEY CHECK(id=1),
 state TEXT NOT NULL CHECK(state IN ('held','merged')),
 created INTEGER NOT NULL
);
CREATE TABLE match_origin (
 token TEXT PRIMARY KEY REFERENCES game_player(token),
 source INTEGER NOT NULL,
 destination INTEGER NOT NULL,
 old_priority INTEGER,
 old_down INTEGER
);

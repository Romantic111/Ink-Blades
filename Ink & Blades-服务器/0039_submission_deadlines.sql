CREATE TABLE submission_deadline (
  round INTEGER PRIMARY KEY REFERENCES game_round(id),
  deadline INTEGER NOT NULL,
  forfeit_incomplete INTEGER NOT NULL DEFAULT 0 CHECK(forfeit_incomplete IN (0,1)),
  enforced_at INTEGER
);
CREATE TABLE submission_forfeit (
  player TEXT PRIMARY KEY REFERENCES game_player(token),
  round INTEGER NOT NULL REFERENCES submission_deadline(round)
);

-- 第二届三角 D 首轮延至北京时间 2026 年 12 月 13 日中午，过期部署不补设弃权。
INSERT INTO submission_deadline(round,deadline,forfeit_incomplete)
SELECT g.id,1797134400000,1 FROM game_round g
WHERE g.phase='submission' AND (g.id-1)%30=0
  AND unixepoch('now')*1000<1797134400000
  AND g.id=(SELECT MAX(latest.id) FROM game_round latest WHERE latest.match_id=g.match_id);

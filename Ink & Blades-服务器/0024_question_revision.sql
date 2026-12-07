CREATE TABLE IF NOT EXISTS question_revision (
  old_code TEXT PRIMARY KEY, player TEXT NOT NULL, round INTEGER NOT NULL, kind TEXT NOT NULL, prompt TEXT NOT NULL,
  skill TEXT, explanation TEXT, example TEXT, scores TEXT NOT NULL, heart INTEGER NOT NULL, replaced_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS question_revision_player_round ON question_revision(player,round,kind);
INSERT OR IGNORE INTO question_revision(old_code,player,round,kind,prompt,skill,explanation,example,scores,heart,replaced_at)
  SELECT old_code,player,round,'normal',prompt,skill,explanation,example,scores,heart,replaced_at FROM first_task_revision;

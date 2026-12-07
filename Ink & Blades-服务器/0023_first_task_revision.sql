CREATE TABLE IF NOT EXISTS first_task_revision (
  old_code TEXT PRIMARY KEY, player TEXT NOT NULL, round INTEGER NOT NULL, prompt TEXT NOT NULL,
  skill TEXT, explanation TEXT, example TEXT, scores TEXT NOT NULL, heart INTEGER NOT NULL, replaced_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS first_task_revision_player_round ON first_task_revision(player,round);

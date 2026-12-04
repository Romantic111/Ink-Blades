CREATE TABLE contest_recruitment (
  team_id INTEGER PRIMARY KEY REFERENCES contest_team(id) ON DELETE CASCADE,
  published_at INTEGER NOT NULL
);

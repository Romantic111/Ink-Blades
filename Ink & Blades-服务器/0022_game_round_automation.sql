CREATE TABLE IF NOT EXISTS game_round_automation (round INTEGER PRIMARY KEY REFERENCES game_round(id), ready_at INTEGER);

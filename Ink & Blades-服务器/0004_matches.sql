ALTER TABLE game_round ADD COLUMN match_id INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE game_player ADD COLUMN match_id INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
CREATE INDEX game_round_match ON game_round(match_id,id);

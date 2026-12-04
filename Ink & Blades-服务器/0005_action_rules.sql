ALTER TABLE game_round ADD COLUMN rules_version INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
CREATE TABLE question_bank (id INTEGER PRIMARY KEY, rarity TEXT NOT NULL, prompt TEXT NOT NULL UNIQUE, cash INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE match_question (match_id INTEGER NOT NULL, cell TEXT NOT NULL, draw_round INTEGER NOT NULL, prompt TEXT NOT NULL, rarity TEXT NOT NULL, cash INTEGER NOT NULL, PRIMARY KEY(match_id,cell,draw_round), UNIQUE(match_id,prompt));
--> statement-breakpoint
CREATE TABLE switch_pull (match_id INTEGER NOT NULL, cell TEXT NOT NULL, round INTEGER NOT NULL, player TEXT NOT NULL, PRIMARY KEY(match_id,cell));
--> statement-breakpoint
CREATE TABLE action_record (round INTEGER NOT NULL, player TEXT NOT NULL, cell TEXT NOT NULL, cash INTEGER NOT NULL, clue TEXT, acted INTEGER NOT NULL, PRIMARY KEY(round,player));
--> statement-breakpoint
CREATE TABLE action_reward_setting (id INTEGER PRIMARY KEY, minimum INTEGER, maximum INTEGER);
--> statement-breakpoint
ALTER TABLE game_player ADD COLUMN withdrawn_round INTEGER;
--> statement-breakpoint
CREATE TABLE material_award (match_id INTEGER NOT NULL, cell TEXT NOT NULL, round INTEGER NOT NULL, player TEXT NOT NULL, cash INTEGER NOT NULL, PRIMARY KEY(match_id,cell));

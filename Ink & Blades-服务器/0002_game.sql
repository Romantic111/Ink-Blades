CREATE TABLE game_round (id INTEGER PRIMARY KEY, deadline INTEGER NOT NULL, phase TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE game_player (token TEXT PRIMARY KEY REFERENCES account(token), team_id TEXT NOT NULL, cell TEXT NOT NULL, cash REAL NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE game_move (round INTEGER NOT NULL, player TEXT NOT NULL, cell TEXT NOT NULL, PRIMARY KEY(round,player));
--> statement-breakpoint
CREATE TABLE game_question (round INTEGER NOT NULL, cell TEXT NOT NULL, prompt TEXT NOT NULL, rarity TEXT NOT NULL, cash REAL NOT NULL, PRIMARY KEY(round,cell));

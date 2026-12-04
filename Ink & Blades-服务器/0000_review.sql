CREATE TABLE account (token TEXT PRIMARY KEY, role TEXT NOT NULL, name TEXT NOT NULL, UNIQUE(role,name));
--> statement-breakpoint
CREATE TABLE review_round (id INTEGER PRIMARY KEY, locked INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE assignment (
  player TEXT NOT NULL REFERENCES account(token), round INTEGER NOT NULL REFERENCES review_round(id),
  cell TEXT NOT NULL, prompt TEXT NOT NULL, code TEXT NOT NULL UNIQUE,
  skill TEXT, explanation TEXT, example TEXT, PRIMARY KEY(player,round)
);
--> statement-breakpoint
CREATE TABLE score (
  judge TEXT NOT NULL REFERENCES account(token), code TEXT NOT NULL REFERENCES assignment(code),
  base REAL, spirit REAL, decision TEXT NOT NULL, comment TEXT NOT NULL, PRIMARY KEY(judge,code)
);

CREATE TABLE switch_question (match_id INTEGER NOT NULL, cell TEXT NOT NULL, prompt TEXT NOT NULL, rarity TEXT NOT NULL, cash INTEGER NOT NULL, PRIMARY KEY(match_id,cell), UNIQUE(match_id,prompt));
--> statement-breakpoint
CREATE TABLE assignment_v2 (
  player TEXT NOT NULL REFERENCES account(token), round INTEGER NOT NULL REFERENCES review_round(id),
  cell TEXT NOT NULL, prompt TEXT NOT NULL, code TEXT NOT NULL UNIQUE, skill TEXT, explanation TEXT, example TEXT,
  kind TEXT NOT NULL DEFAULT 'normal' CHECK(kind IN ('normal','switch')), rarity TEXT, reward INTEGER,
  PRIMARY KEY(player,round,kind)
);
--> statement-breakpoint
INSERT INTO assignment_v2(player,round,cell,prompt,code,skill,explanation,example) SELECT player,round,cell,prompt,code,skill,explanation,example FROM assignment;
--> statement-breakpoint
CREATE TABLE score_v2 (
  judge TEXT NOT NULL REFERENCES account(token), code TEXT NOT NULL REFERENCES assignment_v2(code),
  base REAL, spirit REAL, decision TEXT NOT NULL, comment TEXT NOT NULL, PRIMARY KEY(code,judge)
);
--> statement-breakpoint
INSERT INTO score_v2 SELECT * FROM score;
--> statement-breakpoint
DROP TABLE score;
--> statement-breakpoint
DROP TABLE assignment;
--> statement-breakpoint
ALTER TABLE assignment_v2 RENAME TO assignment;
--> statement-breakpoint
ALTER TABLE score_v2 RENAME TO score;

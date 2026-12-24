CREATE TABLE open_design_round (
  round INTEGER PRIMARY KEY,
  rarity TEXT NOT NULL CHECK(rarity IN ('金','红')),
  prompt TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE open_design_entry (
  round INTEGER NOT NULL REFERENCES open_design_round(round),
  author TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL,
  body TEXT NOT NULL,
  updated INTEGER NOT NULL,
  PRIMARY KEY(round,author)
);

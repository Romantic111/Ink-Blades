CREATE TABLE open_design_paper (
  code TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(12)))),
  round INTEGER NOT NULL,
  author TEXT NOT NULL,
  UNIQUE(round,author),
  FOREIGN KEY(round,author) REFERENCES open_design_entry(round,author) ON DELETE CASCADE
);
INSERT INTO open_design_paper(round,author) SELECT round,author FROM open_design_entry;
CREATE TRIGGER open_design_new AFTER INSERT ON open_design_entry BEGIN
  INSERT INTO open_design_paper(round,author) VALUES(NEW.round,NEW.author);
END;
CREATE TABLE open_design_score (
  code TEXT NOT NULL REFERENCES open_design_paper(code) ON DELETE CASCADE,
  judge TEXT NOT NULL,
  points INTEGER NOT NULL CHECK(points BETWEEN 0 AND 1000),
  PRIMARY KEY(code,judge)
);
CREATE TRIGGER open_design_edit AFTER UPDATE ON open_design_entry
WHEN NEW.prompt<>OLD.prompt OR NEW.body<>OLD.body BEGIN
  DELETE FROM open_design_score WHERE code=(SELECT code FROM open_design_paper WHERE round=NEW.round AND author=NEW.author);
  UPDATE open_design_paper SET code=lower(hex(randomblob(12))) WHERE round=NEW.round AND author=NEW.author;
END;
CREATE TABLE open_design_result (
  round INTEGER PRIMARY KEY REFERENCES open_design_round(round),
  settled INTEGER NOT NULL,
  winners TEXT NOT NULL
);

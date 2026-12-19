-- 仅记录实际提交，历史稿件不推测时间。
CREATE TABLE submission_time(code TEXT PRIMARY KEY, submitted_at INTEGER NOT NULL);
CREATE TRIGGER assignment_submission_time AFTER UPDATE OF skill ON assignment
WHEN NEW.confirmed=1 AND NEW.skill IS NOT NULL
BEGIN
  INSERT INTO submission_time(code,submitted_at) VALUES(NEW.code,CAST(unixepoch('subsec')*1000 AS INTEGER))
  ON CONFLICT(code) DO UPDATE SET submitted_at=excluded.submitted_at;
END;

ALTER TABLE assignment ADD COLUMN extra_edits INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
DELETE FROM score
WHERE code IN (
  SELECT a.code
  FROM assignment a
  JOIN review_round r ON r.id = a.round
  JOIN platform_user u ON COALESCE(u.legacy_token, u.id) = a.player
  WHERE u.uid IN (9417, 9145)
    AND r.locked = 0
    AND a.confirmed = 1
);
--> statement-breakpoint
UPDATE assignment
SET
  extra_edits = CASE WHEN confirmed = 1 THEN extra_edits ELSE extra_edits + 1 END,
  confirmed = 0
WHERE player IN (
  SELECT COALESCE(u.legacy_token, u.id)
  FROM platform_user u
  WHERE u.uid IN (9417, 9145)
)
  AND EXISTS (SELECT 1 FROM review_round r WHERE r.id = assignment.round AND r.locked = 0);

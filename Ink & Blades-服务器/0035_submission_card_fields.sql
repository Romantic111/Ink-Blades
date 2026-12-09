ALTER TABLE assignment ADD COLUMN general_name TEXT;
--> statement-breakpoint
ALTER TABLE assignment ADD COLUMN hp TEXT;
--> statement-breakpoint
ALTER TABLE assignment ADD COLUMN title TEXT;
--> statement-breakpoint
ALTER TABLE assignment ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE question_revision ADD COLUMN general_name TEXT;
--> statement-breakpoint
ALTER TABLE question_revision ADD COLUMN hp TEXT;
--> statement-breakpoint
ALTER TABLE question_revision ADD COLUMN title TEXT;
--> statement-breakpoint
UPDATE assignment SET confirmed = 1
WHERE skill IS NOT NULL
  AND EXISTS (SELECT 1 FROM review_round r WHERE r.id = assignment.round AND r.locked = 1);

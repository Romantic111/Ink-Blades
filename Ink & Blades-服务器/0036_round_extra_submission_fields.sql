ALTER TABLE game_round ADD COLUMN extra_fields INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE assignment ADD COLUMN faq TEXT;
--> statement-breakpoint
ALTER TABLE assignment ADD COLUMN design_idea TEXT;
--> statement-breakpoint
ALTER TABLE question_revision ADD COLUMN faq TEXT;
--> statement-breakpoint
ALTER TABLE question_revision ADD COLUMN design_idea TEXT;

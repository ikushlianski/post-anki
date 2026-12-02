ALTER TABLE "socratic_sessions" ADD COLUMN IF NOT EXISTS "review_filed_count" integer;--> statement-breakpoint
ALTER TABLE "socratic_sessions" ADD COLUMN IF NOT EXISTS "end_reason" text;--> statement-breakpoint
ALTER TABLE "socratic_turns" ADD COLUMN IF NOT EXISTS "reference_answer" text;--> statement-breakpoint
ALTER TABLE "socratic_turns" ADD COLUMN IF NOT EXISTS "rung" text;

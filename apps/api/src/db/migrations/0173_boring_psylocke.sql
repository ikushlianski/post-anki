CREATE TABLE "import_runs" (
	"run_id" text PRIMARY KEY NOT NULL,
	"importer" text DEFAULT 'book-quotes' NOT NULL,
	"trigger" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"outcome" text NOT NULL,
	"sites" jsonb NOT NULL,
	"filed" integer NOT NULL,
	"already_present" integer NOT NULL,
	"skipped" integer NOT NULL,
	"failed" integer NOT NULL,
	"remaining_unfiled" integer NOT NULL,
	"warnings" jsonb NOT NULL,
	"error_text" text,
	"posted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "import_runs_started_at_idx" ON "import_runs" USING btree ("started_at");
CREATE TABLE "course_profiles" (
	"course" text PRIMARY KEY NOT NULL,
	"display_name" text DEFAULT '' NOT NULL,
	"category" text DEFAULT '' NOT NULL,
	"duration_hours" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"syllabus" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"outcomes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"modules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"resources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text DEFAULT '' NOT NULL
);

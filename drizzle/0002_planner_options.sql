CREATE TABLE "planner_options" (
	"id" serial PRIMARY KEY NOT NULL,
	"group_key" text NOT NULL,
	"label" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "planner_options_group_label_idx" ON "planner_options" USING btree ("group_key",lower("label"));
--> statement-breakpoint
-- The choices that were built into the forms until now.
INSERT INTO "planner_options" ("group_key", "label", "sort_order") VALUES
	('goal_area', 'Career', 1),
	('goal_area', 'Health', 2),
	('goal_area', 'Money', 3),
	('goal_area', 'Learning', 4),
	('goal_area', 'Relationships', 5),
	('goal_area', 'Personal', 6),
	('content_platform', 'YouTube', 1),
	('content_platform', 'Instagram', 2),
	('content_platform', 'Blog', 3),
	('content_platform', 'LinkedIn', 4),
	('content_platform', 'Podcast', 5),
	('content_platform', 'Other', 6),
	('content_status', 'Idea', 1),
	('content_status', 'Drafting', 2),
	('content_status', 'Scheduled', 3),
	('content_status', 'Published', 4),
	('vision_category', 'Travel', 1),
	('vision_category', 'Home', 2),
	('vision_category', 'Career', 3),
	('vision_category', 'Health', 4),
	('vision_category', 'Family', 5),
	('vision_category', 'Learning', 6),
	('vision_category', 'Money', 7),
	('journal_mood', '😊 Good', 1),
	('journal_mood', '🤩 Great', 2),
	('journal_mood', '😌 Calm', 3),
	('journal_mood', '😐 Okay', 4),
	('journal_mood', '😔 Low', 5);

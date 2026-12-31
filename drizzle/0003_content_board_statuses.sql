-- The content board's columns are Idea, Drafting, Ready, Posted. Renames the two older defaults
-- (and any ideas using them), unless an option with the new name already exists.
UPDATE "content" SET "status" = 'Ready' WHERE "status" = 'Scheduled'
  AND NOT EXISTS (SELECT 1 FROM "planner_options" WHERE "group_key" = 'content_status' AND lower("label") = 'ready');
--> statement-breakpoint
UPDATE "planner_options" SET "label" = 'Ready' WHERE "group_key" = 'content_status' AND "label" = 'Scheduled'
  AND NOT EXISTS (SELECT 1 FROM "planner_options" WHERE "group_key" = 'content_status' AND lower("label") = 'ready');
--> statement-breakpoint
UPDATE "content" SET "status" = 'Posted' WHERE "status" = 'Published'
  AND NOT EXISTS (SELECT 1 FROM "planner_options" WHERE "group_key" = 'content_status' AND lower("label") = 'posted');
--> statement-breakpoint
UPDATE "planner_options" SET "label" = 'Posted' WHERE "group_key" = 'content_status' AND "label" = 'Published'
  AND NOT EXISTS (SELECT 1 FROM "planner_options" WHERE "group_key" = 'content_status' AND lower("label") = 'posted');

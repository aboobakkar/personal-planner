CREATE TABLE "deleted_accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_active_on" date;--> statement-breakpoint
GRANT UPDATE (last_active_on) ON users TO planner_auth;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON deleted_accounts TO planner_auth;
--> statement-breakpoint
CREATE FUNCTION remember_deletion() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  INSERT INTO deleted_accounts (id) VALUES (OLD.id) ON CONFLICT DO NOTHING;
  DELETE FROM deleted_accounts WHERE deleted_at < now() - interval '35 days';
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER remember_deletion AFTER DELETE ON users FOR EACH ROW EXECUTE FUNCTION remember_deletion();

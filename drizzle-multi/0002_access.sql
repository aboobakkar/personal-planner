-- Who may do what. The roles come from db/roles.sql. Nothing is granted to PUBLIC, and a table added later is closed to the app
-- until its own migration opens it.

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
--> statement-breakpoint
-- The user this transaction works for. Unset and empty both give null, which matches no row. PostgreSQL leaves an empty text
-- behind once a transaction-local value ends, so the nullif is needed.
CREATE FUNCTION current_user_id() RETURNS uuid LANGUAGE sql STABLE
  RETURN nullif(current_setting('app.user_id', true), '')::uuid;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION current_user_id() TO planner_app;
--> statement-breakpoint

-- Planner tables: planner_app, and only the rows of the current user. FORCE makes this hold for the owner of the tables as well.
-- "(SELECT ...)" lets PostgreSQL work the user out once per query instead of once per row.
-- No TRUNCATE: row-level security does not apply to it.
DO $$
DECLARE
  name text;
BEGIN
  FOREACH name IN ARRAY ARRAY[
    'planning_years', 'preferences', 'tasks', 'habits', 'habit_logs', 'point_events', 'journal', 'goals', 'goal_subtasks',
    'planner_options', 'content', 'transactions', 'health_logs', 'reviews', 'events', 'month_plans', 'vision_items'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', name);
    EXECUTE format('CREATE POLICY own_select ON %I FOR SELECT TO planner_app USING (user_id = (SELECT current_user_id()))', name);
    EXECUTE format('CREATE POLICY own_insert ON %I FOR INSERT TO planner_app WITH CHECK (user_id = (SELECT current_user_id()))', name);
    EXECUTE format('CREATE POLICY own_update ON %I FOR UPDATE TO planner_app USING (user_id = (SELECT current_user_id())) WITH CHECK (user_id = (SELECT current_user_id()))', name);
    EXECUTE format('CREATE POLICY own_delete ON %I FOR DELETE TO planner_app USING (user_id = (SELECT current_user_id()))', name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO planner_app', name);
  END LOOP;
END $$;
--> statement-breakpoint
-- Only planner tables have sequences.
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO planner_app;
--> statement-breakpoint

-- Sign-in tables: planner_auth.
GRANT SELECT, INSERT, UPDATE, DELETE ON sessions, accounts, verifications, rate_limits TO planner_auth;
--> statement-breakpoint
-- Not the role: that only ever comes from an invite.
GRANT SELECT, INSERT, DELETE, UPDATE (name, email, email_verified, image, disabled_at, updated_at) ON users TO planner_auth;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (handled_at) ON feedback TO planner_auth;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (expires_at, revoked_at, accepted_at, accepted_by) ON invites TO planner_auth;
--> statement-breakpoint
-- The app can only invite members. The one owner invite is made by the owner of the tables, whom these policies do not bind.
ALTER TABLE invites ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY invites_select ON invites FOR SELECT TO planner_auth USING (true);
--> statement-breakpoint
CREATE POLICY invites_insert ON invites FOR INSERT TO planner_auth WITH CHECK (role = 'member');
--> statement-breakpoint
CREATE POLICY invites_update ON invites FOR UPDATE TO planner_auth USING (true);
--> statement-breakpoint

-- Backups: read everything, change nothing. Later tables are included by themselves.
GRANT USAGE ON SCHEMA drizzle TO planner_maintenance;
--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA public, drizzle TO planner_maintenance;
--> statement-breakpoint
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public, drizzle TO planner_maintenance;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES GRANT SELECT ON TABLES TO planner_maintenance;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES GRANT SELECT ON SEQUENCES TO planner_maintenance;

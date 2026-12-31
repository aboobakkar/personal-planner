-- The four database roles of the multi-user app. Run once per database by its administrator, before the first migration.
-- Safe to run again. No passwords here: a role cannot log in until the administrator gives it a password.
--
--   planner_migrator     owns the tables and changes them. Never used by the app.
--   planner_app          reads and writes planner tables, as one user at a time (row-level security).
--   planner_auth         sign-in, invites and feedback. Cannot see planner tables.
--   planner_maintenance  reads everything, for backups. The only one that may bypass row-level security. Never used by the app.
--
-- Create them with this file, not in the Neon Console: roles made there may bypass row-level security.
DO $$
DECLARE
  name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['planner_migrator', 'planner_app', 'planner_auth', 'planner_maintenance'] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = name) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT %s', name, CASE name WHEN 'planner_maintenance' THEN 'BYPASSRLS' ELSE '' END);
    END IF;
  END LOOP;
  -- Temporary tables could stand in for real ones, so nobody gets them.
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database());
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO planner_migrator, planner_app, planner_auth, planner_maintenance', current_database());
  EXECUTE format('GRANT CREATE ON DATABASE %I TO planner_migrator', current_database());
END $$;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO planner_app, planner_auth, planner_maintenance;
GRANT USAGE, CREATE ON SCHEMA public TO planner_migrator;

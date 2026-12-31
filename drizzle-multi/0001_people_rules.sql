-- Rules about people that must hold whichever code makes the change.

-- An account can only be created for a verified address with an open invite. The invite is used up in the same statement, so
-- both happen or neither does. Two attempts at the same moment wait for each other here, and the second finds it used.
CREATE FUNCTION use_invite() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  invited_role text;
BEGIN
  IF NEW.role <> 'member' THEN
    RAISE EXCEPTION 'the role comes from the invite' USING ERRCODE = 'INV02';
  END IF;
  UPDATE invites SET accepted_at = now(), accepted_by = NEW.id
    WHERE NEW.email_verified AND email = NEW.email AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
    RETURNING role INTO invited_role;
  IF NOT FOUND THEN
    -- No address in the message: messages can end up in logs.
    RAISE EXCEPTION 'no open invite' USING ERRCODE = 'INV01';
  END IF;
  IF invited_role = 'owner' THEN
    UPDATE users SET role = 'owner' WHERE id = NEW.id;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER use_invite AFTER INSERT ON users FOR EACH ROW EXECUTE FUNCTION use_invite();
--> statement-breakpoint
-- There is at most one owner (users_one_owner), so the owner is always the last one.
CREATE FUNCTION protect_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR NEW.role <> 'owner' OR NEW.disabled_at IS NOT NULL THEN
    RAISE EXCEPTION 'the owner cannot be deleted, disabled or changed to a member' USING ERRCODE = 'OWN01';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER protect_owner BEFORE UPDATE OR DELETE ON users FOR EACH ROW WHEN (OLD.role = 'owner') EXECUTE FUNCTION protect_owner();
--> statement-breakpoint
CREATE FUNCTION end_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM sessions WHERE user_id = NEW.id;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER end_sessions AFTER UPDATE ON users FOR EACH ROW WHEN (OLD.disabled_at IS NULL AND NEW.disabled_at IS NOT NULL) EXECUTE FUNCTION end_sessions();
--> statement-breakpoint
-- FOR SHARE: signing in waits for a disabling that is under way, and the other way round, so no session slips through.
CREATE FUNCTION check_new_session() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM users WHERE id = NEW.user_id AND disabled_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'this account cannot sign in' USING ERRCODE = 'ACC01';
  END IF;
  DELETE FROM sessions WHERE user_id = NEW.user_id AND expires_at < now();
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER check_new_session BEFORE INSERT ON sessions FOR EACH ROW EXECUTE FUNCTION check_new_session();
--> statement-breakpoint
-- The keys hold visitors' addresses, so they are not kept for longer than a day after their last use.
CREATE FUNCTION clear_old_rate_limits() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM rate_limits WHERE id IN (
    SELECT id FROM rate_limits WHERE last_request < (extract(epoch FROM now()) - 86400) * 1000 LIMIT 100 FOR UPDATE SKIP LOCKED
  );
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER clear_old_rate_limits AFTER INSERT ON rate_limits FOR EACH STATEMENT EXECUTE FUNCTION clear_old_rate_limits();

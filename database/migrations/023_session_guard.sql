BEGIN;
-- Existing sessions remain in the audit trail. Prevent reactivation restoring
-- a previous session, including when access changes via the provisioning CLI.
CREATE OR REPLACE FUNCTION crm_invalidate_access() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.role,OLD.active,OLD.reports_to,OLD.password_hash,OLD.password_changed_at)
    IS DISTINCT FROM (NEW.role,NEW.active,NEW.reports_to,NEW.password_hash,NEW.password_changed_at) THEN
   UPDATE crm_sessions SET revoked_at=now() WHERE user_id=NEW.id AND revoked_at IS NULL;
   UPDATE crm_password_reset_tokens SET used_at=now() WHERE user_id=NEW.id AND used_at IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER crm_invalidate_user_access AFTER UPDATE ON crm_users
 FOR EACH ROW EXECUTE FUNCTION crm_invalidate_access();
COMMIT;

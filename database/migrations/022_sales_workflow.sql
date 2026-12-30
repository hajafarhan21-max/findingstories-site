BEGIN;
ALTER TABLE crm_tasks ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
 ADD COLUMN IF NOT EXISTS location text, ADD COLUMN IF NOT EXISTS project text,
 ADD COLUMN IF NOT EXISTS notes text, ADD COLUMN IF NOT EXISTS automatic boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS crm_auto_follow ON crm_tasks(lead_id) WHERE automatic;
CREATE INDEX IF NOT EXISTS crm_open_due ON crm_tasks(due_at) WHERE completed_at IS NULL AND cancelled_at IS NULL;
CREATE TABLE IF NOT EXISTS crm_follow_priorities (
 temperature text PRIMARY KEY, priority text NOT NULL CHECK(priority IN ('urgent','high','normal','low'))
);
INSERT INTO crm_follow_priorities VALUES ('Hot','high'),('Warm','normal'),('Cold','low') ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION crm_lead_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 actor uuid := nullif(current_setting('crm.actor',true),'')::uuid;
 field text;
 before_row jsonb := to_jsonb(OLD);
 after_row jsonb := to_jsonb(NEW);
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO crm_activities(lead_id,activity_type,subject,actor_id,is_test)
  VALUES(NEW.id,'created','Lead created',actor,NEW.is_test);
 END IF;
 FOREACH field IN ARRAY ARRAY['qualification_status','owner_id','assigned_to','status','agent_notes','last_contacted_at','meeting_at','site_visit_at','next_follow_up_at','lost_reason'] LOOP
  IF (after_row->>field) IS DISTINCT FROM (before_row->>field)
   AND (TG_OP='UPDATE' OR coalesce(after_row->>field,'') <> '') THEN
   INSERT INTO crm_activities(lead_id,activity_type,subject,metadata,actor_id,is_test)
   VALUES(NEW.id,field,coalesce(after_row->>field,'Cleared'),
    jsonb_build_object('previous',before_row->field,'source',NEW.qualification_source),actor,NEW.is_test);
  END IF;
 END LOOP;
 IF NEW.next_follow_up_at IS NULL OR NEW.owner_id IS NULL THEN
  UPDATE crm_tasks SET cancelled_at=now(),updated_at=now() WHERE automatic AND lead_id=NEW.id AND cancelled_at IS NULL AND completed_at IS NULL;
 ELSIF TG_OP='INSERT' OR NEW.next_follow_up_at IS DISTINCT FROM OLD.next_follow_up_at
  OR NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.temperature IS DISTINCT FROM OLD.temperature THEN
  INSERT INTO crm_tasks(lead_id,title,priority,due_at,assignee_id,automatic,is_test)
  VALUES(NEW.id,'Follow up',coalesce((SELECT priority FROM crm_follow_priorities WHERE temperature=NEW.temperature),'normal'),
   NEW.next_follow_up_at,NEW.owner_id,true,NEW.is_test)
  ON CONFLICT(lead_id) WHERE automatic DO UPDATE SET due_at=excluded.due_at,
   priority=excluded.priority,assignee_id=excluded.assignee_id,cancelled_at=NULL,
   completed_at=CASE WHEN crm_tasks.due_at=excluded.due_at AND crm_tasks.cancelled_at IS NULL THEN crm_tasks.completed_at END, updated_at=now();
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER crm_record_history AFTER INSERT OR UPDATE ON leads
 FOR EACH ROW EXECUTE FUNCTION crm_lead_history();
COMMIT;

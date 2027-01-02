BEGIN;
CREATE INDEX IF NOT EXISTS crm_capture_owner ON leads(captured_at,owner_id,id) WHERE NOT is_test;
CREATE INDEX IF NOT EXISTS crm_milestone_cohort ON crm_activities(lead_id,activity_type,occurred_at) WHERE NOT is_test;
CREATE INDEX IF NOT EXISTS crm_completed_cohort ON crm_tasks(lead_id,completed_at) WHERE NOT is_test AND completed_at IS NOT NULL;
COMMIT;

BEGIN;
CREATE TABLE IF NOT EXISTS crm_inbox (
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(), task_id uuid NOT NULL REFERENCES crm_tasks,
 due_at timestamptz NOT NULL, recipient uuid NOT NULL REFERENCES crm_users,
 channel text NOT NULL DEFAULT 'in_app' CHECK(channel='in_app'), kind text NOT NULL CHECK(kind IN ('due','escalation')),
 attempts int NOT NULL DEFAULT 0, lease_until timestamptz, claim uuid, available_at timestamptz, read_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(task_id,due_at,recipient,channel)
);
CREATE INDEX IF NOT EXISTS crm_inbox_recipient ON crm_inbox(recipient,available_at DESC);
CREATE INDEX IF NOT EXISTS crm_inbox_retry ON crm_inbox(lease_until) WHERE available_at IS NULL;
COMMIT;

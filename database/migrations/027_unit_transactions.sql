BEGIN;
CREATE TABLE IF NOT EXISTS crm_deals (
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),lead_id uuid NOT NULL REFERENCES leads,
 opportunity_id uuid NOT NULL REFERENCES crm_opportunities UNIQUE, project text NOT NULL,unit text NOT NULL,
 developer text NOT NULL,price numeric(16,2) NOT NULL CHECK(price>0),
 deposit numeric(16,2) NOT NULL CHECK(deposit BETWEEN 0 AND price),
 commission numeric(16,2) NOT NULL CHECK(commission BETWEEN 0 AND price),
 recognized numeric(16,2) NOT NULL CHECK(recognized BETWEEN 0 AND commission),
 eoi date,reserved date,kyc date,spa date,paid date,recognized_on date,
 state text NOT NULL CHECK(state IN ('pending','verified','cancelled')),
 verified_by uuid REFERENCES crm_users, verified_at timestamptz,
 version integer NOT NULL DEFAULT 1, updated_by uuid NOT NULL REFERENCES crm_users,updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((recognized>0)=(recognized_on IS NOT NULL)),
 CHECK((state='verified')=(verified_by IS NOT NULL AND verified_at IS NOT NULL)),
 CHECK(state<>'verified' OR (reserved IS NOT NULL AND spa IS NOT NULL AND kyc IS NOT NULL)),
 CHECK(state='verified' OR recognized=0),
 CHECK(deposit=0 OR paid IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_deals_live_unit ON crm_deals(lower(developer),lower(project),lower(unit)) WHERE state<>'cancelled';
CREATE INDEX IF NOT EXISTS crm_deals_lead ON crm_deals(lead_id);
COMMIT;

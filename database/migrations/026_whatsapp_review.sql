BEGIN;
CREATE TABLE IF NOT EXISTS crm_whatsapp_choices (
 number_key text PRIMARY KEY, lead_id uuid NOT NULL REFERENCES leads, opted_in boolean NOT NULL,
 evidence text NOT NULL, actor_id uuid NOT NULL REFERENCES crm_users, changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS crm_whatsapp_reviews (
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(), lead_id uuid NOT NULL REFERENCES leads,
 advisor uuid NOT NULL REFERENCES crm_users, number_key text NOT NULL, consent_at timestamptz NOT NULL,
 template text NOT NULL, version integer NOT NULL CHECK(version>0), original_text text NOT NULL, edited_text text,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','reviewed','link_requested')),
 created_at timestamptz NOT NULL DEFAULT now(),reviewed_at timestamptz, link_requested_at timestamptz
);
CREATE INDEX IF NOT EXISTS crm_wa_lead ON crm_whatsapp_reviews(lead_id,advisor,created_at DESC);
COMMIT;

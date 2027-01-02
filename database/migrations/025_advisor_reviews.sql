BEGIN;
CREATE TABLE IF NOT EXISTS crm_draft_usage(
 advisor uuid NOT NULL REFERENCES crm_users, dubai_day date NOT NULL,
 requests int NOT NULL CHECK(requests BETWEEN 1 AND 30), PRIMARY KEY(advisor,dubai_day)
);
CREATE TABLE IF NOT EXISTS crm_draft_reviews(
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(), lead_id uuid NOT NULL REFERENCES leads,
 author_id uuid NOT NULL REFERENCES crm_users, mode text NOT NULL, origin text NOT NULL,
 original_text text NOT NULL CHECK(length(original_text) BETWEEN 1 AND 3000),
 reviewed_text text, reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((reviewed_text IS NULL)=(reviewed_at IS NULL))
);
CREATE INDEX IF NOT EXISTS crm_draft_reviews_lead ON crm_draft_reviews(lead_id,created_at DESC);
COMMIT;

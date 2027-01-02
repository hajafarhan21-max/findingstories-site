-- Calls and meetings chosen by clients, and a record of the automatic emails each client was sent. Additive only.
CREATE TABLE IF NOT EXISTS crm_bookings (
 id UUID PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(), lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('call','meeting')), starts_at TIMESTAMPTZ NOT NULL, ends_at TIMESTAMPTZ NOT NULL CHECK(ends_at>starts_at),
 status TEXT NOT NULL DEFAULT 'booked' CHECK(status IN ('booked','cancelled','no_answer','done')),
 mode TEXT NOT NULL CHECK(mode IN ('phone','google_meet','in_person')), place TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_bookings_one_time_idx ON crm_bookings(starts_at) WHERE status='booked';
CREATE INDEX IF NOT EXISTS crm_bookings_lead_idx ON crm_bookings(lead_id);
CREATE TABLE IF NOT EXISTS client_messages (
 lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE, kind TEXT NOT NULL, reference TEXT NOT NULL DEFAULT '',
 failed BOOLEAN NOT NULL DEFAULT FALSE, sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(lead_id,kind,reference)
);

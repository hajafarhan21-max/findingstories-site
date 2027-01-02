import { CALL_MINUTES, MEETING_MINUTES } from './booking-times.js';

const MAX_CHANGES = 8;
const endOf = (startsAt, minutes) => new Date(new Date(startsAt).getTime() + minutes * 60_000).toISOString();

// Mirrors database/migrations/023_bookings.sql. Additive only.
export async function createBookingTables(sql) {
  await sql`CREATE TABLE IF NOT EXISTS crm_bookings (
 id UUID PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(), lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('call','meeting')), starts_at TIMESTAMPTZ NOT NULL, ends_at TIMESTAMPTZ NOT NULL CHECK(ends_at>starts_at),
 status TEXT NOT NULL DEFAULT 'booked' CHECK(status IN ('booked','cancelled','no_answer','done')),
 mode TEXT NOT NULL CHECK(mode IN ('phone','google_meet','in_person')), place TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS crm_bookings_one_time_idx ON crm_bookings(starts_at) WHERE status='booked'`;
  await sql`CREATE INDEX IF NOT EXISTS crm_bookings_lead_idx ON crm_bookings(lead_id)`;
  await sql`CREATE TABLE IF NOT EXISTS client_messages (
 lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE, kind TEXT NOT NULL, reference TEXT NOT NULL DEFAULT '',
 failed BOOLEAN NOT NULL DEFAULT FALSE, sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(lead_id,kind,reference))`;
}

/** Runs a query and, only when the booking tables are missing, creates them and retries once. */
export async function withBookingTables(sql, operation) {
  try { return await operation(); } catch (error) {
    if (error?.code !== '42P01') throw error;
    await createBookingTables(sql);
    return operation();
  }
}

export const loadLead = async (sql, id) => (await sql`SELECT * FROM leads WHERE id=${id}`)[0];
export const activeBooking = async (sql, leadId) => (await sql`SELECT *,(SELECT COUNT(*)::int FROM crm_bookings n WHERE n.lead_id=b.lead_id AND n.kind=b.kind) AS sequence
  FROM crm_bookings b WHERE lead_id=${leadId} AND status='booked' ORDER BY created_at DESC LIMIT 1`)[0];
export const busyTimes = (sql, now) => sql`SELECT starts_at,ends_at FROM crm_bookings WHERE status='booked' AND ends_at>${now.toISOString()}`;

export async function saveAnswers(sql, id, { budget, payment_method, purchase_timeline, email }) {
  await sql`UPDATE leads SET budget=coalesce(${budget || null},budget),payment_method=coalesce(${payment_method || null},payment_method),
    purchase_timeline=coalesce(${purchase_timeline || null},purchase_timeline),email=coalesce(nullif(email,''),${email || null}),updated_at=NOW() WHERE id=${id}`;
}

/** Books or moves the call in one statement, so two people can never hold the same time. Returns undefined when it is taken. */
export async function bookCall(sql, leadId, { startsAt, note = '' }) {
  const endsAt = endOf(startsAt, CALL_MINUTES);
  const rows = await sql`WITH added AS (
    INSERT INTO crm_bookings(lead_id,kind,starts_at,ends_at,mode,note)
    SELECT ${leadId}::uuid,'call',${startsAt}::timestamptz,${endsAt}::timestamptz,'phone',${note}::text
    WHERE NOT EXISTS(SELECT 1 FROM crm_bookings WHERE status='booked' AND (starts_at<${endsAt}::timestamptz AND ends_at>${startsAt}::timestamptz OR lead_id=${leadId}::uuid AND kind='meeting'))
      AND (SELECT COUNT(*) FROM crm_bookings WHERE lead_id=${leadId}::uuid)<${MAX_CHANGES}::int
    ON CONFLICT DO NOTHING RETURNING id
  ), replaced AS (
    UPDATE crm_bookings SET status='cancelled',updated_at=NOW() WHERE lead_id=${leadId}::uuid AND status='booked' AND EXISTS(SELECT 1 FROM added) RETURNING id
  ), lead AS (
    UPDATE leads SET preferred_contact_method='Phone call',next_follow_up_at=${startsAt}::timestamptz,
      status=CASE WHEN status IN ('new','contacted') THEN 'qualified' ELSE status END,updated_at=NOW()
    WHERE id=${leadId}::uuid AND EXISTS(SELECT 1 FROM added) RETURNING id
  ) SELECT added.id,(SELECT COUNT(*)::int FROM replaced) AS moved FROM added`;
  return rows[0] && { ...await activeBooking(sql, leadId), moved: rows[0].moved > 0 };
}

/** Farhan books the full meeting after the call. It closes the call and replaces any earlier meeting. */
export async function bookMeeting(sql, leadId, { startsAt, mode, place }) {
  const endsAt = endOf(startsAt, MEETING_MINUTES);
  const rows = await sql`WITH added AS (
    INSERT INTO crm_bookings(lead_id,kind,starts_at,ends_at,mode,place)
    SELECT ${leadId}::uuid,'meeting',${startsAt}::timestamptz,${endsAt}::timestamptz,${mode}::text,${place}::text
    WHERE NOT EXISTS(SELECT 1 FROM crm_bookings WHERE status='booked' AND lead_id<>${leadId}::uuid AND starts_at<${endsAt}::timestamptz AND ends_at>${startsAt}::timestamptz)
    ON CONFLICT DO NOTHING RETURNING id
  ), replaced AS (
    UPDATE crm_bookings SET status=CASE WHEN kind='call' THEN 'done' ELSE 'cancelled' END,updated_at=NOW()
    WHERE lead_id=${leadId}::uuid AND status='booked' AND EXISTS(SELECT 1 FROM added) RETURNING kind
  ), lead AS (
    UPDATE leads SET meeting_at=${startsAt}::timestamptz,status='meeting_scheduled',last_contacted_at=NOW(),next_follow_up_at=NULL,updated_at=NOW()
    WHERE id=${leadId}::uuid AND EXISTS(SELECT 1 FROM added) RETURNING id
  ) SELECT added.id,(SELECT COUNT(*)::int FROM replaced WHERE kind='meeting') AS moved FROM added`;
  return rows[0] && { ...await activeBooking(sql, leadId), moved: rows[0].moved > 0 };
}

/** Ends the active booking as "cancelled" or "no_answer" and returns it. */
export async function endBooking(sql, leadId, status) {
  const booking = await activeBooking(sql, leadId);
  if (!booking) return undefined;
  const rows = await sql`WITH ended AS (UPDATE crm_bookings SET status=${status}::text,updated_at=NOW() WHERE id=${booking.id}::uuid AND status='booked' RETURNING kind),
    lead AS (UPDATE leads SET next_follow_up_at=NULL,meeting_at=CASE WHEN (SELECT kind FROM ended)='meeting' THEN NULL ELSE meeting_at END,
      status=CASE WHEN (SELECT kind FROM ended)='meeting' AND status='meeting_scheduled' THEN 'qualified' ELSE status END,updated_at=NOW()
      WHERE id=${leadId}::uuid AND EXISTS(SELECT 1 FROM ended) RETURNING id)
    SELECT kind FROM ended`;
  return rows[0] && booking;
}

export const stopMessages = (sql, leadId) => sql`INSERT INTO client_messages(lead_id,kind) VALUES(${leadId},'stopped') ON CONFLICT DO NOTHING`;
export const hasStopped = async (sql, leadId) => (await sql`SELECT 1 FROM client_messages WHERE lead_id=${leadId} AND kind='stopped'`).length > 0;
/** Claims a message before sending, so it can go out at most once. */
export const claimMessage = async (sql, leadId, kind, reference = '') =>
  (await sql`INSERT INTO client_messages(lead_id,kind,reference) VALUES(${leadId},${kind},${reference}) ON CONFLICT DO NOTHING RETURNING kind`).length > 0;
export const markFailed = (sql, leadId, kind, reference = '') => sql`UPDATE client_messages SET failed=TRUE WHERE lead_id=${leadId} AND kind=${kind} AND reference=${reference}`;

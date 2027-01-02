import { bookingUrl, clientDeskOpen } from './booking-token.js';
import { withBookingTables } from './booking-store.js';
import { toClient } from './client-desk.js';
import { firstReply } from './client-messages.js';

/** Sends one confirmation per address in 30 days, only while LEAD_AUTO_REPLY is "on". */
export async function sendLeadAutoReply({ saved, lead, sql, env = process.env, send }) {
  if (!clientDeskOpen(env) || !lead.email || !lead.consent) return { skipped: true };
  const earlier = await sql`SELECT 1 FROM leads WHERE lower(email)=lower(${lead.email}) AND id<>${saved.id} AND captured_at>NOW()-INTERVAL '30 days' LIMIT 1`;
  if (earlier.length) return { skipped: true };
  const message = firstReply(lead, bookingUrl(saved.id, 'client', { secret: env.SESSION_SECRET }));
  return { sent: await withBookingTables(sql, () => toClient({ sql, lead: { ...lead, id: saved.id }, kind: 'first_reply', message, send })) };
}

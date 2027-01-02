import { bookingUrl } from './booking-token.js';
import { busyTimes, claimMessage, hasStopped, markFailed, withBookingTables } from './booking-store.js';
import { dubaiDayEnd, openTimes } from './booking-times.js';
import { bookingInvite, nudge, ownerBrief, reminder } from './client-messages.js';
import { leadReadiness } from './lead-readiness.js';
import { ownerInbox } from './mailer.js';

const reason = error => error instanceof Error ? error.message : 'unknown';
const quietly = (label, promise) => promise.catch(error => console.error(`${label}:`, reason(error)));

async function toOwner(send, message) { await send({ to: ownerInbox(), ...message }); }

/** Emails a client at most once per kind and reference. When it cannot be sent, Farhan is told instead. */
export async function toClient({ sql, lead, kind, reference = '', message, invite, send, evenIfStopped = false }) {
  if (!lead.email || !lead.consent || !evenIfStopped && await hasStopped(sql, lead.id)) return false;
  if (!await claimMessage(sql, lead.id, kind, reference)) return false;
  try {
    await send({ from: { name: 'Finding Stories', address: process.env.GMAIL_SMTP_USER?.trim() || ownerInbox() }, replyTo: ownerInbox(), to: lead.email, ...message, ...(invite && { icalEvent: invite }) });
  } catch (error) {
    console.error('Client email failed:', reason(error));
    await quietly('Client email not marked', markFailed(sql, lead.id, kind, reference));
    await quietly('Owner not told', toOwner(send, { subject: `⚠️ Email not delivered to ${lead.name}`, text: `This email could not be sent, so please contact the client yourself.\n\nClient: ${lead.name}, ${lead.phone}\nEmail: ${lead.email}\n\n${message.subject}\n\n${message.text}` }));
    return false;
  }
  await quietly('Client email not logged', sql`INSERT INTO crm_activities(lead_id,activity_type,direction,subject,is_test) VALUES(${lead.id},'client_email','outbound',${message.subject},${Boolean(lead.is_test)})`);
  return true;
}

/** Tells the client and Farhan about a booking, each with a calendar entry. */
export async function announce({ sql, lead, booking, event, clientMessage, send }) {
  const cancelled = event === 'cancelled', invite = (audience, attendee) => bookingInvite({ lead, booking, audience, organizer: ownerInbox(), attendee, cancelled });
  await Promise.all([
    quietly('Owner booking email failed', toOwner(send, { ...ownerBrief(lead, booking, event), icalEvent: invite('owner', ownerInbox()) })),
    lead.email && quietly('Client booking email failed', toClient({ sql, lead, kind: `${booking.kind}_${cancelled ? 'cancelled' : 'booked'}`, reference: booking.id, message: clientMessage, invite: invite('client', lead.email), send, evenIfStopped: true }))
  ]);
}

/** Runs once each morning: reminders for today, and one nudge for people who did not choose a time. */
export async function sendMorningMessages({ sql, now = new Date(), send }) {
  return withBookingTables(sql, async () => {
    const today = await sql`SELECT b.id AS booking_id,b.kind,b.starts_at,b.ends_at,b.mode,b.place,l.id,l.name,l.phone,l.email,l.consent,l.is_test FROM crm_bookings b JOIN leads l ON l.id=b.lead_id
      WHERE b.status='booked' AND b.starts_at>${now.toISOString()} AND b.starts_at<${dubaiDayEnd(now).toISOString()} AND b.created_at<${new Date(now.getTime() - 3 * 3_600_000).toISOString()} ORDER BY b.starts_at LIMIT 30`;
    let reminders = 0, nudges = 0;
    for (const row of today) if (await toClient({ sql, lead: row, kind: 'reminder', reference: row.booking_id, message: reminder(row, row, bookingUrl(row.id)), send, evenIfStopped: true })) reminders++;
    const free = openTimes(now, await busyTimes(sql, now)).length > 0;
    const waiting = free ? await sql`SELECT l.* FROM leads l JOIN client_messages m ON m.lead_id=l.id AND m.kind='first_reply' AND NOT m.failed
      WHERE m.sent_at<${new Date(now.getTime() - 12 * 3_600_000).toISOString()} AND m.sent_at>${new Date(now.getTime() - 4 * 86_400_000).toISOString()}
        AND l.status='new' AND l.last_contacted_at IS NULL AND NOT EXISTS(SELECT 1 FROM crm_bookings b WHERE b.lead_id=l.id)
        AND NOT EXISTS(SELECT 1 FROM client_messages n WHERE n.lead_id=l.id AND n.kind IN ('nudge','stopped')) ORDER BY m.sent_at LIMIT 20` : [];
    for (const lead of waiting) {
      const { buyer, missing, qualified } = leadReadiness({ ...lead, preferred_contact_method: 'Phone call' });
      if (buyer && (missing.length || qualified) && await toClient({ sql, lead, kind: 'nudge', message: nudge(lead, bookingUrl(lead.id)), send })) nudges++;
    }
    return { reminders, nudges };
  });
}

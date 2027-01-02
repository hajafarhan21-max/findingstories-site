import { z } from 'zod';
import { bookingUrl, clientDeskOpen, readBookingToken } from './booking-token.js';
import { activeBooking, bookCall, bookMeeting, busyTimes, endBooking, hasStopped, loadLead, saveAnswers, stopMessages, withBookingTables } from './booking-store.js';
import { openTimes } from './booking-times.js';
import { announce, toClient } from './client-desk.js';
import { bookingCancelled, callBooked, meetingBooked, missedCall, safeName } from './client-messages.js';
import { database } from './db.js';
import { clientIp, json, method, parseJson, rateLimit } from './http.js';
import { leadReadiness } from './lead-readiness.js';
import { ownerInbox, sendMail } from './mailer.js';
import { siteContact } from './site-config.js';
import { safeText } from './validation.js';

const MEET = /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
export const CHOICES = {
  budget: ['Under AED 1M', 'AED 1M to 2M', 'AED 2M to 3M', 'AED 3M to 5M', 'Above AED 5M'],
  payment_method: ['Cash', 'Mortgage', 'Part cash, part mortgage'],
  purchase_timeline: ['Immediately', 'Within 30 days', '1–3 months', '3–6 months', '6–12 months', 'Researching']
};
const FIELD = { budget: 'budget', 'cash or mortgage': 'payment_method', 'buying date': 'purchase_timeline' };
const time = z.string().datetime({ offset: true }).transform(value => new Date(value).toISOString());
const token = z.string().max(200);
const clientCommand = z.discriminatedUnion('action', [
  z.object({ action: z.literal('state'), token }).strict(),
  z.object({ action: z.literal('answers'), token, budget: z.enum(CHOICES.budget).optional(), payment_method: z.enum(CHOICES.payment_method).optional(), purchase_timeline: z.enum(CHOICES.purchase_timeline).optional(), email: z.string().trim().email().max(254).optional() }).strict(),
  z.object({ action: z.literal('book'), token, time, prefers: z.enum(['Google Meet', 'In person', 'Not sure yet']).optional(), note: z.string().max(500).optional() }).strict(),
  z.object({ action: z.literal('question'), token, note: z.string().trim().min(3).max(500) }).strict(),
  z.object({ action: z.literal('cancel'), token }).strict(),
  z.object({ action: z.literal('stop'), token }).strict()
]);
const ownerCommand = z.discriminatedUnion('action', [
  z.object({ action: z.literal('state'), token }).strict(),
  z.object({ action: z.literal('meeting'), token, time, mode: z.enum(['google_meet', 'in_person']), place: z.string().trim().min(3).max(200) }).strict(),
  z.object({ action: z.literal('no_answer'), token }).strict(),
  z.object({ action: z.literal('cancel'), token }).strict()
]);

/** General answers, kept in a private setting because the code is public: [{"q":"…","a":"…"}]. */
export function commonAnswers(env = process.env) {
  try { return z.array(z.object({ q: z.string().min(3).max(200), a: z.string().min(3).max(1200) })).max(20).parse(JSON.parse(env.CLIENT_ANSWERS || '[]')); } catch { return []; }
}

const withCall = lead => leadReadiness({ ...lead, preferred_contact_method: 'Phone call' });
const publicBooking = booking => booking && { kind: booking.kind, starts_at: booking.starts_at, mode: booking.mode, place: booking.kind === 'meeting' ? booking.place : '' };

async function state(sql, lead, role, now) {
  const booking = await activeBooking(sql, lead.id);
  const { buyer, missing, qualified } = withCall(lead);
  if (role === 'owner') return { view: 'owner', booking: publicBooking(booking), meet_link: MEET.test(process.env.MEETING_MEET_LINK || '') ? process.env.MEETING_MEET_LINK : '',
    client: { name: lead.name, phone: lead.phone, has_email: Boolean(lead.email), budget: lead.budget, payment_method: lead.payment_method, purchase_timeline: lead.purchase_timeline, note: booking?.note } };
  return { view: 'client', name: safeName(lead.name).split(' ')[0], buyer, qualified, missing: missing.map(item => FIELD[item]).filter(Boolean), choices: CHOICES, has_email: Boolean(lead.email),
    booking: publicBooking(booking), times: qualified && booking?.kind !== 'meeting' ? openTimes(now, await busyTimes(sql, now)) : [], answers: commonAnswers(), stopped: await hasStopped(sql, lead.id), whatsapp: siteContact.whatsappNumber };
}

async function run({ sql, lead, input, now, send }) {
  const link = bookingUrl(lead.id);
  if (input.action === 'answers') {
    const { missing } = withCall(lead), allowed = new Set([...missing.map(item => FIELD[item]), 'purchase_timeline']);
    await saveAnswers(sql, lead.id, { budget: allowed.has('budget') && input.budget, payment_method: allowed.has('payment_method') && input.payment_method, purchase_timeline: input.purchase_timeline, email: input.email });
  } else if (input.action === 'book') {
    if (!withCall(lead).qualified) return 'Please answer the questions first.';
    if (!openTimes(now, await busyTimes(sql, now)).includes(input.time)) return 'That time has just been taken. Please choose another.';
    const note = safeText([input.prefers && `Would like to meet: ${input.prefers}`, input.note].filter(Boolean).join('. '), 600);
    const booking = await bookCall(sql, lead.id, { startsAt: input.time, note });
    if (!booking) return 'That time is no longer available. Please choose another, or message us on WhatsApp.';
    await announce({ sql, lead: await loadLead(sql, lead.id), booking, event: booking.moved ? 'moved' : 'call', clientMessage: callBooked(lead, booking, link), send });
  } else if (input.action === 'question') {
    if (!rateLimit(`question:${lead.id}`, 3, 3_600_000)) return 'We have your questions. Farhan will reply to you.';
    await send({ to: ownerInbox(), subject: `❓ Client question | ${safeText(lead.name, 100)}`, text: `${safeText(lead.name, 100)} (${lead.phone}${lead.email ? `, ${lead.email}` : ''}) asked:\n\n${safeText(input.note, 500)}` });
  } else if (input.action === 'stop') {
    await stopMessages(sql, lead.id);
  } else if (input.action === 'cancel') {
    const booking = await endBooking(sql, lead.id, 'cancelled');
    if (booking) await announce({ sql, lead, booking, event: 'cancelled', clientMessage: bookingCancelled(lead, booking, link), send });
  } else if (input.action === 'no_answer') {
    const booking = await endBooking(sql, lead.id, 'no_answer');
    if (booking) await toClient({ sql, lead, kind: 'missed', reference: booking.id, message: missedCall(lead, link), send });
  } else if (input.action === 'meeting') {
    if (new Date(input.time) <= now) return 'Choose a time in the future.';
    if (input.mode === 'google_meet' && !MEET.test(input.place)) return 'Paste the full Google Meet link, for example https://meet.google.com/abc-defg-hij.';
    const place = safeText(input.place, 200), booking = await bookMeeting(sql, lead.id, { startsAt: input.time, mode: input.mode, place });
    if (!booking) return 'Another client is booked at that time. Please choose a different time.';
    await announce({ sql, lead: await loadLead(sql, lead.id), booking, event: 'meeting', clientMessage: meetingBooked(lead, booking, link), send });
  }
  return null;
}

/** The private page for one enquiry. Only POST is used, so opening or previewing a link never changes anything. */
export function createBookingHandler({ sql = database, send = sendMail, clock = () => new Date(), open = clientDeskOpen } = {}) {
  return async function booking(req, res) {
    if (!method(req, res, ['POST'])) return;
    if (!open()) return json(res, 503, { error: 'Online booking is not open yet. Please message us on WhatsApp.' });
    if (!rateLimit(`booking:${clientIp(req)}`, 60, 10 * 60_000)) return json(res, 429, { error: 'Too many attempts. Please try again in a few minutes.' });
    try {
      let body;
      try { body = parseJson(req); } catch { body = {}; }
      const access = readBookingToken(body.token);
      if (!access) return json(res, 404, { error: 'This link is not valid or has expired. Please message us on WhatsApp.' });
      const parsed = (access.role === 'owner' ? ownerCommand : clientCommand).safeParse(body);
      if (!parsed.success) return json(res, 400, { error: 'Please check your answers and try again.' });
      const connection = sql(), now = clock();
      return await withBookingTables(connection, async () => {
        const lead = await loadLead(connection, access.leadId);
        if (!lead) return json(res, 404, { error: 'This link is not valid or has expired. Please message us on WhatsApp.' });
        const problem = await run({ sql: connection, lead, input: parsed.data, now, send });
        const current = await state(connection, problem ? lead : await loadLead(connection, lead.id), access.role, now);
        return json(res, problem ? 409 : 200, { ...current, ...(problem && { error: problem }) });
      });
    } catch (error) {
      console.error('Booking request failed:', error instanceof Error ? error.message : 'unknown');
      return json(res, 500, { error: 'Something went wrong on our side. Please try again, or message us on WhatsApp.' });
    }
  };
}
export default createBookingHandler();

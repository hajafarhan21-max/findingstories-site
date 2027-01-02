import { bookingUrl, SITE } from './booking-token.js';
import { calendarInvite, googleCalendarLink } from './calendar-invite.js';
import { dubaiDay, dubaiTime, dubaiWhen } from './booking-times.js';
import { leadReadiness } from './lead-readiness.js';
import { siteContact } from './site-config.js';

const whatsapp = `https://wa.me/${siteContact.whatsappNumber}`;
const AUTOMATIC = 'This message was sent automatically so that you do not have to wait. Your answers go to Farhan, who will speak to you personally.';
const PROMISE = 'It is a conversation about what you need. You will not be asked to pay or sign anything.';

// Form fields are public input, so they are repeated only when they look like a name or a short plain answer.
export const safeName = name => /^[\p{L}\p{M} .'’-]{2,60}$/u.test(String(name || '').trim()) ? String(name).trim() : '';
const plain = value => { const text = String(value || '').trim(); return /^[\p{L}\p{M}\d ,+–-]{1,50}$/u.test(text) && !/\d{5}/.test(text) ? text.replaceAll('-', ' ') : ''; };
const amount = value => { const text = String(value || '').trim(); return /^(?:AED |USD |EUR |GBP |INR )?[\d.,]{1,12} ?[MK]?(?: ?(?:to|-|–) ?(?:AED )?[\d.,]{1,12} ?[MK]?)?$/i.test(text) || /^(?:Under|Above) AED \dM$/.test(text) ? text : ''; };

export const QUESTIONS = {
  budget: 'What budget are you working with?',
  'cash or mortgage': 'Would you pay in cash or with a mortgage?',
  'buying date': 'When would you like to buy?',
  'agreement to a call': 'Are you happy to take a short call, and what time suits you?'
};

function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

/** Builds the plain text and the designed version from the same parts, so both always say the same. */
export function compose({ subject, greeting, parts, footer }) {
  const text = [greeting, ...parts.map(part => part.href ? `${part.label}: ${part.href}` : part.list ? [part.title, ...part.list.map(item => `- ${item}`)].filter(Boolean).join('\n') : part), footer].filter(Boolean).join('\n\n');
  const body = parts.map(part => part.href
    ? `<p style="margin:${part.quiet ? '12px' : '24px'} 0"><a href="${escapeHtml(part.href)}" style="${part.quiet ? 'color:#7a5c2b' : 'display:inline-block;background:#171713;color:#ffffff;padding:14px 22px;text-decoration:none;font-weight:600'}">${escapeHtml(part.label)}</a></p>`
    : part.list ? `${part.title ? `<p>${escapeHtml(part.title)}</p>` : ''}<ul style="padding-left:20px">${part.list.map(item => `<li style="margin:6px 0">${escapeHtml(item)}</li>`).join('')}</ul>`
      : `<p>${escapeHtml(part).replaceAll('\n', '<br>')}</p>`).join('');
  const html = `<!doctype html><html><body style="margin:0;background:#f5f0e7;font-family:Arial,sans-serif;color:#1b1b19;line-height:1.6"><div style="max-width:560px;margin:0 auto;padding:20px"><div style="background:#fffdf9;border-top:4px solid #aa8750;padding:28px"><p style="margin-top:0;font-size:13px;font-weight:700;letter-spacing:1.4px">FINDING STORIES</p><p>${escapeHtml(greeting)}</p>${body}${footer ? `<p style="border-top:1px solid #dcd4c6;margin-top:28px;padding-top:14px;color:#6f6b63;font-size:12px">${escapeHtml(footer).replaceAll('\n', '<br>')}</p>` : ''}</div></div></body></html>`;
  return { subject, text, html };
}

const hello = lead => { const name = safeName(lead.name).split(' ')[0]; return `Hello${name ? ` ${name}` : ''},`; };
const footer = `${AUTOMATIC}\n\nFinding Stories\n${SITE}`;
const stopLine = 'To stop these emails or have your details deleted, just reply and say so.';
const clientFooter = `${footer}\n${stopLine}`;
const message = (lead, subject, parts) => compose({ subject, greeting: hello(lead), parts, footer: clientFooter });

function toldUs(lead) {
  const list = [['Budget', amount(lead.budget)], ['Property', [/^\d$/.test(plain(lead.bedrooms)) ? `${plain(lead.bedrooms)} bedroom` : plain(lead.bedrooms), plain(lead.property_type).toLowerCase()].filter(Boolean).join(' ')], ['Area', plain(lead.preferred_areas)], ['Timing', plain(lead.purchase_timeline)]]
    .filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`);
  return list.length ? [{ title: 'This is what we noted:', list }] : [];
}

/** 1. Straight after an enquiry. */
export function firstReply(lead, link) {
  const { buyer, missing, qualified } = leadReadiness(lead);
  const thanks = 'Thank you for contacting Finding Stories. We have received your enquiry, and Farhan will look at it personally.';
  const subject = 'We have your property enquiry | Finding Stories';
  if (!buyer) return message(lead, subject, [thanks, ...toldUs(lead), `If anything changes, reply to this email or message us on WhatsApp: ${whatsapp}`]);
  const open = missing.filter(item => item !== 'agreement to a call');
  if (open.length) return message(lead, subject, [thanks, ...toldUs(lead), { title: 'To find suitable options, it would help to know:', list: missing.map(item => QUESTIONS[item]) },
    'It takes about a minute. If you are ready to buy soon, you can then choose a time for a short call with Farhan.', { href: link, label: 'Answer and choose a time' }, `You can also reply to this email or message us on WhatsApp: ${whatsapp}`]);
  if (qualified || leadReadiness({ ...lead, preferred_contact_method: 'Phone call' }).qualified) return message(lead, subject, [thanks, ...toldUs(lead),
    `The next step is a short call with Farhan. Please choose a time that suits you. ${PROMISE}`, { href: link, label: 'Choose a time for your call' }, `Prefer to write? Reply to this email or message us on WhatsApp: ${whatsapp}`]);
  return message(lead, subject, [thanks, ...toldUs(lead), 'You are planning a little ahead, so there is no rush. Your private page has answers to common questions, and you can send Farhan your own. When you are ready to buy within a month, you can choose a call time there.',
    { href: link, label: 'Open your private page' }, `You can also reply to this email or message us on WhatsApp: ${whatsapp}`]);
}

/** 2. One reminder, the next morning, when nothing was chosen. Never repeated. */
export const nudge = (lead, link) => message(lead, 'Would a short call help? | Finding Stories', [
  'You contacted us about buying a property, and we would still like to help. If you are ready to buy soon, Farhan can call you this week at a time you choose. Your private page also has answers to common questions.',
  { href: link, label: 'Open your private page' }, 'If now is not the right moment, there is nothing you need to do. We will not email you about this again.']);

const contactLine = booking => booking.kind === 'call' ? 'Something changed? Open your private page to cancel or choose another time, or reply to this email.'
  : 'Something changed? Open your private page to cancel, or reply to this email to agree another time.';
const sitAt = booking => booking.mode === 'google_meet' ? 'Google Meet' : booking.place;

/** 3. A call was chosen, or moved. */
export const callBooked = (lead, booking, link) => message(lead, `${booking.moved ? 'New time for your call' : 'Your call is booked'}: ${dubaiDay(booking.starts_at)}, ${dubaiTime(booking.starts_at)}`, [
  `${booking.moved ? 'Your call has been moved.' : 'Your call is booked.'} Farhan will phone you on ${dubaiWhen(booking.starts_at)}, on the number you gave us. It takes about 15 to 20 minutes.`,
  PROMISE, { title: 'It helps to have these in mind:', list: ['What matters most to you in the property', 'Any areas you like or want to avoid', 'For a mortgage, whether a bank has given you an approval yet'] },
  contactLine(booking), { href: link, label: 'See or change your booking' }]);

/** 4. The morning of a call or meeting. */
export const reminder = (lead, booking, link) => message(lead, `Today at ${dubaiTime(booking.starts_at)}: your ${booking.kind} with Farhan`, [
  booking.kind === 'call' ? `A quick reminder that Farhan will phone you today at ${dubaiTime(booking.starts_at)} Dubai time.`
    : booking.mode === 'google_meet' ? `A quick reminder of your video meeting with Farhan today at ${dubaiTime(booking.starts_at)} Dubai time.` : `A quick reminder that you are meeting Farhan today at ${dubaiTime(booking.starts_at)} Dubai time, at ${booking.place}.`,
  ...(booking.mode === 'google_meet' ? [{ href: booking.place, label: 'Join on Google Meet' }] : []), contactLine(booking), { href: link, label: 'See or change your booking', quiet: true }]);

/** 5. Farhan rang and could not reach the client. */
export const missedCall = (lead, link) => message(lead, 'Sorry we missed you | Finding Stories', [
  'Farhan tried to call you as planned but could not reach you. These things happen. Please choose another time that suits you.', { href: link, label: 'Choose a new time' }, `Or message us on WhatsApp: ${whatsapp}`]);

/** 6. Farhan agreed the full meeting on the call. */
export const meetingBooked = (lead, booking, link) => message(lead, `${booking.moved ? 'New time for your meeting' : 'Your meeting is booked'}: ${dubaiDay(booking.starts_at)}, ${dubaiTime(booking.starts_at)}`, [
  `As agreed with Farhan, your ${booking.mode === 'google_meet' ? 'video meeting' : 'meeting'} is on ${dubaiWhen(booking.starts_at)}. Please allow up to an hour.`,
  booking.mode === 'google_meet' ? { href: booking.place, label: 'Join on Google Meet' } : `Where: ${booking.place}`,
  `This is a consultation about your plans, budget and questions. You will not be asked to pay or sign anything.`, contactLine(booking), { href: link, label: 'See or change your booking', quiet: true }]);

/** 7. A booking was cancelled. */
export const bookingCancelled = (lead, booking, link) => message(lead, `Your ${booking.kind} is cancelled | Finding Stories`, [
  `Your ${booking.kind} on ${dubaiWhen(booking.starts_at)} is cancelled.`, 'If you would like to talk another time, you can choose a new one whenever it suits you.', { href: link, label: 'Choose a new time' }]);

const calendarEntry = (lead, booking, audience) => ({
  startsAt: booking.starts_at, endsAt: booking.ends_at, location: booking.kind === 'call' ? '' : booking.place,
  title: audience === 'client' ? `${booking.kind === 'call' ? 'Call' : 'Meeting'} with Farhan, Finding Stories` : `${booking.kind === 'call' ? 'Call' : 'Meet'} ${safeName(lead.name) || 'client'} (Finding Stories)`,
  details: audience === 'client' ? (booking.kind === 'call' ? 'Farhan will phone you.' : `Consultation with Farhan. ${sitAt(booking)}`) : `${lead.phone}\nDetails are in the booking email.`
});

/** The calendar file for a booking. Sequence rises with every change, so calendars update the same entry. */
export const bookingInvite = ({ lead, booking, audience, organizer, attendee, cancelled = false }) => calendarInvite({
  ...calendarEntry(lead, booking, audience), uid: `${audience}-${booking.kind}-${lead.id}`, sequence: booking.sequence * 2 + (cancelled ? 1 : 0), organizer, attendee, cancelled });

/** The one-page brief Farhan gets with every booking. */
export function ownerBrief(lead, booking, event) {
  const digits = String(lead.phone || '').replace(/\D/g, '');
  const what = { call: 'CALL BOOKED', moved: 'CALL MOVED', meeting: 'MEETING BOOKED', cancelled: `${booking.kind.toUpperCase()} CANCELLED` }[event];
  const row = (label, value) => String(value || '').trim() ? [`${label}: ${String(value).trim()}`] : [];
  const ending = event === 'cancelled';
  return compose({
    subject: `${ending ? '⚪' : '📞'} ${what} | ${dubaiDay(booking.starts_at)}, ${dubaiTime(booking.starts_at)} | ${lead.name}`, greeting: `${what}: ${dubaiWhen(booking.starts_at)}`,
    parts: [
      { title: 'CLIENT', list: [...row('Name', lead.name), ...row('Phone', lead.phone), ...row('Email', lead.email || 'not given, so they get no emails'), ...row('Lives in', lead.country_of_residence), ...(digits ? [`WhatsApp: https://wa.me/${digits}`] : [])] },
      ...(ending ? ['The time is free again. The client can choose a new one.'] : [
        { title: 'WHAT THEY TOLD US', list: [...row('Budget', lead.budget), ...row('Cash or mortgage', lead.payment_method), ...row('Wants to buy', lead.purchase_timeline), ...row('Purpose', lead.purpose), ...row('Property', [lead.bedrooms, lead.property_type].filter(Boolean).join(', ')), ...row('Area', lead.preferred_areas || lead.acquisition_area), ...row('Came from', lead.acquisition_project || lead.landing_page), ...row('Their message', lead.additional_requirements), ...row('Note with the booking', booking.note)] },
        ...(booking.kind === 'call' ? [
          ...(lead.qualification_summary ? [`AI SUMMARY OF THE FIRST ENQUIRY (the answers above are newer)\n${lead.qualification_summary}`] : []), ...(lead.call_opener ? [`SUGGESTED OPENING\n${lead.call_opener}`] : []),
          { title: 'AGREE ON THE CALL', list: ['What matters most, and what would stop them buying', lead.payment_method && /mortgage/i.test(lead.payment_method) ? 'Whether a bank has approved them, and for how much' : 'Whether the funds are ready, and in which country', 'Who else decides with them', 'The meeting: Google Meet or in person, with a day and time'] },
          'After the call, use this button to book the meeting or to offer a new time if they did not answer. The client is told for you.',
        ] : [`${booking.mode === 'google_meet' ? 'Google Meet' : 'Place'}: ${booking.place}`]),
        'Keep it a consultation. The licensed brokerage must be in place before you show a property or introduce a developer.',
        { href: bookingUrl(lead.id, 'owner'), label: booking.kind === 'call' ? 'After the call: book the meeting' : 'Change or cancel the meeting' },
        { href: googleCalendarLink(calendarEntry(lead, booking, 'owner')), label: 'Add to Google Calendar', quiet: true }])
    ], footer: 'This link opens the client’s details without a login. Please do not forward this email.'
  });
}

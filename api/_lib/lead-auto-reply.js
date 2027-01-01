import { leadReadiness } from './lead-readiness.js';
import { siteContact } from './site-config.js';

const whatsapp = `https://wa.me/${siteContact.whatsappNumber}`;

const QUESTIONS = {
  budget: 'What budget are you working with?',
  'cash or mortgage': 'Would you pay in cash or with a mortgage?',
  'buying date': 'When would you like to buy?',
  'agreement to a call': 'Are you happy to take a short call, and what time suits you?'
};
// The name field is public input, so it is only repeated when it looks like a name.
const safeName = name => /^[\p{L}\p{M} .'’-]{2,60}$/u.test(String(name || '').trim()) ? String(name).trim() : '';

export function leadAutoReply(lead) {
  const { buyer, missing } = leadReadiness(lead);
  const name = safeName(lead.name);
  const questions = buyer && missing.length
    ? `To find suitable options, it would help to know:\n${missing.map(item => `- ${QUESTIONS[item]}`).join('\n')}\n\nYou can reply to this email or message us on WhatsApp: ${whatsapp}`
    : `If anything changes, reply to this email or message us on WhatsApp: ${whatsapp}`;
  return {
    subject: 'We have your property enquiry | Finding Stories',
    text: `Hello${name ? ` ${name}` : ''},\n\nThank you for contacting Finding Stories. We have received your enquiry and an advisor will review it personally.\n\n${questions}\n\nThis is an automatic confirmation. If you did not send this enquiry, please ignore it or reply and we will delete your details.\n\nFinding Stories\nhttps://www.finding-stories.com`
  };
}

/** Sends one confirmation per address in 30 days, only while LEAD_AUTO_REPLY is "on". */
export async function sendLeadAutoReply({ saved, lead, sql, env = process.env, send }) {
  if (env.LEAD_AUTO_REPLY?.trim().toLowerCase() !== 'on' || env.VERCEL_ENV === 'preview' || !lead.email || !lead.consent) return { skipped: true };
  const earlier = await sql`SELECT 1 FROM leads WHERE lower(email)=lower(${lead.email}) AND id<>${saved.id} AND captured_at>NOW()-INTERVAL '30 days' LIMIT 1`;
  if (earlier.length) return { skipped: true };
  await send({ to: lead.email, ...leadAutoReply(lead) });
  return { sent: true };
}

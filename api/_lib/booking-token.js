import { createHmac, timingSafeEqual } from 'node:crypto';

const DAY = 86_400_000;
const LIFETIME = { client: 60, owner: 30 };
export const SITE = 'https://www.finding-stories.com';

/** One switch for everything the site does with a client by itself: emails, and letting them choose a call time. */
export const clientDeskOpen = (env = process.env) => env.LEAD_AUTO_REPLY?.trim().toLowerCase() === 'on' && env.VERCEL_ENV !== 'preview' && (env.SESSION_SECRET || '').length >= 32;

const sign = (body, secret) => createHmac('sha256', secret).update(`booking-link:${body}`).digest('base64url');

/** A private link to one enquiry. "client" can answer and choose a time; "owner" can also read details and book the meeting. */
export function bookingToken(leadId, role = 'client', { now = new Date(), secret = process.env.SESSION_SECRET } = {}) {
  if (!LIFETIME[role] || (secret || '').length < 32) throw new Error('Booking links are not configured');
  const body = `${role}.${leadId}.${Math.floor(now.getTime() / DAY) + LIFETIME[role]}`;
  return `${body}.${sign(body, secret)}`;
}

export function readBookingToken(token, { now = new Date(), secret = process.env.SESSION_SECRET } = {}) {
  const match = /^((client|owner)\.([0-9a-f-]{36})\.(\d{1,6}))\.([\w-]{43})$/.exec(String(token || ''));
  if (!match || (secret || '').length < 32) return null;
  const [, body, role, leadId, expires, signature] = match;
  if (!timingSafeEqual(Buffer.from(sign(body, secret)), Buffer.from(signature))) return null;
  return Number(expires) >= Math.floor(now.getTime() / DAY) ? { role, leadId } : null;
}

// The token sits after the #, so it never reaches server logs or other websites.
export const bookingPath = (leadId, role, options) => `/book#${bookingToken(leadId, role, options)}`;
export const bookingUrl = (leadId, role, options) => SITE + bookingPath(leadId, role, options);

import nodemailer from 'nodemailer';

const DEFAULT_NOTIFICATION_TO = 'hajafarhan21@gmail.com';

/** The inbox that receives enquiry alerts and the daily summary. */
export const ownerInbox = (env = process.env) => env.LEAD_NOTIFICATION_TO?.trim() || DEFAULT_NOTIFICATION_TO;

export async function sendMail(message, { env = process.env, createTransport = nodemailer.createTransport } = {}) {
  const user = env.GMAIL_SMTP_USER?.trim();
  const pass = env.GMAIL_SMTP_APP_PASSWORD?.trim();
  if (!user || !pass) throw new Error('Lead notifications are not configured: set GMAIL_SMTP_USER and GMAIL_SMTP_APP_PASSWORD');
  const transporter = createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass }, connectionTimeout: 8_000, greetingTimeout: 8_000, socketTimeout: 8_000 });
  await transporter.sendMail({ from: user, ...message });
}

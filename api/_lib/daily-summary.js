import { timingSafeEqual } from 'node:crypto';
import { clientDeskOpen } from './booking-token.js';
import { sendMorningMessages } from './client-desk.js';
import { database } from './db.js';
import { json, method } from './http.js';
import { leadReadiness } from './lead-readiness.js';
import { ownerInbox, sendMail } from './mailer.js';

const DUBAI = 'Asia/Dubai';
const LIST_LIMIT = 25;
const when = value => new Intl.DateTimeFormat('en-GB', { timeZone: DUBAI, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(value));
const day = value => new Intl.DateTimeFormat('en-GB', { timeZone: DUBAI, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(value);
const describe = lead => [lead.name, lead.phone, lead.temperature, lead.budget, lead.acquisition_project || lead.preferred_areas, lead.status?.replaceAll('_', ' ')].filter(Boolean).join(' · ');

export async function loadDailySummary(sql, now = new Date()) {
  const at = now.toISOString();
  const leads = await sql`SELECT id,name,phone,temperature,budget,acquisition_project,preferred_areas,status,page_type,payment_method,purchase_timeline,
      preferred_contact_method,captured_at,last_contacted_at,next_follow_up_at,meeting_at,site_visit_at,
      captured_at>${at}::timestamptz-INTERVAL '24 hours' AS is_new,
      next_follow_up_at<(date_trunc('day',${at}::timestamptz AT TIME ZONE 'Asia/Dubai')+INTERVAL '1 day') AT TIME ZONE 'Asia/Dubai' AS follow_up_due,
      meeting_at>=${at}::timestamptz AND meeting_at<${at}::timestamptz+INTERVAL '48 hours' AS meeting_soon,
      site_visit_at>=${at}::timestamptz AND site_visit_at<${at}::timestamptz+INTERVAL '48 hours' AS visit_soon
    FROM leads WHERE is_test=FALSE ORDER BY lead_score DESC NULLS LAST,captured_at DESC`;
  const tasks = await sql`SELECT t.title,t.due_at,l.name FROM crm_tasks t LEFT JOIN leads l ON l.id=t.lead_id
    WHERE t.is_test=FALSE AND NOT t.automatic AND t.completed_at IS NULL AND t.cancelled_at IS NULL AND (l.id IS NULL OR l.is_test=FALSE)
      AND t.due_at<(date_trunc('day',${at}::timestamptz AT TIME ZONE 'Asia/Dubai')+INTERVAL '1 day') AT TIME ZONE 'Asia/Dubai' ORDER BY t.due_at`;
  const pages = await sql`SELECT page_url,COUNT(*) FILTER (WHERE event_type='page_view')::int AS views,COUNT(*) FILTER (WHERE event_type='whatsapp')::int AS whatsapp
    FROM acquisition_events WHERE is_test=FALSE AND event_type IN ('page_view','whatsapp') AND created_at>${at}::timestamptz-INTERVAL '24 hours' GROUP BY page_url ORDER BY views DESC,page_url`;
  const sources = await sql`SELECT coalesce(source,'unknown') AS source,COUNT(DISTINCT visitor_id)::int AS visitors FROM acquisition_events
    WHERE is_test=FALSE AND event_type='page_view' AND coalesce(source,'')<>'internal' AND created_at>${at}::timestamptz-INTERVAL '24 hours' GROUP BY 1 ORDER BY 2 DESC,1`;
  const [{ visitors }] = await sql`SELECT COUNT(DISTINCT visitor_id)::int AS visitors FROM acquisition_events
    WHERE is_test=FALSE AND event_type='page_view' AND created_at>${at}::timestamptz-INTERVAL '24 hours'`;
  return { leads, tasks, visits: { visitors, pages, sources } };
}

function websiteLines({ visitors, pages, sources }) {
  const sum = key => pages.reduce((total, page) => total + page[key], 0);
  return [`WEBSITE, LAST 24 HOURS\nVisitors: ${visitors}, page views: ${sum('views')}, WhatsApp taps: ${sum('whatsapp')}`,
    pages.length && `Most viewed: ${pages.slice(0, 5).map(page => `${page.page_url} (${page.views})`).join(', ')}`,
    sources.length && `Came from: ${sources.map(item => `${item.source} (${item.visitors})`).join(', ')}`].filter(Boolean).join('\n');
}

export function dailySummaryEmail({ leads, tasks, visits }, now = new Date()) {
  const open = leads.filter(lead => !['booked', 'converted', 'lost'].includes(lead.status));
  const list = (title, items, line) => items.length
    ? `${title} (${items.length})\n${items.slice(0, LIST_LIMIT).map(item => `- ${line(item)}`).join('\n')}${items.length > LIST_LIMIT ? `\n- and ${items.length - LIST_LIMIT} more in the CRM` : ''}`
    : `${title} (0)`;
  const stages = Object.entries(leads.reduce((count, lead) => ({ ...count, [lead.status]: (count[lead.status] || 0) + 1 }), {}))
    .map(([status, count]) => `${status.replaceAll('_', ' ')}: ${count}`).join(', ');
  const text = [
    `FINDING STORIES DAILY SUMMARY\n${day(now)}`,
    list('QUALIFIED, CALL FIRST', open.filter(lead => !lead.last_contacted_at && leadReadiness(lead).qualified), describe),
    list('NEW IN THE LAST 24 HOURS', open.filter(lead => lead.is_new), lead => {
      const { missing } = leadReadiness(lead);
      return `${describe(lead)}${missing.length ? ` · still to ask: ${missing.join(', ')}` : ''}`;
    }),
    list('NOT CONTACTED YET', open.filter(lead => !lead.is_new && lead.status === 'new' && !lead.last_contacted_at), lead => `${describe(lead)} · enquired ${when(lead.captured_at)}`),
    list('FOLLOW-UPS DUE', open.filter(lead => lead.follow_up_due), lead => `${describe(lead)} · due ${when(lead.next_follow_up_at)}`),
    list('MEETINGS AND SITE VISITS IN THE NEXT 48 HOURS', open.flatMap(lead => [
      lead.meeting_soon && { lead, type: 'meeting', at: lead.meeting_at }, lead.visit_soon && { lead, type: 'site visit', at: lead.site_visit_at }
    ]).filter(Boolean), item => `${item.type}, ${when(item.at)}: ${describe(item.lead)}`),
    list('TASKS DUE', tasks, task => `${task.title}${task.name ? ` (${task.name})` : ''} · due ${when(task.due_at)}`),
    websiteLines(visits),
    `PIPELINE\n${stages || 'No leads in the CRM yet.'}`,
    'Open the CRM: https://www.finding-stories.com/admin.html'
  ].join('\n\n');
  return { subject: `Finding Stories daily summary | ${day(now)}`, text };
}

export function cronAuthorised(req, secret = process.env.CRON_SECRET) {
  if (!secret) return false;
  const given = Buffer.from(String(req.headers?.authorization || '')), expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called once a day by the Vercel schedule. Emails the owner, and clients only while the client desk is switched on. */
export default async function dailySummary(req, res) {
  if (!method(req, res, ['GET'])) return;
  if (!cronAuthorised(req)) return json(res, 401, { error: 'Authentication required.' });
  const now = new Date();
  let clients = { skipped: true };
  if (clientDeskOpen()) {
    try { clients = await sendMorningMessages({ sql: database(), now, send: sendMail }); } catch (error) {
      console.error('Morning client messages failed:', error instanceof Error ? error.message : 'unknown');
      clients = { error: true };
    }
  }
  try {
    await sendMail({ to: ownerInbox(), ...dailySummaryEmail(await loadDailySummary(database(), now), now) });
    return json(res, 200, { ok: true, clients });
  } catch (error) {
    console.error('Daily summary failed:', error instanceof Error ? error.message : 'unknown');
    return json(res, 500, { error: 'Daily summary could not be sent.' });
  }
}

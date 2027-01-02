import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { leadReadiness } from '../api/_lib/lead-readiness.js';
import { leadNotification } from '../api/_lib/lead-notification.js';
import { firstReply } from '../api/_lib/client-messages.js';
import { sendLeadAutoReply } from '../api/_lib/lead-auto-reply.js';
import dailySummary, { cronAuthorised, dailySummaryEmail, loadDailySummary } from '../api/_lib/daily-summary.js';

const tag = db => async (parts, ...values) => (await db.query(parts.reduce((text, part, i) => `${text}$${i}${part}`), values)).rows;
const ready = { name: 'Real Buyer', phone: '+971501234567', email: 'buyer@example.com', consent: true, budget: 'AED 1.5M', payment_method: 'Cash', purchase_timeline: 'Within 30 days', preferred_contact_method: 'Phone call' };
const saved = { id: '91d5698d-b109-4c4f-a2e8-752b61387a0f', captured_at: '2027-01-01T15:12:00.000Z' };

test('a lead is qualified only when all four answers are known and buying is within 30 days', () => {
  assert.equal(leadReadiness(ready).qualified, true);
  assert.equal(leadReadiness({ ...ready, purchase_timeline: '3–6 months' }).qualified, false);
  assert.deepEqual(leadReadiness({ name: 'A', payment_method: 'Not sure', preferred_contact_method: 'WhatsApp' }).missing, ['budget', 'cash or mortgage', 'buying date', 'agreement to a call']);
  assert.deepEqual(leadReadiness({ ...ready, page_type: 'rental' }), { buyer: false, missing: [], qualified: false });
});

test('the owner alert marks qualified leads and carries a WhatsApp draft', () => {
  const qualified = leadNotification({ saved, lead: ready });
  assert.match(qualified.subject, /^✅ QUALIFIED, call now/);
  assert.match(qualified.text, /https:\/\/wa\.me\/971501234567\?text=Hello%20Real%20Buyer/);
  assert.match(leadNotification({ saved, lead: { ...ready, budget: '' } }).text, /Still to ask: budget/);
});

test('the automatic reply stays off unless switched on, and goes out once per address', async () => {
  const sent = [], send = async message => sent.push(message);
  // Answers the three checks before a send: an earlier enquiry, a stop request, and the one-time claim.
  const sql = ({ earlier = [] } = {}) => async parts => /FROM leads/.test(parts[0]) ? earlier : /INSERT INTO client_messages/.test(parts[0]) ? [{}] : [];
  const on = { LEAD_AUTO_REPLY: 'on', SESSION_SECRET: 'x'.repeat(40) };
  await sendLeadAutoReply({ saved, lead: ready, sql: sql(), env: { ...on, LEAD_AUTO_REPLY: undefined }, send });
  await sendLeadAutoReply({ saved, lead: { ...ready, email: '' }, sql: sql(), env: on, send });
  await sendLeadAutoReply({ saved, lead: { ...ready, consent: false }, sql: sql(), env: on, send });
  await sendLeadAutoReply({ saved, lead: ready, sql: sql({ earlier: [{}] }), env: on, send });
  await sendLeadAutoReply({ saved, lead: ready, sql: sql(), env: { ...on, VERCEL_ENV: 'preview' }, send });
  assert.equal(sent.length, 0);
  await sendLeadAutoReply({ saved, lead: ready, sql: sql(), env: on, send });
  assert.equal(sent[0].to, 'buyer@example.com');
  assert.match(sent[0].text, /https:\/\/www\.finding-stories\.com\/book#client\./);
});

test('the automatic reply asks only for missing details and never repeats an unsafe name', () => {
  const reply = firstReply({ ...ready, budget: '', name: 'Win cash http://spam.example', preferred_areas: 'call +971500000000 now' }, 'https://example.com/book');
  assert.match(reply.text, /^Hello,\n/);
  assert.match(reply.text, /What budget/);
  assert.doesNotMatch(reply.text + reply.html, /spam|500000000|cash or with a mortgage|LLC|licensed|registered/i);
  assert.doesNotMatch(firstReply(ready, 'https://example.com/book').text, /it would help to know/);
});

test('the daily summary lists real work and hides tests', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  for (const file of ['schema', 'migrations/007_acquisition', 'migrations/010_crm_foundation', 'migrations/018_azizi_florence_funnel', 'migrations/019_florence_revenue_funnel', 'migrations/022_sales_workflow']) await db.exec((await readFile(`database/${file}.sql`, 'utf8')).split('\\ir')[0]);
  const now = new Date('2027-01-05T03:30:00Z');
  await db.query(`INSERT INTO leads(name,phone,budget,payment_method,purchase_timeline,preferred_contact_method,status,captured_at,next_follow_up_at,meeting_at,is_test) VALUES
    ('Ready','1','2M','Cash','Immediately','Phone call','new','2027-01-04T20:00Z',NULL,NULL,false),
    ('Waiting','2',NULL,NULL,NULL,NULL,'new','2027-01-01T20:00Z',NULL,NULL,false),
    ('Due tonight','3',NULL,NULL,NULL,NULL,'contacted','2027-01-01T20:00Z','2027-01-05T19:00Z',NULL,false),
    ('Due tomorrow','4',NULL,NULL,NULL,NULL,'contacted','2027-01-01T20:00Z','2027-01-05T21:00Z','2027-01-06T08:00Z',false),
    ('Closed','5',NULL,NULL,NULL,NULL,'booked','2027-01-04T20:00Z','2027-01-04T20:00Z',NULL,false),
    ('Hidden','6',NULL,NULL,NULL,NULL,'new','2027-01-04T20:00Z',NULL,NULL,true)`);
  await db.query(`INSERT INTO acquisition_events(event_key,visitor_id,event_type,page_url,source,is_test,created_at) SELECT gen_random_uuid(),v::uuid,e,p,s,t,c::timestamptz FROM (VALUES
    ('00000000-0000-4000-8000-000000000001','page_view','/','organic',false,'2027-01-05T01:00Z'),
    ('00000000-0000-4000-8000-000000000001','page_view','/projects','internal',false,'2027-01-05T01:01Z'),
    ('00000000-0000-4000-8000-000000000001','whatsapp','/projects','internal',false,'2027-01-05T01:02Z'),
    ('00000000-0000-4000-8000-000000000002','page_view','/','direct',false,'2027-01-04T20:00Z'),
    ('00000000-0000-4000-8000-000000000003','page_view','/','direct',true,'2027-01-05T01:00Z'),
    ('00000000-0000-4000-8000-000000000004','page_view','/old','direct',false,'2027-01-01T01:00Z')) x(v,e,p,s,t,c)`);
  const { subject, text } = dailySummaryEmail(await loadDailySummary(tag(db), now), now);
  assert.match(subject, /5 January 2027/);
  assert.match(text, /QUALIFIED, CALL FIRST \(1\)\n- Ready/);
  assert.match(text, /NEW IN THE LAST 24 HOURS \(1\)/);
  assert.match(text, /NOT CONTACTED YET \(1\)\n- Waiting/);
  assert.match(text, /FOLLOW-UPS DUE \(1\)\n- Due tonight/);
  assert.match(text, /NEXT 48 HOURS \(1\)\n- meeting, 6 Jan.*Due tomorrow/);
  assert.match(text, /booked: 1/);
  assert.match(text, /Visitors: 2, page views: 3, WhatsApp taps: 1\nMost viewed: \/ \(2\), \/projects \(1\)\nCame from: direct \(1\), organic \(1\)/);
  assert.doesNotMatch(text, /Hidden/);
});

test('the daily summary is refused without the schedule secret', async () => {
  assert.equal(cronAuthorised({ headers: { authorization: 'Bearer undefined' } }, undefined), false);
  assert.equal(cronAuthorised({ headers: { authorization: 'Bearer abc' } }, 'abc'), true);
  const res = { setHeader() {}, end(body) { this.body = body; } };
  await dailySummary({ method: 'GET', headers: {} }, res);
  assert.equal(res.statusCode, 401);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { createBookingHandler } from '../api/_lib/booking-route.js';
import { createBookingTables } from '../api/_lib/booking-store.js';
import { openTimes } from '../api/_lib/booking-times.js';
import { bookingToken, clientDeskOpen, readBookingToken } from '../api/_lib/booking-token.js';
import { calendarInvite } from '../api/_lib/calendar-invite.js';
import { sendMorningMessages } from '../api/_lib/client-desk.js';

process.env.SESSION_SECRET = 'test-secret-'.repeat(4);
const tag = db => async (parts, ...values) => (await db.query(parts.reduce((text, part, i) => `${text}$${i}${part}`), values)).rows;
const MONDAY = new Date(); // Link expiry uses the real clock, so the test clock starts today at 08:00 Dubai time.
MONDAY.setUTCHours(4, 0, 0, 0);
const migration = async file => (await readFile(`database/${file}.sql`, 'utf8')).split('\\ir')[0];

async function desk(t) {
  const db = new PGlite();
  t.after(() => db.close());
  for (const file of ['schema', 'migrations/007_acquisition', 'migrations/010_crm_foundation', 'migrations/018_azizi_florence_funnel', 'migrations/019_florence_revenue_funnel', 'migrations/022_sales_workflow']) await db.exec(await migration(file));
  const sql = tag(db), sent = [], clock = { now: MONDAY };
  let refuse = false, ip = 0;
  const send = async message => { if (refuse && message.to.endsWith('example.com')) throw new Error('mailbox refused'); sent.push(message); };
  const handler = createBookingHandler({ sql: () => sql, send, clock: () => clock.now, open: () => true });
  const post = async (token, action, data = {}) => {
    const res = { setHeader() {}, end(body) { this.body = JSON.parse(body); } };
    await handler({ method: 'POST', headers: { 'x-forwarded-for': `10.0.0.${++ip % 250}` }, body: { token, action, ...data } }, res);
    return { status: res.statusCode, ...res.body };
  };
  const lead = async (values = {}) => (await sql`INSERT INTO leads(name,phone,email,consent,budget,payment_method,purchase_timeline,page_type) VALUES(${values.name || 'Sara Test'},'+971500000001',${values.email ?? 'sara@example.com'},true,${values.budget ?? null},${values.payment_method ?? null},${values.purchase_timeline ?? null},${values.page_type ?? null}) RETURNING id`)[0].id;
  return { db, sql, sent, post, lead, clock, send, refuse: value => { refuse = value; } };
}
const READY = { budget: 'AED 1M to 2M', payment_method: 'Cash', purchase_timeline: 'Within 30 days' };

test('call times follow the Dubai hours, need two hours of notice and skip booked times', () => {
  const sunday = new Date('2027-01-03T09:10:00Z'); // 13:10 in Dubai
  const times = openTimes(sunday);
  assert.equal(times[0], '2027-01-03T11:30:00.000Z'); // 15:30
  assert.ok(times.includes('2027-01-04T14:00:00.000Z')); // Monday 18:00
  assert.ok(!times.includes('2027-01-04T13:30:00.000Z'));
  assert.ok(!times.includes('2027-01-04T17:00:00.000Z')); // 21:00 is the end
  const busy = [{ starts_at: '2027-01-04T14:00:00Z', ends_at: '2027-01-04T15:00:00Z' }];
  assert.ok(!openTimes(sunday, busy).some(value => ['2027-01-04T14:00:00.000Z', '2027-01-04T14:30:00.000Z'].includes(value)));
});

test('private links cannot be altered, swapped between roles or used after they expire', () => {
  const id = '91d5698d-b109-4c4f-a2e8-752b61387a0f', token = bookingToken(id);
  assert.deepEqual(readBookingToken(token), { role: 'client', leadId: id });
  assert.equal(readBookingToken(token.replace('client', 'owner')), null);
  assert.equal(readBookingToken(token.replace('91d', '92d')), null);
  assert.equal(readBookingToken(token, { now: new Date(Date.now() + 61 * 86_400_000) }), null);
  assert.equal(readBookingToken(token, { secret: 'another-secret-'.repeat(4) }), null);
});

test('everything stays off until the switch is on', async () => {
  const secret = { SESSION_SECRET: 'x'.repeat(40) };
  assert.equal(clientDeskOpen(secret), false);
  assert.equal(clientDeskOpen({ ...secret, LEAD_AUTO_REPLY: 'on' }), true);
  const closed = createBookingHandler({ sql: () => assert.fail('no database'), open: () => clientDeskOpen(secret) });
  const res = { setHeader() {}, end() {} };
  await closed({ method: 'POST', headers: {}, body: {} }, res);
  assert.equal(res.statusCode, 503);
  assert.match(await readFile('api/leads.js', 'utf8'), /clientDeskOpen\(\) && leadReadiness\(attributedLead\)\.buyer && \{ next_url/);
});

test('an enquiry becomes a booked call, then a booked meeting', async t => {
  const { sql, sent, post, lead } = await desk(t), id = await lead(), client = bookingToken(id), owner = bookingToken(id, 'owner');
  let page = await post(client, 'state');
  assert.deepEqual(page.missing, ['budget', 'payment_method', 'purchase_timeline']);
  assert.deepEqual(page.times, []);
  assert.equal(JSON.stringify(page).includes('500000001'), false);
  assert.equal((await post(client, 'book', { time: openTimes(MONDAY)[0] })).status, 409);

  page = await post(client, 'answers', READY);
  assert.equal(page.qualified, true);
  const booked = await post(client, 'book', { time: page.times[0], prefers: 'Google Meet', note: 'I like <b>quiet</b> areas' });
  assert.equal(booked.status, 200);
  assert.equal(booked.booking.kind, 'call');
  const [row] = await sql`SELECT status,next_follow_up_at,preferred_contact_method FROM leads WHERE id=${id}`;
  assert.equal(row.status, 'qualified');
  assert.equal(row.next_follow_up_at.toISOString(), page.times[0]);
  const brief = sent.find(item => item.subject.includes('CALL BOOKED')), confirmation = sent.find(item => item.to === 'sara@example.com');
  assert.match(brief.text, /AED 1M to 2M[\s\S]*Would like to meet: Google Meet[\s\S]*book#owner\./);
  assert.match(confirmation.text, /Farhan will phone you on/);
  assert.match(confirmation.icalEvent.content, /METHOD:REQUEST/);
  assert.equal(confirmation.replyTo, 'hajafarhan21@gmail.com');
  assert.doesNotMatch(confirmation.text, /book#owner|qualified/i);

  assert.equal((await post(client, 'meeting', { time: '2030-01-07T10:00:00Z', mode: 'in_person', place: 'A cafe' })).status, 400);
  assert.equal((await post(owner, 'meeting', { time: '2030-01-07T10:00:00Z', mode: 'google_meet', place: 'https://evil.example/abc-defg-hij' })).status, 409);
  const meeting = await post(owner, 'meeting', { time: '2030-01-07T10:00:00Z', mode: 'google_meet', place: 'https://meet.google.com/abc-defg-hij' });
  assert.equal(meeting.booking.kind, 'meeting');
  assert.match(sent.at(-1).text + sent.at(-2).text, /https:\/\/meet\.google\.com\/abc-defg-hij/);
  assert.deepEqual((await sql`SELECT kind,status FROM crm_bookings ORDER BY created_at`).map(item => `${item.kind} ${item.status}`), ['call done', 'meeting booked']);
  assert.equal((await sql`SELECT status FROM leads WHERE id=${id}`)[0].status, 'meeting_scheduled');

  const cancelled = await post(client, 'cancel');
  assert.equal(cancelled.booking, undefined);
  assert.match(sent.at(-1).icalEvent.content, /METHOD:CANCEL/);
  assert.equal((await sql`SELECT meeting_at FROM leads WHERE id=${id}`)[0].meeting_at, null);
  assert.equal((await sql`SELECT count(*)::int n FROM crm_activities WHERE activity_type='client_email'`)[0].n, 3);
});

test('two clients can never hold the same time, and a client keeps one call', async t => {
  const { sql, sent, post, lead } = await desk(t), one = bookingToken(await lead(READY)), two = bookingToken(await lead({ ...READY, name: 'Omar Test', email: '' }));
  const { times } = await post(one, 'state');
  await post(two, 'state');
  const results = await Promise.all([post(one, 'book', { time: times[1] }), post(two, 'book', { time: times[1] })]);
  assert.deepEqual(results.map(item => item.status).sort(), [200, 409]);
  const winner = results[0].status === 200 ? one : two;
  assert.equal((await post(winner, 'book', { time: times[3] })).booking.starts_at, times[3]);
  assert.ok(sent.some(item => item.subject.includes('CALL MOVED')));
  assert.equal((await sql`SELECT count(*)::int n FROM crm_bookings WHERE status='booked'`)[0].n, 1);
});

test('people who are not ready are not pushed to a call, and renters see no buying questions', async t => {
  const { post, lead } = await desk(t);
  const later = await post(bookingToken(await lead({ ...READY, purchase_timeline: '3–6 months' })), 'state');
  assert.equal(later.qualified, false);
  assert.deepEqual(later.times, []);
  const renter = await post(bookingToken(await lead({ page_type: 'rental' })), 'state');
  assert.equal(renter.buyer, false);
  assert.deepEqual(renter.missing, []);
});

test('the morning run reminds once, nudges once, and respects a stop', async t => {
  const { sql, sent, post, lead, clock, send } = await desk(t);
  await createBookingTables(sql);
  const booked = await lead({ ...READY, email: 'booked@example.com' }), quiet = await lead({ email: 'quiet@example.com' }), stopped = await lead({ email: 'stopped@example.com' }), later = await lead({ ...READY, purchase_timeline: '6–12 months', email: 'later@example.com' });
  for (const id of [quiet, stopped, later]) await sql`INSERT INTO client_messages(lead_id,kind,sent_at) VALUES(${id},'first_reply',${new Date(MONDAY.getTime() - 20 * 3_600_000).toISOString()})`;
  await post(bookingToken(stopped), 'stop');
  const { times } = await post(bookingToken(booked), 'state');
  await post(bookingToken(booked), 'book', { time: times.at(-1) });
  await sql`UPDATE crm_bookings SET created_at=${MONDAY.toISOString()}`;
  sent.length = 0;
  clock.now = new Date(new Date(times.at(-1)).getTime() - 5 * 3_600_000);
  await sql`UPDATE client_messages SET sent_at=${new Date(clock.now.getTime() - 20 * 3_600_000).toISOString()} WHERE kind='first_reply'`;
  assert.deepEqual(await sendMorningMessages({ sql, now: clock.now, send }), { reminders: 1, nudges: 1 });
  assert.deepEqual(sent.map(item => item.to).sort(), ['booked@example.com', 'quiet@example.com']);
  assert.deepEqual(await sendMorningMessages({ sql, now: clock.now, send }), { reminders: 0, nudges: 0 });
});

test('a missed call offers new times, and Farhan is told when an email cannot be sent', async t => {
  const { sent, post, lead, refuse } = await desk(t), id = await lead(READY), client = bookingToken(id), owner = bookingToken(id, 'owner');
  const { times } = await post(client, 'state');
  await post(client, 'book', { time: times[0] });
  const after = await post(owner, 'no_answer');
  assert.equal(after.booking, undefined);
  assert.match(sent.at(-1).subject, /Sorry we missed you/);
  refuse(true);
  assert.equal((await post(client, 'book', { time: times[2] })).status, 200);
  assert.ok(sent.some(item => /not delivered to Sara Test/.test(item.subject)));
});

test('calendar files keep lines short and escape client text', () => {
  const { content } = calendarInvite({ uid: 'a', sequence: 2, startsAt: '2027-01-04T14:00:00Z', endsAt: '2027-01-04T14:30:00Z', title: 'Call; with, José\nX', details: 'é'.repeat(90), organizer: 'a@example.com', attendee: 'b@example.com' });
  assert.ok(content.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
  assert.match(content, /DTSTART:20270104T140000Z/);
  assert.match(content, /SUMMARY:Call\\; with\\, José\\nX/);
});

test('the migration file and the code create the same tables', async () => {
  const shape = text => text.replace(/--.*$/gm, '').replace(/\s+/g, ' ').replace(/ ?([(),]) ?/g, '$1');
  const store = shape(await readFile('api/_lib/booking-store.js', 'utf8')), sql = shape(await readFile('database/migrations/023_bookings.sql', 'utf8'));
  for (const statement of sql.split(';').map(item => item.trim()).filter(Boolean)) assert.ok(store.includes(statement), statement.slice(0, 80));
});

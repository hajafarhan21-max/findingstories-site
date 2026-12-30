import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { neon } from '@neondatabase/serverless';
import { change, command } from '../api/_lib/crm/workflow.js';

test('workflow migration, ownership, audit, scheduling and atomic transitions', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  for (const file of [
    'schema',
    'migrations/010_crm_foundation',
    'migrations/022_sales_workflow',
    'migrations/022_sales_workflow',
  ]) {
    await db.exec((await readFile('database/' + file + '.sql', 'utf8')).split('\\ir')[0]);
  }
  const rows = async (q) => (await db.query(q)).rows;
  const [agent, other] = await rows(
    "INSERT INTO crm_users(email,display_name,role,password_hash) VALUES('a','A','PROPERTY_ADVISOR','x'),('b','B','PROPERTY_ADVISOR','x') RETURNING id",
  );
  const [{ id: lead }] = await rows(
    `INSERT INTO leads(name,phone,owner_id,temperature) VALUES('Client','123','${agent.id}','Hot') RETURNING id`,
  );
  const sql = neon('postgres://test:test@example.invalid/db');
  sql.transaction = (queries) =>
    db.transaction(async (tx) => {
      const results = [];
      for (const q of queries) {
        const { query, params } = q.queryData.toParameterizedQuery();
        results.push((await tx.query(query, params)).rows);
      }
      return results;
    });
  const run = (body, user = agent) =>
    change({ sql, identity: user, visibleIds: [user.id] }, command.parse({ lead, ...body }));
  const move = { action: 'move', from: 'new', status: 'negotiation', reason: '' };
  assert.equal((await run(move, other)).length, 0);
  assert.equal((await run(move)).length, 1);
  assert.equal((await run(move)).length, 0);
  assert.equal(
    (await rows("SELECT actor_id FROM crm_activities WHERE subject='negotiation'"))[0].actor_id,
    agent.id,
  );
  const due = '2027-01-01T00:01:00+04:00';
  await run({ action: 'schedule', type: 'follow_up', due });
  await run({ action: 'schedule', type: 'follow_up', due: '2027-01-02T00:01:00+04:00' });
  assert.deepEqual(await rows('SELECT priority FROM crm_tasks'), [{ priority: 'high' }]);
  await run({ action: 'schedule', type: 'follow_up', due: null });
  assert.equal((await rows('SELECT id FROM crm_tasks WHERE cancelled_at IS NULL')).length, 0);
  const item = {
    action: 'task',
    title: 'Tour',
    type: 'site_visit',
    priority: 'urgent',
    due,
    location: 'Dubai',
    project: 'A',
    notes: '',
    assignee: agent.id,
    state: 'open',
  };
  assert.equal((await run({ ...item, assignee: other.id })).length, 0);
  await run(item);
  const [{ id }] = await rows('SELECT id FROM crm_tasks WHERE NOT automatic');
  assert.equal((await run({ ...item, id, state: 'completed', assignee: other.id }, other)).length, 0);
  await run({ ...item, id, state: 'completed' });
  assert.equal((await rows('SELECT id FROM crm_tasks WHERE completed_at IS NOT NULL')).length, 1);
  await run({ action: 'schedule', type: 'follow_up', due });
  assert.equal((await run({ action: 'finish', due })).length, 1);
  assert.equal((await run({ action: 'finish', due })).length, 0);
  assert.equal((await rows('SELECT id FROM crm_tasks WHERE completed_at IS NOT NULL')).length, 2);
  await run({ action: 'log', type: 'call', text: 'Confirmed' });
  await run({ action: 'assign', assignee: agent.id });
  assert.equal(command.safeParse({ ...item, lead, due: '2027-01-01' }).success, false);
});

import { local, days, phone } from '../public/sales.js';
import { visibleUserIds } from '../api/_lib/rbac.js';
test('Dubai midnight, leap month, Monday week and telephone normalization', () => {
  assert.equal(local('2026-12-31T20:01Z'), '2027-01-01T00:01');
  assert.equal(days('month', '2028-02-11').length, 29);
  assert.equal(days('week', '2027-01-01')[0], '2026-12-28');
  assert.equal(phone('050 123 4567'), '971501234567');
  assert.equal(phone('0044 7700 900123'), '447700900123');
  assert.equal(phone('javascript:1'), '');
});
test('advisor visibility never expands to a reporting tree', async () => {
  assert.deepEqual(await visibleUserIds(null, { role: 'PROPERTY_ADVISOR', id: 'a' }), ['a']);
});

import { databaseUrl } from '../api/_lib/db.js';
test('Vercel previews reject production fallback and equivalent pooled endpoints', () => {
  const env = { VERCEL_ENV: 'preview', PRODUCTION_DATABASE_URL: 'postgres://user@ep-main.neon.tech/db' };
  for (const DATABASE_URL of [undefined, ' ', env.PRODUCTION_DATABASE_URL, 'postgres://qa@EP-MAIN-pooler.neon.tech/other']) {
    assert.throws(() => databaseUrl({ ...env, DATABASE_URL }), /Preview database/);
  }
  const isolated = 'postgres://qa@ep-separate.neon.tech/db';
  assert.equal(databaseUrl({ ...env, DATABASE_URL: isolated }), isolated);
  assert.equal(databaseUrl({ ...env, VERCEL_ENV: 'production' }), env.PRODUCTION_DATABASE_URL);
});

import { sendLeadNotification } from '../api/_lib/lead-notification.js';
test('acceptance requires the scoped user and database and suppresses email', async () => {
  const env = { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'feature/phase-2b-workflow',
    DATABASE_URL: 'postgres://fs_pr143_app@ep-fixture.neon.tech/fs_pr143_acceptance' };
  assert.equal(databaseUrl(env), env.DATABASE_URL);
  for (const DATABASE_URL of [env.DATABASE_URL.replace('fs_pr143_app','owner'), env.DATABASE_URL.replace('fs_pr143_acceptance','neondb'), env.DATABASE_URL+'?options=other']) {
    assert.throws(() => databaseUrl({ ...env, DATABASE_URL }));
  }
  assert.deepEqual(await sendLeadNotification({env, createTransport: () => assert.fail()}), {skipped:true});
});

import { isEligibleForRevenueAnalysis } from '../api/_lib/revenue-agent.js';
import { recommendationEscalations } from '../api/_lib/revenue-execution.js';
import { matchProperties } from '../api/_lib/property-matching.js';
test('closed won leaves follow-up, recommendation and property queues', () => {
  const won = { status:'converted', consent:true, next_follow_up_at:'2020-01-01' };
  assert.equal(isEligibleForRevenueAnalysis(won), false);
  assert.deepEqual(recommendationEscalations(won), []);
  assert.deepEqual(matchProperties(won, [{status:'active'}]).matches, []);
});

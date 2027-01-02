import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { createSession, digest, sessionIdentity } from '../api/_lib/auth.js';
import { changePassword } from '../api/_lib/password-change.js';
import { hashPassword, verifyPassword } from '../api/_lib/password.js';
import { createPasswordChange } from '../public/admin-password.js';

const OLD = 'old-password-for-tests', NEW = 'new-password-for-tests';
const ids = ['10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003'];

test('a signed-in user can change only their own password', async t => {
  const previous = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 's'.repeat(32);
  const db = new PGlite();
  t.after(async () => { await db.close(); if (previous === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = previous; });
  const migration = await readFile('database/migrations/010_crm_foundation.sql', 'utf8');
  const table = name => migration.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${name} \\([\\s\\S]*?\\n\\);`))[0];
  await db.exec(table('crm_users') + table('crm_sessions') + table('crm_audit_logs'));
  const oldHash = await hashPassword(OLD);
  for (const [i, id] of ids.entries()) await db.query(`INSERT INTO crm_users(id,email,display_name,role,password_hash,password_changed_at) VALUES($1,$2,'Test','SUPER_ADMIN',$3,'2026-01-01')`, [id, `user${i}@example.com`, oldHash]);
  const sql = async (parts, ...values) => (await db.query(parts.reduce((text, part, i) => `${text}$${i}${part}`), values)).rows;
  const hashOf = async id => (await db.query('SELECT password_hash FROM crm_users WHERE id=$1', [id])).rows[0].password_hash;
  const call = async (id, body, headers = {}) => {
    const res = { setHeader() {}, end(text) { this.body = JSON.parse(text); } };
    const cookie = id ? `fs_admin=${createSession({ id, role: 'SUPER_ADMIN', display_name: 'Test' })}` : '';
    if(id)await db.query("INSERT INTO crm_sessions(user_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '1 hour')",[id,digest(sessionIdentity({headers:{cookie}}).sid)]);
    await changePassword({ method: 'PATCH', headers: { host: 'www.finding-stories.com', origin: 'https://www.finding-stories.com', cookie, ...headers }, body }, res, () => sql);
    return res;
  };
  const body = { current_password: OLD, new_password: NEW };

  assert.equal((await call(null, body)).statusCode, 401);
  assert.equal((await call(ids[0], body, { origin: 'https://attacker.example' })).statusCode, 403);
  assert.equal((await call(ids[0], { ...body, current_password: 'wrong-password' })).statusCode, 403);
  assert.equal((await call(ids[0], { ...body, new_password: 'short' })).statusCode, 400);
  assert.equal((await call(ids[0], { ...body, new_password: OLD })).statusCode, 400);
  assert.equal(await hashOf(ids[0]), oldHash);

  // Naming another account in the request has no effect.
  const ok = await call(ids[0], { ...body, id: ids[1], email: 'user1@example.com' });
  assert.equal(ok.statusCode, 200);
  assert.equal(await verifyPassword(NEW, await hashOf(ids[0])), true);
  assert.equal(await verifyPassword(OLD, await hashOf(ids[0])), false);
  assert.equal(await hashOf(ids[1]), oldHash);
  const audit = (await db.query('SELECT * FROM crm_audit_logs')).rows;
  assert.equal(audit.length, 1);
  assert.equal(audit[0].action, 'change_password');
  assert.doesNotMatch(JSON.stringify(audit), /scrypt|password-for-tests/);

  for (let i = 0; i < 5; i++) assert.equal((await call(ids[2], { ...body, current_password: 'wrong-password' })).statusCode, 403);
  assert.equal((await call(ids[2], body)).statusCode, 429);
});

test('the form checks the repeated password and never sends it', async () => {
  const values = { current_password: OLD, new_password: NEW, confirm_password: 'different' };
  const message = {}, sent = [];
  let reset = 0;
  const submit = createPasswordChange({ form: { reset() { reset++; } }, message, readForm: () => values,
    fetchFn: async (url, init) => { sent.push([url, init]); return { ok: true, json: async () => ({ ok: true }) }; } });
  const event = { preventDefault() {} };
  assert.equal(await submit(event), false);
  assert.equal(sent.length, 0);
  values.confirm_password = NEW;
  assert.equal(await submit(event), true);
  assert.equal(sent[0][0], '/api/admin/login');
  assert.deepEqual(JSON.parse(sent[0][1].body), { current_password: OLD, new_password: NEW });
  assert.equal(reset, 1);
  assert.match(await readFile('admin.html', 'utf8'), /<form id="password-form"[^>]*method="post"/);
});

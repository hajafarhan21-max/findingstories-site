import { authenticate, isSameOrigin } from './auth.js';
import { clientIp, json, parseJson, rateLimit } from './http.js';
import { hashPassword, verifyPassword } from './password.js';

// Lets a signed-in user replace their own password. The account always comes from
// the session, never from the request, and the current password is required.
export async function changePassword(req, res, sql) {
  if (!isSameOrigin(req)) return json(res, 403, { error: 'Invalid request origin.' });
  const user = await authenticate(req, sql());
  if (!user) return json(res, 401, { error: 'Please sign in again.' });
  if (!rateLimit(`password:${user.id}`, 5, 15 * 60_000)) return json(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
  const { current_password: current, new_password: next } = parseJson(req);
  if (typeof current !== 'string' || typeof next !== 'string' || next.length < 12 || next.length > 256) {
    return json(res, 400, { error: 'The new password must have 12 to 256 characters.' });
  }
  const db = sql();
  const [record] = await db`SELECT password_hash FROM crm_users WHERE id=${user.id} AND active=TRUE`;
  if (!record || !await verifyPassword(current, record.password_hash)) return json(res, 403, { error: 'The current password is not correct.' });
  if (await verifyPassword(next, record.password_hash)) return json(res, 400, { error: 'Choose a password you have not been using here.' });
  const hash = await hashPassword(next);
  // One statement, so the change and its audit entry succeed or fail together.
  const changed = await db`WITH changed AS (
      UPDATE crm_users SET password_hash=${hash},password_changed_at=NOW(),updated_at=NOW()
      WHERE id=${user.id} AND active=TRUE AND password_hash=${record.password_hash} RETURNING id)
    INSERT INTO crm_audit_logs(actor_id,action,entity_type,entity_id,ip_address)
    SELECT id,'change_password','user',id::text,${clientIp(req)} FROM changed RETURNING id`;
  if (!changed.length) return json(res, 409, { error: 'The password was changed elsewhere. Please sign in again.' });
  return json(res, 200, { ok: true });
}

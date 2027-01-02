import { randomUUID, createHash, createHmac, timingSafeEqual } from 'node:crypto';

const encode = (value) => Buffer.from(value).toString('base64url');
function signature(payload) { return createHmac('sha256', process.env.SESSION_SECRET || '').update(payload).digest('base64url'); }

export function validPassword(input) {
  const expected = Buffer.from(process.env.ADMIN_PASSWORD || '');
  const actual = Buffer.from(String(input || ''));
  return expected.length > 15 && expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function isAcceptance(req, env = process.env) {
  const expected = Buffer.from(String(env.ACCEPTANCE_TEST_SECRET || ''));
  const authorization = String(req.headers.authorization || '');
  const actual = Buffer.from(authorization.startsWith('Bearer ') ? authorization.slice(7) : '');
  return expected.length >= 32 && expected.length === actual.length && timingSafeEqual(expected, actual);
}
export function createSession(user = { id: 'test-user', role: 'SUPER_ADMIN', display_name: 'Test administrator' }) {
  const payload = encode(JSON.stringify({ sid: randomUUID(), sub: user.id, role: user.role, name: user.display_name, exp: Date.now() + 8 * 60 * 60 * 1000 }));
  return `${payload}.${signature(payload)}`;
}
export function sessionIdentity(req) {
  if ((process.env.SESSION_SECRET || '').length < 32) return false;
  const token = String(req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith('fs_admin='))?.slice(9);
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig || token.split('.').length !== 2 || !/^[A-Za-z0-9_-]+$/.test(sig) || Buffer.byteLength(sig) !== signature(payload).length) return null;
  if (!timingSafeEqual(Buffer.from(signature(payload)), Buffer.from(sig))) return null;
  try { const value=JSON.parse(Buffer.from(payload, 'base64url').toString()); return value.exp > Date.now() && value.sub ? value : null; } catch { return null; }
}

export function isAdmin(req) {
  const identity=sessionIdentity(req);
  return identity?.role==='SUPER_ADMIN'||identity?.role==='ADMIN';
}

export const digest = token => createHash('sha256').update(token).digest('hex');

// Signed claims are only a cheap first check. Legacy cookies and disabled,
// changed, logged-out or expired identities are never authoritative.
export async function authenticate(req, sql) {
  const session = sessionIdentity(req);
  if (!session?.sid) return null;
  const [user] = await sql`SELECT u.id,u.email,u.display_name,u.role,u.reports_to,u.last_login_at
    FROM crm_users u JOIN crm_sessions s ON s.user_id=u.id
    WHERE u.id=${session.sub} AND u.active AND u.role=${session.role}
      AND s.token_hash=${digest(session.sid)} AND s.revoked_at IS NULL
      AND s.expires_at>now() AND s.created_at>=u.password_changed_at`;
  return user || null;
}

export async function issueSession(sql, user) {
  const token=createSession(user);
  const {sid}=sessionIdentity({headers:{cookie:'fs_admin='+token}}) || {};
  if (!sid) return null;
  const sessions = await sql`WITH signed AS (
    UPDATE crm_users SET last_login_at=clock_timestamp() WHERE id=${user.id}
    AND active AND role=${user.role} AND password_hash=${user.password_hash} RETURNING id
  ) INSERT INTO crm_sessions(user_id,token_hash,expires_at,created_at)
    SELECT id,${digest(sid)},clock_timestamp()+interval '8 hours',clock_timestamp() FROM signed RETURNING id`;
  return sessions.length ? token : null;
}

export async function revokeSession(req,sql) {
  const session=sessionIdentity(req);
  if(session?.sid) await sql`UPDATE crm_sessions SET revoked_at=now()
    WHERE user_id=${session.sub} AND token_hash=${digest(session.sid)} AND revoked_at IS NULL`;
}

export function isSameOrigin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  const origin = String(req.headers.origin || '');
  if (!host || !origin) return false;
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' && url.host.toLowerCase() === host &&
      (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin');
  } catch { return false; }
}

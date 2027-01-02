import { json, method } from '../_lib/http.js';
import { sessionIdentity, revokeSession } from '../_lib/auth.js';
import { database } from '../_lib/db.js';
export default async function handler(req, res) {
  if (!method(req, res, ['POST'])) return;
  res.setHeader('Set-Cookie', 'fs_admin=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0');
  if (sessionIdentity(req)?.sid) {
    try { await revokeSession(req,database()); }
    catch { return json(res,503,{error:'Local sign out only. Server revocation unavailable.'}); }
  }
  json(res, 200, { ok: true });
}

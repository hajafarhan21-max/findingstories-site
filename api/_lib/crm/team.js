import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { authorize } from '../crm-access.js';
import { digest, isSameOrigin } from '../auth.js';
import { database } from '../db.js';
import { hashPassword } from '../password.js';
import { ROLES } from '../rbac.js';
import { json, method, parseJson, rateLimit, clientIp } from '../http.js';

const uuid=z.string().uuid(), name=z.string().trim().min(1).max(100);
const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('invite'),email:z.string().trim().email().max(254),name,role:z.enum(ROLES),manager:uuid.nullable()}),
 z.object({action:z.literal('edit'),user:uuid,role:z.enum(ROLES),manager:uuid.nullable(),active:z.boolean()}),
 z.object({action:z.literal('revoke'),user:uuid}),
 z.object({action:z.literal('team'),name,manager:uuid.nullable()}),
 z.object({action:z.literal('member'),team:uuid,user:uuid,join:z.boolean()}),
]);
const secret=()=>randomBytes(32).toString('base64url');
const acceptance=z.object({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/),password:z.string().min(12).max(256)});

export async function acceptInvite(sql,v){
 const key=digest(v.token);
 const [pending]=await sql`SELECT user_id FROM crm_password_reset_tokens WHERE token_hash=${key}
  AND expires_at>now() AND used_at IS NULL`;
 if(!pending)return false;
 const hash=await hashPassword(v.password);
 const result=await sql`WITH accepted AS (
  UPDATE crm_users SET password_hash=${hash},active=true,password_changed_at=now(),updated_at=now()
  WHERE id=${pending.user_id} AND NOT active AND password_hash='pending-invite'
  AND EXISTS(SELECT 1 FROM crm_password_reset_tokens WHERE user_id=${pending.user_id} AND token_hash=${key}
  AND used_at IS NULL AND expires_at>now()) RETURNING id)
  INSERT INTO crm_audit_logs(actor_id,action,entity_type,entity_id)
  SELECT id,'accept_invite','user',id::text FROM accepted RETURNING id`;
 return result.length===1;
}

export async function manage(sql,actor,raw) {
 const v=input.parse(raw);
 if (actor.role!=='SUPER_ADMIN'||(v.action==='edit'&&v.user===actor.id))return null;
 // Serialize graph changes. Guard checks run in the next READ COMMITTED statement.
 const lock=sql`SELECT pg_advisory_xact_lock(270023)`;
 let query,token;
 const allowed=sql`EXISTS(SELECT 1 FROM crm_users WHERE id=${actor.id} AND active AND role='SUPER_ADMIN' AND EXISTS(SELECT 1 FROM crm_role_permissions WHERE role='SUPER_ADMIN' AND resource='users' AND action='edit'))`;
 const supervisor=v.manager||null;
 const valid=sql`(${supervisor}::uuid IS NULL OR EXISTS(SELECT 1 FROM crm_users WHERE id=${supervisor} AND active
  AND role=ANY(${ROLES.filter(r=>['SUPER_ADMIN','ADMIN','MANAGER'].includes(r)||/(?:HEAD|LEAD|DIRECTOR)/.test(r))}::text[])))`;
 if(v.action==='invite'){
  token=secret();
  query=sql`WITH invited AS (
    INSERT INTO crm_users(email,display_name,role,reports_to,active,password_hash)
    SELECT ${v.email.toLowerCase()},${v.name},${v.role},${supervisor}::uuid,false,'pending-invite'
    WHERE ${allowed} AND ${valid} ON CONFLICT DO NOTHING RETURNING id,role,reports_to
   ), issued AS (
    INSERT INTO crm_password_reset_tokens(user_id,token_hash,expires_at)
    SELECT id,${digest(token)},now()+interval '24 hours' FROM invited)
   INSERT INTO crm_audit_logs(actor_id,action,entity_type,entity_id,after_value)
   SELECT ${actor.id},'invite','user',id::text,to_jsonb(i) FROM invited i RETURNING entity_id`;
 }else if(v.action==='edit'){
  query=sql`WITH RECURSIVE parents AS (
    SELECT id,reports_to FROM crm_users WHERE id=${supervisor}
    UNION SELECT u.id,u.reports_to FROM crm_users u JOIN parents p ON u.id=p.reports_to
   ), old_row AS (SELECT id,active,role,reports_to FROM crm_users WHERE id=${v.user} FOR UPDATE),
   changed AS (
    UPDATE crm_users u SET role=${v.role},active=${v.active},reports_to=${supervisor},updated_at=now()
    FROM old_row b WHERE u.id=b.id AND u.id<>${actor.id} AND ${allowed} AND ${valid}
    AND u.password_hash<>'pending-invite' AND NOT EXISTS(SELECT 1 FROM parents WHERE id=u.id)
    AND (${v.active} OR NOT EXISTS(SELECT 1 FROM crm_users WHERE reports_to=u.id AND active))
    AND (${v.active && v.role==='SUPER_ADMIN'} OR EXISTS(SELECT 1 FROM crm_users WHERE active AND role='SUPER_ADMIN' AND id<>u.id))
    RETURNING u.id,u.role,u.active,u.reports_to)
   INSERT INTO crm_audit_logs(actor_id,action,entity_type,entity_id,before_value,after_value)
   SELECT ${actor.id},'edit_access','user',c.id::text,to_jsonb(b),to_jsonb(c)
   FROM changed c JOIN old_row b ON b.id=c.id RETURNING entity_id`;
 }else if(v.action==='team'){
  query=sql`WITH added AS (
   INSERT INTO crm_teams(name,manager_id) SELECT ${v.name},${supervisor}::uuid WHERE ${allowed} AND ${valid}
   ON CONFLICT DO NOTHING RETURNING id,name,manager_id)
   INSERT INTO crm_audit_logs(actor_id,action,entity_type,entity_id,after_value)
   SELECT ${actor.id},'create_team','team',id::text,to_jsonb(a) FROM added a RETURNING entity_id`;
 }else if(v.action==='member'){
  const membership=v.join?sql`INSERT INTO crm_team_members(team_id,user_id)
    SELECT t.id,u.id FROM crm_teams t,crm_users u WHERE t.id=${v.team} AND t.active AND u.id=${v.user} AND u.active AND ${allowed}
    ON CONFLICT DO NOTHING RETURNING team_id,user_id`:
   sql`DELETE FROM crm_team_members WHERE team_id=${v.team} AND user_id=${v.user} AND ${allowed} RETURNING team_id,user_id`;
  query=sql`WITH m AS (${membership})
    INSERT INTO crm_audit_logs(actor_id,action,entity_type,entity_id,after_value)
    SELECT ${actor.id},${v.join?'join_team':'leave_team'},'team',team_id::text,to_jsonb(m) FROM m RETURNING entity_id`;
 }else{
  query=sql`WITH target AS (
    SELECT id FROM crm_users WHERE id=${v.user} AND ${allowed} FOR UPDATE),
   sessions AS (UPDATE crm_sessions SET revoked_at=now() WHERE user_id IN (SELECT id FROM target) AND revoked_at IS NULL),
   invites AS (UPDATE crm_password_reset_tokens SET used_at=now() WHERE user_id IN (SELECT id FROM target) AND used_at IS NULL)
   INSERT INTO crm_audit_logs(actor_id,action,entity_type,entity_id)
   SELECT ${actor.id},'revoke_access','user',id::text FROM target RETURNING entity_id`;
 }
 const [,rows]=await sql.transaction([lock,query]);
 return rows.length?{ok:true,...(token?{token}:{})}:null;
}

export default async function team(req,res){
 if(!method(req,res,['GET','POST']))return;
 try{
  if(req.method==='POST'&&req.query?.redeem==='1'){
   if(!isSameOrigin(req)||!rateLimit('join:'+clientIp(req),8,900000))return json(res,403,{error:'Request denied.'});
   const ok=await acceptInvite(database(),acceptance.parse(parseJson(req)));
   return json(res,ok?200:409,ok?{ok}:{error:'This invitation is unavailable or has expired.'});
  }
  const post=req.method==='POST';
  const a=await authorize(req,res,'users',post?'edit':'view',{mutation:post}); if(!a)return;
  const {identity,sql,visibleIds}=a;
  if(post){
   const result=await manage(sql,identity,parseJson(req));
   return json(res,result?200:409,result||{error:'Check for duplicate email, invalid reporting line or active reports.'});
  }
  const users=await sql`SELECT id,display_name,role,reports_to,active,last_login_at,password_hash='pending-invite' pending
    FROM crm_users WHERE ${visibleIds===null} OR id=ANY(${visibleIds||[]}::uuid[]) ORDER BY display_name LIMIT 501`;
  const teams=await sql`SELECT t.id,t.name,t.manager_id,ARRAY(SELECT user_id FROM crm_team_members m
    WHERE m.team_id=t.id AND (${visibleIds===null} OR m.user_id=ANY(${visibleIds||[]}::uuid[]))) members
    FROM crm_teams t WHERE t.active AND (${visibleIds===null} OR t.manager_id=ANY(${visibleIds||[]}::uuid[])) ORDER BY name`;
  json(res,200,{users,teams,roles:ROLES,self:identity.id,canEdit:identity.role==='SUPER_ADMIN'});
 }catch(e){return json(res,e instanceof z.ZodError?400:503,{error:'Check the fields or retry after the service is available.'});}
}

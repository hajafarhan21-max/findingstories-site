import { digest } from '../auth.js';
import { z } from 'zod';
import { authorize } from '../crm-access.js';
import { hasPermission } from '../rbac.js';
import { json,method,parseJson } from '../http.js';
import { leadScope,uuid } from './desk-access.js';
import { fils } from './deals.js';

const day=z.iso.date().refine(s=>s>='2000-01-01'&&s<='2100-12-31');
export const reportInput=z.object({
 from:day,to:day,user:uuid.nullable(),team:uuid.nullable(),source:z.string().trim().max(100),campaign:z.string().trim().max(120),
 format:z.enum(['screen']).default('screen')
}).strict().refine(v=>v.from<=v.to&&Date.parse(v.to)-Date.parse(v.from)<366*86400000);
export const columns=[
 ['number','Lead no.'],['captured','Captured · Dubai'],['advisor','Current owner'],['source','Source'],['campaign','Campaign'],
 ['project','Acquisition project'],['stage','Stage now'],['contact','Contacted'],['qualified','Qualified'],['meeting','Meetings held'],
 ['visit','Visits held'],['wins','Historic conversions'],['tasks','Tasks completed'],['verified','Verified deals'],['value','Unit value AED'],
 ['deposit','Deposit AED'],['commission','Fee agreed AED'],['income','Recognized AED'],['attributed','Attribution AED']
];
export const measures=['value','deposit','commission','income','attributed'];
export const maxRows=2000;
const cash=n=>(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
export function summarize(rows){
 const totals={count:rows.length},distribution=new Map();
 for(const key of ['contact','qualified','meeting','visit','wins','tasks','verified']){
  totals[key]=rows.reduce((s,r)=>s+Number(r[key]),0);
 }
 for(const key of measures){
  totals[key]=cash(rows.reduce((s,r)=>s+fils(r[key]||0),0n));
 }
 totals.incomplete=rows.filter(r=>!r.history).length;
 totals.converted=rows.filter(r=>r.stage==='converted').length;
 totals.verifiedLeads=rows.filter(r=>r.verified>0).length;
 totals.conversion=rows.length?(100*totals.verifiedLeads/rows.length).toFixed(1):null;
 for(const r of rows)distribution.set(r.stage,(distribution.get(r.stage)||0)+1);
 return {totals,distribution:[...distribution]};
}
export const signatureOf = data => digest(JSON.stringify([data.filters,data.columns,data.rows,data.totals]));
export async function reportData(a,raw){
 const f=reportInput.parse(raw),{sql,visibleIds}=a;
 if(f.user&&visibleIds!==null&&!visibleIds.includes(f.user))return null;
 const scope=visibleIds||[],all=visibleIds===null;
 // A Dubai calendar day is [00:00, next 00:00). Restrict by current hierarchy,
 // never by an owner/team sent by the browser alone. Each lateral subquery is
 // aggregated independently, so deals cannot multiply tasks or milestones.
 const rows=await sql`WITH bounds AS (
   SELECT ${f.from}::date::timestamp AT TIME ZONE 'Asia/Dubai' AS start_at,
    (${f.to}::date+1)::timestamp AT TIME ZONE 'Asia/Dubai' AS end_at),
  cohort AS MATERIALIZED (
    SELECT l.id,l.lead_number,l.owner_id,l.status,l.captured_at,l.source,l.utm_campaign,
       to_jsonb(l)->>'acquisition_project' project,
       CASE WHEN to_jsonb(l)->>'revenue_currency'='AED' THEN to_jsonb(l)->>'attributed_revenue' END attributed
    FROM leads l CROSS JOIN bounds b WHERE ${leadScope(a)}
     AND l.captured_at>=b.start_at AND l.captured_at<b.end_at
     AND (${f.user}::uuid IS NULL OR l.owner_id=${f.user})
     AND (${f.source}='' OR l.source=${f.source})
     AND (${f.campaign}='' OR l.utm_campaign=${f.campaign})
     AND (${f.team}::uuid IS NULL OR EXISTS(SELECT 1 FROM crm_team_members m JOIN crm_teams g ON g.id=m.team_id
       WHERE g.id=${f.team} AND g.active AND m.user_id=l.owner_id AND (${all} OR g.manager_id=ANY(${scope}::uuid[]))))
     ORDER BY l.captured_at,l.id LIMIT 2001)
   SELECT c.lead_number::text AS number,to_char(c.captured_at AT TIME ZONE 'Asia/Dubai','YYYY-MM-DD HH24:MI') AS captured,
    coalesce(u.display_name,'Unassigned') advisor,coalesce(nullif(c.source,''),'Unknown') source,
    coalesce(nullif(c.utm_campaign,''),'Unknown') campaign,coalesce(nullif(c.project,''),'Unknown') project,
    coalesce(nullif(c.status,''),'Unknown') stage,c.attributed,events.*,work.*,sales.*
   FROM cohort c CROSS JOIN bounds b LEFT JOIN crm_users u ON u.id=c.owner_id
   CROSS JOIN LATERAL (
    SELECT coalesce(bool_or(activity_type='created'),false) history,
      count(DISTINCT lead_id) FILTER(WHERE activity_type='status' AND subject='contacted')::int contact,
      count(DISTINCT lead_id) FILTER(WHERE activity_type='status' AND subject='qualified')::int qualified,
      count(DISTINCT lead_id) FILTER(WHERE activity_type='status' AND subject='converted')::int wins
    FROM crm_activities h WHERE h.lead_id=c.id AND NOT h.is_test AND h.opportunity_id IS NULL
    AND h.occurred_at>=b.start_at AND h.occurred_at<b.end_at) events
   CROSS JOIN LATERAL (
    SELECT count(*)::int tasks,
      count(DISTINCT lead_id) FILTER(WHERE task_type='meeting')::int meeting,
      count(DISTINCT lead_id) FILTER(WHERE task_type='site_visit')::int visit
    FROM crm_tasks t WHERE t.lead_id=c.id AND t.cancelled_at IS NULL AND NOT t.is_test AND t.opportunity_id IS NULL
      AND (${all} OR t.assignee_id=ANY(${scope}::uuid[])) AND t.completed_at>=b.start_at AND t.completed_at<b.end_at) work
   CROSS JOIN LATERAL (
    SELECT count(*) FILTER(WHERE d.reserved BETWEEN ${f.from} AND ${f.to})::int verified,
     coalesce(sum(d.price) FILTER(WHERE d.reserved BETWEEN ${f.from} AND ${f.to}),0)::text AS value,
     coalesce(sum(d.deposit) FILTER(WHERE d.paid BETWEEN ${f.from} AND ${f.to}),0)::text AS deposit,
     coalesce(sum(d.commission) FILTER(WHERE d.reserved BETWEEN ${f.from} AND ${f.to}),0)::text AS commission,
     coalesce(sum(d.recognized) FILTER(WHERE d.recognized_on BETWEEN ${f.from} AND ${f.to}),0)::text AS income
    FROM crm_deals d JOIN crm_opportunities o ON o.id=d.opportunity_id AND d.lead_id=o.lead_id
    WHERE d.lead_id=c.id AND d.state='verified' AND NOT o.is_test AND (${all} OR o.owner_id=ANY(${scope}::uuid[]))) sales
   ORDER BY c.captured_at,c.id`;
 if(rows.length>maxRows)return {tooLarge:true};
 return {rows,columns,filters:f,...summarize(rows)};
}

export async function reportAccess(req,res){
 const a=await authorize(req,res,'reports','view',{mutation:true});if(!a)return;
 if(!await hasPermission(a.sql,a.identity,'leads','view')||!await hasPermission(a.sql,a.identity,'tasks','view')||!await hasPermission(a.sql,a.identity,'opportunities','view')){
  json(res,403,{error:'Sales reporting permissions required.'});return null;
 }
 return a;
}
export default async function reports(req,res){
 if(!method(req,res,['POST']))return;
 try{
  const a=await reportAccess(req,res);if(!a)return;
  const v=parseJson(req);
  if(v.action==='filters'){
   const {sql,visibleIds}=a;
   const owners=await sql`SELECT id,display_name FROM crm_users WHERE ${visibleIds===null} OR id=ANY(${visibleIds||[]}::uuid[]) ORDER BY display_name LIMIT 501`;
   const teams=await sql`SELECT id,name FROM crm_teams WHERE active AND (${visibleIds===null} OR manager_id=ANY(${visibleIds||[]}::uuid[])) ORDER BY name LIMIT 501`;
   return json(res,200,{owners,teams});
  }
  const result=await reportData(a,v);
  if(!result)return json(res,403,{error:'Owner outside report scope.'});
  if(result.tooLarge)return json(res,413,{error:'More than 2,000 leads. Choose a shorter date range or add a filter.'});
  return json(res,200,{...result,fingerprint:signatureOf(result),
   canExport:await hasPermission(a.sql,a.identity,'exports','export')});
 }catch(e){return json(res,e instanceof z.ZodError?400:503,{error:'Use valid Dubai dates, up to 366 days, and check reporting setup.'});}
}

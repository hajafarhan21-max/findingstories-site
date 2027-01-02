import { z } from 'zod';
import { authorize } from '../crm-access.js';
import { hasPermission } from '../rbac.js';
import { json,method,parseJson } from '../http.js';
import { leadOptions,leadScope,uuid } from './desk-access.js';

const field=z.string().trim().min(1).max(120);
const money=z.string().regex(/^(0|[1-9]\d{0,13})(\.\d{1,2})?$/);
export const fils=s=>{const [whole,fraction='']=String(s).split('.');return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));};
const date=z.iso.date().nullable();
export const deal=z.object({
 action:z.literal('save'),id:uuid.nullable(),lead:uuid,opportunity:uuid.nullable(),version:z.number().int().min(0).max(1000000),
 project:field,unit:field,developer:field,price:money,deposit:money,commission:money,recognized:money,
 eoi:date,reserved:date,kyc:date,spa:date,paid:date,recognized_on:date,state:z.enum(['pending','verified','cancelled']),
 reason:z.string().trim().min(4).max(300)
}).strict().refine(v=>{
 if(![v.price,v.deposit,v.commission,v.recognized].every(value=>money.safeParse(value).success))return false;
 const today=new Date(Date.now()+4*3600000).toISOString().slice(0,10);
 const values=[v.eoi,v.reserved,v.kyc,v.spa].filter(Boolean);
 if([v.id,v.opportunity].filter(Boolean).length===2&&v.version===0)return false;
 if(Boolean(v.id)!==(v.version>0)||(!v.id&&v.state!=='pending'))return false;
 if(!fils(v.price)||fils(v.deposit)>fils(v.price)||fils(v.commission)>fils(v.price)||fils(v.recognized)>fils(v.commission))return false;
 if((fils(v.deposit)>0n)!==Boolean(v.paid))return false;
 if([...values,v.paid,v.recognized_on].some(d=>d&&d>today))return false;
 if(v.eoi&&v.reserved&&v.eoi>v.reserved)return false;
 if(v.spa&&(!v.kyc||!v.reserved||v.spa<v.kyc||v.spa<v.reserved))return false;
 if(v.state==='verified'&&!v.spa)return false;
 return (fils(v.recognized)>0n)===Boolean(v.recognized_on)&&(!v.recognized_on||(v.state==='verified'&&v.recognized_on>=v.spa));
});

export async function dealData(a,id){
 const {sql,visibleIds}=a;
 const allowed=sql`l.id=${id} AND ${leadScope(a)} AND NOT o.is_test AND o.lead_id=l.id AND
   (${visibleIds===null} OR o.owner_id=ANY(${visibleIds||[]}::uuid[]))`;
 const found=await sql`SELECT d.*,o.stage,
   to_char(d.eoi,'YYYY-MM-DD') eoi_day,to_char(d.reserved,'YYYY-MM-DD') reservation_day,
   to_char(d.paid,'YYYY-MM-DD') paid_day,to_char(d.kyc,'YYYY-MM-DD') kyc_day,to_char(d.spa,'YYYY-MM-DD') spa_day,
   to_char(d.recognized_on,'YYYY-MM-DD') revenue_day
   FROM crm_deals d JOIN crm_opportunities o ON o.id=d.opportunity_id JOIN leads l ON l.id=d.lead_id WHERE ${allowed} ORDER BY d.updated_at DESC LIMIT 100`;
 const available=await sql`SELECT o.id,o.developer,o.stage FROM crm_opportunities o JOIN leads l ON l.id=o.lead_id
   WHERE ${allowed} AND NOT EXISTS(SELECT 1 FROM crm_deals d WHERE d.opportunity_id=o.id) ORDER BY o.updated_at DESC LIMIT 100`;
 return {found,available};
}
export async function saveDeal(a,raw){
 const v=deal.parse(raw);
 const {identity,sql,visibleIds}=a;
 const all=visibleIds===null,scope=visibleIds||[];
 const permitted=sql`SELECT l.id,l.owner_id FROM leads l WHERE l.id=${v.lead} AND ${leadScope(a)} FOR UPDATE`;
 const lock=sql`SELECT id FROM leads WHERE id=${v.lead} AND NOT is_test AND (${all} OR owner_id=ANY(${scope}::uuid[])) FOR UPDATE`;
 const allowed=sql`NOT o.is_test AND (${all} OR o.owner_id=ANY(${scope}::uuid[]))`;
 const required=v.state==='verified'||v.state==='cancelled';
 const canVerify=sql`EXISTS(SELECT 1 FROM crm_role_permissions WHERE role=${identity.role} AND resource='reports' AND action='view')`;
 const snapshot=sql`SELECT d.* FROM crm_deals d JOIN crm_opportunities o ON o.id=d.opportunity_id AND d.lead_id=o.lead_id JOIN target l ON l.id=d.lead_id
  WHERE d.id=${v.id} AND d.version=${v.version} AND d.state<>'cancelled' AND ${allowed}
  AND (NOT ${required} AND d.state<>'verified' OR ${canVerify}) FOR UPDATE OF d,o`;
 const write=v.id?sql`UPDATE crm_deals d SET project=${v.project},unit=${v.unit},developer=${v.developer},price=${v.price},deposit=${v.deposit},
   commission=${v.commission},recognized=${v.recognized},eoi=${v.eoi},reserved=${v.reserved},paid=${v.paid},kyc=${v.kyc},spa=${v.spa},
   recognized_on=${v.recognized_on},state=${v.state},version=d.version+1,updated_at=now(),updated_by=${identity.id},
   verified_at=CASE WHEN ${v.state==='verified'} THEN now() END,verified_by=${v.state==='verified'?identity.id:null}
   FROM previous b WHERE b.id=d.id AND d.version=${v.version} AND (${v.opportunity}::uuid IS NULL OR d.opportunity_id=${v.opportunity}) RETURNING d.*`:
   sql`INSERT INTO crm_deals(lead_id,opportunity_id,project,unit,developer,price,deposit,commission,recognized,eoi,reserved,paid,kyc,spa,state,updated_by)
   SELECT lead_id,id,${v.project},${v.unit},${v.developer},${v.price},${v.deposit},${v.commission},0,${v.eoi},${v.reserved},${v.paid},${v.kyc},${v.spa},'pending',${identity.id}
   FROM selected RETURNING *`;
 // Unique live unit and opportunity constraints are intentionally not ignored:
 // any conflict must roll back an opportunity created in the same operation.
 const query=sql`WITH target AS (${permitted}), previous AS (${snapshot}),
  new_opportunity AS (
   INSERT INTO crm_opportunities(lead_id,developer,owner_id,expected_value)
    SELECT id,${v.developer},coalesce(owner_id,${identity.id}),${v.price} FROM target
    WHERE ${v.id}::uuid IS NULL AND ${v.opportunity}::uuid IS NULL RETURNING id,lead_id),
  selected AS (
   SELECT id,lead_id FROM new_opportunity UNION ALL
   SELECT o.id,o.lead_id FROM crm_opportunities o JOIN target l ON o.lead_id=l.id WHERE o.id=${v.opportunity} AND ${allowed}),
  changed AS (${write}),
  journal AS (
   INSERT INTO crm_audit_logs(actor_id,action,entity_type,entity_id,before_value,after_value)
   SELECT ${identity.id},'deal_'||c.state,'deal',c.id::text,to_jsonb(b),to_jsonb(c)||jsonb_build_object('reason',${v.reason}::text)
   FROM changed c LEFT JOIN previous b USING(id) RETURNING id),
  history AS (
   INSERT INTO crm_activities(lead_id,opportunity_id,actor_id,activity_type,subject,metadata)
   SELECT lead_id,opportunity_id,${identity.id},'deal',state,jsonb_build_object('version',version,'deal',id)
    FROM changed RETURNING id)
  SELECT id,version,state,opportunity_id FROM changed`;
 const [,rows]=await sql.transaction([lock,query]);return rows[0]||null;
}
export default async function deals(req,res){
 if(!method(req,res,['GET','POST']))return;
 try{
  const post=req.method==='POST',a=await authorize(req,res,'opportunities','view',{mutation:post});if(!a)return;
  const can=(resource,action)=>hasPermission(a.sql,a.identity,resource,action);
  if(!await can('leads','view'))return json(res,403,{error:'Lead access required.'});
  if(!post)return json(res,200,await leadOptions(a,req.query));
  const v=parseJson(req);
  if(v.action==='list'){
   const data=await dealData(a,uuid.parse(v.lead));
   return json(res,200,{...data,create:await can('opportunities','create'),edit:await can('opportunities','edit'),verify:await can('reports','view')});
  }
  if(!await can('opportunities',v.id?'edit':'create'))return json(res,403,{error:'Permission denied.'});
  const saved=await saveDeal(a,v);
  json(res,saved?200:409,saved||{error:'No change. Check ownership, verification rights or version.'});
 }catch(e){json(res,e instanceof z.ZodError?400:409,{error:'Check AED amounts, milestone order, duplicate unit and refresh the record.'});}
}

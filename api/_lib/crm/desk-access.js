import { z } from 'zod';
import { authorize } from '../crm-access.js';
import { hasPermission } from '../rbac.js';
import { json, method, parseJson } from '../http.js';

export const uuid=z.string().uuid();
export function leadScope({sql,visibleIds}){
 return sql`NOT l.is_test AND (${visibleIds===null} OR l.owner_id=ANY(${visibleIds||[]}::uuid[]))`;
}
export async function leadOptions(a,query){
 const {sql}=a;
 const q=z.string().trim().max(80).parse(query?.q||'');
 const leads=await sql`SELECT l.id,l.name,l.lead_number FROM leads l WHERE ${leadScope(a)}
  AND (${q}='' OR position(lower(${q}) in lower(l.name))>0 OR l.lead_number::text=${q})
  ORDER BY l.captured_at DESC,l.id LIMIT 101`;
 return {items:leads.slice(0,100),limited:leads.length>100};
}
export function leadTool(schema,handle){
 return async(req,res)=>{
  if(!method(req,res,['GET','POST']))return;
  try{
   const post=req.method==='POST';
   const a=await authorize(req,res,'leads','view',{mutation:post});if(!a)return;
   if(!post)return json(res,200,await leadOptions(a,req.query));
   if(!await hasPermission(a.sql,a.identity,'leads','edit'))return json(res,403,{error:'Edit permission required.'});
   const v=schema.parse(parseJson(req));
   const result=await handle(a,v);
   if(!result)return json(res,409,{error:'Record unavailable, already processed or outside your access.'});
   json(res,200,result);
  }catch(e){json(res,e instanceof z.ZodError?400:503,{error:'Check the fields, access and CRM configuration.'});}
 };
}

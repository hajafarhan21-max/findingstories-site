import { z } from 'zod';
import { matchProperties,inventoryIsStale } from '../property-matching.js';
import { leadScope,leadTool,uuid } from './desk-access.js';

export const modes=['summary','next_action','whatsapp','email','objection','call','meeting','matching'];
const request=z.discriminatedUnion('action',[
 z.object({action:z.literal('draft'),lead:uuid,mode:z.enum(modes),concern:z.enum(['budget','timing','confidence','location']).optional()}),
 z.object({action:z.literal('review'),lead:uuid,id:uuid,text:z.string().trim().min(1).max(3000)})
]);
const questions={
 budget:'What total budget in AED feels comfortable, including the initial payment?',
 area:'Which two areas would suit your daily travel best?',
 timeline:'When would you like to move in or complete the purchase?',
 purpose:'Are you looking for your own home or an investment?',
 viewing:'Would you prefer a short call or a visit to compare the options?'
};
const fields=['budget','preferred_areas','purchase_timeline','purpose'];
const concerns={budget:'I understand the concern about the upfront cost. Let’s compare the full payment schedule before deciding.',
 timing:'There’s no need to decide today. We can work backwards from a date that suits you.',
 confidence:'Let’s check the developer documents and the terms together before you commit.',
 location:'Let’s compare the actual travel times that matter to you before shortlisting.'};
const selection=z.object({question:z.enum(Object.keys(questions)),tone:z.enum(['brief','warm'])}).strict();

// Only categorical flags reach the model. No raw notes, names, contact details,
// CRM IDs, budget amounts or instructions from public submissions are forwarded.
export async function suggest(context,provider=fetch){
 const fallback={question:context.gaps[0]||'viewing',tone:'brief',source:'local'};
 if(!process.env.OPENAI_API_KEY||!context.ask)return fallback;
 try{
  const response=await provider('https://api.openai.com/v1/responses',{
   method:'POST',headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY,'Content-Type':'application/json'},
   signal:globalThis.AbortSignal.timeout(4500),
   body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-4.1-mini',store:false,max_output_tokens:120,
    instructions:'Choose one useful clarification from gaps, or viewing if none. Choose a natural tone. Never advise sending.',
    input:JSON.stringify(context),text:{format:{type:'json_schema',name:'advisor_question',strict:true,
     schema:{type:'object',additionalProperties:false,properties:{question:{type:'string',enum:Object.keys(questions)},tone:{type:'string',enum:['brief','warm']}},required:['question','tone']}}}})
  });
  if(!response.ok)return fallback;
  const data=await response.json();
  const raw=data.output_text||data.output?.flatMap(x=>x.content||[]).find(x=>x.type==='output_text')?.text;
  const v=selection.parse(JSON.parse(raw));
  return (context.gaps.length?context.gaps:['viewing']).includes(v.question)?{...v,source:'model-assisted'}:fallback;
 }catch{return fallback;}
}

export function renderDraft(lead,mode,guide,concern='budget',evidence=[]){
 const context={stage:lead.status,temperature:lead.temperature,needs:[lead.property_type,lead.bedrooms,lead.preferred_areas,lead.budget,lead.purchase_timeline].filter(Boolean).map(s=>String(s).slice(0,75))};
 const brief=`Stage: ${context.stage}. Buyer preferences: ${context.needs.join(' · ')||'Not confirmed'}.`;
 const question=questions[guide.question],opening=guide.tone==='warm'?'Thank you for sharing your property plans.':'Thank you for your enquiry.';
 const modesText={
  summary:`${brief}\nNext question: ${question}`,
  next_action:`${lead.next_follow_up_at?'Check the existing follow-up before creating another.':'Plan a follow-up in the pipeline.'} Ask: ${question}`,
  whatsapp:`Hi, ${opening} ${question}`,
  email:`Subject: Your UAE property search\n\nHello,\n\n${opening} I can compare relevant options and explain how the payments are spread out. ${question}\n\nKind regards,\nFinding Stories`,
  objection:`${concerns[concern]} ${question}`,
  call:`Hello, I’m following up on your enquiry with Finding Stories. Is this a good time for a quick conversation?\n\nIf yes: ${question}\nIf no: Ask whether they would like a different time, or no further contact.`,
  meeting:`${brief}\n1. Confirm: ${question}\n2. Review total cost, instalments and handover evidence.\n3. Agree on the next step and record the buyer’s preference.`,
  matching:evidence.length?evidence.map(m=>`${m.project} · ${m.area} · verified record dated ${new Date(m.last_updated).toISOString().slice(0,10)}. Confirm current availability directly.`).join('\n'):'No current, verified and reviewed unit match. Confirm requirements and recheck inventory.'
 };
 return modesText[mode];
}

export async function draft(a,v,provider){
 const {identity,sql}=a;
 const scope=leadScope(a);
 if(v.action==='review'){
  const saved=await sql`WITH approved AS (
   UPDATE crm_draft_reviews d SET reviewed_text=${v.text},reviewed_at=now() FROM leads l
   WHERE l.id=d.lead_id AND l.id=${v.lead} AND ${scope} AND d.id=${v.id} AND d.author_id=${identity.id}
   AND d.reviewed_at IS NULL RETURNING d.id)
   INSERT INTO crm_audit_logs(actor_id,action,entity_type,entity_id)
   SELECT ${identity.id},'review_only','draft',id::text FROM approved RETURNING entity_id`;
  return saved.length?{reviewed:true}:null;
 }
 const [lead]=await sql`SELECT l.id,l.consent,l.status,l.temperature,l.budget,l.property_type,l.bedrooms,l.preferred_areas,l.purchase_timeline,l.purpose,l.next_follow_up_at
  FROM leads l WHERE l.id=${v.lead} AND ${scope}`;
 if(!lead)return null;
 const missing=fields.flatMap((field,i)=>lead[field]?[]:[Object.keys(questions)[i]]);
 const matching=v.mode==='matching';
 const context={mode:v.mode,stage:['new','contacted','qualified','negotiation'].includes(lead.status)?lead.status:'other',gaps:missing,concern:v.concern||'budget',ask:Boolean(lead.consent&&!matching)};
 let evidence=[];
 if(matching){
  const inventory=await sql`SELECT p.* FROM property_inventory p WHERE p.status='active' AND p.data_quality='verified'
    AND NOT p.is_test AND p.last_updated BETWEEN now()-interval '14 days' AND now() AND trim(p.source)<>'' AND NOT (p.project ~ '[[:cntrl:]]' OR p.area ~ '[[:cntrl:]]')
    AND EXISTS(SELECT 1 FROM property_recommendations r WHERE r.lead_id=${lead.id} AND NOT r.is_test AND r.advisor_status IN ('reviewed','interested')
      AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.ranked_matches) m WHERE m->>'inventory_id'=p.id::text))
    ORDER BY p.last_updated DESC LIMIT 50`;
  const ids=new Set(matchProperties({...lead,is_test:false},inventory).matches.map(x=>x.inventory_id));
  evidence=inventory.filter(p=>ids.has(p.id)&&!inventoryIsStale(p)).slice(0,3);
 }
 const usage=await sql`INSERT INTO crm_draft_usage(advisor,dubai_day,requests)
  VALUES(${identity.id},(now() AT TIME ZONE 'Asia/Dubai')::date,1)
  ON CONFLICT(advisor,dubai_day) DO UPDATE SET requests=crm_draft_usage.requests+1 WHERE crm_draft_usage.requests<30 RETURNING requests`;
 if(!usage.length)return {limit:true};
 const result=await suggest(context,provider);
 const text=renderDraft(lead,v.mode,result,v.concern,evidence);
 const [saved]=await sql`INSERT INTO crm_draft_reviews(lead_id,author_id,mode,origin,original_text)
  SELECT l.id,${identity.id},${v.mode},${result.source},${text} FROM leads l WHERE l.id=${v.lead} AND ${scope} RETURNING id`;
 return saved?{id:saved.id,source:result.source,text,consent:lead.consent}:null;
}
export default leadTool(request,draft);

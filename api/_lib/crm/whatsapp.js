import { z } from 'zod';
import { normalizeUaePhone } from '../event.js';
import { digest } from '../auth.js';
import { leadScope,leadTool,uuid } from './desk-access.js';

export const versions=Object.freeze({
 introduction:['Hello, this is Finding Stories. Thank you for your UAE property enquiry. Are you buying a home for yourself or exploring an investment?'],
 call_follow_up:['Thank you for your time on the phone. What would you like us to prioritise when comparing options?'],
 meeting:['Would you like to arrange a short property consultation? Please suggest a day and time in Dubai time.'],
 site_visit:['Would you like to see the shortlisted property in person? Share a suitable time and I’ll check availability before confirming.'],
 recommendations:['I can prepare a shortlist based on your requirements. Which area and budget should I prioritise?'],
 payment_plan:['Would you like a breakdown of the payments before and at handover? I’ll check the current developer terms first.'],
 booking:['Would a call to go through the reservation documents and next steps help? Please don’t share payment or identity details here.'],
 reactivation:['Are you still exploring property in the UAE, or would you prefer to pause updates?']
});
const command=z.discriminatedUnion('action',[
 z.object({action:z.literal('status'),lead:uuid}),
 z.object({action:z.literal('preference'),lead:uuid,allow:z.boolean(),reference:z.string().trim().min(5).max(150)}),
 z.object({action:z.literal('draft'),lead:uuid,key:z.enum(Object.keys(versions)),version:z.number().int().min(1).max(1000)}),
 z.object({action:z.literal('review'),lead:uuid,id:uuid,text:z.string().trim().min(5).max(1200),confirmed:z.literal(true)}),
 z.object({action:z.literal('link'),lead:uuid,id:uuid})
]);
export function destination(raw){
 const s=String(raw||'').trim();
 if(!/^[+0-9(). -]+$/.test(s))return null;
 if(/^\+(?!971)/.test(s)||/^00(?!971)/.test(s)){
  const n=s.replace(/\D/g,'').replace(/^00/,'');return /^[1-9][0-9]{7,14}$/.test(n)?n:null;
 }
 try{const n=normalizeUaePhone(s);return /^9715[0-9]{8}$/.test(n)?n:null;}catch{return null;}
}

export async function whatsappAction(a,v){
 const {sql,identity}=a;
 const allowed=leadScope(a);
 const [l]=await sql`SELECT l.id,l.phone,l.consent,l.status FROM leads l WHERE l.id=${v.lead} AND ${allowed}`;
 if(!l)return null;
 const number=destination(l.phone);
 if(!number)return {blocked:'A valid UAE mobile or an international phone with country code is required.'};
 const key=digest(number);
 const target=sql`l.id=${v.lead} AND l.phone=${l.phone} AND ${allowed}`;
 const eligible=sql`${target} AND l.consent AND l.status NOT IN ('lost','converted','booked')`;
 if(v.action==='status'){
  const [choice]=await sql`SELECT opted_in AND lead_id=${l.id} AS permitted FROM crm_whatsapp_choices WHERE number_key=${key}`;
  return {last:number.slice(-4),consent:l.consent,permitted:!!(l.consent&&choice?.permitted&&!['lost','converted','booked'].includes(l.status)),
   templates:Object.entries(versions).map(([id,list])=>({id,version:list.length}))};
 }
 if(v.action==='preference'){
  const saved=await sql`WITH changed AS (
    INSERT INTO crm_whatsapp_choices(number_key,lead_id,opted_in,evidence,actor_id,changed_at)
    SELECT ${key},l.id,${v.allow},${v.reference},${identity.id},clock_timestamp() FROM leads l
    WHERE ${target} AND (NOT ${v.allow} OR l.consent)
    ON CONFLICT(number_key) DO UPDATE SET opted_in=excluded.opted_in,evidence=excluded.evidence,
      actor_id=excluded.actor_id,lead_id=excluded.lead_id,changed_at=excluded.changed_at
    WHERE NOT excluded.opted_in OR crm_whatsapp_choices.lead_id=excluded.lead_id
    RETURNING lead_id,opted_in,evidence)
    INSERT INTO crm_audit_logs(actor_id,action,entity_type,entity_id,after_value)
    SELECT ${identity.id},'record_preference','whatsapp',lead_id::text,to_jsonb(c) FROM changed c RETURNING id`;
  return saved.length?{ok:true}:null;
 }
 const permit=sql`SELECT l.id,p.changed_at FROM leads l JOIN crm_whatsapp_choices p ON p.lead_id=l.id AND p.number_key=${key}
    WHERE ${eligible} AND p.opted_in FOR UPDATE OF p,l`;
 if(v.action==='draft'){
  const text=versions[v.key]?.[v.version-1];if(!text||v.version!==versions[v.key].length)return null;
  const [row]=await sql`WITH permitted AS (${permit})
    INSERT INTO crm_whatsapp_reviews(lead_id,advisor,number_key,consent_at,template,version,original_text)
    SELECT id,${identity.id},${key},changed_at,${v.key},${v.version},${text} FROM permitted RETURNING id,original_text`;
  return row;
 }
 const link=v.action==='link';
 const [row]=await sql`WITH permitted AS (${permit}), changed AS (
    UPDATE crm_whatsapp_reviews d SET state=${link?'link_requested':'reviewed'},
    edited_text=CASE WHEN ${link} THEN d.edited_text ELSE ${v.text||null} END,
    reviewed_at=CASE WHEN ${link} THEN d.reviewed_at ELSE now() END,
    link_requested_at=CASE WHEN ${link} THEN now() END
    FROM permitted p WHERE d.lead_id=p.id AND d.consent_at=p.changed_at AND d.advisor=${identity.id} AND d.id=${v.id}
    AND d.number_key=${key} AND d.state=${link?'reviewed':'draft'}
    RETURNING d.id,d.edited_text,d.template,d.version,d.state)
    INSERT INTO crm_audit_logs(actor_id,action,entity_type,entity_id,after_value)
    SELECT ${identity.id},state,'whatsapp',id::text,jsonb_build_object('template',template,'version',version) FROM changed
    RETURNING (SELECT edited_text FROM changed) AS text`;
 if(!row)return null;
 return link?{url:'https://wa.me/'+number+'?text='+encodeURIComponent(row.text)}:{reviewed:true};
}
export default leadTool(command,whatsappAction);

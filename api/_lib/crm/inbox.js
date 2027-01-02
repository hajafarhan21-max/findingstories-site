import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authorize } from '../crm-access.js';
import { json,method,parseJson } from '../http.js';

// All timestamps are instants. Only the daily digest uses a Dubai calendar day.
// A reminder creates an in-app item, not a message, read receipt or delivery.
export async function fillInbox(sql,recipient=null,now=new Date()){
 const at=now.toISOString(),claim=randomUUID();
 const eligible=sql`t.due_at IS NOT NULL AND least(t.reminder_at,t.due_at)<=${at}::timestamptz
   AND NOT t.is_test AND NOT l.is_test AND t.completed_at IS NULL AND t.cancelled_at IS NULL
   AND t.opportunity_id IS NULL AND u.active AND NOT (t.automatic AND l.status IN ('booked','converted','lost'))`;
 // Re-evaluate the task identity and original CRM scope on every read below.
 const rows=await sql`WITH targets AS (
   SELECT t.id task_id,t.due_at,p.id recipient,CASE WHEN p.id=u.id THEN 'due' ELSE 'escalation' END kind
   FROM crm_tasks t JOIN leads l ON l.id=t.lead_id JOIN crm_users u ON u.id=t.assignee_id
   JOIN crm_users p ON p.active AND (p.id=u.id OR (p.id=u.reports_to AND p.role NOT LIKE 'PROPERTY_%' AND t.due_at<=${at}::timestamptz-interval '24 hours'))
   WHERE ${eligible} AND (${recipient}::uuid IS NULL OR p.id=${recipient})
   AND EXISTS(SELECT 1 FROM crm_role_permissions r WHERE r.role=p.role AND resource='tasks' AND action='view')
   AND NOT EXISTS(SELECT 1 FROM crm_inbox n WHERE n.task_id=t.id AND n.due_at=t.due_at AND n.recipient=p.id
     AND (n.available_at IS NOT NULL OR n.lease_until>${at} OR n.attempts>=6))
   ORDER BY t.due_at,t.id,p.id LIMIT 250
  ) INSERT INTO crm_inbox(task_id,due_at,recipient,kind,claim,lease_until,attempts)
    SELECT task_id,due_at,recipient,kind,${claim}::uuid,${at}::timestamptz+interval '3 minutes',1 FROM targets
    ON CONFLICT(task_id,due_at,recipient,channel) DO UPDATE SET claim=excluded.claim,lease_until=excluded.lease_until,attempts=crm_inbox.attempts+1
    WHERE crm_inbox.available_at IS NULL AND crm_inbox.attempts<6 AND crm_inbox.lease_until<=${at} RETURNING id`;
 if(!rows.length)return 0;
 const saved=await sql`UPDATE crm_inbox n SET available_at=${at},lease_until=NULL,claim=NULL
    FROM crm_tasks t JOIN crm_users u ON u.id=t.assignee_id JOIN leads l ON l.id=t.lead_id
    WHERE n.claim=${claim} AND n.lease_until>${at} AND n.task_id=t.id AND n.due_at=t.due_at AND ${eligible}
    AND ((n.kind='due' AND n.recipient=u.id) OR (n.kind='escalation' AND n.recipient=u.reports_to))
    RETURNING n.id`;
 return saved.length;
}

export async function receipts({sql,identity,visibleIds},id=null){
 const scope=visibleIds||[];
 const eligible=sql`SELECT n.id,t.title,l.name,n.due_at,n.kind,n.read_at,l.id lead,
  CASE WHEN n.due_at<now() THEN 'Overdue'
   WHEN (n.due_at AT TIME ZONE 'Asia/Dubai')::date=(now() AT TIME ZONE 'Asia/Dubai')::date THEN 'Today' ELSE 'Upcoming' END timing
  FROM crm_inbox n JOIN crm_tasks t ON t.id=n.task_id AND t.due_at=n.due_at
  JOIN leads l ON l.id=t.lead_id JOIN crm_users u ON u.id=t.assignee_id
  WHERE n.recipient=${identity.id} AND n.available_at IS NOT NULL AND u.active AND NOT t.is_test AND NOT l.is_test
  AND t.completed_at IS NULL AND t.cancelled_at IS NULL AND t.opportunity_id IS NULL
  AND NOT(t.automatic AND l.status IN ('booked','converted','lost'))
  AND ((n.kind='due' AND n.recipient=u.id) OR (n.kind='escalation' AND n.recipient=u.reports_to))
  AND (${visibleIds===null} OR (l.owner_id=ANY(${scope}::uuid[]) AND t.assignee_id=ANY(${scope}::uuid[])))`;
 if(id)return await sql`WITH current_items AS (${eligible}) UPDATE crm_inbox SET read_at=coalesce(read_at,now())
   WHERE id=${id} AND id IN(SELECT id FROM current_items) RETURNING id`;
 return await sql`${eligible} ORDER BY read_at NULLS FIRST,due_at,id LIMIT 100`;
}
export default async function inbox(req,res){
 if(!method(req,res,['GET','POST']))return;
 const post=req.method==='POST';
 const a=await authorize(req,res,'tasks','view',{mutation:post});if(!a)return;
 try{
  if(post){
   const v=z.discriminatedUnion('action',[z.object({action:z.literal('read'),id:z.string().uuid()}),z.object({action:z.literal('sync')})]).parse(parseJson(req));
   if(v.action==='read'){
    const rows=await receipts(a,v.id);
    return json(res,rows.length?200:404,{ok:Boolean(rows.length)});
   }
   await fillInbox(a.sql,a.identity.id);
  }
  json(res,200,{items:await receipts(a)});
 }catch(e){json(res,e instanceof z.ZodError?400:503,{error:'Inbox unavailable.'});}
}

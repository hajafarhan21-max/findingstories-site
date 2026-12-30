import { z } from 'zod';
import { authorize, ownerVisible } from '../crm-access.js';
import { hasPermission } from '../rbac.js';
import { json, method, parseJson } from '../http.js';

const id = z.string().uuid(),
  date = z.string().datetime({ offset: true });
const task = z
  .object({
    action: z.literal('task'),
    lead: id,
    id: id.optional(),
    assignee: id,
    title: z.string().trim().min(1).max(200),
    type: z.enum(['meeting', 'site_visit', 'follow_up', 'reminder']),
    priority: z.enum(['low', 'normal', 'high', 'urgent']),
    due: date,
    location: z.string().max(200),
    project: z.string().max(200),
    notes: z.string().max(2000),
    state: z.enum(['open', 'completed', 'cancelled']),
  })
  .strict();
export const command = z.discriminatedUnion('action', [
  task,
  z.object({ action: z.literal('finish'), lead: id, due: date }).strict(),
  z
    .object({
      action: z.literal('move'),
      lead: id,
      from: z.string().max(80),
      status: z.enum([
        'new',
        'contacted',
        'qualified',
        'meeting_scheduled',
        'site_visit_scheduled',
        'negotiation',
        'booked',
        'converted',
        'lost',
      ]),
      reason: z.string().trim().max(500),
    })
    .strict(),
  z
    .object({
      action: z.literal('log'),
      lead: id,
      type: z.enum(['call', 'note', 'whatsapp_link_opened']),
      text: z.string().trim().min(1).max(2000),
    })
    .strict(),
  z.object({ action: z.literal('assign'), lead: id, assignee: id }).strict(),
  z
    .object({
      action: z.literal('schedule'),
      lead: id,
      type: z.enum(['meeting', 'site_visit', 'follow_up']),
      due: date.nullable(),
    })
    .strict(),
]);

export async function change(a, v) {
  const { sql, identity, visibleIds } = a,
    all = visibleIds === null,
    scope = visibleIds || [];
  if (v.assignee && !ownerVisible(a, v.assignee)) return [];
  const queries = [
    sql`SELECT set_config('crm.actor',${identity.id},true)`,
    sql`SELECT id FROM leads WHERE id=${v.lead} FOR UPDATE`,
  ];
  const allowed = sql`id=${v.lead} AND is_test=false AND (${all} OR owner_id=ANY(${scope}::uuid[]))`;
  if (v.action === 'move') {
    if (v.status === 'lost' && !v.reason) return [];
    queries.push(sql`UPDATE leads SET status=${v.status},lost_reason=${v.status === 'lost' ? v.reason : ''},updated_at=now()
   WHERE ${allowed} AND status=${v.from} RETURNING id`);
  } else if (v.action === 'assign') {
    queries.push(sql`UPDATE leads SET owner_id=u.uid,assigned_to=u.display_name,updated_at=now()
   FROM (SELECT id AS uid,display_name FROM crm_users WHERE active AND id=${v.assignee}) u
   WHERE ${allowed} RETURNING leads.id`);
  } else if (v.action === 'finish') {
    queries.push(sql`WITH finished AS (
    UPDATE leads SET next_follow_up_at=NULL,updated_at=now()
    WHERE ${allowed} AND next_follow_up_at=${v.due} RETURNING id,owner_id,temperature
   ), receipt AS (
    INSERT INTO crm_tasks(lead_id,assignee_id,title,due_at,completed_at,created_by,priority)
    SELECT id,coalesce(owner_id,${identity.id}::uuid),'Follow up',${v.due},now(),${identity.id},
     coalesce((SELECT priority FROM crm_follow_priorities p WHERE p.temperature=f.temperature),'normal') FROM finished f RETURNING *
   ) INSERT INTO crm_activities(lead_id,actor_id,activity_type,subject,metadata)
   SELECT lead_id,${identity.id},'follow_up','Completed follow-up',jsonb_build_object('task',id,'due',due_at,'state','completed')
   FROM receipt RETURNING id`);
  } else if (v.action === 'schedule') {
    const column = {
      meeting: sql`meeting_at`,
      site_visit: sql`site_visit_at`,
      follow_up: sql`next_follow_up_at`,
    }[v.type];
    queries.push(sql`UPDATE leads SET ${column}=${v.due},updated_at=now() WHERE ${allowed} RETURNING id`);
  } else if (v.action === 'log') {
    queries.push(sql`INSERT INTO crm_activities(lead_id,actor_id,activity_type,subject)
   SELECT id,${identity.id},${v.type},${v.text} FROM leads WHERE ${allowed} RETURNING id`);
  } else {
    const write = v.id
      ? sql`UPDATE crm_tasks SET title=${v.title},task_type=${v.type},priority=${v.priority},
   due_at=${v.due},location=${v.location},project=${v.project},notes=${v.notes},assignee_id=${v.assignee},
   completed_at=CASE WHEN ${v.state}='completed' THEN coalesce(completed_at,now()) END,
   cancelled_at=CASE WHEN ${v.state}='cancelled' THEN now() END,updated_at=now()
   WHERE id=${v.id} AND lead_id IN (SELECT id FROM target) AND NOT is_test AND NOT automatic
   AND opportunity_id IS NULL AND (${all} OR assignee_id=ANY(${scope}::uuid[]))`
      : sql`INSERT INTO crm_tasks(lead_id,title,task_type,priority,due_at,location,project,notes,assignee_id,created_by)
    SELECT id,${v.title},${v.type},${v.priority},${v.due},${v.location},${v.project},${v.notes},${v.assignee},${identity.id} FROM target`;
    if (!v.id && v.state !== 'open') return [];
    queries.push(sql`WITH target AS (SELECT id FROM leads WHERE ${allowed}
    AND EXISTS(SELECT 1 FROM crm_users WHERE id=${v.assignee} AND active)),
   changed AS (${write} RETURNING *)
   INSERT INTO crm_activities(lead_id,actor_id,activity_type,subject,metadata)
   SELECT lead_id,${identity.id},task_type,title,jsonb_build_object('task',id,'state',${v.state}::text,'due',due_at,'agent',assignee_id)
   FROM changed RETURNING id`);
  }
  return (await sql.transaction(queries)).at(-1);
}

export default async function workflow(req, res) {
  if (!method(req, res, ['GET', 'POST'])) return;
  try {
    const a = await authorize(req, res, 'leads', 'view', { mutation: req.method === 'POST' });
    if (!a) return;
    const { sql, identity, visibleIds } = a,
      all = visibleIds === null,
      scope = visibleIds || [];
    const can = (resource, action) => hasPermission(sql, identity, resource, action);
    if (req.method === 'POST') {
      let parsed;
      try {
        parsed = command.safeParse(parseJson(req));
      } catch {
        parsed = { success: false };
      }
      if (!parsed.success) return json(res, 400, { error: 'Check the activity fields.' });
      const v = parsed.data;
      const permitted =
        v.action === 'task'
          ? await can('tasks', v.id ? 'edit' : 'create')
          : await can('leads', v.action === 'assign' ? 'assign' : 'edit');
      if (!permitted || (v.action === 'finish' && !(await can('tasks', 'edit'))))
        return json(res, 403, { error: 'Permission denied.' });
      const rows = await change(a, v);
      return rows.length
        ? json(res, 200, { saved: true })
        : json(res, 409, { error: 'Record unavailable or changed. Refresh and check assignment.' });
    }
    if (req.query.lead) {
      if (!id.safeParse(req.query.lead).success) return json(res, 400, { error: 'Invalid lead.' });
      const history =
        await sql`SELECT h.activity_type,h.subject,h.occurred_at,u.display_name,h.metadata->>'state' AS state,h.metadata->>'due' AS due
    FROM crm_activities h JOIN leads l ON l.id=h.lead_id LEFT JOIN crm_users u ON u.id=h.actor_id
    WHERE NOT h.is_test AND NOT l.is_test AND l.id=${req.query.lead} AND (${all} OR l.owner_id=ANY(${scope}::uuid[]))
    ORDER BY occurred_at DESC LIMIT 200`;
      return json(res, 200, { history });
    }
    const permissions = await sql`SELECT resource,action FROM crm_role_permissions
      WHERE role=${identity.role} AND resource IN ('tasks','leads')`;
    const granted = (resource,action) => permissions.some(p => p.resource === resource && p.action === action);
    const [leads,users,tasks] = await Promise.all([
      sql`SELECT id,name,phone,budget,temperature,lead_score,property_type,preferred_areas,owner_id,assigned_to,status,
   next_follow_up_at,meeting_at,site_visit_at,created_at,
   (SELECT priority FROM crm_follow_priorities p WHERE p.temperature=leads.temperature) AS follow_priority FROM leads WHERE NOT is_test AND (${all} OR owner_id=ANY(${scope}::uuid[])) ORDER BY created_at DESC LIMIT 501`,
      sql`SELECT id,display_name FROM crm_users WHERE active AND (${all} OR id=ANY(${scope}::uuid[])) ORDER BY display_name`,
      granted('tasks', 'view') ? sql`SELECT t.* FROM crm_tasks t JOIN leads l ON l.id=t.lead_id
   WHERE NOT t.is_test AND NOT l.is_test AND t.opportunity_id IS NULL AND t.cancelled_at IS NULL AND NOT t.automatic
   AND (${all} OR (l.owner_id=ANY(${scope}::uuid[]) AND t.assignee_id=ANY(${scope}::uuid[]))) ORDER BY due_at LIMIT 1001`
      : []
    ]);
    json(res, 200, {
      leads: leads.slice(0, 500),
      tasks: tasks.slice(0, 1000),
      users,
      limited: leads.length > 500 || tasks.length > 1000,
      edit: granted('leads', 'edit'),
      assign: granted('leads', 'assign'),
      create: granted('tasks', 'create'),
      modify: granted('tasks', 'edit'),
    });
  } catch {
    return json(res, 500, { error: 'Workflow unavailable. Check CRM migration 022.' });
  }
}

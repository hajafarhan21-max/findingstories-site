import { z } from 'zod';
import { authorize, ownerVisible } from '../crm-access.js';
import { json, method, parseJson } from '../http.js';
const create = z
  .object({
    title: z.string().trim().min(2).max(300),
    task_type: z.string().trim().max(50).default('follow_up'),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
    due_at: z.string().datetime({ offset: true }).nullable().optional(),
    reminder_at: z.string().datetime({ offset: true }).nullable().optional(),
    assignee_id: z.string().uuid(),
    lead_id: z.string().uuid().nullable().optional(),
    opportunity_id: z.string().uuid().nullable().optional(),
  })
  .strict();
export default async function handler(req, res) {
  if (!method(req, res, ['GET', 'POST'])) return;
  const a = await authorize(req, res, 'tasks', req.method === 'GET' ? 'view' : 'create', {
    mutation: req.method !== 'GET',
  });
  if (!a) return;
  if (req.method === 'GET') {
    const rows =
      await a.sql`SELECT t.*,(completed_at IS NULL AND due_at<NOW()) overdue FROM crm_tasks t WHERE t.is_test=FALSE AND cancelled_at IS NULL
 AND (lead_id IS NULL OR EXISTS(SELECT 1 FROM leads l WHERE l.id=t.lead_id AND NOT l.is_test AND (${a.visibleIds === null} OR l.owner_id=ANY(${a.visibleIds || []}::uuid[]))))
 AND (opportunity_id IS NULL OR EXISTS(SELECT 1 FROM crm_opportunities o JOIN leads l ON l.id=o.lead_id WHERE o.id=t.opportunity_id AND NOT o.is_test AND NOT l.is_test AND (${a.visibleIds === null} OR (o.owner_id=ANY(${a.visibleIds || []}::uuid[]) AND l.owner_id=ANY(${a.visibleIds || []}::uuid[]))))) ORDER BY completed_at NULLS FIRST,due_at NULLS LAST`;
    return json(res, 200, { tasks: rows.filter((x) => ownerVisible(a, x.assignee_id)) });
  }
  const p = create.safeParse(parseJson(req));
  if (!p.success) return json(res, 400, { error: 'Invalid task.', details: p.error.flatten().fieldErrors });
  if (!ownerVisible(a, p.data.assignee_id))
    return json(res, 403, { error: 'Assignee is outside your hierarchy.' });
  const v = p.data;
  const scope = a.visibleIds || [],
    all = a.visibleIds === null;
  const rows = await a.sql`WITH created AS (
 INSERT INTO crm_tasks(title,task_type,priority,due_at,reminder_at,assignee_id,created_by,lead_id,opportunity_id)
 SELECT ${v.title},${v.task_type},${v.priority},${v.due_at || null},${v.reminder_at || null},${v.assignee_id},${a.identity.id},${v.lead_id || null},${v.opportunity_id || null}
 WHERE EXISTS(SELECT 1 FROM crm_users WHERE id=${v.assignee_id} AND active)
 AND (${v.lead_id || null}::uuid IS NULL OR EXISTS(SELECT 1 FROM leads WHERE id=${v.lead_id || null} AND NOT is_test AND (${all} OR owner_id=ANY(${scope}::uuid[]))))
 AND (${v.opportunity_id || null}::uuid IS NULL OR EXISTS(SELECT 1 FROM crm_opportunities o JOIN leads l ON l.id=o.lead_id
 WHERE o.id=${v.opportunity_id || null} AND NOT o.is_test AND NOT l.is_test AND l.id=coalesce(${v.lead_id || null}::uuid,l.id)
 AND (${all} OR (o.owner_id=ANY(${scope}::uuid[]) AND l.owner_id=ANY(${scope}::uuid[])))))
 RETURNING *), recorded AS (
 INSERT INTO crm_activities(lead_id,opportunity_id,activity_type,subject,metadata,actor_id)
 SELECT lead_id,opportunity_id,'task',title,jsonb_build_object('task_id',id,'assignee_id',assignee_id),created_by FROM created)
 SELECT * FROM created`;
  if (!rows.length) return json(res, 404, { error: 'Task target unavailable.' });
  json(res, 201, { task: rows[0] });
}

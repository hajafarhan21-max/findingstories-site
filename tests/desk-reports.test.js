import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './desk-db.mjs';
import { reportData,reportInput } from '../api/_lib/crm/reports.js';
const q={from:'2026-12-31',to:'2026-12-31',source:'website',campaign:'',user:null,team:null};
test('Dubai acquisition cohort: repeated stages, reopened, completed visits, test, team and AED isolation',async t=>{
 const m='migrations/028_sales_reporting';
 const {sql,actor,agent,other,lead,access}=await fixture(t,['migrations/027_unit_transactions',m,m]);
 const run=(u,filter={})=>reportData(access(u),{...q,...filter});
 assert.equal(reportInput.safeParse({...q,to:'2025-01-01'}).success,false);
 await sql`UPDATE leads SET status='negotiation',captured_at='2026-12-30 20:00Z' WHERE id=${lead.id}`;
 await sql`INSERT INTO leads(name,phone,captured_at,owner_id,is_test) VALUES
  ('Outside','123','2026-12-31 20:00Z',${agent.id},false),
  ('Hidden','123','2026-12-31 19:59Z',${other.id},false),
  ('Test','123','2026-12-30 20:00Z',${agent.id},true)`;
 await sql`INSERT INTO crm_activities(lead_id,activity_type,subject,occurred_at)
   SELECT ${lead.id},'status',v,'2026-12-31 19:59Z' FROM unnest(ARRAY['converted','converted','contacted','qualified','negotiation']) v`;
 await sql`INSERT INTO crm_tasks(lead_id,assignee_id,title,task_type,completed_at)
   SELECT ${lead.id},${agent.id},'Synthetic',typ,'2026-12-31 19:59Z' FROM unnest(ARRAY['meeting','site_visit','site_visit']) typ`;
 const [team]=await sql`INSERT INTO crm_teams(name,manager_id) VALUES('Synthetic',${actor.id}) RETURNING id`;
 await sql`INSERT INTO crm_team_members(team_id,user_id) VALUES(${team.id},${agent.id})`;
 const [opp]=await sql`INSERT INTO crm_opportunities(lead_id,owner_id) VALUES(${lead.id},${agent.id}) RETURNING id`;
 await sql`INSERT INTO crm_deals(lead_id,opportunity_id,project,unit,developer,price,deposit,commission,recognized,recognized_on,reserved,kyc,spa,state,verified_by,verified_at,updated_by)
   VALUES(${lead.id},${opp.id},'Test','1','D',300000,0,1250,1100.31,'2026-12-31','2026-12-30','2026-12-30','2026-12-30','verified',${actor.id},now(),${actor.id})`;
 const r=await run(agent);assert.equal(r.rows.length,1);
 assert.equal(r.totals.tasks,3);assert.equal(r.totals.visit,1);assert.equal(r.totals.meeting,1);
 assert.equal(r.totals.converted,0);assert.equal(r.totals.wins,1);assert.equal(r.totals.income,'1100.31');assert.equal(r.totals.verified,0);
 assert.equal((await run(actor)).rows.length,2);
 assert.equal((await run(actor,{team:team.id})).rows.length,1);
 assert.equal((await run(agent,{campaign:'missing'})).totals.conversion,null);
 assert.equal(await run(other,{user:agent.id}),null);
 assert.equal((await run(other)).totals.income,'0.00');
 await sql`UPDATE crm_opportunities SET owner_id=${other.id} WHERE id=${opp.id}`;
 assert.equal((await run(agent)).totals.income,'0.00');
});

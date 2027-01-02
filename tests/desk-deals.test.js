import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './desk-db.mjs';
import { deal,saveDeal,dealData,fils } from '../api/_lib/crm/deals.js';
test('AED is exact, opportunity scoped, duplicate-safe and audited with optimistic locking',async t=>{
 const m='migrations/027_unit_transactions';
 const {sql,lead,agent,actor,other,access}=await fixture(t,[m,m]);
 const base={action:'save',id:null,version:0,lead:lead.id,opportunity:null,project:'P',unit:'A-100',developer:'D',
   price:'1535000',deposit:'35000.00',commission:'35000.45',recognized:'0',eoi:'2025-12-31',reserved:null,kyc:null,paid:'2026-01-01',spa:null,recognized_on:null,state:'pending',reason:'Synthetic fixture'};
 assert.equal(fils('0.10')+fils('0.20'),30n);
 for(const v of [{recognized:'0.01'},{deposit:'4000000'},{commission:'1.001'},{eoi:'2026-02-30'},{price:'1e5'},{spa:'2025-10-01'}])assert.equal(deal.safeParse({...base,...v}).success,false);
 assert.equal(await saveDeal(access(other),base),null);
 const row=await saveDeal(access(agent),base);assert.equal(row.version,1);
 assert.deepEqual((await dealData(access(other),lead.id)).found,[]);
 await assert.rejects(saveDeal(access(agent),base));
 assert.equal((await sql`SELECT id FROM crm_opportunities`).length,1);
 const verify={...base,...row,opportunity:row.opportunity_id,state:'verified',kyc:'2026-01-01',reserved:'2026-01-01',spa:'2026-01-02',recognized_on:'2026-01-02',recognized:'1300.15'};
 delete verify.opportunity_id;
 assert.equal(await saveDeal(access(agent),verify),null);
 assert.equal((await saveDeal(access(actor),verify)).version,2);
 assert.equal(await saveDeal(access(actor),verify),null);
 const reverse={...verify,state:'cancelled',version:2,recognized:'0',recognized_on:null};
 assert.equal((await saveDeal(access(actor),reverse)).version,3);
 assert.equal(await saveDeal(access(actor),{...verify,version:3}),null);
 assert.equal((await sql`SELECT id FROM crm_audit_logs WHERE entity_type='deal'`).length,3);
 assert.equal((await sql`SELECT id FROM crm_activities WHERE activity_type='deal'`).length,3);
});

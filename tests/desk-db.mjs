import { PGlite } from '@electric-sql/pglite';
import { neon } from '@neondatabase/serverless';
import { readFile } from 'node:fs/promises';
export async function fixture(t,extras=[]){
 const db=new PGlite();
 t.after(()=>db.close());
 for(const file of ['schema','migrations/010_crm_foundation','migrations/022_sales_workflow',...extras]){
  await db.exec((await readFile('database/'+file+'.sql','utf8')).split('\\ir')[0]);
 }
 const tag=neon('postgresql://test:test@example.invalid/isolated');
 const execute=async(tx,q)=>{
  const {query,params}=q.queryData.toParameterizedQuery();
  return (await tx.query(query,params)).rows;
 };
 const sql=(parts,...values)=>{
  const q=tag(parts,...values);
  q.then=(ok,fail)=>execute(db,q).then(ok,fail);
  return q;
 };
 sql.transaction=queries=>db.transaction(async tx=>{
  const results=[];
  for(const q of queries) results.push(await execute(tx,q));
  return results;
 });
 const [actor,agent,other]=await sql`INSERT INTO crm_users(email,display_name,role,password_hash)
  VALUES('owner@example.invalid','Owner','SUPER_ADMIN','x'),('agent@example.invalid','Advisor','PROPERTY_ADVISOR','y'),
  ('other@example.invalid','Other','PROPERTY_ADVISOR','z') RETURNING *`;
 const [lead]=await sql`INSERT INTO leads(name,phone,owner_id,temperature) VALUES('Synthetic','123',${agent.id},'Hot') RETURNING *`;
 const access=u=>({sql,identity:u,visibleIds:u===actor?null:[u.id]});
 return {db,sql,actor,agent,other,lead,access};
}

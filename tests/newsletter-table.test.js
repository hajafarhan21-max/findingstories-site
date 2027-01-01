import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createNewsletterTable,withNewsletterTable} from '../api/_lib/newsletter-schema.js';

const tag=db=>async(parts,...values)=>(await db.query(parts.reduce((text,part,i)=>`${text}$${i}${part}`),values)).rows;
const insert=sql=>()=>sql`INSERT INTO newsletter_subscribers(email,consent,source,unsubscribe_token_hash) VALUES(${'a@example.com'},${true},${'website'},${'hash'}) RETURNING email`;
const migration=()=>readFile('database/migrations/021_newsletter.sql','utf8');

test('a missing newsletter table is created and the sign-up is then saved',async()=>{
  const db=new PGlite(),sql=tag(db);
  assert.deepEqual(await withNewsletterTable(sql,insert(sql)),[{email:'a@example.com'}]);
  await createNewsletterTable(sql);
  await db.exec(await migration());
  assert.equal((await sql`SELECT * FROM newsletter_subscribers`).length,1);
  await db.close();
});

test('the created table has the same columns as migration 021',async()=>{
  const columns=async setup=>{
    const db=new PGlite();
    await setup(db);
    const {rows}=await db.query("SELECT column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_name='newsletter_subscribers' ORDER BY ordinal_position");
    await db.close();
    return rows;
  };
  const migrated=await columns(async db=>db.exec(await migration()));
  assert.ok(migrated.length);
  assert.deepEqual(await columns(db=>createNewsletterTable(tag(db))),migrated);
});

test('other database errors never trigger table creation',async()=>{
  let created=false;
  const sql=async()=>{created=true;};
  await assert.rejects(withNewsletterTable(sql,async()=>{throw Object.assign(new Error('denied'),{code:'42501'});}),/denied/);
  assert.equal(created,false);
});

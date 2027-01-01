import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {PLATFORM_ROUTES} from '../platform/catalog.js';
import {siteContact} from '../api/_lib/site-config.js';

const config=JSON.parse(await readFile('vercel.json','utf8'));
const rewrites=new Map(config.rewrites.map(({source,destination})=>[source,destination]));
const files=[...PLATFORM_ROUTES,'/market-intelligence','/learn/how-to-invest','/learn/where-to-invest','/learn/why-invest','/investor-discovery','/damac-lagoons-sorento']
  .filter(route=>route!=='/azizi-florence').map(route=>route==='/'?'index.html':`public${rewrites.get(route)??`${route}.html`}`);
const pages=await Promise.all([...new Set(files)].map(async file=>[file,await readFile(file,'utf8')]));

test('every public page uses the one approved WhatsApp number',async()=>{
  const number='971585857429';
  for(const [file,html] of [...pages,['open-house.html',await readFile('open-house.html','utf8')]]){
    const found=[...html.matchAll(/wa\.me\/(\d+)/g)].map(match=>match[1]);
    assert.ok(found.length,`${file} has no WhatsApp link`);
    assert.ok(found.every(value=>value===number),`${file} uses ${found}`);
  }
  if(!process.env.PUBLIC_ADVISOR_WHATSAPP_NUMBER)assert.equal(siteContact.whatsappNumber,number);
});

test('every public page has one heading, a share image, a description and a privacy link',()=>{
  for(const [file,html] of pages){
    assert.equal((html.match(/<h1[\s>]/g)||[]).length,1,`${file} h1`);
    assert.match(html,/<meta property="og:image" content="https:\/\/www\.finding-stories\.com\/assets\//,`${file} share image`);
    assert.match(html,/<meta name="description" content="[^"]{50,}"/,`${file} description`);
    assert.match(html,/href="\/privacy"/,`${file} privacy link`);
  }
});

test('visitors never see internal workflow wording or empty states',()=>{
  for(const [file,html] of pages){
    const text=html.replace(/<script[\s\S]*?<\/script>/g,' ').replace(/<[^>]+>/g,' ');
    assert.doesNotMatch(text,/No approved match yet|lead workflow|publication controls|deliberately unasserted|Public-ready|CMS|fail-closed/i,file);
  }
});

test('retired addresses redirect to pages that exist',()=>{
  for(const {source,destination} of config.redirects){
    const target=destination.startsWith('http')?null:destination;
    if(!target||source.includes(':'))continue;
    assert.ok(rewrites.has(target)||existsSync(`public${target}.html`),`${source} -> ${target}`);
    assert.notEqual(source,target);
  }
});

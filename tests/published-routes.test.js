import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {AREAS,PUBLISHED_PROJECTS} from '../platform/catalog.js';

const config=JSON.parse(await readFile('vercel.json','utf8'));
const sources=config.rewrites.map(rewrite=>rewrite.source);

test('every published project guide is routed to its generated page before the inventory catch-all',()=>{
  const catchAll=sources.indexOf('/projects/:path*');
  for(const project of PUBLISHED_PROJECTS.filter(p=>p.slug!=='azizi-florence')){
    const index=sources.indexOf(project.path);
    assert.ok(index>=0&&index<catchAll,`${project.path} has no route`);
    assert.equal(config.rewrites[index].destination,`/projects-${project.slug}.html`);
  }
});

test('pages load scripts and styles from the deployed output root',async()=>{
  // scripts/build.mjs copies the contents of public/ to the output root, so /public/* does not exist there.
  for(const file of ['admin.html','open-house.html','event-admin.html','api/_lib/acquisition-page.js'])
    assert.doesNotMatch(await readFile(file,'utf8'),/(?:src|href)="\/public\//,file);
});

test('project guides only link to area guides that exist',async()=>{
  const generator=await readFile('scripts/generate-platform.mjs','utf8');
  assert.doesNotMatch(generator,/\/areas\/\$\{p\.areaSlug\}/);
  assert.ok(AREAS.some(area=>area.slug==='abu-dhabi'));
});

test('every page loads the shared client as a module, because it uses imports',async()=>{
  for(const name of (await readdir('public')).filter(file=>file.endsWith('.html')))
    for(const [tag] of (await readFile(`public/${name}`,'utf8')).matchAll(/<script[^>]*src="\/platform\.js"[^>]*>/g))assert.match(tag,/type="module"/,name);
});

import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {candidatesCsv,normalizeRegisterProject,readProjectRegister,registerDate,reviewProjectRegister} from '../data-sources/dld/project-register.js';
const options={dataThrough:'2026-12-25',checkedOn:'2027-01-02',source:'datadubai'};
const row=(pn,name,status,extra={})=>normalizeRegisterProject({pn,name,status,completion:'50',completion_date:'2028-01-31',developer_number:'1211',total_units:'10',community:'Dubai Marina',...extra});
const file=async content=>{const path=join(await mkdtemp(join(tmpdir(),'register-')),'projects.csv');await writeFile(path,content);return path};

test('reads official and Data Dubai headers and rejects unusable files',async()=>{
  const official=await readProjectRegister(await file('\uFEFFPROJECT_NUMBER,PROJECT_NAME,PROJECT_STATUS,PERCENT_COMPLETED,COMPLETION_DATE,DEVELOPER_NUMBER\n1,"One, Marina",FINISHED,100,30-06-2025,1211\n1,"One, Marina",FINISHED,100,30-06-2025,1211\n,No number,ACTIVE,1,,1211\n'));
  assert.deepEqual([official.read,official.rejected,official.duplicates],[3,1,1]);
  assert.deepEqual([official.projects[0].name,official.projects[0].status,official.projects[0].completionDate],['One, Marina','COMPLETED','2025-06-30']);
  const copy=await readProjectRegister(await file('pn,name,status,completion,completion_date,developer_number\n2,Two,Active,5.5,2028-01-31,1211\n'));
  assert.equal(copy.projects[0].status,'OFF_PLAN');
  const wrong=await file('name,price\nTwo,1\n');await assert.rejects(readProjectRegister(wrong),/Missing required/);
});
test('missing or impossible values stay empty and unknown statuses are not guessed',()=>{
  assert.equal(registerDate('31-02-2026'),null);assert.equal(registerDate('soon'),null);
  const project=row('3','Three','Frozen',{completion:'',completion_date:'null'});
  assert.deepEqual([project.status,project.completion,project.completionDate],['UNKNOWN',null,null]);
  assert.equal(reviewProjectRegister([project],[],options).candidates.length,0);
});
test('reports status, overdue and missing handover differences on site records',()=>{
  const projects=[row('2403','Tria','Finished'),row('2965','Eleve','Active',{completion_date:'2026-06-30'}),row('4160','Terra Gardens','Active')];
  const review=reviewProjectRegister(projects,[{slug:'tria',name:'Tria',statusSlug:'under-construction'},{slug:'eleve',name:'ELEVE',statusSlug:'under-construction',guide:true},{slug:'terra-gardens',name:'Terra Gardens',statusSlug:'off-plan',guide:true},{slug:'mar-casa',name:'Mar Casa',statusSlug:'under-construction'}],options);
  assert.deepEqual(review.differences.map(item=>[item.slug,item.type]),[['tria','STATUS'],['eleve','OVERDUE'],['terra-gardens','HANDOVER_MISSING']]);
  assert.equal(review.notFound[0].slug,'mar-casa');assert.equal(review.candidates.length,0);
});
test('candidates carry source, licence and date and are never cleared to publish',()=>{
  const {candidates}=reviewProjectRegister([row('10','Done Tower','Finished'),row('11','=New Tower','Active',{developer_number:'921'}),row('12','Other','Active',{developer_number:'99999'}),row('13','Gone','Cancelled')],[],options);
  assert.deepEqual(candidates.map(item=>item.name),['=New Tower','Done Tower']);
  for(const item of candidates){assert.equal(item.publishable,false);assert.equal(item.licence,'CC BY 4.0');assert.equal(item.dataThrough,'2026-12-25');assert.match(item.sourceUrl,/^https:/)}
  assert.match(candidates[0].notes,/Confirm the developer/);assert.match(candidates[1].notes,/future/);
  assert.match(candidatesCsv(candidates),/\ndamac,'=New Tower,/);
  assert.throws(()=>reviewProjectRegister([],[],{...options,dataThrough:'2027-02-01'}),/date/);assert.throws(()=>reviewProjectRegister([],[],{...options,source:'bayut'}),/Unknown register source/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PUBLISHED_PROJECTS,projectsFor} from '../platform/catalog.js';
import {STATES,auditProject} from '../scripts/audit-project-completeness.mjs';

test('every published project has a complete, enumerated evidence audit',()=>{
  assert.equal(PUBLISHED_PROJECTS.length,18);
  for(const project of PUBLISHED_PROJECTS){
    const row=auditProject(project);
    for(const [key,value] of Object.entries(row))if(!['slug','name','classification','customerFallback','mediaCounts','officialSources','unresolved','unresolvedDetails'].includes(key))assert.ok(STATES.includes(value),`${project.slug}.${key}`);
    assert.ok(row.officialSources.length);
  }
});
test('project media schema exposes governed categories and complete provenance',()=>{
  for(const project of PUBLISHED_PROJECTS){
    for(const key of ['hero','exteriors','interiors','amenities','lifestyle','masterplan','floorPlans','locationMap'])assert.ok(key in project.mediaGroups);
    for(const asset of project.media.filter(x=>x.sha256))for(const key of ['projectSlug','sourceUrl','originalFilename','sha256','width','height','mediaRole','assetType','approvalState','retrievedAt'])assert.ok(asset[key],`${asset.id}.${key}`);
  }
});
test('unknown optional fields do not exclude discovery records',()=>{
  assert.equal(projectsFor({}).length,PUBLISHED_PROJECTS.length);
  assert.equal(projectsFor({price:5000000}).length,PUBLISHED_PROJECTS.length);
  assert.equal(projectsFor({size:1000}).length,PUBLISHED_PROJECTS.filter(project=>project.snapshot.sizeRange===null||project.snapshot.sizeRange.max===null||project.snapshot.sizeRange.max>=1000).length);
  assert.ok(projectsFor({bedrooms:'2'}).length>0);
});
test('default Buy UI retains all cards and only shows empty state for a genuine zero result',async()=>{
  const html=await readFile('public/projects.html','utf8');
  assert.equal((html.match(/data-project data-area=/g)||[]).length,PUBLISHED_PROJECTS.length);
  assert.match(html,/data-empty hidden/);
  const js=await readFile('public/platform.js','utf8');
  assert.match(js,/if\(!value\)return true/);
  assert.match(js,/\(key==='price'\|\|key==='size'\)&&!raw/);
});
test('project pages do not render empty media placeholders',async()=>{
  for(const project of PUBLISHED_PROJECTS.filter(p=>p.slug!=='azizi-florence')){
    const html=await readFile(`public/projects-${project.slug}.html`,'utf8');
    assert.doesNotMatch(html,/A useful starting point|<div class="fx-(?:plans|gallery|strip|units)"[^>]*><\/div>/);
    assert.match(html,/data-section="project-location"[\s\S]*(?:class="fx-panel"|class="fx-shot fx-map")/);
    assert.doesNotMatch(html,/SOURCE_NOT_FOUND|SOURCE_NOT_PUBLISHED|VERIFIED_AND_PUBLISHED|Confirm privately|Floor plan not published/);
  }
});
test('brochure-derived plans and maps render through governed project media',async()=>{
  const [serene,mar]=await Promise.all([
    readFile('public/projects-the-serene-sobha-central.html','utf8'),
    readFile('public/projects-mar-casa.html','utf8')
  ]);
  for(const html of [serene,mar]){
    assert.match(html,/class="fx-plans"/);
    assert.match(html,/class="fx-shot fx-map"[\s\S]*?location-map/);
  }
  assert.match(serene,/floor-plan-1br/);
  assert.match(serene,/floor-plan-2br/);
  assert.match(mar,/floor-plan-1br/);
  assert.match(mar,/floor-plan-2br/);
  assert.match(mar,/floor-plan-3br/);
});

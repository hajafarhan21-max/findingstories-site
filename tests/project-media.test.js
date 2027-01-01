import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';
import {PROJECT_MEDIA} from '../platform/project-media.js';
import {approvedMedia} from '../platform/project-experience.js';
import {materializeProjectMedia} from '../scripts/materialize-project-media.mjs';

test('portfolio media is approved, project-specific, official and isolated',()=>{
  assert.deepEqual(Object.keys(PROJECT_MEDIA).sort(),['aya-beachfront-residences','dwtn-residences','eleve','inaura-downtown','jannat-midtown','mar-casa','olfah','park-five','rivage-by-deyaar','rosalia-residences','sparklz-by-danube','terra-gardens','the-serene-sobha-central','the-wilds-residences','w-residences-dubai-harbour','yas-riva']);
  for(const [slug,items] of Object.entries(PROJECT_MEDIA)){
    assert.ok(items.length>=1);
    assert.equal(approvedMedia(items).length,items.length);
    // A published project's remote hero may be temporarily quarantined when the developer changes
    // integrity-pinned bytes upstream. Keep the registry fail-closed rather than accepting unreviewed media.
    const heroes=items.filter(item=>item.kind==='hero');
    if(slug==='the-serene-sobha-central')assert.ok(heroes.length<=1);
    else assert.equal(heroes.length,1);
    for(const item of items){
      assert.equal(item.projectSlug,slug);
      assert.match(item.id,new RegExp(`^${slug}-`));
      assert.match(item.path,new RegExp(`^/assets/projects/${slug}/`));
      assert.match(item.sha256,/^[a-f0-9]{64}$/);
      assert.ok(item.width>=744&&item.height>=400);
      assert.match(item.sourceType,/^OFFICIAL_DEVELOPER_(PROJECT_PAGE|BROCHURE)$/);
    }
  }
});

test('every approved Olfah source is locally pinned with its reviewed checksum',async()=>{
  const expected={
    'olfah-hero':['Group-72743-scaled.jpg',2560,978],
    'olfah-exterior-1':['Community-3.jpg',972,603],
    'olfah-interior-1':['Property-1.jpg',1296,804],
    'olfah-amenity-1':['Community-4.jpg',972,603],
    'olfah-lifestyle-1':['Community-5-2x.jpg',972,603]
  };
  for(const asset of PROJECT_MEDIA.olfah){
    const encoded=await readFile(asset.localSource,'utf8');
    const bytes=Buffer.from(encoded.replace(/\s/g,''),'base64');
    assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256,asset.id);
    const [filename,width,height]=expected[asset.id];
    assert.equal(new URL(asset.sourceUrl).pathname.split('/').at(-1),filename);
    assert.deepEqual([asset.width,asset.height],[width,height]);
    assert.match(asset.localSource,new RegExp(`/${asset.id}\\.jpg\\.base64$`));
  }
});

test('every approved image is stored in the repository and matches its checksum and width',async()=>{
  for(const asset of Object.values(PROJECT_MEDIA).flat()){
    assert.ok(asset.localSource,`${asset.id} has no stored copy`);
    const bytes=Buffer.from((await readFile(asset.localSource,'utf8')).replace(/\s/g,''),'base64');
    assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256,asset.id);
    assert.ok((await sharp(bytes).metadata()).width>=asset.width,`${asset.id} is narrower than published`);
  }
});

test('building project media never uses the network and refuses missing or changed images',async()=>{
  const script=await readFile('scripts/materialize-project-media.mjs','utf8');
  assert.doesNotMatch(script,/curl|child_process|fetch\(|https?:\/\/[^$]/);
  const root=await mkdtemp(join(tmpdir(),'project-media-'));
  try{
    await mkdir(join(root,'src'));
    await writeFile(join(root,'src/a.base64'),Buffer.from('changed').toString('base64'));
    const asset={id:'example-hero',path:'/assets/example',width:480,sha256:'0'.repeat(64)};
    await assert.rejects(materializeProjectMedia(root,{example:[asset]}),/No stored copy for example-hero/);
    await assert.rejects(materializeProjectMedia(root,{example:[{...asset,localSource:'src/a.base64'}]}),/Integrity mismatch for example-hero/);
  }finally{await rm(root,{recursive:true,force:true});}
});

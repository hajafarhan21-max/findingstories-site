import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {leadSchema} from '../api/_lib/validation.js';
import {enquiryErrorMessage,enquiryFields} from '../public/enquiry-payload.js';

const SAMPLE={name:'Test Visitor',phone:'+971500000000',email:'visitor@example.com',consent:'on',website:''};
const submit=values=>leadSchema.safeParse({...enquiryFields(values),conversion_type:'enquiry'});

test('every generated enquiry form is accepted by the strict lead API and keeps every answer',async()=>{
  const files=['index.html',...(await readdir('public')).filter(name=>name.endsWith('.html')).map(name=>`public/${name}`)];
  let checked=0;
  for(const file of files){
    const html=await readFile(file,'utf8');
    for(const [,form] of html.matchAll(/<form[^>]*data-lead-form[^>]*>([\s\S]*?)<\/form>/g)){
      const names=[...form.matchAll(/<(?:input|select|textarea)[^>]*\sname="([^"]+)"/g)].map(match=>match[1]);
      const values=Object.fromEntries(names.map(name=>[name,SAMPLE[name]??`answer ${name}`]));
      const result=submit(values);
      assert.ok(result.success,`${file}: ${JSON.stringify(result.error?.issues)}`);
      const saved=JSON.stringify(result.data);
      for(const name of names.filter(name=>!['consent','website','project','acquisition_project'].includes(name)))assert.ok(saved.includes(values[name]),`${file}: ${name} was lost`);
      assert.ok(submit({...Object.fromEntries(names.map(name=>[name,''])),name:'Test Visitor',phone:'+971500000000',consent:'on'}).success,`${file}: optional fields left blank`);
      checked++;
    }
  }
  assert.ok(checked>100,`only ${checked} forms checked`);
});

test('visitor answers land in the CRM columns that match them',()=>{
  const fields=enquiryFields({...SAMPLE,preferred_area:'dubai-marina',timeline:'3–6 months',property_value:'AED 2M',additional_requirements:'Sea view'});
  assert.equal(fields.preferred_areas,'dubai-marina');
  assert.equal(fields.purchase_timeline,'3–6 months');
  assert.equal(fields.additional_requirements,'property_enquiry: Sea view | Property value: AED 2M');
  assert.equal(fields.consent,true);
});

test('long free-text answers are kept instead of failing the enquiry',()=>{
  const answer='WhatsApp in the evening, or email at the weekend';
  const result=submit({...SAMPLE,preferred_communication:answer});
  assert.ok(result.success);
  assert.equal(result.data.preferred_contact_method,'');
  assert.ok(result.data.additional_requirements.includes(answer));
});

test('consent is never assumed and phone problems are explained',()=>{
  assert.equal(enquiryFields({name:'Test Visitor'}).consent,false);
  assert.match(enquiryErrorMessage({error:'x',fields:{phone:['Invalid']}}),/country code/);
  assert.equal(enquiryErrorMessage({error:'Try later.'}),'Try later.');
});

test('shared clients use the mapped payload rather than raw form fields',async()=>{
  const [platform,acquisition]=await Promise.all([readFile('public/platform.js','utf8'),readFile('public/acquisition.js','utf8')]);
  assert.match(platform,/\.\.\.enquiryFields\(values\)/);
  assert.match(acquisition,/delete contactFields\.enquiry_type/);
});

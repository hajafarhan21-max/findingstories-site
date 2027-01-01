import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PUBLISHED_PROJECTS} from '../platform/catalog.js';
import {collectionSize,handoverWindow,paymentStages,photoPlan} from '../platform/project-facts.js';
import {handoverCalendar} from '../platform/home-page.js';
import {stageAmount,timeToHandover} from '../public/experience.js';

const guides=PUBLISHED_PROJECTS.filter(project=>project.slug!=='azizi-florence');
const pages=new Map(await Promise.all(guides.map(async project=>[project.slug,await readFile(`public/projects-${project.slug}.html`,'utf8')])));

test('payment stages come only from a plan that adds up, and undated shares are not given dates',()=>{
  assert.deepEqual(paymentStages('10% down payment · 30% during construction · 60% on completion').stages.map(stage=>stage.percent),[10,30,60]);
  assert.equal(paymentStages('10% booking · 50% during construction · 40% post handover over 40 months').stages[2].months,40);
  assert.equal(paymentStages('20/80').dated,false);
  for(const unclear of [null,'','Flexible plan','10% booking · 30% later','30/60'])assert.equal(paymentStages(unclear),null);
  assert.deepEqual(stageAmount(1000000,40,40),{amount:400000,monthly:10000});
});

test('handover dates are read from the developer wording or left out',()=>{
  assert.deepEqual(handoverWindow('Q2 2028 (developer estimate)'),{from:'2028-04',to:'2028-06',label:'Q2 2028'});
  assert.deepEqual(handoverWindow('December 2029 (developer brochure, August 2025)'),{from:'2029-12',to:'2029-12',label:'December 2029'});
  assert.equal(handoverWindow('Q3 2027 for Elm, Ember and Neem; Q4 2027 for Ivy and Alder (developer expectation)').label,'Q3 2027 to Q4 2027');
  assert.equal(handoverWindow('2028 (developer target)').to,'2028-12');
  for(const unclear of [null,'Completed; handovers in progress','To be announced'])assert.equal(handoverWindow(unclear),null);
});

test('time to handover follows the calendar and goes quiet once the date has passed',()=>{
  const now=new Date(2027,0,2);
  assert.equal(timeToHandover('2027-04','2027-06',now),'About 3 to 5 months away');
  assert.equal(timeToHandover('2027-01','2027-03',now),'Due within 2 months');
  assert.equal(timeToHandover('2026-10','2026-12',now),'');
  assert.equal(timeToHandover('2029-12','2029-12',now),'About 3 years away');
});

test('the handover calendar lists every readable date once, soonest first',()=>{
  const entries=handoverCalendar(PUBLISHED_PROJECTS);
  const dates=entries.filter(item=>item.period).map(item=>item.period.to);
  assert.deepEqual(dates,[...dates].sort());
  assert.equal(new Set(entries.map(item=>item.project.slug)).size,entries.length);
});

test('urgency on project pages stays factual',()=>{
  for(const [slug,html] of pages){
    const text=html.replace(/<script[\s\S]*?<\/script>/g,' ').replace(/<[^>]+>/g,' ');
    assert.doesNotMatch(text,/\bonly \d+ (?:left|remaining|units)|last (?:few )?(?:units|chance)|selling fast|people (?:are )?viewing|hurry|guaranteed|limited time/i,slug);
  }
  for(const project of guides)if(collectionSize(project))assert.ok(pages.get(project.slug).includes(`${collectionSize(project).count} ${collectionSize(project).noun} in total`),project.slug);
  assert.equal(collectionSize({slug:'yas-riva',summary:'',story:{overview:'A collection of villas.',residences:''}}),null);
});

test('optional sections appear only when the verified record can fill them',()=>{
  for(const project of guides){
    const html=pages.get(project.slug);
    assert.equal(html.includes('id="payment"'),Boolean(paymentStages(project.commercial.paymentPlan)),`${project.slug} payment`);
    assert.equal(html.includes('href="#payment"'),html.includes('id="payment"'),`${project.slug} menu`);
    assert.equal(html.includes('fx-hero-drawn'),!photoPlan(project).hero,`${project.slug} opening`);
    for(const [,id] of html.matchAll(/href="#([a-z]+)"/g))assert.ok(html.includes(`id="${id}"`),`${project.slug} #${id}`);
    for(const field of ['budget','timeline','payment_method','preferred_communication','preferred_home','first_request','consent'])assert.ok(html.includes(`name="${field}"`),`${project.slug} ${field}`);
  }
});

test('cards never load the full-size Florence photo',async()=>{
  const {readFile:read,stat}=await import('node:fs/promises');
  assert.doesNotMatch(await read('index.html','utf8'),/<img[^>]+azizi-florence\/hero\.webp/);
  assert.ok((await stat('public/assets/projects/azizi-florence/card-480.webp')).size<80_000);
});

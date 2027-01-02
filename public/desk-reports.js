import { downloads } from './desk-download.js';
export function grid(e,{columns,rows}){
 return `<div class="scroll" tabindex="0"><table><thead><tr>${columns.map(([,name])=>`<th>${e(name)}</th>`).join('')}</tr></thead>
 <tbody>${rows.map(r=>`<tr>${columns.map(([key])=>`<td>${e(r[key]??'Unknown')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
export default async function reports(ctx){
 const {panel,esc:e,options,api,use}=ctx;
 const {owners,teams}=await api('reports',{action:'filters'});
 const today=new Date(Date.now()+4*3600000).toISOString().slice(0,10);
 const select=(key,title,list)=>`<label>${title}<select name="${key}">${options([['','All in scope'],...list])}</select></label>`;
 panel.innerHTML=`<article><h2>Lead cohort · Dubai</h2><form data-form="report">
  <label>From<input type="date" required name="from" value="${today.slice(0,8)}01"></label>
  <label>Through<input type="date" required name="to" value="${today}"></label>
  ${select('user','Advisor',owners.map(x=>[x.id,x.display_name]))}${select('team','Team',teams.map(x=>[x.id,x.name]))}
  <label>Source<input name="source" placeholder="Any source" maxlength="100"></label><label>Campaign<input name="campaign" placeholder="Any campaign" maxlength="120"></label>
  <button>Run report</button></form></article><section id="report"></section>`;
 const run=async v=>{
  const filters={...v,user:v.user||null,team:v.team||null};
  const area=panel.querySelector('#report');area.replaceChildren();
  const data=await api('reports',filters),t=data.totals;
  const aed=value=>String(value).replace(/\B(?=(\d{3})+(?!\d))/g,',');
  const bar=(label,count)=>`<div class="row"><strong>${e(label)}</strong><span>${count} / ${t.count}</span><meter min="0" max="${t.count||1}" value="${count}"></meter></div>`;
  area.innerHTML=`<div class="grid">
   <article><small>Leads captured</small><h2>${t.count}</h2>Converted now: ${t.converted}</article>
   <article><small>Verified transactions</small><h2>${t.verified}</h2>${t.verifiedLeads} distinct buyers · ${t.conversion===null?'N/A':t.conversion+'%'}</article>
   <article><small>Recognized revenue</small><h2>AED ${aed(t.income)}</h2>Commission agreed: AED ${aed(t.commission)}</article>
  </div><article><h2>Recorded milestones · once per lead</h2>
   ${bar('Contacted',t.contact)}${bar('Qualified',t.qualified)}${bar('Meeting held',t.meeting)}${bar('Visit held',t.visit)}${bar('Ever converted in period',t.wins)}
   <p>${t.tasks} completed tasks. Stages can be skipped or reopened. A scheduled visit is not a completed visit.</p></article>
  <article><h2>Current pipeline</h2>${data.distribution.map(([k,n])=>bar(k.replaceAll('_',' '),n)).join('')}
    <p>AED ${aed(t.value)} reserved value · AED ${aed(t.deposit)} deposits · AED ${aed(t.attributed)} legacy attribution, separate from revenue.</p>
    <p>Current ownership and current verified records, limited to leads captured in these Dubai dates. Count reservations on the reservation date, deposits when paid and revenue on recognition. Earlier history before migration 022 may be missing. ${t.incomplete} leads lack a creation event in the period.</p>
    <div id="export-actions"></div></article>
    <article><h2>Lead detail · ${t.count} rows</h2>${grid(e,data)}</article>`;
  downloads(ctx,data);
 };
 use('report',run);
 await run(Object.fromEntries(new window.FormData(panel.querySelector('form'))));
}

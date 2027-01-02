import { choose } from './desk-lead.js';
export default async function deals(ctx){
 const {esc:e,options,api,use,notify}=ctx;
 const show=async({lead},out)=>{
  const r=await api('deals',{action:'list',lead});
  const records=r.found;
  const money={price:'Unit value',deposit:'Deposit paid',commission:'Agreed commission',recognized:'Recognized revenue'};
  const days=[['eoi','EOI','eoi_day'],['reserved','Reservation','reservation_day'],['kyc','KYC completed','kyc_day'],['spa','Sale agreement','spa_day'],['paid','Deposit paid','paid_day'],['recognized_on','Revenue date','revenue_day']];
  function form(d={}){
   const canChange=d.id?r.edit&&d.state!=='cancelled'&&(d.state!=='verified'||r.verify):r.create;
   const states=['pending',...(d.id&&r.verify?['verified','cancelled']:[])];
   return `<details><summary>${d.id?e(d.project)+' · '+e(d.unit)+' · '+e(d.state)+' · AED '+e(d.price):'New transaction'}</summary>
    <form data-form="deal" data-index="${records.indexOf(d)}">
    ${d.id?'':`<label class="full">Opportunity<select name="opportunity">${options([['','New opportunity'],...r.available.map(o=>[o.id,(o.developer||'Unknown')+' · '+o.stage+' · '+o.id.slice(0,8)])])}</select></label>`}
    ${['developer','project','unit'].map(k=>`<label>${k[0].toUpperCase()+k.slice(1)}<input name="${k}" required maxlength="120" value="${e(d[k])}"></label>`).join('')}
    ${Object.entries(money).map(([k,title])=>`<label>${title} · AED<input name="${k}" required type="number" inputmode="decimal" min="${k==='price'?'0.01':0}" step="0.01" value="${e(d[k]??(k==='price'?'':'0'))}" ${k==='recognized'&&(!r.verify||!d.id)?'readonly':''}></label>`).join('')}
    ${days.map(([k,label,field])=>`<label>${label}<input type="date" name="${k}" value="${e(d[field])}"></label>`).join('')}
    ${canChange?`<label>State<select name="state">${options(states.map(x=>[x,x]),d.state)}</select></label><label class="full">Reason and evidence reference<input name="reason" required minlength="4" maxlength="300"></label><button>Save transaction</button>`:'<p>Read only</p>'}</form></details>`;
  }
  out.innerHTML=`<article><h2>Unit transactions · AED</h2><p>Enter documented amounts, not estimates. Deposits are not revenue. Verification requires reservation, KYC and a signed sale agreement. A cancellation is final.</p></article>
   ${r.create?form():''}${records.map(form).join('')||'<p>No transactions recorded.</p>'}`;
  for(const form of out.querySelectorAll('form:not(:has(button))'))for(const c of form.elements)c.disabled=true;
  use('deal',async(v,f)=>{
    const d=records[Number(f.dataset.index)]||{};
    for(const [k] of days)v[k]=v[k]||null;
    if(v.state!=='pending'&&!window.confirm('Confirm the documented '+v.state+' record, including the revenue amount?'))return;
    await api('deals',{...v,action:'save',lead,opportunity:d.opportunity_id||v.opportunity||null,id:d.id||null,version:d.version||0});
    await show({lead},out);notify('Saved to transaction history.');
  });
 };
 await choose(ctx,'deals','View transactions',show,'');
}

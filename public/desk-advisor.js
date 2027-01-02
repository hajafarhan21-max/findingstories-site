import { choose } from './desk-lead.js';
export default async function advisor(ctx){
 const {esc:e,options,api,use,notify}=ctx;
 const choices=`<label>Prepare<select name="mode">${options([['summary','Summary'],['next_action','Next action'],['call','Call opener'],['meeting','Meeting brief'],['email','Email'],['whatsapp','WhatsApp'],['objection','Objection response'],['matching','Verified shortlist']])}</select></label>
 <label>For objections only<select name="concern">${options([['budget','Upfront cost'],['timing','Timing'],['confidence','Trust'],['location','Location']])}</select></label>`;
 const show=async(v,out)=>{
  const result=await api('advisor',{action:'draft',...v});
  if(result.limit){notify('Daily drafting limit reached. Resets at midnight in Dubai.');return;}
  out.innerHTML=`<article><h2>${result.source==='local'?'Local draft':'AI-assisted draft'}</h2>
  <p>Review all details. Nothing is sent or scheduled.${result.consent?'':' No recorded consent. Internal use only.'}</p>
  <form data-form="review"><label class="full">Advisor draft<textarea required name="text" maxlength="3000" rows="8">${e(result.text)}</textarea></label>
  <button>Save as reviewed</button><button type="button" class="alt" data-do="regenerate">Regenerate</button></form></article>`;
  use('regenerate',async()=>{if(window.confirm('Replace the current draft?')){out.replaceChildren();await show(v,out);}});
  use('review',async(data,form)=>{
    await api('advisor',{action:'review',lead:v.lead,id:result.id,text:data.text});
    form.innerHTML=`<label class="full">Reviewed · not sent<textarea readonly>${e(data.text)}</textarea></label><button type="button" data-do="copy">Copy</button>`;
    use('copy',async()=>{await window.navigator.clipboard.writeText(data.text);notify('Copied. Nothing sent.');});
  });
 };
 await choose(ctx,'advisor','Prepare draft',show,choices);
}

import { choose } from './desk-lead.js';
export default async function whatsapp(ctx){
 const {esc:e,api,options,use,notify}=ctx;
 const show=async({lead},out)=>{
  const r=await api('whatsapp',{action:'status',lead});
  if(r.blocked){notify(r.blocked);return;}
  out.innerHTML=`<article><h2>WhatsApp · ending ${e(r.last)}</h2>
   <p>${r.permitted?'Permission recorded. Check for any recent opt-out before continuing.':'Contact blocked. Only record opt-in with explicit WhatsApp permission and a verifiable reference.'}</p>
   <form data-form="preference"><label>Consent evidence reference<input name="reference" required minlength="5" maxlength="150" placeholder="Record ID or dated note"></label>
   <button value="stop">Record opt-out</button>${r.consent?'<button value="allow" class="alt">Record explicit opt-in</button>':''}</form></article>
   ${r.permitted?`<article><form data-form="template"><label>Message<select name="key">${options(r.templates.map(t=>[t.id,t.id.replaceAll('_',' ')+' · v'+t.version]))}</select></label><button>Write draft</button></form></article>`:''}<section id="message-review"></section>`;
  use('preference',async(v,f,b)=>{
    if(!window.confirm(b.value==='allow'?'Has this person explicitly requested WhatsApp contact?':'Suppress this number for WhatsApp?'))return;
    await api('whatsapp',{lead,action:'preference',reference:v.reference,allow:b.value==='allow'});
    await show({lead},out);
  });
  use('template',async v=>{
    const area=out.querySelector('#message-review');area.replaceChildren();
    const version=r.templates.find(t=>t.id===v.key).version;
    const d=await api('whatsapp',{lead,action:'draft',key:v.key,version});
    area.innerHTML=`<article><form data-form="confirm"><label class="full">Edit before review<textarea name="text" required rows="6" maxlength="1200">${e(d.original_text)}</textarea></label>
     <label class="full"><span><input type="checkbox" style="min-height:auto;width:auto" required> I verified the recipient, consent, wording and any claims.</span></label>
     <button>Approve for manual use</button></form></article>`;
    use('confirm',async v=>{
      await api('whatsapp',{lead,action:'review',id:d.id,text:v.text,confirmed:true});
      area.innerHTML=`<article><p>${e(v.text)}</p><button data-do="handoff">Open WhatsApp draft</button><p>Opens a chat. You decide whether to send.</p></article>`;
      use('handoff',async b=>{const data=await api('whatsapp',{lead,action:'link',id:d.id});b.disabled=true;window.location.assign(data.url);});
    });
  });
 };
 await choose(ctx,'whatsapp','Check permission',show,'');
}

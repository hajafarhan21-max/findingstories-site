import reports from './desk-reports.js';
import deals from './desk-deals.js';
import whatsapp from './desk-whatsapp.js';
import advisor from './desk-advisor.js';
import inbox from './desk-inbox.js';
import { team } from './desk-team.js';
const pages={'Reports':reports,'Transactions':deals,'WhatsApp':whatsapp,'Assistant':advisor,'Inbox':inbox,Team:team};
const nav=document.querySelector('nav'),panel=document.querySelector('#panel'),status=document.querySelector('#message');
const notify=v=>{status.textContent=v||'';};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const options=(rows,value)=>rows.map(([id,name])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(name)}</option>`).join('');
async function api(resource,body,params={}){
 const response=await fetch('/api/admin/leads?'+new URLSearchParams({crm:resource,...params}),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 if(response.status===401){panel.innerHTML='<a href="/admin.html">Sign in to Finding Stories</a>';throw new Error('Please sign in again.');}
 const data=await response.json();
 if(!response.ok)throw new Error(data.error||'Request unavailable.');
 return data;
}
const actions=new Map();
function use(label,handler){actions.set(label,handler);}
let busy=false;
async function run(fn){
 if(busy)return;
 busy=true;panel.inert=true;nav.inert=true;notify('');
 try{await fn();}catch(e){notify(e.message||'Try again.');}
 finally{busy=false;panel.inert=false;nav.inert=false;}
}
async function view(label){
 const handler=pages[label]; if(!handler)return;
 actions.clear();panel.replaceChildren();nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',String(b.textContent===label)));
 await handler({panel,esc,options,api,notify,use,refresh:()=>view(label)});
}
panel.addEventListener('submit',event=>{
 event.preventDefault(); const form=event.target;const action=actions.get(form.dataset.form);
 if(action)void run(()=>action(Object.fromEntries(new window.FormData(form)),form,event.submitter));
});
panel.addEventListener('click',e=>{
 const b=e.target.closest('[data-do]');if(!b)return;
 const action=actions.get(b.dataset.do);if(action)void run(()=>action(b));
});
async function start(){
 const token=location.hash.slice(1);
 if(/^[A-Za-z0-9_-]{43}$/.test(token)){
  window.history.replaceState(null,'',location.pathname);
  document.querySelector('h1').textContent='Accept invitation';
  panel.innerHTML='<article><form data-form="accept"><label>New password · at least 12 characters<input type="password" autocomplete="new-password" minlength="12" maxlength="256" name="password" required></label><button>Activate account</button></form></article>';
  use('accept',async v=>{await api('team',{token,password:v.password},{redeem:'1'});panel.innerHTML='<a href="/admin.html">Account activated. Sign in</a>';});return;
 }
 const me=await api('me');
 for(const label of Object.keys(pages)){
  if(label==='WhatsApp'&&!me.permissions.some(p=>p.resource==='leads'&&p.action==='edit'))continue;
  if(label==='Assistant'&&!me.permissions.some(p=>p.resource==='leads'&&p.action==='edit'))continue;
  if(label==='Inbox'&&!me.permissions.some(p=>p.resource==='tasks'&&p.action==='view'))continue;
  if(label==='Transactions'&&!me.permissions.some(p=>p.resource==='opportunities'&&p.action==='view'))continue;
  if(label==='Reports'&&!me.permissions.some(p=>p.resource==='reports'&&p.action==='view'))continue;
  if(label==='Team'&&!me.permissions.some(p=>p.resource==='users'&&p.action==='view'))continue;
  const b=document.createElement('button');b.textContent=label;b.onclick=()=>run(()=>view(label));nav.append(b);
 }
 if(nav.firstChild) await view(nav.firstChild.textContent);else notify('No sales desk permissions. Return to the pipeline.');
}
void run(start);

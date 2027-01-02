export async function team({panel,esc:e,options,api,notify,use,refresh}){
 const {users,teams,roles,self,canEdit}=await api('team');
 const people=users.filter(u=>u.active).map(u=>[u.id,u.display_name]);
 const managers=(id,omit)=>options([['','No manager'],...people.filter(([key])=>key!==omit)],id);
 const role=r=>options(roles.map(k=>[k,k.replaceAll('_',' ')]),r);
 const person=id=>e(users.find(u=>u.id===id)?.display_name||'Unassigned');
 const manager=(id,omit)=>`<label>Reports to<select name="manager">${managers(id,omit)}</select></label>`;
 panel.innerHTML=`<article><h2>People &amp; access</h2><p>Reporting lines control access to leads. Team membership alone does not grant access.</p>
 ${canEdit?`<form data-form="invite"><label>Full name<input name="name" required maxlength="100"></label>
 <label>Work email<input name="email" type="email" required></label><label>Role<select name="role">${role(roles.find(x=>x.startsWith('PROPERTY_')))}</select></label>
 ${manager()}<button>Create invite link</button></form>`:''}</article>
 ${users.map(u=>`<details><summary>${e(u.display_name)} · ${e(u.role)}<small>${u.pending?'Invitation pending':u.active?'Active':'Disabled'} · Reports to ${person(u.reports_to)}</small></summary>
 ${canEdit?`<form data-form="user"><input type="hidden" name="user" value="${e(u.id)}">
 ${u.id===self||u.pending?'':`<label>Role<select name="role">${role(u.role)}</select></label>${manager(u.reports_to,u.id)}
 <label>Access<select name="active">${options([['yes','Active'],['no','Disabled']],u.active?'yes':'no')}</select></label><button value="edit">Save access</button>`}
 <button class="alt" value="revoke">${u.pending?'Cancel invite':'Revoke all sessions'}</button></form>`:''}</details>`).join('')}
 <article><h2>Teams</h2>${canEdit?`<form data-form="team"><label>Team name<input name="name" required></label>${manager()}<button>Add team</button></form>`:''}</article>
 ${teams.map(g=>`<article><h3>${e(g.name)}</h3><p>Manager: ${person(g.manager_id)} · Members: ${g.members.map(person).join(', ')||'None'}</p>
 ${canEdit?`<form data-form="member"><input type="hidden" name="team" value="${e(g.id)}"><label>Member<select name="user">${options(people)}</select></label><button value="join">Add member</button><button class="alt" value="leave">Remove member</button></form>`:''}</article>`).join('')}`;
 for(const action of ['invite','team','member','user'])use(action,async(v,form,b)=>{
  if(action==='user'&&!window.confirm(b.value==='edit'?'Apply these access changes?':'Revoke access tokens now?'))return;
  if('manager' in v)v.manager=v.manager||null;
  if('active' in v)v.active=v.active==='yes';
  if(action==='member')v.join=b.value==='join';
  const body=action==='user'&&b.value==='revoke'?{action:'revoke',user:v.user}:{...v,action:action==='user'?'edit':action};
  const result=await api('team',body);
  if(result.token){
   const url=location.origin+'/desk.html#'+result.token;
   panel.innerHTML=`<article><h2>Single-use invitation</h2><p>Share privately with the intended person. Expires in 24 hours. No email was sent.</p><label>Private link<input readonly value="${e(url)}"></label><button data-do="back">Done</button></article>`;
   use('back',refresh);return;
  }
  await refresh();notify('Saved.');
 });
}

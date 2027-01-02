export default async function inbox({panel,esc:e,api,use,refresh,notify}){
 const {items}=await api('inbox',{action:'sync'});
 const format=d=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Dubai'}).format(new Date(d));
 panel.innerHTML=`<article><h2>Follow-ups · Dubai time</h2><div class="row"><span>${items.filter(n=>!n.read_at).length} unread in the first 100 open reminders</span><button class="alt" data-do="sync">Refresh</button></div></article>
 ${items.map(n=>`<article><small>${n.kind==='escalation'?'Team escalation · ':''}${e(n.timing)} · ${format(n.due_at)}</small>
 <h3>${e(n.title)} · ${e(n.name)}</h3>${n.read_at?'<small>Read</small>':`<button data-do="read" data-id="${e(n.id)}">Mark read</button>`}</article>`).join('')||'<article>No reminders due.</article>'}`;
 use('sync',refresh);
 use('read',async b=>{await api('inbox',{action:'read',id:b.dataset.id});await refresh();notify('Marked read. The task stays open.');});
}

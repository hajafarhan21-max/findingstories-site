export async function choose(ctx,resource,label,body,choices,selected){
 const {panel,esc:e,options,api,use}=ctx;
 const load=async q=>{
  const {items,limited}=await api(resource,null,{q});
  panel.innerHTML=`<article><form data-form="search"><label>Lead name or number<input type="search" name="q" value="${e(q)}" maxlength="80"></label><button class="alt">Search</button></form>
  ${limited?'<p>Showing 100 results. Narrow the search.</p>':''}</article>
  ${items.length?`<article><form data-form="choose"><label>Lead<select name="lead">${options(items.map(x=>[x.id,'#'+x.lead_number+' · '+x.name]),selected)}</select></label>
  ${choices||''}<button>${e(label)}</button></form></article>`:'<p>No matching leads in your scope.</p>'}<section id="result"></section>`;
 };
 use('search',v=>load(v.q));use('choose',async v=>{const out=panel.querySelector('#result');out.replaceChildren();await body(v,out);});
 await load('');
}

// Interactive layer for the Florence-style pages. Every page still reads and submits without it.
const calm=typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const all=(selector,root=document)=>[...root.querySelectorAll(selector)];
const aed=value=>`AED ${Math.round(value).toLocaleString('en-US')}`;

/** "About 5 to 7 months away", worked out from the developer's own target and today's date. Past dates say nothing. */
export function timeToHandover(from,to,now=new Date()){
  const months=value=>{const [year,month]=value.split('-').map(Number);return (year-now.getFullYear())*12+month-1-now.getMonth()};
  const last=months(to);if(!Number.isFinite(last)||last<0)return '';
  const first=Math.max(0,months(from));
  if(last===0)return 'Due this month';
  if(last<=18)return first===last?`About ${last} month${last===1?'':'s'} away`:first===0?`Due within ${last} month${last===1?'':'s'}`:`About ${first} to ${last} months away`;
  const years=last/12;return `About ${Number.isInteger(Math.round(years*2)/2)?Math.round(years):Math.round(years*2)/2} years away`;
}
/** Stage amounts for a home price. */
export const stageAmount=(price,percent,months)=>({amount:price*percent/100,monthly:months?price*percent/100/months:null});

function countdowns(){for(const element of all('[data-handover-from]')){const text=timeToHandover(element.dataset.handoverFrom,element.dataset.handoverTo);if(!text)continue;element.textContent=element.matches('.fx-countdown')?`${text}, going by the developer’s target.`:text;element.hidden=false}}

function calculators(){for(const root of all('[data-calculator]')){const input=root.querySelector('[data-price-input]');input.addEventListener('input',()=>{const price=Number(input.value);root.querySelector('[data-price-output]').textContent=aed(price);for(const stage of all('[data-percent]',root)){const {amount,monthly}=stageAmount(price,Number(stage.dataset.percent),Number(stage.dataset.months));stage.querySelector('[data-amount]').textContent=aed(amount);const each=stage.querySelector('[data-monthly]');if(each)each.textContent=`${aed(monthly)} a month`}})}}

function requests(){document.addEventListener('click',event=>{const link=event.target.closest('[data-request]');const form=document.querySelector('#enquire form');if(!link||!form)return;const wanted=form.querySelector('[data-request-field]');const home=form.querySelector('[data-home-field]');if(wanted&&[...wanted.options].some(option=>option.text===link.dataset.request))wanted.value=link.dataset.request;if(home&&link.dataset.home)home.value=link.dataset.home;const details=form.querySelector('[data-request-details]');if(details&&(wanted?.value||home?.value))details.open=true})}

function viewer(){
  const shots=all('[data-shot]');if(!shots.length||typeof HTMLDialogElement==='undefined')return;
  const dialog=document.createElement('dialog');dialog.className='viewer';dialog.setAttribute('aria-label','Image viewer');
  dialog.innerHTML='<output aria-live="polite"></output><img alt=""><p></p><button type="button" data-close aria-label="Close">✕</button><button type="button" data-prev aria-label="Previous image">←</button><button type="button" data-next aria-label="Next image">→</button>';
  document.body.append(dialog);let index=0;const image=dialog.querySelector('img');
  const show=next=>{index=(next+shots.length)%shots.length;const source=shots[index].querySelector('img');image.src=source.src;image.alt=source.alt;dialog.querySelector('p').textContent=source.alt;dialog.querySelector('output').textContent=`${index+1} of ${shots.length}`};
  shots.forEach((shot,position)=>shot.addEventListener('click',()=>{show(position);dialog.showModal()}));
  dialog.querySelector('[data-close]').addEventListener('click',()=>dialog.close());dialog.querySelector('[data-prev]').addEventListener('click',()=>show(index-1));dialog.querySelector('[data-next]').addEventListener('click',()=>show(index+1));
  dialog.addEventListener('keydown',event=>{if(event.key==='ArrowLeft')show(index-1);if(event.key==='ArrowRight')show(index+1)});
  let start=null;image.addEventListener('pointerdown',event=>{start=event.isPrimary?event.clientX:null});image.addEventListener('pointerup',event=>{if(start===null)return;const moved=event.clientX-start;start=null;if(Math.abs(moved)>50)show(index+(moved<0?1:-1))});image.addEventListener('dragstart',event=>event.preventDefault());
}

function slides(){
  const root=document.querySelector('[data-slides]');if(!root)return;
  const frames=[...root.children],notes=all('[data-slide-note]'),dots=all('[data-slide-to]'),pause=document.querySelector('[data-slide-pause]');let current=0,timer=null,playing=!calm;
  const show=next=>{current=(next+frames.length)%frames.length;frames.forEach((frame,index)=>{frame.classList.toggle('is-current',index===current);frame.toggleAttribute('aria-hidden',index!==current)});notes.forEach((note,index)=>{note.hidden=index!==current});dots.forEach((dot,index)=>{if(index===current)dot.setAttribute('aria-current','true');else dot.removeAttribute('aria-current')})};
  const run=()=>{window.clearInterval(timer);if(playing&&!document.hidden)timer=window.setInterval(()=>show(current+1),6500);pause.textContent=playing?'❚❚':'▶';pause.setAttribute('aria-label',playing?'Pause the slideshow':'Play the slideshow')};
  dots.forEach((dot,index)=>dot.addEventListener('click',()=>{show(index);run()}));pause.addEventListener('click',()=>{playing=!playing;run()});document.addEventListener('visibilitychange',run);run();
}

function calendar(){const root=document.querySelector('[data-calendar]');if(!root)return;const list=root.querySelector('ol'),buttons=all('[data-year]',root);buttons.forEach(button=>button.addEventListener('click',()=>{buttons.forEach(item=>item.setAttribute('aria-pressed',String(item===button)));for(const item of all('[data-year-item]',root))item.hidden=Boolean(button.dataset.year)&&item.dataset.yearItem!==button.dataset.year;list.scrollTo({left:0})}))}

function pageNav(){
  const nav=document.querySelector('[data-page-nav]');if(!nav||!('IntersectionObserver' in window))return;
  const links=all('a[href^="#"]:not([data-request])',nav);const byId=new Map(links.map(link=>[link.hash.slice(1),link]));
  const watcher=new window.IntersectionObserver(entries=>{for(const entry of entries)if(!entry.isIntersecting)byId.get(entry.target.id).removeAttribute('aria-current');else{links.forEach(link=>link.removeAttribute('aria-current'));const link=byId.get(entry.target.id);link.setAttribute('aria-current','true');const row=link.parentElement;row.scrollTo({left:link.offsetLeft-row.clientWidth/2+link.offsetWidth/2,behavior:calm?'auto':'smooth'})}},{rootMargin:'-30% 0px -60%'});
  for(const id of byId.keys()){const section=document.getElementById(id);if(section)watcher.observe(section)}
}

function shortlist(){
  const key='fs_shortlist',root=document.querySelector('[data-shortlist]');if(!root)return;
  const read=()=>{try{const saved=JSON.parse(window.localStorage.getItem(key)||'[]');return Array.isArray(saved)?saved.filter(item=>item?.slug&&item?.name&&/^[a-z0-9-]+$/.test(item.slug)):[]}catch{return []}};
  const write=items=>{try{window.localStorage.setItem(key,JSON.stringify(items))}catch{/* Private browsing: the list lasts for this page only. */}};
  let items=read();const panel=root.querySelector('.shortlist-panel'),toggle=root.querySelector('[data-shortlist-toggle]');
  const open=value=>{panel.hidden=!value;toggle.setAttribute('aria-expanded',String(value))};
  const render=()=>{
    root.hidden=!items.length;if(!items.length)open(false);root.querySelector('[data-shortlist-count]').textContent=items.length;
    panel.querySelector('ul').replaceChildren(...items.map(({slug,name})=>{const row=document.createElement('li'),link=document.createElement('a'),remove=document.createElement('button');link.href=slug==='azizi-florence'?'/azizi-florence':`/projects/${slug}`;link.textContent=name;remove.type='button';remove.textContent='✕';remove.setAttribute('aria-label',`Remove ${name}`);remove.addEventListener('click',()=>change(slug,name));row.append(link,remove);return row}));
    panel.querySelector('[data-shortlist-ask]').href=root.dataset.whatsapp+encodeURIComponent(`Hi Finding Stories, please send me today’s prices and availability for: ${items.map(item=>item.name).join(', ')}.`);
    for(const button of all('[data-save]')){const saved=items.some(item=>item.slug===button.dataset.save);button.setAttribute('aria-pressed',String(saved));button.querySelector('span').textContent=saved?'♥':'♡';const label=button.querySelector('b');if(label)label.textContent=saved?'Saved to my shortlist':'Save to my shortlist';else button.setAttribute('aria-label',saved?`Remove ${button.dataset.saveName} from my shortlist`:`Save ${button.dataset.saveName} to my shortlist`)}
  };
  const change=(slug,name)=>{items=items.some(item=>item.slug===slug)?items.filter(item=>item.slug!==slug):[...items,{slug,name}];write(items);render()};
  document.addEventListener('click',event=>{const button=event.target.closest('[data-save]');if(button)change(button.dataset.save,button.dataset.saveName);else if(!panel.hidden&&event.target.isConnected&&!root.contains(event.target))open(false)});
  toggle.addEventListener('click',()=>open(panel.hidden));document.addEventListener('keydown',event=>{if(event.key==='Escape')open(false)});render();
}

function copyLinks(){for(const button of all('[data-copy-link]'))button.addEventListener('click',async()=>{try{await window.navigator.clipboard.writeText(button.dataset.copyLink);button.textContent='Link copied'}catch{button.textContent=button.dataset.copyLink}})}

/** Only content below the first screen waits to appear, so nothing visible on arrival is ever hidden. */
function reveal(){
  if(calm||!('IntersectionObserver' in window))return;
  const targets=all('.fx-heading,.fx-units article,.fx-gallery .fx-shot,.fx-files a,.fx-timeline li,.fx-calendar,.project-card,.link-card,.fx-overview>div:first-child,.fx-panel,.fx-stage li').filter(item=>item.getBoundingClientRect().top>window.innerHeight);
  const watcher=new window.IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting||entry.boundingClientRect.top<0){entry.target.classList.replace('fx-wait','fx-in');watcher.unobserve(entry.target)}},{rootMargin:'0px 0px -6%'});
  for(const item of targets){item.classList.add('fx-wait');watcher.observe(item)}
}

if(typeof document!=='undefined')for(const start of [countdowns,calculators,requests,viewer,slides,calendar,pageNav,shortlist,copyLinks,reveal])start();

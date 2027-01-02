const token=location.hash.slice(1),root=document.querySelector('[data-book]'),status=document.querySelector('.book-status');
const QUESTIONS={budget:'What budget are you working with?',payment_method:'Would you pay in cash or with a mortgage?',purchase_timeline:'When would you like to buy?'};
const format=(value,options,timeZone='Asia/Dubai')=>new Intl.DateTimeFormat('en-GB',{timeZone,...options}).format(new Date(value));
const day=value=>format(value,{weekday:'long',day:'numeric',month:'long'}).replace(',','');
const clock=(value,zone)=>format(value,{hour:'numeric',minute:'2-digit',hour12:true},zone).toUpperCase();
const here=Intl.DateTimeFormat().resolvedOptions().timeZone;
// Only shown when the visitor's clock differs from Dubai's.
const local=value=>here&&format(value,{dateStyle:'short',timeStyle:'short'})!==format(value,{dateStyle:'short',timeStyle:'short'},here)?`${format(value,{weekday:'long'},here)}, ${clock(value,here)} where you are`:'';

function el(tag,properties={},...children){const node=Object.assign(document.createElement(tag),properties);node.append(...children.filter(child=>child||child===0));return node;}
const button=(text,onclick,className='button button-dark')=>el('button',{type:'button',className,textContent:text,onclick});
function say(text,kind=''){status.textContent=text;status.dataset.kind=kind;}

async function call(action,data={},done=''){
  const buttons=[...document.querySelectorAll('.book button')];buttons.forEach(item=>{item.disabled=true;});say('One moment…');
  try{
    const response=await fetch('/api/acquisition?route=booking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,token,...data})});
    const body=await response.json();
    if(body.view)render(body);else if(action==='state')root.replaceChildren();
    say(response.ok?done:body.error||'Something went wrong. Please try again.',response.ok?(done?'done':''):'error');
    if(done||!response.ok)status.scrollIntoView({block:'center'});
  }catch{say('We could not reach the site. Please check your connection and try again.','error');}
  finally{buttons.forEach(item=>{item.disabled=false;});}
}

const select=(name,label,choices)=>el('label',{},label,el('select',{name,required:true},el('option',{value:'',textContent:'Please choose'}),...choices.map(value=>el('option',{value,textContent:value}))));
const values=form=>Object.fromEntries([...new FormData(form)].filter(([,value])=>String(value).trim()));
function form(onsubmit,...children){const node=el('form',{},...children);node.addEventListener('submit',event=>{event.preventDefault();onsubmit(values(node));});return node;}

function questions(state){
  const email=!state.has_email&&el('label',{},'Your email, for the confirmation (optional)',el('input',{name:'email',type:'email',autocomplete:'email'}));
  return form(data=>call('answers',data),...state.missing.map(name=>select(name,QUESTIONS[name],state.choices[name])),email,el('button',{className:'button button-dark',textContent:'Continue'}));
}

function timePicker(state){
  const box=el('div'),days=[...new Set(state.times.map(day))];let chosen='',picked=days[0];
  if(!days.length)return el('p',{textContent:'All call times this week are taken. Please message us on WhatsApp and we will find one for you.'});
  const details=el('div',{},el('label',{},'After the call, how would you like to meet?',el('select',{name:'prefers'},...['Not sure yet','Google Meet','In person'].map(value=>el('option',{value,textContent:value})))),
    !state.has_email&&el('label',{},'Your email, for the confirmation (optional)',el('input',{name:'email',type:'email',autocomplete:'email'})),
    el('label',{},'Anything Farhan should know first? (optional)',el('textarea',{name:'note',maxLength:500})));
  const chosenText=el('p',{className:'book-note'}),confirm=el('button',{className:'button button-gold',textContent:'Book this call',disabled:true});
  const draw=()=>{
    box.replaceChildren(el('div',{className:'book-days'},...days.map(value=>{const item=button(value,()=>{picked=value;draw();},'');item.setAttribute('aria-pressed',String(value===picked));return item;})),
      el('div',{className:'book-times'},...state.times.filter(value=>day(value)===picked).map(value=>{const item=button(clock(value),()=>{chosen=value;draw();},'');item.setAttribute('aria-pressed',String(value===chosen));return item;})));
    confirm.disabled=!chosen;const away=chosen&&local(chosen);chosenText.textContent=chosen?`${day(chosen)}, ${clock(chosen)} Dubai time${away?` (${away})`:''}`:'Times are in Dubai time.';
  };draw();
  return form(async({email,...data})=>{if(email)await call('answers',{email});await call('book',{...data,time:chosen},'Your call is booked.');},box,details,chosenText,confirm);
}

function bookingCard(booking,who){
  const away=local(booking.starts_at),meet=booking.mode==='google_meet';
  return el('div',{className:'book-card'},el('strong',{textContent:`${day(booking.starts_at)}, ${clock(booking.starts_at)}`}),el('p',{className:'book-note',textContent:`Dubai time${away?` (${away})`:''}`}),
    el('p',{},booking.kind==='call'?(who==='client'?'Farhan will phone you on the number you gave us.':'Phone call'):meet?el('a',{href:booking.place,className:'book-link',textContent:'Join on Google Meet',rel:'noopener'}):`Where: ${booking.place}`));
}

function clientView(state){
  const parts=[el('h1',{textContent:state.booking?`Your ${state.booking.kind} with Farhan`:`Hello${state.name?` ${state.name}`:''}`})];
  if(state.booking){
    parts.push(bookingCard(state.booking,'client'),el('p',{textContent:'It is a conversation about what you need. You will not be asked to pay or sign anything.'}),el('div',{className:'book-actions'},button(`Cancel this ${state.booking.kind}`,()=>call('cancel',{},`Your ${state.booking.kind} is cancelled.`),'book-link')));
    if(state.booking.kind==='call')parts.push(el('details',{},el('summary',{textContent:'Choose a different time'}),timePicker(state)));
  }else if(!state.buyer)parts.push(el('p',{textContent:'We have your enquiry and Farhan will look at it personally. Please message us on WhatsApp if anything changes.'}));
  else if(state.missing.length)parts.push(el('p',{textContent:'A few short questions, so your call is useful from the first minute.'}),questions(state));
  else if(state.qualified)parts.push(el('p',{textContent:'Please choose a time for a short call with Farhan, about 15 to 20 minutes. It is a conversation about what you need. You will not be asked to pay or sign anything.'}),timePicker(state));
  else parts.push(el('p',{textContent:'Thank you. You are planning a little ahead, so there is no rush. Farhan has your answers. When you are ready to buy within a month, update your timing here and choose a call time.'}),form(data=>call('answers',data),select('purchase_timeline','My timing has changed',state.choices.purchase_timeline),el('button',{className:'button button-dark',textContent:'Update'})));
  if(state.buyer&&state.answers.length)parts.push(el('h2',{textContent:'Common questions'}),...state.answers.map(item=>el('details',{},el('summary',{textContent:item.q}),el('p',{textContent:item.a}))),el('p',{className:'book-note',textContent:'General information for Dubai, not financial or legal advice.'}));
  if(state.buyer)parts.push(el('h2',{textContent:'Ask Farhan a question'}),form(data=>call('question',data,'Thank you. Farhan has your question and will reply to you.'),el('label',{},'Your question',el('textarea',{name:'note',required:true,minLength:3,maxLength:500})),el('button',{className:'button',textContent:'Send question'})));
  parts.push(el('p',{className:'book-note',style:'margin-top:34px'},state.stopped?'You will not get further emails from us, except about a call or meeting you book.':button('Stop emails about this enquiry',()=>call('stop',{},'Done. We will not email you again, except about a call or meeting you book.'),'book-link')));
  return parts;
}

function ownerView(state){
  const {client,booking}=state,line=(label,value)=>value&&el('p',{textContent:`${label}: ${value}`});
  const mode=el('select',{name:'mode'},el('option',{value:'google_meet',textContent:'Google Meet'}),el('option',{value:'in_person',textContent:'In person'}));
  const place=el('input',{name:'place',required:true,maxLength:200,value:state.meet_link}),placeLabel=el('label',{},'Google Meet link',place);
  mode.addEventListener('change',()=>{const meet=mode.value==='google_meet';placeLabel.firstChild.textContent=meet?'Google Meet link':'Meeting place';place.value=meet?state.meet_link:'';});
  const tell=client.has_email?'The client has been emailed.':'The client gave no email, so please tell them yourself.';
  return [el('h1',{textContent:client.name}),el('div',{className:'book-card'},el('p',{},el('a',{href:`tel:${client.phone}`,className:'book-link',textContent:client.phone})),line('Budget',client.budget),line('Payment',client.payment_method),line('Wants to buy',client.purchase_timeline),line('Note',client.note)),
    booking?bookingCard(booking,'owner'):el('p',{textContent:'Nothing is booked at the moment.'}),
    el('div',{className:'book-actions'},booking?.kind==='call'&&button('They did not answer',()=>call('no_answer',{},client.has_email?'The client has been offered new times.':tell),'button'),booking&&button(`Cancel the ${booking.kind}`,()=>call('cancel',{},`Cancelled. ${tell}`),'button')),
    el('h2',{textContent:booking?.kind==='meeting'?'Move the meeting':'Book the meeting'}),
    form(({date,hour,...data})=>call('meeting',{...data,time:`${date}T${hour}:00+04:00`},`The meeting is booked. ${tell}`),el('label',{},'Day',el('input',{name:'date',type:'date',required:true})),el('label',{},'Time (Dubai)',el('input',{name:'hour',type:'time',required:true})),el('label',{},'How',mode),placeLabel,el('button',{className:'button button-gold',textContent:'Book and tell the client'}))];
}

function render(state){root.replaceChildren(...(state.view==='owner'?ownerView(state):clientView(state)).filter(Boolean));}
if(token)call('state');else say('Please open this page from the link we sent you.','error');

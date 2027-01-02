/** After an enquiry, offers the private page where the visitor can choose a call time. Shown only when the site sends one. */
export function showNextStep(status,body){
  if(!/^\/book#[\w.-]+$/.test(body?.next_url||''))return;
  const link=document.createElement('a');
  link.href=body.next_url;link.className='button button-gold';link.style.marginTop='14px';link.textContent='Choose a time for your call';
  status.append(document.createElement('br'),link);
}

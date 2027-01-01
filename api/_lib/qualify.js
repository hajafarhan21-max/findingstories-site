const schema = {
  type: 'object', additionalProperties: false,
  properties: {
    lead_score: { type: 'integer', minimum: 0, maximum: 100 },
    temperature: { type: 'string', enum: ['Hot', 'Warm', 'Cold'] },
    qualification_summary: { type: 'string' }, requirement_summary: { type: 'string' },
    missing_information: { type: 'array', items: { type: 'string' } }, next_action: { type: 'string' },
    whatsapp_follow_up_draft: { type: 'string' }, call_opener: { type: 'string' }
  }, required: ['lead_score','temperature','qualification_summary','requirement_summary','missing_information','next_action','whatsapp_follow_up_draft','call_opener']
};

export async function qualifyLead(lead) {
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not configured');
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
      instructions: `You qualify UAE real-estate advisory leads. Base every statement only on supplied lead data. Never invent prices, inventory, discounts or availability; never guarantee ROI or appreciation. Score intent, completeness, budget readiness and timeline. Treat acquisition_signals as transparent observed intent (project/price enquiry, repeat visit, comparison, payment-plan interest, WhatsApp click, meeting or site-visit request), never as proof of ability to buy. Temperature must exactly follow score: Hot 75-100, Warm 45-74, Cold 0-44. Do not choose calendar dates; the server schedules follow-up. Draft concise, respectful follow-up with no unverified claims.`,
      input: JSON.stringify(lead), text: { format: { type: 'json_schema', name: 'lead_qualification', strict: true, schema } }
    })
  });
  if (!response.ok) throw new Error(`OpenAI qualification failed (${response.status})`);
  const data = await response.json();
  const output = data.output_text || data.output?.flatMap(item => item.content || []).find(item => item.type === 'output_text')?.text;
  const result = JSON.parse(output);
  return result;
}

export function fallback(lead) {
  const filled = ['country_of_residence','purpose','budget','property_type','bedrooms','preferred_areas','payment_method','purchase_timeline','owns_uae_property'].filter(k => lead[k]);
  const observed=new Set(lead.acquisition_signals||[]);const intent=Math.min(25,[['project_page_enquiry',6],['price_page_enquiry',5],['repeated_visit',3],['property_comparison',4],['payment_plan_interest',4],['whatsapp_click',5],['meeting_request',8],['site_visit_request',10]].reduce((sum,[key,points])=>sum+(observed.has(key)?points:0),0));
  const timeline=/immediate|30 day|[01].?3 month/i.test(lead.purchase_timeline||'')?12:/3.?6 month/i.test(lead.purchase_timeline||'')?7:0;
  const contactability=(lead.phone?8:0)+(lead.email?3:0)+(lead.preferred_contact_method?2:0);
  const discovery=(lead.acquisition_project?5:0)+(lead.budget_intent?3:0)+(lead.bedroom_intent?2:0);
  const score = Math.min(100, 9 + filled.length * 4 + timeline + contactability + discovery + intent);
  const missing = ['email','country_of_residence','budget','preferred_areas','payment_method','purchase_timeline'].filter(k => !lead[k]);
  return { lead_score: score, temperature: score >= 75 ? 'Hot' : score >= 45 ? 'Warm' : 'Cold', qualification_summary: 'Deterministic fallback qualification; AI review was unavailable.', requirement_summary: [lead.purpose, lead.property_type, lead.budget].filter(Boolean).join(' · ') || 'Initial enquiry', missing_information: missing, next_action: 'Review the captured requirement and contact the lead with consent.', whatsapp_follow_up_draft: `Hello ${lead.name}, thank you for contacting Finding Stories. May we arrange a brief call to understand your UAE property requirement?`, call_opener: `Hello ${lead.name}, this is Finding Stories following up on your property enquiry.` };
}

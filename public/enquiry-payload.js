// /api/leads rejects any field it does not know, so visitor answers must be mapped here before they are sent.
const DIRECT_FIELDS=['name','phone','email','country_of_residence','purpose','budget','property_type','bedrooms','preferred_areas','payment_method','purchase_timeline','owns_uae_property','preferred_contact_method','website'];
const RENAMED_FIELDS={preferred_area:'preferred_areas',timeline:'purchase_timeline',preferred_communication:'preferred_contact_method'};
const HANDLED_FIELDS=new Set([...DIRECT_FIELDS,...Object.keys(RENAMED_FIELDS),'consent','enquiry_type','additional_requirements','project','acquisition_project']);
// Free-text answers longer than their column move into the requirement text instead of failing the enquiry.
const COLUMN_LIMITS={country_of_residence:100,purpose:80,budget:100,property_type:100,bedrooms:50,preferred_areas:300,payment_method:50,purchase_timeline:100,owns_uae_property:30,preferred_contact_method:30};
const MAX_REQUIREMENTS=1500;
const label=key=>key.replaceAll('_',' ').replace(/^./,letter=>letter.toUpperCase());

export function formValues(form){
  const data=new FormData(form),values={};
  for(const key of new Set(data.keys()))values[key]=data.getAll(key).map(String).filter(Boolean).join(', ');
  return values;
}

/** Contact and buying fields go to their own columns. Every other answer is kept, labelled, in the requirement text. */
export function enquiryFields(values){
  const fields={};
  for(const key of DIRECT_FIELDS)if(values[key]!==undefined)fields[key]=values[key];
  for(const [from,to] of Object.entries(RENAMED_FIELDS))if(values[from])fields[to]=values[from];
  const message=`${values.enquiry_type||'property_enquiry'}${values.additional_requirements?`: ${values.additional_requirements}`:''}`;
  const details=Object.entries(values).filter(([key,value])=>value&&!HANDLED_FIELDS.has(key)).map(([key,value])=>`${label(key)}: ${value}`);
  for(const [key,limit] of Object.entries(COLUMN_LIMITS))if(fields[key]?.length>limit){details.unshift(`${label(key)}: ${fields[key]}`);delete fields[key];}
  return {...fields,consent:Boolean(values.consent),additional_requirements:[message,...details].join(' | ').slice(0,MAX_REQUIREMENTS)};
}

export function enquiryErrorMessage(body){
  if(body?.fields?.phone)return 'Please enter your mobile number with its country code, for example +971.';
  return body?.error||'Please review your details.';
}

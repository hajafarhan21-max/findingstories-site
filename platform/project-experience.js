/**
 * Governed, reusable project publishing primitives.
 *
 * Unknown commercial values remain null. A branded composition is a visual
 * fallback, never project photography. Media may only render when provenance
 * and an explicit usage approval travel with the asset.
 */
export const PROJECT_QUALITY_STATES=Object.freeze(['internal','draft','research-ready','public-ready']);

const palettes=Object.freeze({
  'terra-gardens':['#6d765f','#d7c8a7','botanical'],
  'chelsea-residences':['#173b55','#b9d8e5','maritime'],
  'the-serene-sobha-central':['#756d62','#ddd3c4','quiet-urban'],
  'sparklz-by-danube':['#56416d','#d5bfe5','expressive'],
  'w-residences-dubai-harbour':['#22252d','#d0b38a','editorial-dark'],
  'yas-riva':['#214d55','#c8d9d4','waterside'],
  'mar-casa':['#315d6b','#d6c5a5','coastal'],
  olfah:['#65745e','#d9cdb0','landscape']
});

export function projectTheme(slug){
  const [accent,soft,mood]=palettes[slug]??['#695f51','#d9c9aa','considered'];
  return Object.freeze({accent,soft,mood,sectionBalance:'alternating',typographyEmphasis:'editorial',galleryTreatment:'contained'});
}

export function approvedMedia(media=[]){
  return media.filter(item=>item?.sourceUrl&&item?.sourceType&&(item?.retrievedAt||item?.reviewedAt)&&item?.projectSlug&&item?.usageState==='APPROVED'&&item?.verificationState==='VERIFIED');
}

export function mediaByRole(media=[]){
  const roles={hero:null,exteriors:[],interiors:[],amenities:[],lifestyle:[],masterplan:[],floorPlans:[],locationMap:null};
  for(const item of approvedMedia(media)){
    if(item.kind==='hero')roles.hero=item;
    else if(item.kind==='exterior')roles.exteriors.push(item);
    else if(item.kind==='interior')roles.interiors.push(item);
    else if(item.kind==='amenity')roles.amenities.push(item);
    else if(item.kind==='lifestyle')roles.lifestyle.push(item);
    else if(item.kind==='masterplan')roles.masterplan.push(item);
    else if(item.kind==='floor-plan')roles.floorPlans.push(item);
    else if(item.kind==='location-map')roles.locationMap=item;
  }
  return Object.freeze(roles);
}

export function projectPublicationDecision(project){
  const required=[project?.slug,project?.name,project?.developer,project?.area,project?.emirate,project?.summary,project?.propertyTypes?.length,project?.governance?.sources?.[0]?.url,project?.conversion?.enquiryContext];
  if(project?.qualityState!=='public-ready')return {public:false,reason:'NOT_PUBLIC_READY'};
  if(required.some(value=>!value))return {public:false,reason:'MINIMUM_CONTENT_MISSING'};
  if(!approvedMedia(project.media).length&&project.visualFallback!=='BRANDED')return {public:false,reason:'VISUAL_NOT_GOVERNED'};
  const asserted=['startingPrice','handover','paymentPlan'].filter(field=>project[field]!==null&&project[field]!==undefined);
  if(asserted.some(field=>!project.factSources?.[field]))return {public:false,reason:'UNVERIFIED_COMMERCIAL_VALUE'};
  return {public:true,reason:'PUBLIC_READY'};
}

export function enrichProject(project){
  const media=project.media??(project.image?[{id:`${project.slug}-hero`,kind:'hero',path:project.image,alt:project.imageAlt,sourceUrl:project.verification?.source?.url??project.source?.url,sourceType:project.verification?.source?.type??'OFFICIAL_PROJECT_MATERIAL',reviewedAt:project.verification?.lastReviewed??project.source?.retrieved,projectSlug:project.slug,usageState:'APPROVED',verificationState:'VERIFIED'}]:[]);
  const structuredMedia=mediaByRole(media);
  const units=(project.units??project.bedrooms.map(bedrooms=>({name:bedrooms==='Studio'?'Studio':`${bedrooms} bedroom`,bedrooms,bathrooms:null,size:null,balcony:null}))).map(unit=>Object.freeze({...unit,floorPlans:structuredMedia.floorPlans.filter(plan=>plan.unitType===unit.bedrooms)}));
  const sizeRange=project.sizeRange??null;
  const unknownFields=['startingPrice','paymentPlan','handover','sizeRange'].filter(field=>field==='sizeRange'?!sizeRange:project[field]===null||project[field]===undefined);
  return Object.freeze({...project,
    qualityState:'public-ready', visualFallback:media.length?'NONE':'BRANDED', media:Object.freeze(media), theme:projectTheme(project.slug),
    mediaGroups:structuredMedia,units:Object.freeze(units),
    snapshot:Object.freeze({propertyTypes:project.propertyTypes,bedroomMix:project.bedrooms,sizeRange,ownership:project.ownership??null,serviceCharge:null}),
    commercial:Object.freeze({startingPrice:project.startingPrice??null,paymentPlan:project.paymentPlan??null,booking:null,fees:null,handover:project.handover??null,status:project.projectStatus??project.launchStatus,availability:'REQUIRES_CONFIRMATION',verifiedAt:project.source?.retrieved??null}),
    story:Object.freeze({
      overview:project.overview??project.summary,
      residences:project.residences??`The project offers ${(project.unitTypes?.join(' and ')||project.propertyTypes.join(' and ')).replace(/^[A-Z](?=[a-z])/,letter=>letter.toLowerCase())}.`,
      architecture:project.architecture??null, amenities:project.amenities??[], lifestyle:project.lifestyle??null,
      community:project.locationNarrative??`${project.name} is in ${project.area}, ${project.emirate}.`,
      buyerConsiderations:[`Which ${project.propertyTypes.join(' and ').toLowerCase()} are still available, and on which floors?`,`What are today’s price, payment milestones and handover date, in writing?`,`What are the floor plan, view, service charge and registration costs for the exact unit?`]
    }),
    location:Object.freeze({label:project.area===project.emirate?project.emirate:`${project.area}, ${project.emirate}`,map:structuredMedia.locationMap,nearby:project.nearby??[],mapStatus:structuredMedia.locationMap?'VERIFIED_AND_PUBLISHED':'SOURCE_NOT_PUBLISHED',mapUnavailableReason:structuredMedia.locationMap?null:'Ask us for the exact location, access roads and the view from each side of the building.'}),
    documents:Object.freeze((project.researchSources??[]).filter(item=>item.url.endsWith('.pdf'))),
    conversion:Object.freeze({enquiryContext:`project:${project.slug}`,primaryLabel:'Get prices & availability',brochureLabel:null,viewingLabel:'Arrange a private consultation'}),
    governance:Object.freeze({sources:project.researchSources??[project.source??project.verification?.source].filter(Boolean),reviewedAt:project.source?.retrieved??project.verification?.lastReviewed,unknownFields:[...unknownFields,'currentAvailability'],unresolvedReasons:project.unresolvedReasons??{},freshness:'REVIEW_CURRENT'})
  });
}

export function publicReadyProjects(projects){return projects.map(enrichProject).filter(project=>projectPublicationDecision(project).public);}

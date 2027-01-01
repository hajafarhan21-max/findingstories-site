/**
 * Turns published project facts into what the interactive sections need.
 * Everything here is derived from the verified record. Nothing may be estimated, and wording that
 * cannot be read with certainty returns null so that the section hides.
 */
const QUARTER_MONTHS={1:[1,3],2:[4,6],3:[7,9],4:[10,12]};
const MONTHS=['january','february','march','april','may','june','july','august','september','october','november','december'];
const pad=value=>String(value).padStart(2,'0');

/** "10% down payment · 60% on completion" gives labelled stages. "20/80" gives two shares without inventing their due dates. */
export function paymentStages(plan){
  if(!plan)return null;
  const ratio=plan.trim().match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/);
  if(ratio){
    const shares=ratio.slice(1).map(Number);
    return shares[0]+shares[1]===100?{dated:false,stages:[{percent:shares[0],label:'First share'},{percent:shares[1],label:'Second share'}]}:null;
  }
  const stages=plan.split('·').map(part=>part.trim().match(/^(\d{1,3})%\s+(.+)$/)).map(match=>match&&{percent:Number(match[1]),label:match[2].replace(/^./,letter=>letter.toUpperCase())});
  if(stages.length<2||stages.some(stage=>!stage)||stages.reduce((sum,stage)=>sum+stage.percent,0)!==100)return null;
  return {dated:true,stages:stages.map(stage=>{const months=stage.label.match(/over (\d+) months/i);return months?{...stage,months:Number(months[1])}:stage})};
}

/** First and last month of the developer's published handover wording, as YYYY-MM. */
export function handoverWindow(handover){
  if(!handover||/^completed/i.test(handover))return null;
  const text=handover.replace(/\([^)]*\)/g,'');
  const quarters=[...text.matchAll(/Q([1-4])\s+(20\d\d)/g)].map(([,quarter,year])=>QUARTER_MONTHS[quarter].map(month=>`${year}-${pad(month)}`));
  if(quarters.length)return {from:quarters.map(item=>item[0]).sort()[0],to:quarters.map(item=>item[1]).sort().at(-1),label:quarters.length>1?[...text.matchAll(/Q[1-4]\s+20\d\d/g)].map(String).join(' to '):text.match(/Q[1-4]\s+20\d\d/)[0]};
  const month=text.match(/\b([A-Z][a-z]+)\s+(20\d\d)\b/);const index=month?MONTHS.indexOf(month[1].toLowerCase()):-1;
  if(index>=0){const value=`${month[2]}-${pad(index+1)}`;return {from:value,to:value,label:month[0]}}
  const year=text.match(/\b(20\d\d)\b/);
  return year?{from:`${year[1]}-01`,to:`${year[1]}-12`,label:year[1]}:null;
}

/** Published size of the whole collection. Shown only while the verified text still contains the same number. */
const COLLECTIONS=Object.freeze({'yas-riva':[151,'villas'],'the-wilds-residences':[740,'homes'],'inaura-downtown':[114,'branded residences']});
export function collectionSize(project){
  const entry=COLLECTIONS[project.slug];
  return entry&&new RegExp(`\\b${entry[0]}\\b`).test(`${project.story.overview} ${project.story.residences} ${project.summary}`)?{count:entry[0],noun:entry[1]}:null;
}

/** The construction stage the developer has published, as a position on a three-step line. */
export function stagePosition(project){return {'pre-launch':0,'new-launches':1,'off-plan':1,'under-construction':2,ready:3}[project.statusSlug]??1}

// The same scene delivered twice, or a picture that suits a detail panel better than a full-width opening.
const REPEATED=new Set(['terra-gardens-exterior-3','terra-gardens-lifestyle-2']);
const NOT_AN_OPENER=new Set(['sparklz-by-danube-hero']);
export function photoPlan(project){
  const photos=project.media.filter(item=>['hero','exterior','interior','amenity','lifestyle'].includes(item.kind)&&item.sha256&&!REPEATED.has(item.id));
  const hero=photos.find(item=>item.kind==='hero'&&!NOT_AN_OPENER.has(item.id))??photos.find(item=>item.kind!=='hero')??null;
  const rest=photos.filter(item=>item!==hero);
  const overview=[];
  for(const kind of ['exterior','interior','amenity','lifestyle','hero'])if(overview.length<3){const item=rest.find(photo=>photo.kind===kind);if(item)overview.push(item)}
  for(const item of rest)if(overview.length<3&&!overview.includes(item))overview.push(item);
  // Wide openings lose their subject on a phone, so a taller exterior of the same project stands in there.
  const shape=item=>item.width/item.height;
  const upright=hero&&shape(hero)>1.5?photos.find(item=>item.kind==='exterior'&&shape(item)<1.35)??null:null;
  return {hero,upright,overview,more:rest.filter(item=>!overview.includes(item))};
}

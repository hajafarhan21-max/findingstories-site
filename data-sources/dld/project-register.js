import {streamCsvRows} from './csv.js';

// Header names used by the official DLD projects export and by the Data Dubai
// copy of it. Only these columns are read: sale medians, escrow banks and
// personal or company contact details are ignored on purpose.
const FIELDS=Object.freeze({
  number:['project_number','pn'],name:['project_name','project_name_en','name'],status:['project_status','status'],
  completion:['percent_completed','completion'],completionDate:['completion_date','project_end_date'],
  developerNumber:['developer_number'],units:['no_of_units','total_units'],area:['master_project_en','community','area_name_en']
});
export const PROJECT_HEADER_GROUPS=[FIELDS.number,FIELDS.name,FIELDS.status,FIELDS.developerNumber];

export const REGISTER_SOURCES=Object.freeze({
  dld:{name:'Dubai Land Department projects register',url:'https://data.dubai/',licence:'Open Data Licence',official:true},
  datadubai:{name:'Data Dubai, Continental Club Property, based on Dubai Land Department open data',url:'https://github.com/datadubai/dubai-real-estate-dld',licence:'CC BY 4.0',official:false}
});

// Register project numbers behind each record on the site. Add one only after
// checking the name, developer and community together.
export const SITE_REGISTER_NUMBERS=Object.freeze({
  'terra-gardens':['4160'],'chelsea-residences':['3719'],'sparklz-by-danube':['3611'],'w-residences-dubai-harbour':['3317'],
  eleve:['2965'],'jannat-midtown':['2725'],'park-five':['3343','3344','3496','4051','4052'],'the-wilds-residences':['4377'],
  regalia:['2270'],tria:['2403']
});

// NAME: the registered company carries the brand name. PROJECT: the company is
// a project vehicle, linked to the brand by its projects, so confirm it first.
const developer=(slug,basis,numbers)=>numbers.map(number=>[number,Object.freeze({slug,basis})]);
export const REGISTER_DEVELOPERS=new Map([
  ...developer('emaar','NAME',['1211','1155','555','1237']),...developer('emaar','PROJECT',['984','1038']),
  ...developer('damac','NAME',['1119','1131','954','2117','192','2035','1866','2464','260','907']),...developer('damac','PROJECT',['921','1021']),
  ...developer('sobha-realty','NAME',['966']),...developer('danube','NAME',['1009']),...developer('deyaar','NAME',['15','1336']),
  ...developer('arada','NAME',['1409']),...developer('azizi','NAME',['1002']),...developer('binghatti','NAME',['1051']),
  ...developer('reportage','NAME',['1936','1277']),...developer('aldar','PROJECT',['1656','1657','1658'])
]);

const STATUSES=new Map([['FINISHED','COMPLETED'],['COMPLETED','COMPLETED'],['ACTIVE','OFF_PLAN'],['NOT_STARTED','OFF_PLAN'],['PENDING','OFF_PLAN'],['CANCELLED','CANCELLED'],['CANCELED','CANCELLED']]);
const text=value=>{const trimmed=String(value??'').trim();return trimmed&&trimmed.toLowerCase()!=='null'?trimmed:null};
const number=value=>{const raw=text(value);if(raw===null)return null;const parsed=Number(raw.replaceAll(',',''));return Number.isFinite(parsed)?parsed:null};
export function registerDate(value){
  const raw=text(value);if(!raw)return null;
  const iso=/^(\d{4})-(\d{2})-(\d{2})/.exec(raw),local=/^(\d{2})[-/](\d{2})[-/](\d{4})/.exec(raw);
  const result=iso?`${iso[1]}-${iso[2]}-${iso[3]}`:local?`${local[3]}-${local[2]}-${local[1]}`:null;
  if(!result)return null;const parsed=new Date(`${result}T00:00:00Z`);
  return Number.isNaN(parsed.valueOf())||parsed.toISOString().slice(0,10)!==result?null:result;
}

export function normalizeRegisterProject(row){
  const pick=field=>FIELDS[field].map(name=>text(row[name])).find(Boolean)??null;
  const project={number:pick('number'),name:pick('name'),status:STATUSES.get((pick('status')??'').toUpperCase().replace(/[\s-]+/g,'_'))??'UNKNOWN',registerStatus:pick('status'),
    completion:number(pick('completion')),completionDate:registerDate(pick('completionDate')),developerNumber:pick('developerNumber'),units:number(pick('units')),area:pick('area')};
  return project.number&&project.name?project:null;
}

export async function readProjectRegister(file){
  const projects=new Map();let read=0,rejected=0;
  for await(const row of streamCsvRows(file,{requiredGroups:PROJECT_HEADER_GROUPS})){
    read++;const project=row.error?null:normalizeRegisterProject(row.record);
    if(!project){rejected++;continue}
    projects.set(project.number,project);
  }
  return {projects:[...projects.values()],read,rejected,duplicates:read-rejected-projects.size};
}

const nameKey=value=>value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,' ').trim();

/** Compare the register with the site. The result is for review only and is never read by the page generator. */
export function reviewProjectRegister(projects,siteRecords,{dataThrough,checkedOn,source}){
  const register=REGISTER_SOURCES[source];
  if(!register)throw new Error(`Unknown register source: ${source}`);
  if(registerDate(dataThrough)!==dataThrough||registerDate(checkedOn)!==checkedOn||dataThrough>checkedOn)throw new Error('The data date and check date must be valid YYYY-MM-DD dates, with the data date first');
  const provenance={source:register.name,sourceUrl:register.url,licence:register.licence,officialSource:register.official,dataThrough,checkedOn,publishable:false};
  const byNumber=new Map(projects.map(project=>[project.number,project])),differences=[],notFound=[];
  for(const site of siteRecords){
    const numbers=SITE_REGISTER_NUMBERS[site.slug]??[];
    if(!numbers.length){notFound.push({slug:site.slug,name:site.name,reason:'No confirmed register number'});continue}
    for(const id of numbers){
      const project=byNumber.get(id);
      if(!project){notFound.push({slug:site.slug,name:site.name,reason:`Register number ${id} is not in this file`});continue}
      const add=(type,detail)=>differences.push({slug:site.slug,siteName:site.name,type,detail,registerNumber:id,registerName:project.name,...provenance});
      const ready=site.statusSlug==='ready';
      if(project.status==='COMPLETED'&&!ready)add('STATUS',`Site says ${site.statusSlug}; register says completed`);
      if(project.status==='OFF_PLAN'&&ready)add('STATUS',`Site says ready; register says ${project.registerStatus}, ${project.completion??'unknown'}% complete`);
      if(['CANCELLED','UNKNOWN'].includes(project.status))add('STATUS',`Register status is ${project.registerStatus??'missing'}`);
      if(project.status==='OFF_PLAN'&&project.completionDate&&project.completionDate<checkedOn)add('OVERDUE',`Registered completion date ${project.completionDate} has passed at ${project.completion??'unknown'}% complete`);
      else if(project.status==='OFF_PLAN'&&project.completionDate&&site.guide&&!site.handover)add('HANDOVER_MISSING',`Site has no handover date; register shows ${project.completionDate}`);
    }
  }
  const known=new Set(Object.values(SITE_REGISTER_NUMBERS).flat()),siteNames=new Set(siteRecords.map(site=>nameKey(site.name)));
  const candidates=projects.flatMap(project=>{
    const match=REGISTER_DEVELOPERS.get(project.developerNumber);
    if(!match||known.has(project.number)||siteNames.has(nameKey(project.name))||!['COMPLETED','OFF_PLAN'].includes(project.status))return [];
    const notes=[];
    if(match.basis==='PROJECT')notes.push('Confirm the developer');
    if(project.status==='COMPLETED'&&project.completionDate>dataThrough)notes.push('Completed, but the registered date is in the future');
    if(project.status==='OFF_PLAN'&&project.completionDate&&project.completionDate<checkedOn)notes.push('Registered completion date has passed');
    return [{developerSlug:match.slug,name:project.name,status:project.status,completion:project.completion,completionDate:project.completionDate,area:project.area,units:project.units,registerNumber:project.number,notes:notes.join('; '),...provenance}];
  }).sort((a,b)=>a.developerSlug.localeCompare(b.developerSlug)||a.status.localeCompare(b.status)||a.name.localeCompare(b.name));
  return {provenance,differences,notFound,candidates};
}

const COLUMNS=[['developerSlug','Developer'],['name','Project'],['status','Register status'],['completion','% complete'],['completionDate','Registered completion date'],['area','Area'],['units','Units'],['registerNumber','Register number'],['notes','Check'],['source','Source'],['sourceUrl','Source link'],['licence','Licence'],['dataThrough','Data through'],['checkedOn','Checked on'],['publishable','Cleared to publish']];
// A leading =, +, - or @ would run as a formula in a spreadsheet.
const cell=value=>{const raw=String(value??''),safe=typeof value==='string'&&/^[=+\-@\t\r]/.test(raw)?`'${raw}`:raw;return /[",\r\n]/.test(safe)?`"${safe.replaceAll('"','""')}"`:safe};
export const candidatesCsv=candidates=>`${[COLUMNS.map(([,label])=>label),...candidates.map(item=>COLUMNS.map(([key])=>item[key]))].map(row=>row.map(cell).join(',')).join('\n')}\n`;

// Only literal JSON from recognized guide structures is read. Never evaluate guide HTML or JavaScript.
export const GUIDE_MAX_SOURCE=80*1024*1024;
export const GUIDE_MAX_SNAPSHOT=28*1024*1024;
export const GUIDE_MAX_MOBILE=5*1024*1024;
export const GUIDE_MARKER='lvz.production-guide/1';

const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
const str=(v,n=2000)=>typeof v==='string'?v.slice(0,n):typeof v==='number'&&Number.isFinite(v)?String(v):'';
const arr=v=>Array.isArray(v)?v.slice(0,1000):[];
function safeLink(value){
 try{
  const u=new URL(value);
  if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
  const pattern=u.hostname==='drive.google.com'?/^\/(?:file\/d\/([a-zA-Z0-9_-]{10,})\/(?:view|preview)?|drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]{10,})\/?)$/:u.hostname==='docs.google.com'?/^\/(?:document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]{10,})\/(?:edit|view|preview)?$/:null;
  if(!pattern?.test(u.pathname))return '';
  return u.origin+u.pathname;
 }catch{return '';}
}
function raster(v){
 return typeof v==='string'&&v.length<=3*1024*1024&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)?v:'';
}
function literalAt(source,start){
 let i=start;
 while(/\s/.test(source[i]??'')&&i<source.length)i++;
 if(source[i]!=='{'&&source[i]!=='[')throw Error('Missing guide data.');
 const stack=[];let inString=false,escaped=false;
 for(let j=i;j<source.length;j++){
  const c=source[j];
  if(inString){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')inString=false;continue;}
  if(c==='"'){inString=true;continue;}
  if(c==='{'||c==='[')stack.push(c);
  if(c==='}'||c===']'){
   if(stack.pop()!==(c==='}'?'{':'['))throw Error('Invalid guide data.');
   if(!stack.length)return JSON.parse(source.slice(i,j+1));
  }
 }
 throw Error('Incomplete guide data.');
}
function literal(source,marker){
 const i=source.indexOf(marker);
 if(i<0)throw Error('Required guide data is missing.');
 if(source.indexOf(marker,i+marker.length)>=0)throw Error('Ambiguous guide data.');
 return literalAt(source,i+marker.length);
}

function readSimpleLiteral(source,start){
 let i=start;
 const space=()=>{while(i<source.length&&/\s/.test(source[i]))i++;};
 function takeString(){
  const quote=source[i++];let value='';
  while(i<source.length){
   const ch=source[i++];
   if(ch===quote)return value;
   if(ch==='\\'){
    const next=source[i++];
    if(next==='u'){
     const hex=source.slice(i,i+4);if(!/^[0-9a-fA-F]{4}$/.test(hex))throw Error('Invalid literal.');
     value+=String.fromCharCode(parseInt(hex,16));i+=4;
    }else{
     const escaped={'n':'\n','r':'\r','t':'\t','\\':'\\','"':'"',"'":"'","/":"/"}[next];
     if(escaped===undefined)throw Error('Invalid escape.');value+=escaped;
    }
   }else value+=ch;
   if(value.length>GUIDE_MAX_SNAPSHOT)throw Error('Literal is too large.');
  }
  throw Error('Unclosed string.');
 }
 function value(depth=0){
  if(depth>32)throw Error('Guide data is too deeply nested.');
  space();const ch=source[i];
  if(ch==="'"||ch==='"')return takeString();
  if(ch==='{'||ch==='['){
   const object=ch==='{',closing=object?'}':']',out=object?Object.create(null):[];i++;space();
   while(source[i]!==closing){
    if(object){
     let key;
     if(source[i]==="'"||source[i]==='"')key=takeString();
     else {const m=/^[A-Za-z_$][A-Za-z0-9_$]*/.exec(source.slice(i,i+256));if(!m)throw Error('Invalid object key.');key=m[0];i+=key.length;}
     if(['__proto__','constructor','prototype'].includes(key)||Object.hasOwn(out,key))throw Error('Invalid object key.');
     space();if(source[i++]!==':')throw Error('Expected colon.');out[key]=value(depth+1);
    }else out.push(value(depth+1));
    space();if(source[i]===closing)break;
    if(source[i++]!==',')throw Error('Expected comma.');space();
   }
   i++;return out;
  }
  const match=/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?)(?![\w.])/.exec(source.slice(i,i+100));
  if(!match)throw Error('Only guide data literals are supported.');
  i+=match[0].length;return JSON.parse(match[0]);
 }
 return value();
}
function recapProduction(source){
 const matches=[...source.matchAll(/const\s+PRODUCTION_CURRENT\s*=\s*/g)];
 if(matches.length!==1)return null;
 return readSimpleLiteral(source,matches[0].index+matches[0][0].length);
}

export function extractProductionGuide(source){
 if(typeof source!=='string'||source.length>GUIDE_MAX_SOURCE)throw Error('Guide must be under 80 MB.');
 const recap=source.includes('const CURRENT_VISUALS=');
 let title='',revision='',sections=[];
 if(recap){
  const data=literal(source,'const DATA = ');
  const current=literal(source,'const CURRENT_VISUALS=');
  const production=recapProduction(source);
  if(!record(data)||!Array.isArray(data.scenes)||!Array.isArray(current))throw Error('Unsupported recap guide.');
  title='Production guide';revision=str(production?.stamp,140)||'Current published source';
  const sceneMap=new Map();
  const visuals=arr(current).map(v=>{
   const card={title:str(v?.title),detail:[str(v?.status),str(v?.note)].filter(Boolean).join(' · '),time:str(v?.timing),image:raster(v?.src),link:typeof v?.id==='string'&&/^[A-Za-z0-9_-]{10,}$/.test(v.id)?safeLink('https://drive.google.com/file/d/'+v.id+'/view'):''};
   card.imageKey=str(v?.key,200);
   if(!/^(received|reference only)/i.test(str(v?.status)))for(const scene of arr(v?.scenes)){
    if((typeof scene==='string'||typeof scene==='number')&&!sceneMap.has(String(scene)))sceneMap.set(String(scene),card);
   }
   return card;
  });
  sections=[
   {title:'Current visuals',cards:visuals},
   {title:'Chronological storyboard',cards:arr(data.scenes).map(v=>{
    const match=sceneMap.get(String(v?.id));
    return {title:str(v?.title)||str(v?.id),detail:[str(v?.group),str(v?.picture),str(v?.kind),str(v?.evidence),match?str(match.detail):'No current visual verified; pending.'].filter(Boolean).join(' · '),time:str(v?.id),image:'',imageRef:match?.imageKey??'',link:safeLink(v?.url)};
   })},
   {title:'Animation & effect directions',cards:arr(data.effects).map(v=> toCard(v))},
   {title:'Current checkpoints',cards:arr(production?.checkpoints).map(v=>({title:str(v?.[0]),detail:[str(v?.[1]),str(v?.[2])].filter(Boolean).join(' · ')}))},
   {title:'Directory & handoff',cards:record(production?.links)?Object.entries(production.links).map(([key,link])=>({title:key,link:safeLink(link)})):[]},
   {title:'Intake status',cards:arr(production?.assets).map(v=>({title:str(v?.[0]),detail:str(v?.[2]),link:typeof v?.[1]==='string'&&/^[A-Za-z0-9_-]{10,}$/.test(v[1])?safeLink('https://drive.google.com/file/d/'+v[1]+'/view'):safeLink(v?.[1])}))},
  ];
 }else{
  const p=literal(source,'<script type="application/json" id="project">');
  if(!record(p)||p.format!=='lvz.media/1'||!record(p.brief))throw Error('Unsupported production guide.');
  title=str(p.brief.title,140);revision=str(p.brief.revision,140);
  const library=source.includes('<script type="application/json" id="library">')?literal(source,'<script type="application/json" id="library">'):{};
  const footage=record(library?.footage)?library.footage:{};
  const referenced=new Map();
  const getRef=(v)=>{
   if(typeof v!=='string'||! /^(photo|shot|title|look|chapter|base):[A-Za-z0-9_-]+$/.test(v))return '';
   const [kind,key]=v.split(':');const n=Number(key);
   let data=kind==='photo'?footage.photos?.[key]:kind==='shot'&&Number.isInteger(n)?footage.study?.[n]?.live:kind==='title'&&Number.isInteger(n)?footage.titles?.[n]?.image:kind==='look'&&Number.isInteger(n)?footage.looks?.[n]?.live:kind==='chapter'&&Number.isInteger(n)?footage.chapters?.[n]?.image:kind==='base'&&Number.isInteger(n)?footage.looks?.[n]?.base:undefined;
   return raster(data);
  };
  const groups=[
   ['Current exported reviews',p.privateReview?.movies],
   ['Sections',p.sections],['Storyboard & beats',p.beats],['Titles & animation',p.titles],
   ['Color & design',p.colors],['Script',p.script],['Current decisions',p.decisions],
   ['Handoff',p.handoff],['Directory',p.links],['Tasks',p.tasks],['Updates',p.updates],
   ['Versions & history',p.versions],['Sound',p.sound],['Stage',p.stage],['Songs',p.songs],
  ];
  sections=groups.map(([name,rows])=>({title:name,cards:arr(rows).map(v=>{
   const card=toCard(v);
   if(!card.image&&typeof v?.picture==='string'){
    const image=getRef(v.picture);
    if(image){
     if(!referenced.has(v.picture))referenced.set(v.picture,{title:card.title,image,imageKey:v.picture,detail:'Embedded guide reference capture; verify against current exported review before treating as current.'});
     card.imageRef=v.picture;
     card.detail=[card.detail,'Embedded reference capture; compare with current exported review.'].filter(Boolean).join(' · ');
    }
   }
   if(typeof v?.before==='string'){
    const image=getRef(v.before);
    if(image){
     if(!referenced.has(v.before))referenced.set(v.before,{title:card.title+' · Before',image,imageKey:v.before,detail:'Embedded comparison reference; verify against current export.'});
     card.beforeRef=v.before;
    }
   }
   return card;
  })})).filter(s=>s.cards.length);
  if(referenced.size)sections.push({title:'Embedded reference captures · verify against current review',cards:Array.from(referenced.values())});
 }
 if(!sections.some(s=>s.cards.length))throw Error('Guide has no visible project records.');
 return validateGuideSnapshot({format:GUIDE_MARKER,title,revision,sections:sections.filter(s=>s.cards.length)});
}
function toCard(v){
 const title=str(v?.title)||str(v?.name)||str(v?.label)||str(v?.number)||'Production record';
 const detail=['detail','note','intention','description','build','review','observed','state','status','revision','group','purpose','next','evidence'].map(k=>str(v?.[k])).filter(Boolean).join(' · ');
 return {title,detail:detail.slice(0,12000),time:str(v?.timecode)||str(v?.frame)||str(v?.start)||str(v?.duration),image:raster(v?.picture)||raster(v?.image),link:safeLink(v?.url)||safeLink(v?.guide)};
}
export function validateGuideSnapshot(v){
 if(!record(v)||v.format!==GUIDE_MARKER||!Array.isArray(v.sections)||v.sections.length>30)throw Error('Invalid guide snapshot.');
 const result={format:GUIDE_MARKER,title:str(v.title,140),revision:str(v.revision,140),sections:v.sections.map(s=>{
  if(!record(s)||!Array.isArray(s.cards)||s.cards.length>1000)throw Error('Invalid guide section.');
  return {title:str(s.title,120),cards:s.cards.map(c=>{
   if(!record(c))throw Error('Invalid guide card.');
   return {title:str(c.title,300),detail:str(c.detail,12000),time:str(c.time,100),image:raster(c.image),imageKey:str(c.imageKey,200),imageRef:str(c.imageRef,200),beforeRef:str(c.beforeRef,200),link:safeLink(c.link)};
  })};
 })};
 if(JSON.stringify(result).length>GUIDE_MAX_SNAPSHOT)throw Error('Guide snapshot exceeds 28 MB. Reduce reference stills.');
 return result;
}
export async function readGuideSnapshot(response,expectedDigest){
 if(!response.ok)throw Error('Guide is unavailable.');
 if(Number(response.headers.get('Content-Length'))>GUIDE_MAX_MOBILE||!response.body)throw Error('Guide snapshot exceeds the viewing limit.');
 const reader=response.body.getReader(),decoder=new TextDecoder();let total=0;const chunks=[];
 try{
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>GUIDE_MAX_MOBILE)throw Error('Guide snapshot exceeds the viewing limit.');chunks.push(decoder.decode(value,{stream:true}));}
  chunks.push(decoder.decode());const data=chunks.join('');
  if(expectedDigest!==undefined){
   if(typeof expectedDigest!=='string'||!/^[a-f0-9]{64}$/.test(expectedDigest))throw Error('Invalid snapshot digest.');
   const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data))),b=>b.toString(16).padStart(2,'0')).join('');
   if(actual!==expectedDigest)throw Error('Snapshot digest mismatch.');
  }
  return validateGuideSnapshot(JSON.parse(data));
 }finally{await reader.cancel().catch(()=>{});}
}

/**
 * Preaching request and response contract (docs/preaching/README.md). The server parses every command with
 * parseCommand before the database rechecks identity, authority and versions; the browser types here are a
 * convenience, never an authorization boundary. All days and times are Las Vegas time.
 */
export const ZONE='America/Los_Angeles';
/** Window event after a Preaching save, so the sheep reads Preaching again. */
export const PREACHING_CHANGED='lvz:preaching-changed';

export type Response='pending'|'accepted'|'declined';
export const PLACE_KINDS=['grocery','discount','big-box','home-improvement','mall','shopping-center','library','international-market','campus','strip','community','other'] as const;
export type PlaceKind=typeof PLACE_KINDS[number];
export type PlaceRequest={id:string;version:number;label:string;region:string;area:string;address:string;note:string;
 status:'open'|'added'|'declined'|'withdrawn';reason:string|null;createdAt:string;decidedAt:string|null;placeId:string|null;from?:string};
export type Place={id:string;version:number;label:string;region:string;area:string;address:string;kind:PlaceKind;teamLimit:number|null;active:boolean};
export type DayCheck={answer:'coming'|'cannot';version:number;at:string};
export type Participant={id:string;name:string;self:boolean;response:Response;responseVersion:number;reconfirm:boolean;free:boolean|null;dayCheck?:DayCheck|null};
export type Report={version:number;outcome:'completed'|'not-held';note:string;counts:Record<string,number>|null;recordedAt:string;author:string;authorSelf:boolean;corrected:boolean};
export type Phase='proposal'|'published'|'rejected'|'cancelled';
export type Session={id:string;version:number;start:string;end:string;phase:Phase;origin:'member'|'leader'|'suggestion'|'lots';
 needsPartner:boolean;mine:boolean;createdBySelf:boolean;creator:string;leads:boolean;reviewed:boolean;rejectReason:string|null;
 place:Place|null;changeReason:string|null;participants:Participant[];report:Report|null};
export type ScheduleItem={id:string;version?:number;start:string;end:string;needsPartner:boolean;mine:boolean;place:{id:string;label:string;region:string}|null;names:string[]};
export type Range={kind:'date';date:string;from:string;to:string}|{kind:'weekly';weekday:number;from:string;to:string};
export type Workspace={week:string;today:string;now:string;
 me:{id:string;name:string;placed:boolean;groupId:string|null;groupName:string|null;leader:boolean;manager:boolean};
 places:Place[];members:{id:string;name:string;self:boolean}[];led:{id:string;name:string;availability?:{version:number;ranges:Range[]}}[];
 availability:{version:number;ranges:Range[];savedAt:string|null;enteredBy:string|null};
 mine:Session[];schedule:ScheduleItem[];placeLoad?:{id:string;start:string;end:string;place:{id:string}}[];review:Session[]|null;manage:{places:Place[];requests?:PlaceRequest[]}|null;
 favorites?:{places:string[];regions:string[]};requests?:PlaceRequest[]};

/** People preached to: the 20 categories of the old Preaching Companion, saved with the shared result. */
export const COUNT_GROUPS=[
 {label:'Men',items:[['men_20s','20s'],['men_30s','30s'],['men_40s','40s'],['men_50s','50s'],['men_60s','60s'],['men_70s','70s']]},
 {label:'Women',items:[['women_20s','20s'],['women_30s','30s'],['women_40s','40s'],['women_50s','50s'],['women_60s','60s'],['women_70s','70s']]},
 {label:'Young adults',items:[['office_worker_m','Office worker, man'],['office_worker_f','Office worker, woman'],['university_student_m','University student, man'],['university_student_f','University student, woman']]},
 {label:'Students',items:[['high_school_m','High school, boy'],['high_school_f','High school, girl'],['middle_school_m','Middle school, boy'],['middle_school_f','Middle school, girl']]},
] as const;
export const COUNT_KEYS:readonly string[]=COUNT_GROUPS.flatMap(g=>g.items.map(i=>i[0]));
/** The most people one result can carry (Our Group keeps up to 999 a day per member). */
export const MAX_PEOPLE=999;
export const countTotal=(c:Record<string,number>|null|undefined)=>Object.values(c??{}).reduce((n,x)=>n+x,0);

export class ContractError extends Error{}
const fail=(message='Check the details and try again.'):never=>{throw new ContractError(message);};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DATE=/^\d{4}-\d{2}-\d{2}$/,TIME=/^([01]\d|2[0-3]):[0-5][05]$/;
type Json=Record<string,unknown>;

function object(value:unknown):Json{if(!value||typeof value!=='object'||Array.isArray(value))fail();return value as Json;}
function keys(value:Json,required:string[],optional:string[]=[]){
 for(const key of Object.keys(value))if(!required.includes(key)&&!optional.includes(key))fail();
 for(const key of required)if(!(key in value))fail();
}
export function isUuid(value:unknown):value is string{return typeof value==='string'&&UUID.test(value);}
function uuid(value:unknown):string{if(!isUuid(value))fail();return value as string;}
function natural(value:unknown):number{if(!Number.isSafeInteger(value)||(value as number)<0||(value as number)>999999999)fail();return value as number;}
function text(value:unknown,max:number,required:boolean,label='text'):string{
 if(typeof value!=='string'||value.length>max||(required&&!value.trim())||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))
  fail(required?`Add the ${label} (up to ${max} characters).`:`Shorten the ${label} to ${max} characters or fewer.`);
 return (value as string).trim();
}
export function dayKey(value:unknown):string{
 if(typeof value!=='string'||!DATE.test(value))fail('Choose a valid date.');
 const d=new Date((value as string)+'T12:00:00Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)fail('Choose a valid date.');
 return value as string;
}
export function weekKey(value:unknown):string{const day=dayKey(value);if(new Date(day+'T12:00:00Z').getUTCDay()!==1)fail('Choose a week that starts on Monday.');return day;}
function time(value:unknown):string{if(typeof value!=='string'||!TIME.test(value))fail('Choose a time in five-minute steps.');return value as string;}
function choice<T extends string>(value:unknown,options:readonly T[]):T{if(typeof value!=='string'||!options.includes(value as T))fail();return value as T;}

function range(value:unknown):Range{
 const r=object(value);
 const from=time(r.from),to=time(r.to);
 if(to<=from)fail('The end must be after the start.');
 if(r.kind==='weekly'){keys(r,['kind','weekday','from','to']);const weekday=natural(r.weekday);if(weekday<1||weekday>7)fail();return {kind:'weekly',weekday,from,to};}
 keys(r,['kind','date','from','to']);if(r.kind!=='date')fail();
 return {kind:'date',date:dayKey(r.date),from,to};
}
function people(value:unknown):string[]{
 if(!Array.isArray(value)||value.length<1||value.length>3)fail('Choose one or two partners.');
 const ids=(value as unknown[]).map(uuid);
 if(new Set(ids).size!==ids.length)fail('Choose each partner once.');
 return ids;
}
function when(p:Json){const date=dayKey(p.date),from=time(p.from),to=time(p.to);if(to<=from)fail('The end must be after the start.');return {date,from,to};}
function placeFields(p:Json){
 const label=text(p.label,120,true,'place name');if(label.length<2)fail('Use at least two characters.');
 let teamLimit:number|null=null;
 if(p.teamLimit!==null){teamLimit=natural(p.teamLimit);if(teamLimit<1||teamLimit>20)fail('A team limit is 1 to 20.');}
 return {label,region:text(p.region,60,false,'region'),area:text(p.area,80,false,'area'),address:text(p.address,200,false,'address'),
  kind:choice(p.kind,PLACE_KINDS),teamLimit};
}

export const ACTIONS=['availability.save','session.create','session.revise','session.publish','session.respond','session.cancel',
 'session.review','session.reject','report.save','place.add','place.edit','place.retire',
 'favorite.place','favorite.region','request.add','request.withdraw','request.decide','week.publish','day.check','session.join'] as const;
export type Action=typeof ACTIONS[number];
export type Command={action:Action;requestId:string;payload:Json};
export function isCommandReceipt(value:unknown):boolean{
 if(!value||typeof value!=='object')return false;
 const r=value as Json;
 return isUuid(r.id)&&typeof r.version==='number'&&Number.isSafeInteger(r.version)&&r.version>0&&typeof r.replayed==='boolean';
}

/** Strict server-side parser. Unknown fields (including any actor, role or group field) are refused. */
export function parseCommand(input:unknown):Command{
 const body=object(input);keys(body,['action','requestId','payload']);
 const action=choice(body.action,ACTIONS),requestId=uuid(body.requestId),p=object(body.payload);
 const id=()=>({id:uuid(p.id),expected:natural(p.expected)});
 let payload:Json;
 switch(action){
  case 'availability.save':{
   keys(p,['expected','ranges'],['memberId','method','reason']);
   if(!Array.isArray(p.ranges)||p.ranges.length>21)fail('Use at most 21 time ranges.');
   payload={expected:natural(p.expected),ranges:(p.ranges as unknown[]).map(range)};
   if(p.memberId!==undefined){
    payload.memberId=uuid(p.memberId);payload.method=choice(p.method,['in-person','phone','message','other'] as const);payload.reason=text(p.reason,300,true,'reason');
   }else if(p.method!==undefined||p.reason!==undefined)fail();
   break;}
  case 'session.create':{
   keys(p,['date','from','to','placeId','participants'],['needsPartner']);
   payload={...when(p),placeId:uuid(p.placeId),participants:people(p.participants)};
   if(p.needsPartner!==undefined){if(typeof p.needsPartner!=='boolean')fail();payload.needsPartner=p.needsPartner;}
   break;}
  case 'session.revise':
   keys(p,['id','expected','date','from','to','placeId','participants'],['reason']);
   payload={...id(),...when(p),placeId:uuid(p.placeId),participants:people(p.participants)};
   if(p.reason!==undefined)payload.reason=text(p.reason,600,false,'reason');
   break;
  case 'session.publish':case 'session.cancel':case 'session.review':case 'session.join':keys(p,['id','expected']);payload=id();break;
  case 'day.check':keys(p,['id','expected','expectedCheck','answer']);payload={...id(),expectedCheck:natural(p.expectedCheck),answer:choice(p.answer,['coming','cannot'] as const)};break;
  case 'session.reject':keys(p,['id','expected','reason']);payload={...id(),reason:text(p.reason,600,true,'reason')};break;
  case 'session.respond':keys(p,['id','expected','expectedResponse','response']);
   payload={...id(),expectedResponse:natural(p.expectedResponse),response:choice(p.response,['accepted','declined'] as const)};break;
  case 'report.save':{
   keys(p,['id','expected','expectedReport','outcome','note'],['reason','counts']);
   const expectedReport=natural(p.expectedReport);
   payload={...id(),expectedReport,outcome:choice(p.outcome,['completed','not-held'] as const),note:text(p.note,1200,false,'note')};
   if(p.counts!==undefined){
    const c=object(p.counts),out:Record<string,number>={};
    for(const [k,v] of Object.entries(c)){if(!COUNT_KEYS.includes(k))fail();const n=natural(v);if(n>99)fail('A count is 0 to 99.');if(n>0)out[k]=n;}
    if(Object.keys(out).length&&payload.outcome!=='completed')fail();
    if(countTotal(out)>MAX_PEOPLE)fail('At most '+MAX_PEOPLE+' people in all.');
    payload.counts=out;
   }
   if(expectedReport>0)payload.reason=text(p.reason,600,true,'reason for the correction');else if(p.reason!==undefined)payload.reason=text(p.reason,600,false,'reason');
   break;}
  case 'place.add':keys(p,['label','region','area','address','kind','teamLimit']);payload=placeFields(p);break;
  case 'place.edit':keys(p,['id','expected','label','region','area','address','kind','teamLimit']);payload={...id(),...placeFields(p)};break;
  case 'place.retire':keys(p,['id','expected']);payload=id();break;
  case 'favorite.place':keys(p,['placeId','on']);if(typeof p.on!=='boolean')fail();payload={placeId:uuid(p.placeId),on:p.on};break;
  case 'favorite.region':keys(p,['region','on']);if(typeof p.on!=='boolean')fail();payload={region:text(p.region,60,true,'region'),on:p.on};break;
  case 'request.add':{
   keys(p,['label','region','area','address','note']);
   const label=text(p.label,120,true,'place name');if(label.length<2)fail('Use at least two characters.');
   payload={label,region:text(p.region,60,false,'region'),area:text(p.area,80,false,'area'),address:text(p.address,200,false,'address'),note:text(p.note,600,false,'note')};
   break;}
  case 'request.withdraw':keys(p,['id','expected']);payload=id();break;
  case 'week.publish':{
   keys(p,['sessions']);
   if(!Array.isArray(p.sessions)||p.sessions.length<1||p.sessions.length>40)fail('Publish 1 to 40 sessions at a time.');
   const sessions=(p.sessions as unknown[]).map(x=>{const o=object(x);keys(o,['id','expected']);return {id:uuid(o.id),expected:natural(o.expected)};});
   if(new Set(sessions.map(x=>x.id)).size!==sessions.length)fail();
   payload={sessions};break;}
  case 'request.decide':
   if(p.decision==='add'){keys(p,['id','expected','decision','label','region','area','address','kind','teamLimit']);payload={...id(),decision:'add',...placeFields(p)};}
   else{keys(p,['id','expected','decision','reason']);if(p.decision!=='decline')fail();payload={...id(),decision:'decline',reason:text(p.reason,600,true,'reason')};}
   break;
 }
 return {action,requestId,payload};
}

const messages:Record<string,[number,string]>={
 PR_DENIED:[403,'This is not available to you right now. Your access or role may have changed.'],
 PR_PARTNER:[409,'One of the partners cannot take part right now. Choose someone else.'],
 PR_STALE:[409,'This changed on another screen. Review the refreshed version and try again.'],
 PR_STALE_RESPONSE:[409,'Your answer changed on another screen. Review the refreshed session.'],
 PR_STALE_REPORT:[409,'A partner already recorded this result. Review it, then add a correction if needed.'],
 PR_OVERLAP:[409,'Someone in this session already has a commitment at that time. Choose another time.'],
 PR_CLOCK_CHANGE:[400,'That time is skipped or repeated by a clock change. Choose another time.'],
 PR_INVALID_TIME:[400,'Check the date and times. The end must be after the start, and new sessions must be in the future.'],
 PR_INVALID:[400,'Check the details and try again.'],
 PR_UNAVAILABLE:[409,'That place is no longer on the list. Choose another.'],
 PR_DUPLICATE:[409,'A place with that name is already on the list.'],
 PR_CLOSED:[409,'This can no longer be changed in its current state.'],
 PR_RETRY_CONFLICT:[409,'This request was already used for different details. Refresh and try again.'],
};
/** Maps a database error to a member-facing reply. Unknown failures never reveal details. */
export function commandFailure(error:{message?:string;code?:string}|null|undefined):{status:number;code:string;error:string}{
 const code=Object.keys(messages).find(key=>error?.message===key)??(error?.code==='42501'?'PR_DENIED':'UNAVAILABLE');
 const [status,message]=messages[code]??[503,'Preaching is unavailable right now. Try again shortly.'];
 return {status,code,error:message};
}

// ---- Dates and status (pure, shared by the page and tests) ----
export function addDays(day:string,days:number):string{const d=new Date(dayKey(day)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
export function mondayOf(day:string):string{const d=new Date(dayKey(day)+'T12:00:00Z');return addDays(day,-((d.getUTCDay()+6)%7));}
export function vegasDay(at=new Date()):string{return new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(at);}
export function vegasClock(iso:string):string{return new Intl.DateTimeFormat('en-US',{timeZone:ZONE,hour:'numeric',minute:'2-digit'}).format(new Date(iso));}
export function vegasTime24(iso:string):string{return new Intl.DateTimeFormat('en-GB',{timeZone:ZONE,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso));}
export function dayLabel(day:string,style:'short'|'long'='short'):string{
 return new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:style,month:style==='long'?'long':'short',day:'numeric'}).format(new Date(dayKey(day)+'T12:00:00Z'));
}
export const WEEKDAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'] as const;
export function sessionDay(s:{start:string}):string{return vegasDay(new Date(s.start));}
export function timeRange(start:string,end:string):string{return vegasClock(start)+' to '+vegasClock(end);}
export function clockLabel(value:string):string{const [h,m]=value.split(':').map(Number);return ((h+11)%12+1)+':'+String(m).padStart(2,'0')+(h>=12?' PM':' AM');}
export function rangeLabel(r:Range):string{
 return (r.kind==='weekly'?'Every '+WEEKDAYS[r.weekday-1]:dayLabel(r.date,'long'))+', '+clockLabel(r.from)+' to '+clockLabel(r.to);
}

export type Status={label:string;tone:'quiet'|'warning'|'success'|'danger';detail:string};
/** One readable status. A missing answer stays pending: it never becomes a cancellation or a result. */
export function sessionStatus(s:Session,now:number):Status{
 const ended=Date.parse(s.end)<=now,self=s.participants.find(p=>p.self),others=s.participants.filter(p=>!p.self);
 if(s.phase==='cancelled')return {label:'Cancelled',tone:'quiet',detail:'This session was cancelled. Its history is kept.'};
 if(s.phase==='rejected')return {label:'Not approved',tone:'danger',detail:s.rejectReason?'A leader did not approve it: '+s.rejectReason:'A leader did not approve it.'};
 if(s.report)return s.report.outcome==='completed'
  ?{label:'Result recorded',tone:'success',detail:s.report.corrected?'Shared result, corrected.':'Recorded by '+(s.report.authorSelf?'you':s.report.author)+'.'}
  :{label:'Not held',tone:'quiet',detail:'Recorded by '+(s.report.authorSelf?'you':s.report.author)+'.'};
 if(s.phase==='proposal')return {label:'Proposed',tone:'quiet',detail:'A leader planned this. It is shared with partners once a leader publishes it.'};
 if(ended)return self?.response==='accepted'
  ?{label:'Result needed',tone:'warning',detail:'Record one shared result for the session.'}
  :{label:'Ended',tone:'quiet',detail:'Nothing is assumed about what happened.'};
 if(s.needsPartner&&s.participants.length===1)return {label:'Partner needed',tone:'warning',detail:'Shown on your group schedule so someone can join.'};
 if(s.participants.some(p=>p.response==='declined'))return {label:'Declined',tone:'danger',detail:'A partner declined. Change the session or cancel it.'};
 if(s.participants.every(p=>p.response==='accepted'))return {label:'Confirmed',tone:'success',detail:'Everyone confirmed this version.'};
 if(self?.response==='pending')return {label:self.reconfirm?'Please confirm again':'Awaiting you',tone:'warning',detail:self.reconfirm?(s.changeReason?'Changed: '+s.changeReason:'The time, place or partners changed.'):'Accept or decline this session.'};
 return {label:'Awaiting partner',tone:'quiet',detail:'Waiting for '+others.filter(p=>p.response==='pending').map(p=>p.name).join(' and ')+'.'};
}
/** The member's own next step for a session, if any. */
export function nextAction(s:Session,now:number):'respond'|'report'|null{
 const self=s.participants.find(p=>p.self);
 if(!self||s.phase!=='published'||s.report)return null;
 if(Date.parse(s.end)>now)return self.response==='pending'?'respond':null;
 return self.response==='accepted'?'report':null;
}
/** Teams already at a place at an overlapping time, for the "expected to be full" warning (shown, never stored). */
export function placeLoad(schedule:readonly {start:string;end:string;place:{id:string}|null;id:string}[],placeId:string,start:string,end:string,except?:string):number{
 const a=Date.parse(start),b=Date.parse(end);
 return schedule.filter(s=>s.id!==except&&s.place?.id===placeId&&Date.parse(s.start)<b&&Date.parse(s.end)>a).length;
}

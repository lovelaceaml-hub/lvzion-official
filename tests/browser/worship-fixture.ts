// Fictional Worship Duty workspaces for the redesign tests (unit and browser). No real people or records.
// Times are relative to the real clock because the app treats services before Date.now() as closed.
export const MEMBER='11111111-1111-4111-8111-000000000001';
export const OTHER='11111111-1111-4111-8111-000000000002';
export const sid=(n:number)=>'22222222-2222-4222-8222-'+String(n).padStart(12,'0');
export const rid=(n:number)=>'33333333-3333-4333-8333-'+String(n).padStart(12,'0');
const DAY=86400000;

type Assignment={dutyId:string;filled:boolean;isMine:boolean;memberId:string|null;name:string;availabilityConflict:boolean|null};
const mine=(dutyId:string):Assignment=>({dutyId,filled:true,isMine:true,memberId:MEMBER,name:'Fictional Member A',availabilityConflict:false});
const other=(dutyId:string,conflict=false):Assignment=>({dutyId,filled:true,isMine:false,memberId:OTHER,name:'Fictional Member B',availabilityConflict:conflict});
const empty=(dutyId:string):Assignment=>({dutyId,filled:false,isMine:false,memberId:null,name:'',availabilityConflict:null});
/** Noon Las Vegas time, `days` from today (Vegas date), so "today"/"tomorrow" are stable whatever the hour. */
function noonIn(days:number,now:number){
 const vegas=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now+days*DAY));
 // Noon Pacific is 19:00 or 20:00 UTC; 20:00 is always after noon and before the Vegas day ends.
 return new Date(vegas+'T20:00:00Z').toISOString();
}
function service(n:number,days:number,now:number,assignments:Assignment[],extra:Record<string,unknown>={}){
 const startsAt=noonIn(days,now);
 return {id:sid(n),worship:days%7===6?'Sabbath Day':'Third Day',period:'Morning',startsAt,endsAt:new Date(Date.parse(startsAt)+2*3600000).toISOString(),status:'published',version:1,canPlan:false,assignments,...extra};
}

export type Scenario='white'|'info'|'check'|'warning'|'x'|'bell'|'sync'|'manager'|'guidance';
export type Fixture={workspace:Record<string,unknown>;seen:{duties:{key:string;startsAt:string}[];requests:string[]}};

/** Each scenario lights exactly the named sheep (manager: a leader view with several items). */
export function fixture(scenario:Scenario,now=Date.now()):Fixture{
 const s1=service(1,4,now,[mine('usher_door'),other('usher_front')]);
 const s2=service(2,11,now,[other('usher_door'),empty('usher_back')]);
 const services:Record<string,unknown>[]=[s1,s2];
 const requests:Record<string,unknown>[]=[];
 let manageDepartments:string[]=[];
 const seenDuties=[{key:sid(1)+':usher_door',startsAt:s1.startsAt}];
 const seenRequests:string[]=[];
 if(scenario==='guidance'){
  services[0]=service(1,4,now,[mine('teacher_main_1'),other('teacher_main_2'),empty('teacher_small_1'),empty('teacher_small_2'),other('usher_door')]);
  seenDuties[0].key=sid(1)+':teacher_main_1';
 }
 if(scenario==='info'){services[1]=service(2,11,now,[mine('usher_back'),other('usher_door')]);}
 if(scenario==='check'){requests.push({id:rid(1),serviceId:sid(2),dutyId:'usher_door',isMine:true,status:'approved',stale:false});}
 if(scenario==='warning'){manageDepartments=['Usher Sisters'];services[1]=service(2,11,now,[other('usher_door'),other('usher_back')]);requests.push({id:rid(2),serviceId:sid(1),dutyId:'usher_front',isMine:false,status:'pending',stale:false},{id:rid(3),serviceId:sid(2),dutyId:'usher_door',isMine:false,status:'pending',stale:false});}
 if(scenario==='x'){manageDepartments=['Usher Sisters'];services[0]=service(1,4,now,[mine('usher_door'),empty('usher_front')]);}
 if(scenario==='bell'){services[0]=service(1,1,now,[mine('usher_door'),other('usher_front')]);seenDuties[0].startsAt=(services[0] as {startsAt:string}).startsAt;}
 if(scenario==='sync'){seenDuties.push({key:sid(2)+':usher_back',startsAt:s2.startsAt});}
 if(scenario==='manager'){
  manageDepartments=['Usher Sisters'];
  services[0]=service(1,1,now,[mine('usher_door'),empty('usher_front'),other('usher_back',true)]);
  services.push(service(3,2,now,[other('usher_door')],{canPlan:true}));
  requests.push({id:rid(4),serviceId:sid(2),dutyId:'usher_door',isMine:false,status:'pending',stale:false});
  seenDuties[0].startsAt=(services[0] as {startsAt:string}).startsAt;
 }
 return {
  workspace:{memberId:MEMBER,timezone:'America/Los_Angeles',now:new Date(now).toISOString(),manageDepartments,services,requests,daysOff:[],availabilityVersion:1,programs:[]},
  seen:{duties:seenDuties,requests:seenRequests},
 };
}

/** The rebuilt board (/api/worship-duty/board?read=board) for the same scenario, with fictional names only. */
export function boardFixture(scenario:Scenario,now=Date.now(),options:{swaps?:boolean}={}):Record<string,unknown>{
 const {workspace}=fixture(scenario,now);
 const services=(workspace.services as {id:string;worship:string;period:string;startsAt:string;endsAt:string;status:string;version:number;canPlan:boolean;assignments:Assignment[]}[]);
 const dept=(id:string)=>id.startsWith('teacher_')?"Children's Teachers":id.startsWith('usher_')&&['usher_door','usher_front','usher_back'].includes(id)?'Usher Sisters':'Usher Brothers';
 const manages=(workspace.manageDepartments as string[]);
 const vegas=(t:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
 const board={
  now:new Date(now).toISOString(),from:vegas(now-40*DAY),to:vegas(now+90*DAY),
  me:{memberId:MEMBER,name:'Fictional Member A',placed:true,owner:false,manages,departments:['Usher Sisters'],songEditor:false},
  settings:{swaps:options.swaps??true,version:1},
  catalog:{version:1,names:{},departments:[
   {key:'Usher Sisters',label:'Usher Sisters',separate:false,active:true,duties:[['usher_door','Usher Door'],['usher_front','Usher Front'],['usher_back','Usher Back']].map(([id,label])=>({id,label,kind:'usher',applies:'always',active:true}))},
   {key:'Usher Brothers',label:'Usher Brothers',separate:false,active:true,duties:[['usher_1','Usher #1'],['usher_2','Usher #2']].map(([id,label])=>({id,label,kind:'usher',applies:'always',active:true}))},
  ]},
  visibleDepartments:['Usher Sisters','Usher Brothers'],
  services:services.map(s=>({id:s.id,churchServiceId:null,worship:s.worship,period:s.period,startsAt:s.startsAt,endsAt:s.endsAt,place:'Main Sanctuary',note:null,status:s.status,version:s.version,canPlan:s.canPlan,
   duties:s.assignments.map(a=>({dutyId:a.dutyId,department:dept(a.dutyId),memberId:a.memberId,name:a.memberId?a.name:null,isMine:a.isMine,version:1,askedOff:false,needsCover:!a.memberId,
    canCover:!a.memberId&&dept(a.dutyId)==='Usher Sisters'&&!s.assignments.some(x=>x.isMine),offered:false,conflict:false}))})),
  requests:[] as Record<string,unknown>[],
  swaps:[] as Record<string,unknown>[],
  daysOff:[],availabilityVersion:1,
 };
 if(scenario==='guidance'){
  const key="Children's Teachers";
  board.me.departments=[key];
  board.visibleDepartments.push(key);
  board.catalog.departments.push({key,label:key,separate:false,active:true,duties:['main','small'].flatMap(room=>[1,2].map(n=>({
   id:'teacher_'+room+'_'+n,label:(room==='main'?'Main':'Small')+' Sanctuary #'+n,kind:'teacher',applies:'always',active:true
  })))});
 }
 if(scenario==='manager'){
  // A teammate asks Member A to swap, and a swap in Member A's department waits for approval.
  board.swaps.push({id:rid(20),serviceId:sid(2),dutyId:'usher_door',returnServiceId:null,returnDutyId:null,status:'pending',fromMe:false,toMe:true,leader:false,fromName:'Fictional Member B',toName:'Fictional Member A',startsAt:services[1].startsAt,returnStartsAt:null,createdAt:new Date(now-3600000).toISOString()});
 }
 return board;
}
export const swapOptionsFixture=(serviceId:string,dutyId:string)=>({serviceId,dutyId,version:1,teammates:[{memberId:OTHER,name:'Fictional Member B',oneWay:true,returns:[]}]});

/** The Manage plan read (/api/worship-duty/board?read=plan) for a leader of Usher Sisters, fictional only. */
export const THIRD='11111111-1111-4111-8111-000000000003';
export function planFixture(scenario:Scenario,department:string,now=Date.now()):Record<string,unknown>{
 const board=boardFixture(scenario,now) as {catalog:{departments:{key:string;duties:{id:string;label:string;kind:string;active:boolean}[]}[]};services:{id:string;worship:string;period:string;startsAt:string;status:string;version:number;duties:{dutyId:string;memberId:string|null}[]}[]};
 const vegas=(t:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
 const duties=board.catalog.departments.find(d=>d.key===department)?.duties??[];
 return{now:new Date(now).toISOString(),department,from:vegas(now-20*DAY),to:vegas(now+40*DAY),version:3,pairVersion:0,owner:false,duties,defaults:{},pairs:[],
  roster:[[MEMBER,'Fictional Member A'],[OTHER,'Fictional Member B'],[THIRD,'Fictional Member C']].map(([memberId,name])=>({memberId,name,active:true,duties:duties.map(d=>d.id),manualOnly:false,weeklyAway:[],unavailable:[]})),
  services:board.services.map(s=>({id:s.id,worship:s.worship,period:s.period,startsAt:s.startsAt,date:vegas(Date.parse(s.startsAt)),status:s.status,version:s.version,inRange:true,
   applies:duties.map(d=>d.id),assignments:Object.fromEntries(s.duties.filter(d=>d.memberId).map(d=>[d.dutyId,d.memberId]))}))};
}

/** Fictional song book: the four sample songs of the Presider catalog with made-up history and one lyric line. */
export function songBookFixture(now=Date.now(),canEdit=false){
 const day=(ago:number)=>new Date(now-ago*86400000).toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'});
 const rows:[string,string,number,string,number,string|null][]=[['NS 1','Sample Song One',210,'Faith',3,day(4)],['NS 2','Sample Song Two',185,'Glory',2,day(20)],['NS 3','Sample Song Three',240,'Faith',1,day(200)],['NS 4','Sample Song Four',200,'Hope',0,null]];
 return{now:new Date(now).toISOString(),canEdit,lyrics:4,songs:rows.map(([code,title,seconds,category,times,last],i)=>({id:'77777777-7777-4777-8777-'+String(i+1).padStart(12,'0'),key:code.toLowerCase().replace(/[^a-z0-9]+/g,'-'),code,title,seconds,category,active:true,times,last}))};
}
export function setlistsFixture(from:string,to:string,now=Date.now()){
 const d=new Date(now-4*86400000).toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'});
 return{from,to,setlists:[{key:d+'_morning',date:d,label:'Morning',worship:'Sabbath Day',sources:['signal'],songs:['ns-1','ns-2']}]};
}

/** Fictional cover asks: one waits on Member A; one empty Usher Front needs someone; one ask in progress. */
export function coverAsksFixture(now=Date.now()){
 const at=(d:number)=>new Date(now+d*DAY).toISOString();
 return{now:new Date(now).toISOString(),
  forMe:[{askId:rid(40),serviceId:sid(2),dutyId:'usher_back',worship:'Sabbath Day',period:'Morning',startsAt:at(6),expiresAt:at(1)}],
  led:[{askId:rid(41),serviceId:sid(2),dutyId:'usher_door',startsAt:at(6),status:'asking',closedReason:null,asked:'Fictional Member B',expiresAt:at(1),waiting:2,tried:[]},
   {askId:rid(42),serviceId:sid(1),dutyId:'usher_back',startsAt:at(3),status:'declined',closedReason:null,asked:'Fictional Member C',expiresAt:at(-1),waiting:0,tried:[{name:'Fictional Member C',outcome:'declined'}]}],
  needs:[{serviceId:sid(1),dutyId:'usher_front',worship:'Third Day',period:'Evening',startsAt:at(3),version:0,requestId:null,holder:null,asking:false}]};
}
export const coverCandidatesFixture=(serviceId:string,dutyId:string)=>({serviceId,dutyId,version:0,candidates:[
 {memberId:OTHER,name:'Fictional Member B',load:1},{memberId:THIRD,name:'Fictional Member C',load:2},{memberId:'11111111-1111-4111-8111-000000000004',name:'Fictional Member D',load:3}]});

/** Fictional feedback: the owner sees two notes, one through Little; a member sees their own. */
export function feedbackFixture(owner:boolean,now=Date.now()){
 const at=(h:number)=>new Date(now-h*3600000).toISOString();
 const notes=[{id:rid(60),text:'The month grid is easy to read on my phone.',topic:'schedule',viaLittle:false,status:'new',createdAt:at(2),mine:false,from:'Fictional Member B'},
  {id:rid(61),text:'Little found the song I wanted.',topic:'little',viaLittle:true,status:'read',createdAt:at(30),mine:false,from:'Fictional Member C'}];
 return owner?{owner:true,today:0,notes}:{owner:false,today:0,notes:[]};
}

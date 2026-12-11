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

export type Scenario='white'|'info'|'check'|'warning'|'x'|'bell'|'sync'|'manager';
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

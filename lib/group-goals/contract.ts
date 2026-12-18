/**
 * Our Group (route group-goals) request/response contract. The server parses every command with parseCommand before the
 * database rechecks identity, placement, leadership and versions. Browser types are a convenience only.
 */
import {validDate} from '../las-vegas-time.ts';
export {zone as ZONE, vegasToday as vegasDay} from '../las-vegas-time.ts';

export const METRICS=[
 {key:'preaching_times',label:'Times preaching',short:'Times out',unit:'times'},
 {key:'preaching_hours',label:'Hours preaching',short:'Hours',unit:'hours'},
 {key:'people_preached',label:'People preached to',short:'People',unit:'people'},
 {key:'studies',label:'Bible studies',short:'Studies',unit:'studies'},
 {key:'fruits',label:'Fruits',short:'Fruits',unit:'fruits'},
] as const;
export type Metric=typeof METRICS[number]['key'];
export type Period='week'|'month'|'custom';
export type Scope='group'|'unit'|'personal';
export type Totals={preachingTimes:number;preachingMinutes:number;peoplePreached:number;studies:number;fruits:number};
export type Reactions={heart:number;amen:number;mine:('heart'|'amen')[]};
export type Goal={id:string;scope:Scope;unitId:string|null;unitName:string|null;memberId:string|null;memberName:string|null;
 metric:Metric;target:number;period:Period;startsOn:string;endsOn:string|null;title:string|null;version:number;
 periodStart:string;periodEnd:string;progress:number;status:'active'|'upcoming'|'finished';canEdit:boolean};
/** fromPreaching: filled by a Preaching result (one app plan, pr-d09 a); only Preaching changes it. */
export type Entry={id:string;memberId:string;memberName:string;unitId:string|null;date:string;version:number;mine:boolean;note:string|null;fromPreaching?:boolean;reactions:Reactions}&Totals;
/** A pinned announcement from the group's Talk spaces (the board and unit chats live in Talk since 2026-12-18). */
export type Post={id:string;spaceId:string;unitId:string|null;kind:'message'|'milestone';body:string|null;pinned:boolean;authorId:string|null;authorName:string|null;createdAt:string};
export type Workspace={today:string;weekStart:string;weekEnd:string;monthStart:string;monthEnd:string;
 me:{id:string;name:string;placed:boolean;ownGroupId:string|null;inGroup:boolean;groupId:string|null;groupName:string|null;
  unitId:string|null;unitName:string|null;groupLeader:boolean;canLog:boolean};
 groups:{id:string;name:string;own:boolean;leader:boolean}[];
 units:{id:string;name:string;mine:boolean;leader:boolean;canChat:boolean;canSetGoals:boolean;week:Totals;month:Totals}[];
 group:{week:Totals;month:Totals}|null;
 members:{id:string;name:string;unitId:string|null;self:boolean;week:Totals;month:Totals}[];
 goals:Goal[];activity:Entry[];myEntries:Entry[];posts:Post[]};

export type Command=
 |{op:'log.save';requestId:string;logId:string|null;expectedVersion:number|null;date:string;preachingTimes:number;preachingMinutes:number;peoplePreached:number;studies:number;fruits:number;note:string|null}
 |{op:'log.delete';requestId:string;logId:string;expectedVersion:number}
 |{op:'goal.save';requestId:string;goalId:string|null;expectedVersion:number|null;scope:Scope;groupId:string;unitId:string|null;metric:Metric;target:number;period:Period;startsOn:string;endsOn:string|null;title:string|null}
 |{op:'goal.end';requestId:string;goalId:string;expectedVersion:number}
 |{op:'react';requestId:string;targetType:'log';targetId:string;kind:'heart'|'amen';on:boolean};
export type Op=Command['op'];
export type CommandInput<O extends Op>=Omit<Extract<Command,{op:O}>,'requestId'|'op'>;

export class ContractError extends Error{}
const fail=(message='Check the details and try again.'):never=>{throw new ContractError(message);};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Json=Record<string,unknown>;

/** Both Group Goals RPCs return the saved row ID on first execution and receipt replay. */
export function isSavedReceipt(value:unknown):boolean{
 if(!value||typeof value!=='object')return false;
 const receipt=value as Json;
 return receipt.ok===true&&typeof receipt.id==='string'&&UUID.test(receipt.id);
}

function object(value:unknown):Json{if(!value||typeof value!=='object'||Array.isArray(value))fail();return value as Json;}
function keys(value:Json,list:string[]){
 for(const key of Object.keys(value))if(!list.includes(key))fail();
 for(const key of list)if(!(key in value))fail();
}
export function uuid(value:unknown):string{if(typeof value!=='string'||!UUID.test(value))fail();return value as string;}
const optionalUuid=(value:unknown)=>value===null?null:uuid(value);
function int(value:unknown,lo:number,hi:number,message?:string):number{
 if(!Number.isSafeInteger(value)||(value as number)<lo||(value as number)>hi)fail(message);return value as number;
}
const version=(value:unknown)=>int(value,1,2147483646,'Refresh before saving.');
const optionalVersion=(value:unknown)=>value===null?null:version(value);
function bool(value:unknown):boolean{if(typeof value!=='boolean')fail();return value as boolean;}
function words(value:unknown,max:number,lines:boolean,required:boolean):string|null{
 if(value===null&&!required)return null;
 if(typeof value!=='string'||value.length>max+50)fail();
 const trimmed=(value as string).trim();
 if(trimmed.length>max)fail('Shorten the text to '+max+' characters or fewer.');
 if((lines?/[\u0000-\u0009\u000b-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(trimmed))fail();
 if(!trimmed){if(required)fail('Write something first.');return null;}
 return trimmed;
}
export function dayKey(value:unknown):string{
 if(typeof value!=='string'||!validDate(value))fail('Choose a valid date.');
 return value as string;
}
const optionalDay=(value:unknown)=>value===null?null:dayKey(value);
function oneOf<T extends string>(value:unknown,list:readonly T[]):T{if(typeof value!=='string'||!list.includes(value as T))fail();return value as T;}

export function parseCommand(input:unknown):Command{
 const p=object(input),requestId=uuid(p.requestId);
 switch(p.op){
  case 'log.save':{
   keys(p,['op','requestId','logId','expectedVersion','date','preachingTimes','preachingMinutes','peoplePreached','studies','fruits','note']);
   const c={op:'log.save' as const,requestId,logId:optionalUuid(p.logId),expectedVersion:optionalVersion(p.expectedVersion),date:dayKey(p.date),
    preachingTimes:int(p.preachingTimes,0,99,'Times preaching must be 0 to 99.'),preachingMinutes:int(p.preachingMinutes,0,1440,'Time preaching must be under 24 hours.'),
    peoplePreached:int(p.peoplePreached,0,999,'People preached to must be 0 to 999.'),studies:int(p.studies,0,99,'Bible studies must be 0 to 99.'),
    fruits:int(p.fruits,0,99,'Fruits must be 0 to 99.'),note:words(p.note,280,false,false)};
   if((c.logId===null)!==(c.expectedVersion===null))fail();
   if(c.preachingTimes+c.preachingMinutes+c.peoplePreached+c.studies+c.fruits===0)fail('Enter at least one number.');
   return c;
  }
  case 'log.delete':keys(p,['op','requestId','logId','expectedVersion']);return {op:'log.delete',requestId,logId:uuid(p.logId),expectedVersion:version(p.expectedVersion)};
  case 'goal.save':{
   keys(p,['op','requestId','goalId','expectedVersion','scope','groupId','unitId','metric','target','period','startsOn','endsOn','title']);
   const c={op:'goal.save' as const,requestId,goalId:optionalUuid(p.goalId),expectedVersion:optionalVersion(p.expectedVersion),
    scope:oneOf(p.scope,['group','unit','personal'] as const),groupId:uuid(p.groupId),unitId:optionalUuid(p.unitId),
    metric:oneOf(p.metric,METRICS.map(m=>m.key)),target:int(p.target,1,100000,'Set a goal between 1 and 100,000.'),
    period:oneOf(p.period,['week','month','custom'] as const),startsOn:dayKey(p.startsOn),endsOn:optionalDay(p.endsOn),title:words(p.title,80,false,false)};
   if((c.goalId===null)!==(c.expectedVersion===null)||(c.scope==='unit')!==(c.unitId!==null))fail();
   if(c.period==='custom'&&!c.endsOn)fail('Choose an end date for a custom goal.');
   if(c.endsOn&&c.endsOn<c.startsOn)fail('The end date must be on or after the start date.');
   return c;
  }
  case 'goal.end':keys(p,['op','requestId','goalId','expectedVersion']);return {op:'goal.end',requestId,goalId:uuid(p.goalId),expectedVersion:version(p.expectedVersion)};
  case 'react':keys(p,['op','requestId','targetType','targetId','kind','on']);
   return {op:'react',requestId,targetType:oneOf(p.targetType,['log'] as const),targetId:uuid(p.targetId),kind:oneOf(p.kind,['heart','amen'] as const),on:bool(p.on)};
 }
 return fail('Unknown action.');
}

const messages:Record<string,[number,string]>={
 GG_DENIED:[403,'This is not available to you right now. Your group or role may have changed.'],
 GG_STALE:[409,'This changed on another screen. Review the refreshed version and try again.'],
 GG_NOT_PLACED:[409,'You can log progress once a leader places you in a group.'],
 GG_DATE:[400,'Check the date. It is too far in the past or future for this.'],
 GG_EMPTY:[400,'Enter at least one number or some text first.'],
 GG_LIMIT:[429,'That is a lot for one day. Try again tomorrow.'],
 GG_TIME:[400,'Check the times. The end must be after the start.'],
 GG_GOAL_DATES:[400,'Check the goal dates. Custom goals need an end date within a year of the start.'],
 GG_INVALID:[400,'Check the details and try again.'],
 GG_LOCKED:[409,'This entry comes from a Preaching result. Change the result in Preaching.'],
};
export function commandFailure(error:{message?:string;code?:string}|null|undefined):{status:number;code:string;error:string}{
 const code=Object.keys(messages).find(key=>error?.message===key)??(error?.code==='42501'?'GG_DENIED':error?.code==='22023'?'GG_INVALID':'UNAVAILABLE');
 const [status,message]=messages[code]??[503,'Our Group is unavailable right now. Try again shortly.'];
 return {status,code,error:message};
}

// ---- Display helpers (pure, shared by the page and tests) ----
export function dayLabel(day:string,withWeekday=true):string{
 return new Intl.DateTimeFormat('en-US',{timeZone:'UTC',...(withWeekday?{weekday:'short'}:{}),month:'short',day:'numeric'}).format(new Date(dayKey(day)+'T12:00:00Z'));
}
export function hours(minutes:number):string{const h=Math.round(minutes/6)/10;return Number.isInteger(h)?String(h):h.toFixed(1);}
export const metricInfo=(metric:Metric)=>METRICS.find(m=>m.key===metric)!;
export function periodLabel(goal:Pick<Goal,'period'|'periodStart'|'periodEnd'>):string{
 if(goal.period==='week')return 'This week';
 if(goal.period==='month')return new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long'}).format(new Date(goal.periodStart+'T12:00:00Z'));
 return dayLabel(goal.periodStart,false)+' to '+dayLabel(goal.periodEnd,false);
}
export const percent=(progress:number,target:number)=>Math.max(0,Math.min(100,Math.round(progress/target*100)));
/** Plain-language summary of one entry: "2 Bible studies · 1.5 hours · 5 people". */
export function entrySummary(t:Totals):string{
 const parts:string[]=[];
 if(t.preachingTimes)parts.push(t.preachingTimes+(t.preachingTimes===1?' time':' times')+' preaching');
 if(t.preachingMinutes)parts.push(hours(t.preachingMinutes)+(t.preachingMinutes===60?' hour':' hours'));
 if(t.peoplePreached)parts.push(t.peoplePreached+(t.peoplePreached===1?' person':' people')+' preached to');
 if(t.studies)parts.push(t.studies+(t.studies===1?' Bible study':' Bible studies'));
 if(t.fruits)parts.push(t.fruits+(t.fruits===1?' fruit':' fruits'));
 return parts.join(' · ');
}

// ---- Our Group areas: students, care, attendance and calendar ----
export const STAGES=[
 {key:'met',label:'Met'},{key:'studying',label:'Studying'},{key:'preparing',label:'Preparing for baptism'},
 {key:'baptized',label:'Baptized'},{key:'caring',label:'New member care'},{key:'paused',label:'Paused'},
] as const;
export type Stage=typeof STAGES[number]['key'];
export const CARE_KINDS=[{key:'prayer',label:'Prayer request'},{key:'visit',label:'Visit'},{key:'call',label:'Call'},{key:'help',label:'Help needed'}] as const;
export type CareKind=typeof CARE_KINDS[number]['key'];
export const EVENT_KINDS=[{key:'preaching',label:'Preaching'},{key:'meeting',label:'Meeting'},{key:'fellowship',label:'Fellowship'},{key:'study',label:'Bible study'},{key:'other',label:'Other'}] as const;
export type EventKind=typeof EVENT_KINDS[number]['key'];
export type Attendance='present'|'absent'|'excused';
export type Rsvp='going'|'maybe'|'no';
export type Student={id:string;name:string;stage:Stage;lessons:number;nextStep:string|null;nextOn:string|null;note:string|null;teacherId:string;teacherName:string;
 unitId:string|null;version:number;contactLinked:boolean;mine:boolean;updatedAt:string;canEdit:boolean};
export type CareItem={id:string;kind:CareKind;title:string;details:string|null;visibility:'group'|'leaders';status:'open'|'done';unitId:string|null;
 aboutMemberId:string|null;aboutName:string|null;assigneeId:string|null;assigneeName:string|null;createdById:string;createdByName:string;createdAt:string;version:number;
 canEdit:boolean;canComplete:boolean;canAssign:boolean;praying:Reactions;
 /** Leaders-only follow-ups: the leaders it may be assigned to (sent only to someone who may assign it). */
 leaders?:{id:string;name:string}[]|null};
export type Service={id:string;date:string;title:string;fromChurchList?:boolean;present:number;absent:number;excused:number;mine:Attendance|null;roster:{memberId:string;status:Attendance}[]};
export type GroupEvent={id:string;unitId:string|null;kind:EventKind;title:string;date:string;startTime:string|null;endTime:string|null;place:string|null;details:string|null;
 createdByName:string;version:number;canEdit:boolean;going:number;maybe:number;goingNames:string[];mine:Rsvp|null};
export type ChurchService={id:string;date:string;title:string;startsAt:string};
export type Hub={groupId:string|null;students:Student[];myContacts:{id:string;name:string}[];care:CareItem[];canManageServices:boolean;churchServices?:ChurchService[];services:Service[];
 missedRecently:{memberId:string;name:string}[];events:GroupEvent[]};
export type FullWorkspace=Workspace&{hub:Hub};
/** What /api/group-goals returns: hub is null when its half failed to load, and the page shows that half's own message (og-f30). */
export type GroupResponse=Workspace&{hub:Hub|null;hubError:string|null;prayersEnabled?:boolean};
export const EMPTY_HUB:Hub={groupId:null,students:[],myContacts:[],care:[],canManageServices:false,services:[],missedRecently:[],events:[]};

export type HubCommand=
 |{op:'student.save';requestId:string;studentId:string|null;expectedVersion:number|null;contactId:string|null;name:string;stage:Stage;lessons:number;nextStep:string|null;nextOn:string|null;note:string|null}
 |{op:'student.archive';requestId:string;studentId:string;expectedVersion:number}
 |{op:'care.save';requestId:string;careId:string|null;expectedVersion:number|null;groupId:string;kind:CareKind;aboutMemberId:string|null;title:string;details:string|null;visibility:'group'|'leaders'}
 |{op:'care.status';requestId:string;careId:string;expectedVersion:number;status:'open'|'done'}
 |{op:'care.assign';requestId:string;careId:string;expectedVersion:number;assigneeId:string|null}
 |{op:'care.remove';requestId:string;careId:string;expectedVersion:number}
 |{op:'care.pray';requestId:string;careId:string;on:boolean}
 |{op:'service.create';requestId:string;groupId:string;date:string;title:string}
 |{op:'service.create';requestId:string;groupId:string;churchServiceId:string}
 |{op:'service.cancel';requestId:string;serviceId:string}
 |{op:'attendance.mark';requestId:string;serviceId:string;memberId:string;status:Attendance|null}
 |{op:'event.save';requestId:string;eventId:string|null;expectedVersion:number|null;groupId:string;unitId:string|null;kind:EventKind;title:string;date:string;startTime:string|null;endTime:string|null;place:string|null;details:string|null}
 |{op:'event.cancel';requestId:string;eventId:string;expectedVersion:number}
 |{op:'rsvp';requestId:string;eventId:string;answer:Rsvp|null};
export type HubOp=HubCommand['op'];
export type AnyOp=Op|HubOp;
export type AnyInput<O extends AnyOp>=O extends Op?CommandInput<O>:Omit<Extract<HubCommand,{op:O}>,'requestId'|'op'>;
export const HUB_OPS:readonly HubOp[]=['student.save','student.archive','care.save','care.status','care.assign','care.remove','care.pray',
 'service.create','service.cancel','attendance.mark','event.save','event.cancel','rsvp'];
export const isHubOp=(op:unknown):op is HubOp=>HUB_OPS.includes(op as HubOp);
function clock(value:unknown):string|null{
 if(value===null)return null;
 if(typeof value!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))fail('Choose a valid time.');return value as string;
}
const optionalPair=<T extends string>(value:unknown,list:readonly T[])=>value===null?null:oneOf(value,list);

export function parseHubCommand(input:unknown):HubCommand{
 const p=object(input),requestId=uuid(p.requestId);
 switch(p.op){
  case 'student.save':{
   keys(p,['op','requestId','studentId','expectedVersion','contactId','name','stage','lessons','nextStep','nextOn','note']);
   const name=words(p.name,120,false,true) as string;if(name.length<2)fail('Enter a name of at least 2 characters.');
   const c={op:'student.save' as const,requestId,studentId:optionalUuid(p.studentId),expectedVersion:optionalVersion(p.expectedVersion),contactId:optionalUuid(p.contactId),
    name,stage:oneOf(p.stage,STAGES.map(s=>s.key)),lessons:int(p.lessons,0,999,'Lessons must be 0 to 999.'),nextStep:words(p.nextStep,200,false,false),
    nextOn:optionalDay(p.nextOn),note:words(p.note,500,true,false)};
   if((c.studentId===null)!==(c.expectedVersion===null))fail();
   return c;
  }
  case 'student.archive':keys(p,['op','requestId','studentId','expectedVersion']);return {op:'student.archive',requestId,studentId:uuid(p.studentId),expectedVersion:version(p.expectedVersion)};
  case 'care.save':{
   keys(p,['op','requestId','careId','expectedVersion','groupId','kind','aboutMemberId','title','details','visibility']);
   const title=words(p.title,120,false,true) as string;if(title.length<2)fail('Enter a short title.');
   const c={op:'care.save' as const,requestId,careId:optionalUuid(p.careId),expectedVersion:optionalVersion(p.expectedVersion),groupId:uuid(p.groupId),
    kind:oneOf(p.kind,CARE_KINDS.map(k=>k.key)),aboutMemberId:optionalUuid(p.aboutMemberId),title,details:words(p.details,500,true,false),visibility:oneOf(p.visibility,['group','leaders'] as const)};
   if((c.careId===null)!==(c.expectedVersion===null))fail();
   return c;
  }
  case 'care.status':keys(p,['op','requestId','careId','expectedVersion','status']);return {op:'care.status',requestId,careId:uuid(p.careId),expectedVersion:version(p.expectedVersion),status:oneOf(p.status,['open','done'] as const)};
  case 'care.assign':keys(p,['op','requestId','careId','expectedVersion','assigneeId']);return {op:'care.assign',requestId,careId:uuid(p.careId),expectedVersion:version(p.expectedVersion),assigneeId:optionalUuid(p.assigneeId)};
  case 'care.remove':keys(p,['op','requestId','careId','expectedVersion']);return {op:'care.remove',requestId,careId:uuid(p.careId),expectedVersion:version(p.expectedVersion)};
  case 'care.pray':keys(p,['op','requestId','careId','on']);return {op:'care.pray',requestId,careId:uuid(p.careId),on:bool(p.on)};
  case 'service.create':{
   // A service from the shared church list carries only its id; the database takes the date and name from it.
   if('churchServiceId' in p){keys(p,['op','requestId','groupId','churchServiceId']);return {op:'service.create',requestId,groupId:uuid(p.groupId),churchServiceId:uuid(p.churchServiceId)};}
   keys(p,['op','requestId','groupId','date','title']);
   const title=words(p.title,80,false,true) as string;if(title.length<2)fail('Enter the service name.');
   return {op:'service.create',requestId,groupId:uuid(p.groupId),date:dayKey(p.date),title};
  }
  case 'service.cancel':keys(p,['op','requestId','serviceId']);return {op:'service.cancel',requestId,serviceId:uuid(p.serviceId)};
  case 'attendance.mark':keys(p,['op','requestId','serviceId','memberId','status']);
   return {op:'attendance.mark',requestId,serviceId:uuid(p.serviceId),memberId:uuid(p.memberId),status:optionalPair(p.status,['present','absent','excused'] as const)};
  case 'event.save':{
   keys(p,['op','requestId','eventId','expectedVersion','groupId','unitId','kind','title','date','startTime','endTime','place','details']);
   const title=words(p.title,80,false,true) as string;if(title.length<2)fail('Enter a short title.');
   const c={op:'event.save' as const,requestId,eventId:optionalUuid(p.eventId),expectedVersion:optionalVersion(p.expectedVersion),groupId:uuid(p.groupId),unitId:optionalUuid(p.unitId),
    kind:oneOf(p.kind,EVENT_KINDS.map(k=>k.key)),title,date:dayKey(p.date),startTime:clock(p.startTime),endTime:clock(p.endTime),
    place:words(p.place,120,false,false),details:words(p.details,500,true,false)};
   if((c.eventId===null)!==(c.expectedVersion===null))fail();
   if(c.endTime&&(!c.startTime||c.endTime<=c.startTime))fail('The end time must be after the start time.');
   return c;
  }
  case 'event.cancel':keys(p,['op','requestId','eventId','expectedVersion']);return {op:'event.cancel',requestId,eventId:uuid(p.eventId),expectedVersion:version(p.expectedVersion)};
  case 'rsvp':keys(p,['op','requestId','eventId','answer']);return {op:'rsvp',requestId,eventId:uuid(p.eventId),answer:optionalPair(p.answer,['going','maybe','no'] as const)};
 }
 return fail('Unknown action.');
}
export const stageLabel=(stage:Stage)=>STAGES.find(s=>s.key===stage)!.label;
export function timeLabel(time:string):string{
 return new Intl.DateTimeFormat('en-US',{timeZone:'UTC',hour:'numeric',minute:'2-digit'}).format(new Date('2000-01-01T'+time+':00Z'));
}

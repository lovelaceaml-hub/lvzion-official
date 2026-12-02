/**
 * Group Goals request/response contract. The server parses every command with parseCommand before the
 * database rechecks identity, placement, leadership and versions. Browser types are a convenience only.
 */
export const ZONE='America/Los_Angeles';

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
export type Entry={id:string;memberId:string;memberName:string;unitId:string|null;date:string;version:number;mine:boolean;note:string|null;reactions:Reactions}&Totals;
export type Post={id:string;unitId:string|null;kind:'message'|'milestone';body:string;pinned:boolean;authorId:string|null;authorName:string|null;
 createdAt:string;edited:boolean;canEdit:boolean;canRemove:boolean;canPin:boolean;reactions:Reactions};
export type Workspace={today:string;weekStart:string;weekEnd:string;monthStart:string;monthEnd:string;
 me:{id:string;name:string;placed:boolean;ownGroupId:string|null;inGroup:boolean;groupId:string|null;groupName:string|null;
  unitId:string|null;unitName:string|null;groupLeader:boolean;canLog:boolean};
 groups:{id:string;name:string;own:boolean;leader:boolean}[];
 units:{id:string;name:string;mine:boolean;leader:boolean;canChat:boolean;canSetGoals:boolean;week:Totals;month:Totals}[];
 group:{week:Totals;month:Totals}|null;
 members:{id:string;name:string;unitId:string|null;self:boolean;week:Totals;month:Totals}[];
 goals:Goal[];activity:Entry[];posts:Post[]};

export type Command=
 |{op:'log.save';requestId:string;logId:string|null;expectedVersion:number|null;date:string;preachingTimes:number;preachingMinutes:number;peoplePreached:number;studies:number;fruits:number;note:string|null}
 |{op:'log.delete';requestId:string;logId:string;expectedVersion:number}
 |{op:'goal.save';requestId:string;goalId:string|null;expectedVersion:number|null;scope:Scope;groupId:string;unitId:string|null;metric:Metric;target:number;period:Period;startsOn:string;endsOn:string|null;title:string|null}
 |{op:'goal.end';requestId:string;goalId:string;expectedVersion:number}
 |{op:'post.create';requestId:string;groupId:string;unitId:string|null;body:string;pinned:boolean}
 |{op:'post.edit';requestId:string;postId:string;body:string}
 |{op:'post.delete';requestId:string;postId:string}
 |{op:'post.pin';requestId:string;postId:string;pinned:boolean}
 |{op:'react';requestId:string;targetType:'post'|'log';targetId:string;kind:'heart'|'amen';on:boolean};
export type Op=Command['op'];
export type CommandInput<O extends Op>=Omit<Extract<Command,{op:O}>,'requestId'|'op'>;

export class ContractError extends Error{}
const fail=(message='Check the details and try again.'):never=>{throw new ContractError(message);};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Json=Record<string,unknown>;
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
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))fail('Choose a valid date.');
 const d=new Date(value+'T12:00:00Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)fail('Choose a valid date.');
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
  case 'post.create':keys(p,['op','requestId','groupId','unitId','body','pinned']);
   return {op:'post.create',requestId,groupId:uuid(p.groupId),unitId:optionalUuid(p.unitId),body:words(p.body,1000,true,true) as string,pinned:bool(p.pinned)};
  case 'post.edit':keys(p,['op','requestId','postId','body']);return {op:'post.edit',requestId,postId:uuid(p.postId),body:words(p.body,1000,true,true) as string};
  case 'post.delete':keys(p,['op','requestId','postId']);return {op:'post.delete',requestId,postId:uuid(p.postId)};
  case 'post.pin':keys(p,['op','requestId','postId','pinned']);return {op:'post.pin',requestId,postId:uuid(p.postId),pinned:bool(p.pinned)};
  case 'react':keys(p,['op','requestId','targetType','targetId','kind','on']);
   return {op:'react',requestId,targetType:oneOf(p.targetType,['post','log'] as const),targetId:uuid(p.targetId),kind:oneOf(p.kind,['heart','amen'] as const),on:bool(p.on)};
 }
 return fail('Unknown action.');
}

const messages:Record<string,[number,string]>={
 GG_DENIED:[403,'This is not available to you right now. Your group or role may have changed.'],
 GG_STALE:[409,'This changed on another screen. Review the refreshed version and try again.'],
 GG_NOT_PLACED:[409,'You can log progress once a leader places you in a group.'],
 GG_DATE:[400,'Choose today or a day in the last 60 days.'],
 GG_EMPTY:[400,'Enter at least one number or some text first.'],
 GG_LIMIT:[429,'That is a lot for one day. Try again tomorrow.'],
 GG_GOAL_DATES:[400,'Check the goal dates. Custom goals need an end date within a year of the start.'],
 GG_INVALID:[400,'Check the details and try again.'],
};
export function commandFailure(error:{message?:string;code?:string}|null|undefined):{status:number;code:string;error:string}{
 const code=Object.keys(messages).find(key=>error?.message===key)??(error?.code==='42501'?'GG_DENIED':error?.code==='22023'?'GG_INVALID':'UNAVAILABLE');
 const [status,message]=messages[code]??[503,'Group Goals is unavailable right now. Try again shortly.'];
 return {status,code,error:message};
}

// ---- Display helpers (pure, shared by the page and tests) ----
export function vegasDay(at=new Date()):string{
 return new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(at);
}
export function dayLabel(day:string,withWeekday=true):string{
 return new Intl.DateTimeFormat('en-US',{timeZone:'UTC',...(withWeekday?{weekday:'short'}:{}),month:'short',day:'numeric'}).format(new Date(dayKey(day)+'T12:00:00Z'));
}
export function hours(minutes:number):string{const h=Math.round(minutes/6)/10;return Number.isInteger(h)?String(h):h.toFixed(1);}
export function metricValue(t:Totals,metric:Metric):number{
 switch(metric){case 'preaching_times':return t.preachingTimes;case 'preaching_hours':return Math.round(t.preachingMinutes/6)/10;
  case 'people_preached':return t.peoplePreached;case 'studies':return t.studies;default:return t.fruits;}
}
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

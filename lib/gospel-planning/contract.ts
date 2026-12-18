/**
 * Gospel Planning leader parts (Gospel Review, Gospel Plan, Request for Overseer and their roles), which live
 * inside Our Group since the group merge (one app plan, build thread B1). Sessions and availability are the
 * Preaching module; Member Updates became Our Group follow-ups. The server parses every command with
 * parseCommand before the database rechecks identity, scope and versions; the browser types here are a
 * convenience, never an authorization boundary.
 */
export const ZONE='America/Los_Angeles';

export type PlanContent={version:number;review:string;plan:string;nextAction:string};
export type Plan={canEdit:boolean;canPublish:boolean;
 published:(PlanContent&{responsible:string|null;publishedAt:string})|null;
 draft:(PlanContent&{responsibleId:string|null;updatedAt:string;publishedVersion:number|null})|null};
export type RequestEvent={kind:'submitted'|'clarification'|'reply'|'answer'|'withdrawn';body:string;statusAfter:string;recordedAt:string;actor:string;self:boolean};
export type OverseerRequest={id:string;version:number;week:string;status:'open'|'clarification'|'answered'|'withdrawn';asAuthor:boolean;asReviewer:boolean;
 groupName:string;author:string;reviewer:string;nextActor:'reviewer'|'requester'|null;events:RequestEvent[]};
export type Grant={id:string;capability:Capability;memberId:string;member:string;group:string|null;effective:boolean;grantedAt:string};
export type Capability='publish'|'oversee';
export type WeekSummary={sessions:number;proposed:number;awaiting:number;confirmed:number;resultsRecorded:number;completed:number;resultsNeeded:number};
export type Workspace={week:string;today:string;now:string;
 me:{id:string;name:string;placed:boolean;groupId:string|null;groupName:string|null;ownGroupId:string|null;inGroup:boolean;unitId:string|null;unitName:string|null;
  groupLeader:boolean;unitLeader:boolean;publisher:boolean;overseer:boolean;manager:boolean};
 /** Group leaders only: names for the plan's "who is responsible" picker. */
 candidates:{id:string;name:string;unitId:string|null;self:boolean}[]|null;
 /** Groups this member may open: their own group and any group they lead by appointment. */
 groups:{id:string;name:string;own:boolean;leader:boolean}[];
 plan:Plan|null;requests:OverseerRequest[];
 reviewers:{id:string;name:string}[]|null;
 /** Leaders only: counts of this week's Preaching sessions with a partner from the group (no names). */
 weekSummary:WeekSummary|null;
 manage:{grants:Grant[];
  members:{id:string;name:string;groupId:string|null;group:string|null;groupLeader:boolean}[];
  groups:{id:string;name:string;category:string}[]}|null};

export class ContractError extends Error{}
const fail=(message='Check the details and try again.'):never=>{throw new ContractError(message);};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
type Json=Record<string,unknown>;

function object(value:unknown):Json{if(!value||typeof value!=='object'||Array.isArray(value))fail();return value as Json;}
function keys(value:Json,required:string[],optional:string[]=[]){
 for(const key of Object.keys(value))if(!required.includes(key)&&!optional.includes(key))fail();
 for(const key of required)if(!(key in value))fail();
}
function uuid(value:unknown):string{if(typeof value!=='string'||!UUID.test(value))fail();return value as string;}
function optionalUuid(value:unknown):string|null{return value===null||value===undefined?null:uuid(value);}
function natural(value:unknown):number{if(!Number.isSafeInteger(value)||(value as number)<0||(value as number)>999999999)fail();return value as number;}
function text(value:unknown,max:number,required:boolean):string{
 if(typeof value!=='string'||value.length>max||(required&&!value.trim()))fail(required?'Add the required text (up to '+max+' characters).':'Shorten the text to '+max+' characters or fewer.');
 return (value as string).trim();
}
export function dayKey(value:unknown):string{
 if(typeof value!=='string'||!DATE.test(value))fail('Choose a valid date.');
 const d=new Date((value as string)+'T12:00:00Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)fail('Choose a valid date.');
 return value as string;
}
export function weekKey(value:unknown):string{const day=dayKey(value);if(new Date(day+'T12:00:00Z').getUTCDay()!==1)fail('Choose a week that starts on Monday.');return day;}
function choice<T extends string>(value:unknown,options:readonly T[]):T{if(typeof value!=='string'||!options.includes(value as T))fail();return value as T;}

export const ACTIONS=['plan.save','plan.publish','request.create','request.respond','request.reply','request.withdraw','capability.grant','capability.end'] as const;
export type Action=typeof ACTIONS[number];
export type Command={action:Action;requestId:string;payload:Json};
/** The SQL command returns this receipt for both first saves and replays. */
export function isCommandReceipt(value: unknown): boolean {
 if(!value || typeof value!=='object')return false;
 const receipt=value as Record<string,unknown>;
 return typeof receipt.id==='string' && UUID.test(receipt.id)
  && typeof receipt.version==='number' && Number.isSafeInteger(receipt.version) && receipt.version>0
  && typeof receipt.replayed==='boolean';
}

/** Actions that act on one group. They may name a group the member leads; the database checks the appointment. */
export const GROUP_SCOPED:readonly Action[]=['plan.save','plan.publish','request.create'];
function group(p:Json,payload:Json):Json{if(p.groupId!==undefined&&p.groupId!==null)payload.groupId=uuid(p.groupId);return payload;}

/** Strict server-side parser. Unknown fields (including any actor, role or scope field) are rejected. */
export function parseCommand(input:unknown):Command{
 const body=object(input);keys(body,['action','requestId','payload']);
 const action=choice(body.action,ACTIONS),requestId=uuid(body.requestId),p=object(body.payload);
 const id=()=>({id:uuid(p.id),expected:natural(p.expected)});
 let payload:Json;
 switch(action){
  case 'plan.save':{
   keys(p,['week','expected','review','plan','nextAction'],['responsibleId','groupId']);
   const review=text(p.review,1200,false),plan=text(p.plan,1200,false);
   if(!review&&!plan)fail('Add a Gospel Review or a Gospel Plan before saving.');
   payload=group(p,{week:weekKey(p.week),expected:natural(p.expected),review,plan,nextAction:text(p.nextAction,300,false),responsibleId:optionalUuid(p.responsibleId)});break;}
  case 'plan.publish':keys(p,['week','expected'],['groupId']);payload=group(p,{week:weekKey(p.week),expected:natural(p.expected)});break;
  case 'request.create':keys(p,['week','reviewerId','body'],['groupId']);payload=group(p,{week:weekKey(p.week),reviewerId:uuid(p.reviewerId),body:text(p.body,1200,true)});break;
  case 'request.respond':keys(p,['id','expected','decision','body']);
   payload={...id(),decision:choice(p.decision,['answer','clarification'] as const),body:text(p.body,1200,true)};break;
  case 'request.reply':keys(p,['id','expected','body']);payload={...id(),body:text(p.body,1200,true)};break;
  case 'request.withdraw':keys(p,['id','expected']);payload=id();break;
  case 'capability.end':keys(p,['id']);payload={id:uuid(p.id)};break;
  case 'capability.grant':{
   keys(p,['memberId','capability'],['groupId','unitId']);
   const capability=choice(p.capability,['publish','oversee'] as const);
   payload={memberId:uuid(p.memberId),capability};
   // Oversee names its group. Publish defaults to the member's group, or names a group they lead.
   if(capability==='oversee')payload.groupId=uuid(p.groupId);else if(p.groupId!==undefined&&p.groupId!==null)payload.groupId=uuid(p.groupId);
   if(p.unitId!==undefined&&p.unitId!==null)fail();
   break;}
 }
 return {action,requestId,payload};
}

const messages:Record<string,[number,string]>={
 GP_DENIED:[403,'This action is not available to you right now. Your access or role may have changed.'],
 GP_STALE:[409,'This changed on another screen. Review the refreshed version and try again.'],
 GP_INVALID:[400,'Check the details and try again.'],
 GP_MOVED:[400,'This moved: preaching sessions are in Preaching, and member updates are follow-ups in Care.'],
 GP_CLOSED:[409,'This can no longer be changed in its current state.'],
 GP_RETRY_CONFLICT:[409,'This request was already used for different details. Refresh and try again.'],
};
/** Maps a database error to a generic member-facing reply. Unknown failures never reveal details. */
export function commandFailure(error:{message?:string;code?:string}|null|undefined):{status:number;code:string;error:string}{
 const code=Object.keys(messages).find(key=>error?.message===key)??(error?.code==='42501'?'GP_DENIED':'UNAVAILABLE');
 const [status,message]=messages[code]??[503,'The Gospel plan is unavailable right now. Try again shortly.'];
 return {status,code,error:message};
}

// ---- Dates and status (pure, shared by the page and tests) ----
export function addDays(day:string,days:number):string{
 const d=new Date(dayKey(day)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);
}
export function mondayOf(day:string):string{const d=new Date(dayKey(day)+'T12:00:00Z');return addDays(day,-((d.getUTCDay()+6)%7));}
export function vegasDay(at=new Date()):string{
 return new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(at);
}
export function dayLabel(day:string,style:'short'|'long'='short'):string{
 return new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:style,month:style==='long'?'long':'short',day:'numeric'}).format(new Date(dayKey(day)+'T12:00:00Z'));
}
/** "This week", "Next week", "Last week" or "Week of Mon, Dec 21". */
export function weekTitle(week:string,today:string):string{
 const current=mondayOf(today);
 return week===current?'This week':week===addDays(current,7)?'Next week':week===addDays(current,-7)?'Last week':'Week of '+dayLabel(week);
}

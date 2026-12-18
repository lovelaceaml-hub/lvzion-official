/** Wire contracts for the authenticated Contacts adapter. No fixtures or permissions live here. */
import {courseKeys} from './courses.ts';
import type {CourseKey} from './courses.ts';
export class ContactsContractError extends Error {constructor(){super('Invalid Contacts data.');}}
const fail=():never=>{throw new ContactsContractError();};
const uuid=(v:unknown):string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():fail();
const object=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:fail();
const text=(v:unknown,min:number,max:number):string=>typeof v==='string'&&v.trim().length>=min&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)?v.trim():fail();
const choice=<T extends string>(v:unknown,values:readonly T[]):T=>typeof v==='string'&&values.includes(v as T)?v as T:fail();
const bool=(v:unknown):boolean=>typeof v==='boolean'?v:fail();
const integer=(v:unknown,min:number):number=>Number.isSafeInteger(v)&&(v as number)>=min?v as number:fail();
const time=(v:unknown):string=>{const s=text(v,1,40);if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(s)||!Number.isFinite(Date.parse(s)))return fail();return new Date(s).toISOString();};
const array=(v:unknown,max:number):unknown[]=>Array.isArray(v)&&v.length<=max?v:fail();
function exact(o:Record<string,unknown>,keys:string[]){if(Object.keys(o).some(k=>!keys.includes(k)))fail();}
export const lifecycle=['new','active','paused','closed'] as const;
export const activityKinds=['call','text','study','visit','church'] as const;
export const nextKinds=['follow_up','study'] as const;
export const outcomes=['answered','no_answer','they_called','replied','no_reply','they_texted'] as const;
export const studyModes=['in_person','virtual'] as const;
export type ActivityKind=typeof activityKinds[number];
export type NextKind=typeof nextKinds[number];
export type Outcome=typeof outcomes[number];
export type StudyMode=typeof studyModes[number];
const day=(v:unknown):string=>{const s=text(v,10,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||new Date(s+'T12:00:00Z').toISOString().slice(0,10)!==s)return fail();return s;};
export const methods=['unknown','text','phone','email'] as const;
export type Lifecycle=typeof lifecycle[number];
export type PreferredMethod=typeof methods[number];
const fields:Record<string,string[]>={create:['name','preferred','phone','met_at','met_with','met_on'],edit:['name','preferred','phone','met_at','met_with','met_on'],share:['target'],revoke:['target'],interact:['text','visibility'],log:['kind','outcome','mode','response','text','at','course','lessons'],'remove-log':['target'],schedule:['target','due','text','kind','mode','course','lessons'],complete:['target'],status:['lifecycle'],dnc:[],archive:[],restore:[],reschedule:['target','due'],'cancel-followup':['target']};
export type Operation=keyof typeof fields;
export type DatabaseCommand={p_id:string;p_version:number;p_request:string;p_op:string;p_data:Record<string,string>};
export function parseDatabaseCommand(input:unknown):DatabaseCommand{
 const o=object(input);exact(o,['id','version','requestId','operation','data']);
 const op=text(o.operation,1,32);if(!Object.hasOwn(fields,op))fail();
 const data=object(o.data);exact(data,fields[op]);
 const v=integer(o.version,0);if(op==='create'?v!==0:v<1)fail();
 const parsed:Record<string,string>={};
 // Edit may clear an optional field with an empty string; create never sends one.
 const optional=(k:string,max:number)=>{const v=data[k];if(op==='edit'&&v==='')return '';return text(v,1,max);};
 if('name'in data)parsed.name=text(data.name,2,120).normalize('NFKC');
 if('phone'in data){const v=optional('phone',30);if(v&&v.length<3)fail();parsed.phone=v;}
 if('preferred'in data)parsed.preferred=choice(data.preferred,methods);
 if('met_at'in data)parsed.met_at=optional('met_at',120);
 if('met_with'in data)parsed.met_with=optional('met_with',200);
 if('met_on'in data){const v=op==='edit'&&data.met_on===''?'':day(data.met_on);parsed.met_on=v;}
 if('lifecycle'in data)parsed.lifecycle=choice(data.lifecycle,lifecycle);
 if('target'in data)parsed.target=uuid(data.target);
 if('due'in data)parsed.due=time(data.due);
 if('at'in data)parsed.at=time(data.at);
 if('text'in data)parsed.text=text(data.text,1,op==='schedule'?160:500);
 if('visibility'in data)parsed.visibility=choice(data.visibility,['author','collaborators'] as const);
 if('kind'in data)parsed.kind=op==='log'?choice(data.kind,activityKinds):choice(data.kind,nextKinds);
 if('outcome'in data)parsed.outcome=choice(data.outcome,outcomes);
 if('mode'in data)parsed.mode=choice(data.mode,studyModes);
 if('response'in data)parsed.response=choice(data.response,['1','2','3','4','5'] as const);
 if('course'in data)parsed.course=choice(data.course,courseKeys);
 if('lessons'in data){const v=text(data.lessons,1,40);if(!/^\d{1,3}(,\d{1,3}){0,9}$/.test(v))fail();parsed.lessons=v;}
 const required:Record<string,string[]>={create:['name'],share:['target'],revoke:['target'],interact:['text','visibility'],log:['kind'],'remove-log':['target'],schedule:['target','due','text'],complete:['target'],status:['lifecycle'],reschedule:['target','due'],'cancel-followup':['target']};
 if((required[op]??[]).some(k=>!(k in parsed)))fail();
 if(op==='edit'&&!Object.keys(parsed).length)fail();
 if(('course'in parsed)!==('lessons'in parsed))fail();
 if(op==='log'&&(parsed.kind==='call'||parsed.kind==='text')!==('outcome'in parsed))fail();
 return {p_id:uuid(o.id),p_version:v,p_request:uuid(o.requestId),p_op:op,p_data:parsed};
}
export function parseRecordId(input:unknown){const o=object(input);exact(o,['id']);return uuid(o.id);}
export function parseWorkspaceRequest(input:unknown){const o=object(input);exact(o,['after']);return o.after===undefined||o.after===null?null:uuid(o.after);}
export type ContactSummary={id:string;version:number;name:string;ownerId:string;lifecycle:Lifecycle;preferred:PreferredMethod;doNotContact:boolean;archived:boolean};
export type ContactDetail=ContactSummary&{methods:{kind:'phone'|'email';value:string}[];interactions:{id:string;author:string;at:string;text:string;visibility:'author'|'collaborators';supersedes:string|null}[];followUps:{id:string;assignee:string;due:string;action:string;state:'scheduled'|'completed'|'cancelled';completedAt:string|null;reason:string|null}[]};
function summary(value:unknown):ContactSummary{const o=object(value);return {id:uuid(o.id),version:integer(o.version,1),name:text(o.name,2,120),ownerId:uuid(o.owner),lifecycle:choice(o.lifecycle,lifecycle),preferred:choice(o.preferred,methods),doNotContact:bool(o.do_not_contact),archived:bool(o.archived)};}
export function parseContactDetail(value:unknown):ContactDetail{
 const o=object(value),base=summary(o);
 return {...base,
 methods:array(o.methods,8).map(v=>{const m=object(v);return {kind:choice(m.kind,['phone','email'] as const),value:text(m.value,3,254)};}),
 interactions:array(o.interactions,200).map(v=>{const i=object(v);return {id:uuid(i.id),author:uuid(i.author),at:time(i.at),text:text(i.text,1,500),visibility:choice(i.visibility,['author','collaborators'] as const),supersedes:i.supersedes===null?null:uuid(i.supersedes)};}),
 followUps:array(o.follow_ups,200).map(v=>{const f=object(v);return {id:uuid(f.id),assignee:uuid(f.assigned),due:time(f.due),action:text(f.action,1,160),state:choice(f.state,['scheduled','completed','cancelled'] as const),completedAt:f.completed_at===null?null:time(f.completed_at),reason:f.reason===null?null:text(f.reason,1,40)};})};
}
export function parseWorkspace(value:unknown){const o=object(value);return {memberId:uuid(o.member_id),canCreate:bool(o.can_create),contacts:array(o.contacts,100).map(summary),nextCursor:o.next_cursor===null?null:uuid(o.next_cursor)};}
export type ContactsWorkspace=ReturnType<typeof parseWorkspace>;
export function parseReceipt(value:unknown,expected:string){const o=object(value);const id=uuid(o.id);if(id!==expected.toLowerCase())fail();return {id,version:integer(o.version,1)};}
export function parseDuplicateResults(value:unknown){return array(value,20).map(v=>{const o=object(v);return {id:uuid(o.id),name:text(o.name,2,120)};});}
export function parseAgenda(value:unknown){return array(value,100).map(v=>{const o=object(v);if(o.title!=='Private Contacts activity'||o.href!=='/modules/contacts'||o.delivery_enabled!==false)fail();return {id:uuid(o.id),title:'Private Contacts activity',href:'/modules/contacts',deliveryEnabled:false};});}

/** The member's own follow-ups that are overdue or due by one Las Vegas date (My Week). */
export type WeekFollowUp={id:string;contactId:string;version:number;name:string;phone:string|null;action:string;due:string;kind:'follow-up'|'study'};
export function parseWeekRequest(input:unknown){const o=object(input);exact(o,['through']);const day=text(o.through,10,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||Number.isNaN(Date.parse(day+'T12:00:00Z'))||new Date(day+'T12:00:00Z').toISOString().slice(0,10)!==day)fail();return day;}
export function parseWeekFollowUps(value:unknown):WeekFollowUp[]{return array(value,50).map(v=>{const o=object(v);return {id:uuid(o.id),contactId:uuid(o.contact_id),version:integer(o.version,1),name:text(o.name,2,120),phone:o.phone===null?null:text(o.phone,3,30),action:text(o.action,1,160),due:time(o.due),kind:o.kind==='study'?'study':'follow-up'};});}

// ---------------------------------------------------------------------------------------------
// The Bible study half (migration 20261218194500_contacts_ministry). Every projection lists its fields, so
// nothing the database adds by mistake reaches the browser.
export const listFilters=['open','new','active','paused','closed','archived','all','shared','quiet','dnc'] as const;
export type ListFilter=typeof listFilters[number];
export type ListRequest={p_query:string|null;p_filter:ListFilter;p_after_name:string|null;p_after_id:string|null};
export function parseListRequest(input:unknown):ListRequest{
 const o=object(input);exact(o,['query','filter','after']);
 const query=o.query===undefined||o.query===null||o.query===''?null:text(o.query,1,120);
 const filter=o.filter===undefined?'open':choice(o.filter,listFilters);
 if(o.after===undefined||o.after===null)return {p_query:query,p_filter:filter,p_after_name:null,p_after_id:null};
 const after=object(o.after);exact(after,['name','id']);
 return {p_query:query,p_filter:filter,p_after_name:text(after.name,2,120),p_after_id:uuid(after.id)};
}
const nullable=<T,>(v:unknown,f:(v:unknown)=>T):T|null=>v===null||v===undefined?null:f(v);
const lessonList=(v:unknown):number[]=>array(v,200).map(n=>{const x=integer(n,1);if(x>200)fail();return x;});
function progressMap(v:unknown):Partial<Record<CourseKey,number[]>>{
 const o=object(v);const out:Partial<Record<CourseKey,number[]>>={};
 for(const [k,lessons] of Object.entries(o)){const key=choice(k,courseKeys);out[key]=lessonList(lessons);}
 return out;
}
export type NextStep={id:string;due:string;kind:NextKind;mine:boolean};
export type ContactCard=ContactSummary&{role:'owner'|'shared';ownerName:string|null;phone:string|null;quietDays:number;progress:Partial<Record<CourseKey,number[]>>;sharedCount:number;next:NextStep|null};
function card(value:unknown):ContactCard{
 const o=object(value),base=summary(o);
 const role=choice(o.role,['owner','shared'] as const);
 return {...base,role,ownerName:role==='owner'?null:text(o.owner_name,1,120),phone:nullable(o.phone,v=>text(v,3,30)),
  quietDays:integer(o.quiet_days,0),progress:progressMap(o.progress),sharedCount:integer(o.shared_count,0),
  next:nullable(o.next,v=>{const n=object(v);return {id:uuid(n.id),due:time(n.due),kind:choice(n.kind,nextKinds),mine:bool(n.mine)};})};
}
export type ListCounts=Record<ListFilter,number>;
export function parseList(value:unknown){
 const o=object(value),c=object(o.counts);
 const counts=Object.fromEntries(listFilters.map(f=>[f,integer(c[f],0)])) as ListCounts;
 return {memberId:uuid(o.member_id),canCreate:bool(o.can_create),quietSetting:integer(o.quiet_setting,1),counts,contacts:array(o.contacts,100).map(card),more:bool(o.more)};
}
export type ContactsList=ReturnType<typeof parseList>;
export type LessonRef={course:CourseKey;lesson:number};
const lessonRefs=(v:unknown):LessonRef[]=>array(v,200).map(x=>{const l=object(x);return {course:choice(l.course,courseKeys),lesson:integer(l.lesson,1)};});
export type Activity={id:string;kind:ActivityKind;outcome:Outcome|null;mode:StudyMode|null;response:number|null;note:string|null;at:string;author:string;authorName:string;lessons:LessonRef[]};
export type FollowUp={id:string;assignee:string;assigneeName:string;due:string;action:string;state:'scheduled'|'completed'|'cancelled';kind:NextKind;mode:StudyMode|null;course:CourseKey|null;lessons:number[]|null;completedAt:string|null;reason:string|null};
export type ContactRecord=ContactCard&{metAt:string|null;metWith:string|null;metOn:string|null;createdAt:string;activityTotal:number;
 activities:Activity[];notes:{id:string;author:string;authorName:string;at:string;text:string}[];followUps:FollowUp[];
 phoneChanges:{at:string;old:string|null;byName:string}[];shares:{member:string;name:string;since:string}[]};
export function parseRecord(value:unknown):ContactRecord{
 const o=object(value),base=card(o);
 return {...base,metAt:nullable(o.met_at,v=>text(v,1,120)),metWith:nullable(o.met_with,v=>text(v,1,200)),metOn:nullable(o.met_on,day),
  createdAt:time(o.created_at),activityTotal:integer(o.activity_total,0),
  activities:array(o.activities,300).map(v=>{const a=object(v);return {id:uuid(a.id),kind:choice(a.kind,activityKinds),outcome:nullable(a.outcome,x=>choice(x,outcomes)),
   mode:nullable(a.mode,x=>choice(x,studyModes)),response:nullable(a.response,x=>{const n=integer(x,1);if(n>5)fail();return n;}),note:nullable(a.note,x=>text(x,1,500)),
   at:time(a.at),author:uuid(a.author),authorName:text(a.author_name,1,120),lessons:lessonRefs(a.lessons)};}),
  notes:array(o.notes,200).map(v=>{const n=object(v);return {id:uuid(n.id),author:uuid(n.author),authorName:text(n.author_name,1,120),at:time(n.at),text:text(n.text,1,500)};}),
  followUps:array(o.follow_ups,100).map(v=>{const f=object(v);return {id:uuid(f.id),assignee:uuid(f.assigned),assigneeName:text(f.assigned_name,1,120),due:time(f.due),action:text(f.action,1,160),
   state:choice(f.state,['scheduled','completed','cancelled'] as const),kind:choice(f.kind,nextKinds),mode:nullable(f.mode,x=>choice(x,studyModes)),
   course:nullable(f.course,x=>choice(x,courseKeys)),lessons:nullable(f.lessons,lessonList),completedAt:nullable(f.completed_at,time),reason:nullable(f.reason,x=>text(x,1,40))};}),
  phoneChanges:array(o.phone_changes,200).map(v=>{const p=object(v);return {at:time(p.at),old:nullable(p.old,x=>text(x,3,30)),byName:text(p.by_name,1,120)};}),
  shares:array(o.shares,20).map(v=>{const s=object(v);return {member:uuid(s.member),name:text(s.name,1,120),since:time(s.since)};})};
}
export type TodayStep={id:string;contactId:string;version:number;name:string;phone:string|null;due:string;action:string;kind:NextKind;mode:StudyMode|null;course:CourseKey|null;lessons:number[]|null};
export type ContactsToday={quietSetting:number;next:TodayStep[];quiet:ContactCard[];week:{studies:number;reachOuts:number;visits:number;church:number}};
export function parseToday(value:unknown):ContactsToday{
 const o=object(value),w=object(o.week);
 return {quietSetting:integer(o.quiet_setting,1),
  next:array(o.next,30).map(v=>{const n=object(v);return {id:uuid(n.id),contactId:uuid(n.contact_id),version:integer(n.version,1),name:text(n.name,2,120),phone:nullable(n.phone,x=>text(x,3,30)),
   due:time(n.due),action:text(n.action,1,160),kind:choice(n.kind,nextKinds),mode:nullable(n.mode,x=>choice(x,studyModes)),course:nullable(n.course,x=>choice(x,courseKeys)),lessons:nullable(n.lessons,lessonList)};}),
  quiet:array(o.quiet,30).map(card),
  week:{studies:integer(w.studies,0),reachOuts:integer(w.reach_outs,0),visits:integer(w.visits,0),church:integer(w.church,0)}};
}
export type ContactsStudies={recent:{id:string;contactId:string;name:string;kind:'study'|'church';mode:StudyMode|null;at:string;authorName:string;lessons:LessonRef[]}[];
 progress:{contactId:string;name:string;archived:boolean;progress:Partial<Record<CourseKey,number[]>>}[]};
export function parseStudies(value:unknown):ContactsStudies{
 const o=object(value);
 return {recent:array(o.recent,100).map(v=>{const r=object(v);return {id:uuid(r.id),contactId:uuid(r.contact_id),name:text(r.name,2,120),kind:choice(r.kind,['study','church'] as const),
   mode:nullable(r.mode,x=>choice(x,studyModes)),at:time(r.at),authorName:text(r.author_name,1,120),lessons:lessonRefs(r.lessons)};}),
  progress:array(o.progress,200).map(v=>{const p=object(v);return {contactId:uuid(p.contact_id),name:text(p.name,2,120),archived:bool(p.archived),progress:progressMap(p.progress)};})};
}
export function parseEmpty(input:unknown){const o=object(input);exact(o,[]);return {};}
export function parsePeopleRequest(input:unknown){const o=object(input);exact(o,['query']);const q=text(o.query,2,60);return q;}
export function parsePeople(value:unknown){return array(value,20).map(v=>{const o=object(v);exact(o,['id','name']);return {id:uuid(o.id),name:text(o.name,1,120)};});}
export function parseSettingsRequest(input:unknown){const o=object(input);exact(o,['quietDays']);if(o.quietDays===undefined||o.quietDays===null)return null;const n=integer(o.quietDays,1);if(n>60)fail();return n;}
export function parseSettings(value:unknown){const o=object(value);const n=integer(o.quiet_days,1);if(n>60)fail();return {quietDays:n};}

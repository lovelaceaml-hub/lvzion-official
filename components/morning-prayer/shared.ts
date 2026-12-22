// Client-side types, formatters and request helper shared by the Morning Prayer screens.
export const ZONE='America/Los_Angeles';
export type Capability='view_schedule'|'join_gathering'|'volunteer_host'|'review_requests'|'manage_schedule'|'view_materials'|'edit_materials'|'publish_materials';
export type Kind='gathering'|'app_day'|'cancelled';
export type Occurrence={id:string;date:string;originalDate:string;startsAt:string;endsAt:string;timezone:string;kind:Kind;host:string;isMine:boolean;hostConfirmed:boolean;verified:boolean;revision:number;readingKey?:string|null;hostIsName?:boolean;
 eventLabel?:string|null;readingRef?:string|null;readingTitle?:string|null;readingUrl?:string|null};
export type HostRequest={id:string;occurrenceId:string;kind:'volunteer'|'change';status:string;revision:number;date:string;isMine:boolean;requester:string;note:string};
export type MaterialBody={title:string;summary:string;items:string[];sourceLabel:string};
export type Material={key:string;kind:'pwp'|'reading';revision:number;body:MaterialBody;startsOn?:string|null;endsOn?:string|null};
export type Draft=Material&{id:string;sourceState:'checked'|'incomplete'};
export type Workspace={
 team?:WorkMissionTeam;
 version:number;occurrences:Occurrence[];requests:HostRequest[];capabilities:Capability[];drafts:Draft[];
 eligibleHosts:{id:string;name:string;canSignIn?:boolean}[];pausedHosts?:{id:string;name:string}[];openDates?:Occurrence[];timezone:string;setupComplete:boolean;meetingAccessConfigured:boolean;
 materials?:Material[];materialCatalog?:Material[];upcoming?:Occurrence[];ownHosting?:Occurrence[];
 joinWindowMinutes?:number|null;meetingStates?:{occurrenceId:string;ready:boolean;configured:boolean;source?:'series'|'date'|'stopped'|null}[];
 seriesMeeting?:{set:boolean;setAt:string|null}|null;
};
export type ManageArea='schedule'|'materials'|'people';
/** Short weekday, month and day for a calendar date, e.g. "Tue, Oct 14". */
export const dayLabel=(date:string)=>new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
/** Las Vegas clock time for an instant, e.g. "7:00 AM". */
export const clockTime=(iso:string)=>new Intl.DateTimeFormat('en-US',{timeZone:ZONE,hour:'numeric',minute:'2-digit'}).format(new Date(iso));
/** Clock time split for the day line, e.g. ["7:00","AM"]. */
export const clockParts=(iso:string)=>{const [time,...rest]=clockTime(iso).split(/\s/);return [time,rest.join(' ')] as const;};
export const monthLabel=(month:string)=>new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));
export const shiftMonth=(month:string,delta:number)=>{const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7);};
export const MONTH_PATTERN=/^[0-9]{4}-(0[1-9]|1[0-2])$/;
export const lines=(text:string)=>text.split('\n').map(x=>x.trim()).filter(Boolean);
export type WorkMissionTeam='brothers'|'sisters';
export function parseWorkMissionTeam(value:unknown):WorkMissionTeam|null{
 return value==='brothers'||value==='sisters'?value:null;
}

export class WorkMissionRequestError extends Error{
 readonly status:number;
 constructor(message:string,status:number){super(message);this.status=status;}
}

/** A request scope belongs to one mounted series, including every step of a bulk import. */
export function workMissionRequests(team:WorkMissionTeam|null,scope:()=>AbortSignal|undefined){
 async function get<T>(path:string,options:RequestInit={},fallback='This request cannot be completed.'):Promise<T>{
  const active=scope();
  if(!active)throw new DOMException('The team view is no longer open.','AbortError');
  const signal=options.signal?AbortSignal.any([active,options.signal]):active;
  signal.throwIfAborted();
  const url=new URL(path,window.location.origin);
  if(team)url.searchParams.set('team',team);
  const response=await fetch(url.pathname+url.search,{...options,signal,cache:'no-store',credentials:'same-origin'});
  let body;
  try{body=await response.json();}catch{signal.throwIfAborted();throw new Error('Unable to read the server response.');}
  signal.throwIfAborted();
  if(!response.ok)throw new WorkMissionRequestError(body?.error||fallback,response.status);
  if(team&&url.pathname==='/api/morning-prayer'&&body?.team!==team)
   throw new WorkMissionRequestError('The selected Work Mission schedule could not be verified.',503);
  return body as T;
 }
 const post=<T>(path:string,payload:unknown,fallback?:string)=>
  get<T>(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)},fallback);
 return {get,post};
}
export type WorkMissionRequests=ReturnType<typeof workMissionRequests>;
/** Calendar date arithmetic on YYYY-MM-DD strings (UTC noon, so the device timezone never shifts the day). */
export const addDays=(date:string,days:number)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
/** Monday of the week that holds the date. */
export const mondayOf=(date:string)=>addDays(date,-((new Date(date+'T12:00:00Z').getUTCDay()+6)%7));
/** Formats a calendar date with the given parts, e.g. {weekday:'long',month:'long',day:'numeric'}. */
export const formatDate=(date:string,parts:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('en-US',{...parts,timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
/** "Tuesday, October 20". */
export const longDay=(date:string)=>formatDate(date,{weekday:'long',month:'long',day:'numeric'});
/** Who leads the occurrence, in the words a member reads. */
export const hostLine=(o:Occurrence)=>o.kind==='app_day'?'Pray Daily app day':o.kind==='cancelled'?'No gathering':o.isMine||o.host==='You'?'You are hosting':o.host==='Host needed'?'Host needed':'Hosted by '+o.host;
/** Short status label for a schedule row. */
export function statusTag(o:Occurrence):{label:string;tone?:'warning'|'success'|'danger'}{
 if(o.kind==='cancelled')return {label:'Cancelled',tone:'danger'};
 if(o.kind==='app_day')return {label:'App day'};
 if(!o.verified)return {label:'To confirm',tone:'warning'};
 if(o.isMine||o.host==='You')return {label:'You host',tone:'success'};
 if(o.host==='Host needed')return {label:'Open',tone:'warning'};
 return {label:'Assigned'};
}
/** Month and week named by a PWP key such as "pwp-2026-10-week-2". */
export function pwpPeriod(key:string){
 const match=/^pwp-([0-9]{4}-[0-9]{2})-week-([1-5])$/.exec(key);
 return match?{month:match[1],week:Number(match[2])}:null;
}
/** The member site where the PWP card is recorded. */
export const PWP_RECORD_URL='https://wm.watv.org/login.wmc';
/** A reading link is shown only when it is https on watv.org or one of its subdomains (the server checks the same). */
export function safeReadingUrl(url:string|null|undefined){
 if(!url)return null;
 try{const u=new URL(url);return u.protocol==='https:'&&/(^|[.])watv[.]org$/.test(u.hostname)&&!u.username&&!u.password&&!u.port?u.href:null;}catch{return null;}
}
/** The published PWP week whose dates hold today, or null when none is dated for today. */
export function currentPwp(materials:Material[],today:string){
 return materials.find(m=>m.kind==='pwp'&&!!m.startsOn&&!!m.endsOn&&m.startsOn<=today&&today<=m.endsOn)||null;
}
/** The reading words for a date: reference, then the chapter title when there is one. */
export const readingLine=(o:Occurrence)=>[o.readingRef,o.readingTitle].filter(Boolean).join(': ');

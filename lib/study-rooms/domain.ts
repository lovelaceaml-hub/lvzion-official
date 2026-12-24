import {validDate} from '../las-vegas-time.ts';
export {vegasToday as vegasDay} from '../las-vegas-time.ts';
/** Shared presentation validation. PostgreSQL remains authoritative for live bookings. */
export type Kind='room'|'whiteboard'|'tv';
export type Purpose='contact'|'new-member'|'other';
export type Resource={id:string;name:string;kind:Kind;active?:boolean;version?:number};
export type Block={start:number;end:number;label:string;resourceId?:string|null};
export type Booking={id:string;resourceId:string;resourceIds?:string[];resourceNames?:string[];createdAt?:string;cancelledAt?:string;cancelReason?:string;day:string;start:number;end:number;state:'confirmed'|'cancelled'|'ended';version?:number;originalEnd?:number;mine:boolean;label:string;purpose?:Purpose;detail?:string;hold:boolean;/** Manager-only private note. */note?:string;/** A placed member's view of someone else's booking: short name and purpose. */shared?:boolean;/** Your own booking's linked contact. Only you ever receive it. */contact?:OwnContact};
/** One of the member's own contacts, for the optional link on a Contact booking (20261226040000). */
export type OwnContact={id:string;name:string};
/** What a linked booking stores where a typed name would go. Room managers see this, never the contact. */
export const PRIVATE_CONTACT='Private contact';
/** Something that happened to one of your bookings: a manager released or changed it, or a priority booking moved, shortened or replaced it. */
export type StudyNotice={id:string;kind:'released'|'changed'|'moved'|'shortened'|'replaced';reason?:string|null;createdAt:string;day:string;start:number;end:number;resources?:string;releasedFrom?:number|null;newEnd?:number;from?:string};
/** What a priority booking would do, as the server worked it out. Never names anyone. */
export type TakeoverPreview={resourceIds:string[];planToken:string;affected:{outcome:'moved'|'shortened'|'replaced';resources:string;start:number;end:number;newEnd?:number;movesTo?:string}[]};
export type Schedule={day:string;today:string;nowMinute:number;open:number;close:number;step:number;horizon:number;resources:Resource[];bookings:Booking[];blocks:Block[];canManage:boolean;bookingsOpen?:boolean;/** Minutes a free slot stays open after it begins; absent means none. */startGrace?:number;/** First day that can be booked here, only while it is still ahead; null or absent means no limit. */firstDay?:string|null;
 /** Both switch guards are set (20261218120000). Absent before that migration, which means ready. */ready?:boolean;
 /** Priority booking is on. */takeover?:boolean;/** The asker has a group placement, so they see short names. */placed?:boolean;
 /** The asker may take a new time: placed in a group, or a leader or room manager. Absent on a database before 20261226020000, where everyone may. */canReserve?:boolean;notices?:StudyNotice[]};
export type BookingCommand={requestId:string;action:'reserve'|'cancel'|'hold'|'reschedule'|'end_early'|'release'|'note'|'notice_seen'|'takeover_preview'|'takeover';resourceId?:string;resourceIds?:string[];day?:string;start?:number;end?:number;purpose?:Purpose;detail?:string;bookingId?:string;reason?:string;expectedVersion?:number;note?:string;noticeId?:string;planToken?:string;/** One of the booker's own contacts; the database checks it. */contactId?:string};

export const purposes=[{id:'contact',label:'Contact',detail:'Contact name'},{id:'new-member',label:'New Member',detail:'Member name'},{id:'other',label:'Other',detail:'Purpose'}] as const;
export const kindLabels:Record<Kind,string>={room:'Room',whiteboard:'Whiteboard',tv:'TV'};
export const uuidPattern=/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;

/** Service day: 10:00 AM to 11:00 PM Las Vegas time, on half-hour boundaries. */
export const SERVICE_OPEN=600,SERVICE_CLOSE=1380,SLOT_MINUTES=30;
export const startMinutes=Array.from({length:26},(_,i)=>SERVICE_OPEN+i*SLOT_MINUTES);
export const endMinutes=Array.from({length:26},(_,i)=>SERVICE_OPEN+SLOT_MINUTES+i*SLOT_MINUTES);
export function validServiceRange(start:unknown,end:unknown):boolean{
 return Number.isInteger(start)&&Number.isInteger(end)&&(start as number)>=SERVICE_OPEN&&(end as number)<=SERVICE_CLOSE&&(start as number)<(end as number)&&(start as number)%SLOT_MINUTES===0&&(end as number)%SLOT_MINUTES===0;
}
export function validReason(value:unknown):value is string{return typeof value==='string'&&value.trim().length>=5&&value.length<=240;}
export function isPlainObject(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value);}

export function dayKey(value:string):string{
 if(!validDate(value))throw Error('Choose a valid date.');
 return value;
}
export function addDay(day:string,n:number):string{const d=new Date(dayKey(day)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function clock(min:number):string{return `${(Math.floor(min/60)+11)%12+1}:${String(min%60).padStart(2,'0')} ${min>=720?'PM':'AM'}`;}
export function overlap(a:number,b:number,c:number,d:number):boolean{return a<d&&c<b;}
/** First whole slot boundary at or after now; early release frees time from here. */
export function nextSlot(nowMinute:number,step=SLOT_MINUTES):number{return Math.ceil(nowMinute/step)*step;}

/** One booking can occupy one unit of each kind; single-resource records remain valid. */
export function bookingResources(b:Booking):string[]{return b.resourceIds??[b.resourceId];}
export function resourceNames(resources:Resource[],ids:string[],fallback=''):string{return ids.map(id=>resources.find(r=>r.id===id)?.name??fallback).join(' + ');}
export function purposeLabel(id:Purpose|undefined):string|undefined{return purposes.find(p=>p.id===id)?.label;}

/** The database's refusal for an earlier day (20261217010000_study_rooms_first_day.sql). */
export const STARTS_LATER='Booking here starts later';
/** The database's refusal before both switch guards are set (20261218120000_study_rooms_switch_ready.sql). */
export const NOT_READY='Booking here has not opened yet';
/** Booking here is shut until the owner sets both switch dates. Older databases have no such gate. */
export function notReady(s:Schedule):boolean{return s.ready===false;}
/** The database's refusal for a member with no group (20261226020000_study_rooms_group_to_reserve.sql). */
export const NEEDS_GROUP='A group is needed to reserve';
/** The asker sees free times but cannot take one until a leader adds them to a group. */
export function needsGroup(s:Schedule):boolean{return s.canReserve===false;}
export const NEEDS_GROUP_TEXT='You can reserve once a leader adds you to a group.';
const ranks:Record<Purpose,number>={contact:3,'new-member':2,other:1};
/** Whether a booking of this purpose may ask to take a time held by that booking. The server decides. */
export function outranks(mine:Purpose,theirs:Purpose|undefined):boolean{return mine!=='other'&&(!theirs||ranks[mine]>ranks[theirs]);}
/** Times a priority booking may ask for: on the grid, not started (no grace), clear of service times and closures. */
export function takeoverRange(s:Schedule,resourceId:string,start:number,end:number):boolean{
 const onGrid=Number.isInteger(start)&&Number.isInteger(end)&&start>=s.open&&end<=s.close&&start<end&&start%s.step===0&&end%s.step===0;
 const inWindow=s.day>=s.today&&s.day<addDay(s.today,s.horizon);
 const notStarted=!(s.day===s.today&&start<s.nowMinute);
 const blocked=s.blocks.some(b=>(!b.resourceId||b.resourceId===resourceId)&&overlap(start,end,b.start,b.end));
 return onGrid&&inWindow&&notStarted&&!blocked&&!notOpenYet(s);
}
/** Plain words for what a priority booking does to one booking. */
export function takeoverSentence(a:TakeoverPreview['affected'][number]):string{
 const when=clock(a.start)+' to '+clock(a.end);
 return a.outcome==='moved'?`The booking in ${a.resources} from ${when} moves to ${a.movesTo}.`
  :a.outcome==='shortened'?`The booking in ${a.resources} from ${when}, already under way, ends at ${clock(a.newEnd!)}.`
  :`The booking in ${a.resources} from ${when} is replaced. Its member is told.`;
}
/** Plain words for a notice. */
export function noticeSentence(n:StudyNotice):string{
 const what=`Your booking${n.resources?' in '+n.resources:''} on ${new Date(n.day+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',timeZone:'UTC'})}, ${clock(n.start)} to ${clock(n.end)}`;
 switch(n.kind){
  case 'released':return n.releasedFrom?`${what} was ended at ${clock(n.releasedFrom)} by a room manager.`:`${what} was released by a room manager.`;
  case 'changed':return `${what} was changed by a room manager.`;
  case 'moved':return `${what} was moved${n.from?' from '+n.from:''} for a Contact or New Member booking. Your time is the same.`;
  case 'shortened':return `${what} was shortened to end at ${clock(n.newEnd??n.end)} for a Contact or New Member booking.`;
  case 'replaced':return `${what} was replaced by a Contact or New Member booking.`;
 }
}
/** True on a day before booking starts here. Viewing, cancelling and ending early stay possible. */
export function notOpenYet(s:Schedule,day=s.day):boolean{return !!s.firstDay&&day<s.firstDay;}
export function validRange(s:Schedule,selection:string|string[],start:number,end:number,excludeId?:string):boolean{
 const ids=typeof selection==='string'?[selection]:selection;
 const kinds=ids.map(id=>s.resources.find(r=>r.id===id&&r.active!==false)?.kind);
 if(!ids.length||ids.length>3||kinds.some(k=>!k)||new Set(kinds).size!==ids.length)return false;
 const inWindow=s.day>=s.today&&s.day<addDay(s.today,s.horizon);
 const onGrid=Number.isInteger(start)&&Number.isInteger(end)&&start>=s.open&&end<=s.close&&start<end&&start%s.step===0&&end%s.step===0;
 const notPast=!(s.day===s.today&&start+(s.startGrace??0)<s.nowMinute);
 const blocked=s.blocks.some(b=>(!b.resourceId||ids.includes(b.resourceId))&&overlap(start,end,b.start,b.end));
 const taken=s.bookings.some(b=>b.id!==excludeId&&(b.state==='confirmed'||b.state==='ended')&&bookingResources(b).some(id=>ids.includes(id))&&b.day===s.day&&overlap(start,end,b.start,b.end));
 return inWindow&&!notOpenYet(s)&&onGrid&&notPast&&!blocked&&!taken;
}
export function startOptions(s:Schedule,resourceId:string|string[],excludeId?:string):number[]{
 const result=[];
 for(let n=s.open;n<s.close;n+=s.step)if(validRange(s,resourceId,n,n+s.step,excludeId))result.push(n);
 return result;
}
export function endOptions(s:Schedule,resourceId:string|string[],start:number,excludeId?:string):number[]{
 const result=[];
 for(let n=start+s.step;n<=s.close;n+=s.step){if(!validRange(s,resourceId,start,n,excludeId))break;result.push(n);}
 return result;
}

const bookingFields:Record<string,string[]>={
 release:['bookingId','reason','expectedVersion'],
 note:['bookingId','note'],
 notice_seen:['noticeId'],
 takeover_preview:['resourceIds','day','start','end','purpose'],
 takeover:['resourceIds','day','start','end','purpose','detail','planToken','contactId'],
 reserve:['resourceId','resourceIds','day','start','end','purpose','detail','contactId'],
 hold:['resourceId','resourceIds','day','start','end','reason'],
 cancel:['bookingId','reason','expectedVersion'],
 end_early:['bookingId','reason','expectedVersion'],
 reschedule:['bookingId','reason','expectedVersion','resourceId','resourceIds','day','start','end','purpose','detail','contactId']
};
const changesExisting=(action:string)=>action==='cancel'||action==='end_early'||action==='reschedule'||action==='release';
export function parseBookingCommand(raw:unknown):BookingCommand{
 if(!isPlainObject(raw))throw Error('Invalid reservation request.');
 const p=raw,action=p.action;
 if(typeof action!=='string'||!Object.hasOwn(bookingFields,action)||typeof p.requestId!=='string'||!uuidPattern.test(p.requestId))throw Error('Invalid reservation request.');
 if(Object.keys(p).some(k=>!['requestId','action',...bookingFields[action]].includes(k)))throw Error('Unexpected reservation field.');
 if(changesExisting(action)){
  if(typeof p.bookingId!=='string'||!uuidPattern.test(p.bookingId)||!Number.isSafeInteger(p.expectedVersion)||(p.expectedVersion as number)<1)throw Error('Refresh the reservation before changing it.');
 }
 if(p.contactId!==undefined&&(typeof p.contactId!=='string'||!uuidPattern.test(p.contactId)||p.purpose!=='contact'))throw Error('Choose one of your own contacts.');
 if(action==='note'){
  if(typeof p.bookingId!=='string'||!uuidPattern.test(p.bookingId)||typeof p.note!=='string'||p.note.length>1000)throw Error('A note is up to 1,000 characters.');
  return p as unknown as BookingCommand;
 }
 if(action==='notice_seen'){
  if(typeof p.noticeId!=='string'||!uuidPattern.test(p.noticeId))throw Error('Invalid notice.');
  return p as unknown as BookingCommand;
 }
 if(action==='takeover_preview'||action==='takeover'){
  if(!Array.isArray(p.resourceIds)||p.resourceIds.length<1||p.resourceIds.length>3||new Set(p.resourceIds).size!==p.resourceIds.length||p.resourceIds.some(id=>typeof id!=='string'||!uuidPattern.test(id))||typeof p.day!=='string')throw Error('Choose one to three distinct resources and a date.');
  dayKey(p.day);
  if(!validServiceRange(p.start,p.end))throw Error('Choose a valid 30-minute time range.');
  if(p.purpose!=='contact'&&p.purpose!=='new-member')throw Error('Only Contact and New Member bookings can take a time.');
  if(action==='takeover'&&(typeof p.detail!=='string'||!p.detail.trim()||p.detail.length>120||typeof p.planToken!=='string'||!/^[a-f\d]{32}$/.test(p.planToken)))throw Error('Review the priority booking again.');
  return p as unknown as BookingCommand;
 }
 if(action!=='reserve'&&!validReason(p.reason))throw Error('Give a reason (5 to 240 characters).');
 if(action==='reserve'||action==='hold'||action==='reschedule'){
  const ids=p.resourceIds===undefined?[p.resourceId]:p.resourceIds;
  if((p.resourceIds!==undefined&&p.resourceId!==undefined)||!Array.isArray(ids)||ids.length<1||ids.length>3||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!uuidPattern.test(id))||typeof p.day!=='string')throw Error('Choose one to three distinct resources and a date.');
  dayKey(p.day);
  if(!validServiceRange(p.start,p.end))throw Error('Choose a valid 30-minute time range.');
  if(action!=='hold'&&(!purposes.some(x=>x.id===p.purpose)||typeof p.detail!=='string'||!p.detail.trim()||p.detail.length>(p.purpose==='other'?240:120)))throw Error('Complete the reservation purpose.');
 }
 return p as unknown as BookingCommand;
}

/** No weekday has implicit restrictions. Live calendars are supplied by the database. */
export function serviceBlocks(day:string):Block[]{
 dayKey(day);
 return [];
}
/** Fictional test fixture for unit and browser tests; never imported by server handlers. */
export function demoSchedule(day:string,today=day,manager=false):Schedule{
 const resources:Resource[]=[];
 for(const[kind,count,prefix,offset]of [['room',4,'Room',0],['whiteboard',5,'Board',10],['tv',3,'TV',20]] as const)
  for(let n=1;n<=count;n++)resources.push({id:`92000000-0000-4000-8000-${String(n+offset).padStart(12,'0')}`,name:`${prefix} ${n}`,kind});
 return{day,today,nowMinute:540,open:600,close:1380,step:30,horizon:4,resources,canManage:manager,blocks:serviceBlocks(day),bookings:[
  {id:'93000000-0000-4000-8000-000000000001',resourceId:resources[0].id,day,start:720,end:780,state:'confirmed',mine:false,label:'Reserved',hold:false},
  {id:'93000000-0000-4000-8000-000000000002',resourceId:resources[1].id,day,start:960,end:1020,state:'confirmed',mine:true,label:'You · fictional member',purpose:'contact',detail:'Example contact',hold:false}
 ]};
}
/** In-memory mirror of the database booking rules, used only by test fixtures. */
export function simulate(s:Schedule,raw:unknown):Schedule{
 const p=parseBookingCommand(raw),next=structuredClone(s),ids=p.resourceIds??[p.resourceId!];
 if(p.action==='notice_seen'){next.notices=(next.notices??[]).filter(n=>n.id!==p.noticeId);return next;}
 if(p.action==='note'){
  const b=next.bookings.find(x=>x.id===p.bookingId);
  if(!b||!s.canManage)throw Error('Reservation-manager permission required.');
  if(p.note!.trim())b.note=p.note!.trim();else delete b.note;
  return next;
 }
 if(p.action==='takeover_preview'||p.action==='takeover')throw Error('Priority booking is answered by the test route.');
 if(p.action==='release'){
  const b=next.bookings.find(x=>x.id===p.bookingId);
  if(!b||!s.canManage||b.mine||b.hold)throw Error('Only another member\'s booking can be released.');
 }
 if(changesExisting(p.action)){
  const b=next.bookings.find(x=>x.id===p.bookingId);
  if(!b||(!b.mine&&!s.canManage)||(b.hold&&!s.canManage)||b.state!=='confirmed'||b.day<s.today||(b.day===s.today&&b.end<=s.nowMinute))throw Error('This reservation cannot be changed.');
  if(p.expectedVersion!==(b.version??1))throw Error('Reservation changed; refresh first.');
  const releaseRunning=p.action==='release'&&b.day===s.today&&b.start<s.nowMinute;
  if(p.action==='cancel'||(p.action==='release'&&!releaseRunning)){b.state='cancelled';b.cancelReason=p.reason?.trim();}
  else if(releaseRunning){const release=nextSlot(s.nowMinute,s.step);if(release>=b.end)throw Error('No remaining full time slot can be released.');b.originalEnd=b.end;b.end=release;b.state='ended';}
  else if(p.action==='end_early'){
   const release=nextSlot(s.nowMinute,s.step);
   if(b.hold||b.day!==s.today||b.start>=s.nowMinute||release<=b.start||release>=b.end)throw Error('No remaining full time slot can be released.');
   b.originalEnd=b.end;b.end=release;b.state='ended';
  }else{
   if(!p.resourceIds&&bookingResources(b).length>1)throw Error('Select all resources when changing a combined reservation.');
   if(b.hold||(b.day===s.today&&b.start<=s.nowMinute))throw Error('Only future reservations can be rescheduled.');
   if(notOpenYet(s,p.day))throw Error(STARTS_LATER);
   if(p.day!==s.day||!validRange(s,ids,p.start!,p.end!,b.id))throw Error('That time is unavailable. Your original reservation is unchanged.');
   b.resourceId=ids[0];b.resourceIds=ids;b.day=p.day!;b.start=p.start!;b.end=p.end!;b.purpose=p.purpose;b.detail=p.detail?.trim();
  }
  b.version=(b.version??1)+1;return next;
 }
 if(p.action==='hold'&&!s.canManage)throw Error('Reservation-manager permission required.');
 if(notOpenYet(s,p.day))throw Error(STARTS_LATER);
 if(p.day!==s.day||!validRange(s,ids,p.start!,p.end!))throw Error('That time is no longer available. Choose another.');
 next.bookings.push({id:crypto.randomUUID(),resourceId:ids[0],resourceIds:ids,day:s.day,start:p.start!,end:p.end!,version:1,state:'confirmed',mine:true,label:p.action==='hold'?'Unavailable':'You · fictional member',hold:p.action==='hold',...(p.action==='reserve'?{purpose:p.purpose,detail:p.detail?.trim()}:{detail:p.reason?.trim()})});
 return next;
}

/**
 * Onboarding drive and match list (one app plan, Phase 0: ac-f13, ac-f14, ac-p04, ac-s01).
 * Each name from an old app (the duty app first) is matched to the lvz.app member record it belongs to.
 * Group leaders, pastoral staff and member administrators verify rows; the owner loads names and approves the list.
 * Database: supabase/migrations/20261218020000_accounts_onboarding_drive.sql.
 */
export type MatchState='open'|'confirmed'|'exception'|'skipped';
export type MatchRow={id:string;name:string;state:MatchState;version:number;note:string|null;decidedAt:string|null;decidedBy:string|null;suggestedId:string|null;memberId:string|null;sharedRecord:boolean};
export type DriveMember={id:string;name:string;status:'active'|'intake';place:string;hasLogin:boolean;placementCategory?:string|null};
export type Readiness={activeMembers:number;withLogin:number;placed:number;openInvitations:number;unassigned:number;rows:number;open:number;exceptions:number;confirmed:number;skipped:number;confirmedWithLogin:number;confirmedMembers:number};
export type Drive={source:'worship-duty';owner:boolean;rows:MatchRow[];members:DriveMember[];approval:{approvedAt:string;approvedBy:string|null;rows:number;current:boolean}|null;readiness:Readiness};
export type MatchCommand=
 |{action:'load';names:string[]}
 |{action:'confirm';id:string;expectedVersion:number;memberId:string;note?:string}
 |{action:'exception';id:string;expectedVersion:number;note:string}
 |{action:'reopen'|'remove';id:string;expectedVersion:number}
 |{action:'skip';id:string;expectedVersion:number;note:string}
 |{action:'approve'}
 |{action:'withdraw';note:string};

const NAME_MAX=120,LOAD_MAX=400;
/** One name per line (or comma or tab separated, as pasted from a sheet). Spaces tidied, repeats kept once, case-insensitively. */
export function namesFromPaste(text:string):{names:string[];skipped:number}{
 const seen=new Set<string>(),names:string[]=[];let skipped=0;
 for(const raw of text.split(/[\n\r\t,]+/)){
  const name=raw.replace(/\s+/g,' ').trim();
  if(!name)continue;
  if(name.length<2||name.length>NAME_MAX){skipped++;continue;}
  const key=name.toLowerCase();
  if(seen.has(key)){skipped++;continue;}
  seen.add(key);names.push(name);
 }
 return {names,skipped};
}
/** Batches the server accepts (at most 400 names per call). */
export function loadBatches(names:string[]):string[][]{
 const out:string[][]=[];for(let i=0;i<names.length;i+=LOAD_MAX)out.push(names.slice(i,i+LOAD_MAX));return out;
}
const n=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0?v:0;
const text=(v:unknown)=>typeof v==='string'?v:null;
const STATES:readonly MatchState[]=['open','confirmed','exception','skipped'];
/** Reads the database answer defensively; anything unexpected becomes an error, never a guessed value. */
export function parseDrive(value:unknown):Drive{
 const d=value as Record<string,unknown>|null;
 if(!d||typeof d!=='object'||d.source!=='worship-duty'||!Array.isArray(d.rows)||!Array.isArray(d.members)||typeof d.readiness!=='object'||!d.readiness)throw new Error('The match list could not be read.');
 const rows=d.rows.map(raw=>{const r=raw as Record<string,unknown>;
  if(typeof r.id!=='string'||typeof r.name!=='string'||!STATES.includes(r.state as MatchState)||!Number.isInteger(r.version))throw new Error('The match list could not be read.');
  return {id:r.id,name:r.name,state:r.state as MatchState,version:r.version as number,note:text(r.note),decidedAt:text(r.decidedAt),decidedBy:text(r.decidedBy),suggestedId:text(r.suggestedId),memberId:text(r.memberId),sharedRecord:r.sharedRecord===true};});
 const members=d.members.map(raw=>{const m=raw as Record<string,unknown>;
  if(typeof m.id!=='string'||typeof m.name!=='string')throw new Error('The match list could not be read.');
  return {id:m.id,name:m.name,status:m.status==='intake'?'intake' as const:'active' as const,place:typeof m.place==='string'?m.place:'Unassigned',hasLogin:m.hasLogin===true,placementCategory:text(m.placementCategory)};});
 const r=d.readiness as Record<string,unknown>;
 const readiness:Readiness={activeMembers:n(r.activeMembers),withLogin:n(r.withLogin),placed:n(r.placed),openInvitations:n(r.openInvitations),unassigned:n(r.unassigned),rows:n(r.rows),open:n(r.open),exceptions:n(r.exceptions),confirmed:n(r.confirmed),skipped:n(r.skipped),confirmedWithLogin:n(r.confirmedWithLogin),confirmedMembers:n(r.confirmedMembers)};
 const a=d.approval as Record<string,unknown>|null;
 const approval=a&&typeof a==='object'&&typeof a.approvedAt==='string'?{approvedAt:a.approvedAt,approvedBy:text(a.approvedBy),rows:n(a.rows),current:a.current===true}:null;
 return {source:'worship-duty',owner:d.owner===true,rows,members,approval,readiness};
}
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Checks a command from the browser before it reaches the database, which checks everything again. */
export function parseMatchCommand(value:unknown):MatchCommand&{requestId:string}{
 const c=value as Record<string,unknown>|null;
 if(!c||typeof c!=='object'||typeof c.requestId!=='string'||!ID.test(c.requestId))throw new Error('Invalid request.');
 const id=()=>{if(typeof c.id!=='string'||!ID.test(c.id))throw new Error('Invalid row.');return c.id;};
 const version=()=>{if(!Number.isInteger(c.expectedVersion)||(c.expectedVersion as number)<1)throw new Error('Invalid row.');return c.expectedVersion as number;};
 const note=(required:boolean)=>{const v=typeof c.note==='string'?c.note.trim():'';if(v.length>300||(required&&!v))throw new Error(required?'Add a short reason.':'Note too long.');return v;};
 const requestId=c.requestId;
 switch(c.action){
  case 'load':{if(!Array.isArray(c.names)||!c.names.length||c.names.length>LOAD_MAX||c.names.some(x=>typeof x!=='string'||x.trim().length<2||x.length>NAME_MAX))throw new Error('Send 1 to 400 names.');return {requestId,action:'load',names:c.names as string[]};}
  case 'confirm':{if(typeof c.memberId!=='string'||!ID.test(c.memberId))throw new Error('Choose a member record.');const v=note(false);return {requestId,action:'confirm',id:id(),expectedVersion:version(),memberId:c.memberId,...(v?{note:v}:{})};}
  case 'exception':return {requestId,action:'exception',id:id(),expectedVersion:version(),note:note(true)};
  case 'skip':return {requestId,action:'skip',id:id(),expectedVersion:version(),note:note(true)};
  case 'reopen':case 'remove':return {requestId,action:c.action,id:id(),expectedVersion:version()};
  case 'approve':return {requestId,action:'approve'};
  case 'withdraw':return {requestId,action:'withdraw',note:note(true)};
  default:throw new Error('Invalid request.');
 }
}
/** Plain words for the drive numbers. */
export function readinessLines(r:Readiness){
 return [
  {label:'Can sign in',value:`${r.withLogin} of ${r.activeMembers}`,note:'active members with a working account'},
  {label:'Invitations waiting',value:String(r.openInvitations),note:'sent and not used yet'},
  {label:'Waiting for a leader',value:String(r.unassigned),note:'new signups not placed yet'},
  {label:'Duty names matched',value:`${r.confirmed} of ${r.rows}`,note:r.exceptions?`${r.exceptions} in the queue`:r.open?`${r.open} still to check`:'all checked'},
  {label:'Matched and signed in',value:`${r.confirmedWithLogin} of ${r.confirmedMembers}`,note:'matched people who can sign in'},
 ];
}

const ROSTER_REVIEW_RESULTS=[
 'nothing-to-attach','different-member','list-approval','renew-approval','module-unavailable','preview-passed',
 'service-unpublished','upcoming-overlap','upcoming-eligibility','upcoming-availability','upcoming-conflict','slot-conflict',
] as const;

type RosterReviewResult=typeof ROSTER_REVIEW_RESULTS[number];
export type RosterReview={historical:number;upcoming:number;previouslyAttached:number;result:RosterReviewResult};

export function parseRosterReviewRequest(value:unknown){
 const row=value as Record<string,unknown>|null;
 if(!row||typeof row.id!=='string'||!ID.test(row.id)||typeof row.expectedVersion!=='number'||
    !Number.isInteger(row.expectedVersion)||row.expectedVersion<1||row.expectedVersion>2147483647)throw new Error('Invalid match row.');
 return {id:row.id,expectedVersion:row.expectedVersion};
}

export function parseRosterReview(value:unknown):RosterReview|null{
 if(!value||typeof value!=='object')return null;
 const review=value as Record<string,unknown>;
 const {historical,upcoming,previouslyAttached,result}=review;
 if(![historical,upcoming,previouslyAttached].every(count=>typeof count==='number'&&Number.isSafeInteger(count)&&count>=0)||
    !ROSTER_REVIEW_RESULTS.includes(result as RosterReviewResult))return null;
 return {historical,upcoming,previouslyAttached,result} as RosterReview;
}

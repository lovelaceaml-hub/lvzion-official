/**
 * Roster check and duplicate merge (one app plan, Phase 0: ac-p03 and ac-p05).
 * Pastoral staff, member administrators and the owner see pairs of records that share a name, a private email or a
 * phone number, merge one into the other, and undo a merge. Contacts are compared in the database, never sent here.
 * Database: supabase/migrations/20261218171500_member_duplicate_merge.sql.
 */
export type MergeReason='name'|'email'|'phone';
export type PairMember={id:string;name:string;status:'active'|'intake';place:string;hasLogin:boolean};
export type DuplicatePair={a:PairMember;b:PairMember;reasons:MergeReason[]};
export type MergeEntry={id:string;kept:{id:string;name:string};merged:{id:string;name:string};reason:string;mergedAt:string;mergedBy:string|null;movedLogin:boolean;undoneAt:string|null};
export type RosterCounts={active:number;unassigned:number;inactive:number;withLogin:number;unplaced:number;noContact:number;pairs:number;sameName:number;sameEmail:number;samePhone:number;liveMerges:number};
export type RosterCheck={owner:boolean;counts:RosterCounts;pairs:DuplicatePair[];merges:MergeEntry[]};
export type MergeCommand={action:'merge';keepId:string;mergeId:string;reason:string;checked?:true}|{action:'undo';mergeId:string;reason:string};

/** The database asks for a second confirmation with a message that starts this way. */
export const needsCheck=(message:string)=>message.startsWith('Check in person first:');

const BAD='The roster check could not be read.';
const n=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0?v:0;
const REASONS:readonly MergeReason[]=['name','email','phone'];
function person(v:unknown):PairMember{
 const p=v as Record<string,unknown>|null;
 if(!p||typeof p.id!=='string'||typeof p.name!=='string')throw new Error(BAD);
 return {id:p.id,name:p.name,status:p.status==='intake'?'intake':'active',place:typeof p.place==='string'?p.place:'Unassigned',hasLogin:p.hasLogin===true};
}
function ref(v:unknown){const p=v as Record<string,unknown>|null;if(!p||typeof p.id!=='string'||typeof p.name!=='string')throw new Error(BAD);return {id:p.id,name:p.name};}
/** Reads the database answer defensively; anything unexpected becomes an error, never a guessed value. */
export function parseRosterCheck(value:unknown):RosterCheck{
 const d=value as Record<string,unknown>|null;
 if(!d||typeof d!=='object'||!Array.isArray(d.pairs)||!Array.isArray(d.merges)||!d.counts||typeof d.counts!=='object')throw new Error(BAD);
 const c=d.counts as Record<string,unknown>;
 const counts:RosterCounts={active:n(c.active),unassigned:n(c.unassigned),inactive:n(c.inactive),withLogin:n(c.withLogin),unplaced:n(c.unplaced),noContact:n(c.noContact),pairs:n(c.pairs),sameName:n(c.sameName),sameEmail:n(c.sameEmail),samePhone:n(c.samePhone),liveMerges:n(c.liveMerges)};
 const pairs=d.pairs.map(raw=>{const p=raw as Record<string,unknown>;
  if(!Array.isArray(p.reasons))throw new Error(BAD);
  return {a:person(p.a),b:person(p.b),reasons:p.reasons.filter((r):r is MergeReason=>REASONS.includes(r as MergeReason))};});
 const merges=d.merges.map(raw=>{const g=raw as Record<string,unknown>;
  if(typeof g.id!=='string'||typeof g.reason!=='string'||typeof g.mergedAt!=='string')throw new Error(BAD);
  return {id:g.id,kept:ref(g.kept),merged:ref(g.merged),reason:g.reason,mergedAt:g.mergedAt,mergedBy:typeof g.mergedBy==='string'?g.mergedBy:null,movedLogin:g.movedLogin===true,undoneAt:typeof g.undoneAt==='string'?g.undoneAt:null};});
 return {owner:d.owner===true,counts,pairs,merges};
}
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Checks a command from the browser before it reaches the database, which checks everything again. */
export function parseMergeCommand(value:unknown):MergeCommand&{requestId:string}{
 const c=value as Record<string,unknown>|null;
 if(!c||typeof c!=='object'||typeof c.requestId!=='string'||!ID.test(c.requestId))throw new Error('Invalid request.');
 const reason=typeof c.reason==='string'?c.reason.trim():'';
 if(reason.length<5||reason.length>300)throw new Error('Say in a few words how you know.');
 const requestId=c.requestId;
 if(c.action==='merge'){
  if(typeof c.keepId!=='string'||!ID.test(c.keepId)||typeof c.mergeId!=='string'||!ID.test(c.mergeId)||c.keepId===c.mergeId)throw new Error('Choose the two records.');
  return {requestId,action:'merge',keepId:c.keepId,mergeId:c.mergeId,reason,...(c.checked===true?{checked:true as const}:{})};
 }
 if(c.action==='undo'){if(typeof c.mergeId!=='string'||!ID.test(c.mergeId))throw new Error('Choose a merge.');return {requestId,action:'undo',mergeId:c.mergeId,reason};}
 throw new Error('Invalid request.');
}
/** Plain words for what two records have in common. */
export function reasonText(reasons:MergeReason[]){
 const words=reasons.map(r=>r==='name'?'name':r==='email'?'email':'phone number');
 return words.length?`Same ${words.length>1?words.slice(0,-1).join(', ')+' and '+words.at(-1):words[0]}`:'';
}
/** Which record to keep by default: the active one, then the one with a login, then the first. */
export function suggestedKeep(p:DuplicatePair):string{
 if(p.a.status!==p.b.status)return p.a.status==='active'?p.a.id:p.b.id;
 if(p.a.hasLogin!==p.b.hasLogin)return p.a.hasLogin?p.a.id:p.b.id;
 return p.a.id;
}
/** The roster numbers in plain words. */
export function rosterLines(c:RosterCounts){
 return [
  {label:'Active records',value:String(c.active),note:`${c.withLogin} can sign in`},
  {label:'Possible duplicates',value:String(c.pairs),note:c.pairs?[c.sameName&&`${c.sameName} same name`,c.sameEmail&&`${c.sameEmail} same email`,c.samePhone&&`${c.samePhone} same phone`].filter(Boolean).join(' · '):'none found'},
  {label:'Waiting for a leader',value:String(c.unassigned),note:'new signups not placed yet'},
  {label:'No group yet',value:String(c.unplaced),note:'active records without a placement'},
  {label:'No contact on file',value:String(c.noContact),note:'no private email or phone'},
 ];
}

/**
 * Suggested matches for new sign-ups (Anthony, 2026-12-23: "If no email, just have it match suggested when they
 * sign up"). The database suggests records that may be the same person; pastoral staff, member administrators or the
 * owner decide. Database: supabase/migrations/20261225010000_first_sign_in.sql.
 */
export type MatchWhy='same'|'close'|'only-first'|'first';
export type MatchRecord={id:string;name:string;place:string;leads:boolean;prepared:boolean};
export type SignupMatch={id:string;concert:{name:string;leader:string|null}|null;matches:(MatchRecord&{why:MatchWhy})[]};
export type SignupMatches={owner:boolean;waiting:SignupMatch[];records:MatchRecord[]};
const WHY:Record<MatchWhy,string>={same:'Same name',close:'Very close name','only-first':'First name only on file',first:'Same first name'};
export const whyText=(why:MatchWhy)=>WHY[why];
export function parseSignupMatches(value:unknown):SignupMatches{
 const bad=()=>new Error('Suggested matches could not be read.');
 const d=value as {waiting?:unknown;records?:unknown}|null;
 if(!d||!Array.isArray(d.waiting)||!Array.isArray(d.records))throw bad();
 const record=(raw:unknown):MatchRecord=>{const r=raw as Record<string,unknown>|null;
  if(!r||typeof r.id!=='string'||typeof r.name!=='string')throw bad();
  return {id:r.id,name:r.name,place:typeof r.place==='string'?r.place:'Unassigned',leads:r.leads===true,prepared:r.prepared===true};};
 return {owner:(d as {owner?:unknown}).owner===true,records:d.records.map(record),waiting:d.waiting.map(raw=>{const w=raw as Record<string,unknown>|null;
  if(!w||typeof w.id!=='string'||!Array.isArray(w.matches))throw bad();
  const c=w.concert as Record<string,unknown>|null;
  return {id:w.id,concert:c&&typeof c.name==='string'?{name:c.name,leader:typeof c.leader==='string'?c.leader:null}:null,
   matches:w.matches.map(m=>{const why=(m as {why?:unknown}).why;return {...record(m),why:typeof why==='string'&&Object.hasOwn(WHY,why)?why as MatchWhy:'first'};})};})};
}
/** Sign-ups that may be a leader come first. */
export function leadersFirst<T extends {id:string}>(people:T[],found:SignupMatches|null):T[]{
 const lead=new Set(found?.waiting.filter(w=>w.matches.some(m=>m.leads)).map(w=>w.id));
 return [...people].sort((a,b)=>Number(lead.has(b.id))-Number(lead.has(a.id)));
}

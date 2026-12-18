/**
 * Opening one contact from another page (My Week) without putting its id in the address.
 * The id waits in this tab's session storage until Contacts reads it once. Nothing else is stored.
 */
const KEY='lvz-contacts-open';
export type HandOff={id:string;log?:'study'};
export function handOff(value:HandOff){try{sessionStorage.setItem(KEY,JSON.stringify(value));}catch{/* storage off: Contacts opens on Today */}}
export function takeHandOff():HandOff|null{
 try{
  const raw=sessionStorage.getItem(KEY);sessionStorage.removeItem(KEY);if(!raw)return null;
  const o=JSON.parse(raw) as Record<string,unknown>;
  if(typeof o.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(o.id))return null;
  return o.log==='study'?{id:o.id,log:'study'}:{id:o.id};
 }catch{return null;}
}

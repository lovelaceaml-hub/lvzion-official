export type MediaCommandValue=string|number|boolean|Record<string,unknown>|null;
export type MediaCommandData=Record<string,MediaCommandValue>;

/** Keep an uncertain submission tied to its database receipt for the life of this workspace. */
export function mediaRequestIds(createId:()=>string=()=>crypto.randomUUID()){
 const pending=new Map<string,string>();
 return {
  begin(action:string,data:MediaCommandData){
   const key=JSON.stringify([action,Object.entries(data).sort(([a],[b])=>a.localeCompare(b))]);
   const id=pending.get(key)??createId();
   pending.set(key,id);
   return {
    id,
    confirm(){
     if(pending.get(key)!==id)return false;
     pending.delete(key);
     return true;
    },
   };
  },
  clear(){pending.clear();},
 };
}

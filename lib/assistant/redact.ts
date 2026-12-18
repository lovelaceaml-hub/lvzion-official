/**
 * Fields Little must never receive. An area lists them (Area.neverRead in areas.ts); every read for that area
 * loses them before the model sees it, after the area's own view. The module still gets the full answer for its
 * own checks, and writes still go through the module's parser, so Little can save a note it can never read back.
 *
 * A path is keys from the top of the answer joined by dots; arrays are passed through, so "care.details" is the
 * details of every care item. "**.note" removes the key "note" at any depth.
 * Use it for care notes, student notes, overseer text and anything else a module keeps from the assistant.
 */
const MAX_DEPTH=40;
type Rule={any:boolean;path:string[]};
const parse=(p:string):Rule=>p.startsWith('**.')?{any:true,path:p.slice(3).split('.')}:{any:false,path:p.split('.')};

export function withoutFields(data:unknown,fields:readonly string[]|undefined):unknown{
 if(!fields?.length)return data;
 const rules=fields.map(parse);
 // at: how far along each rule this value sits; a rule ends where its last key is dropped.
 const walk=(v:unknown,at:Map<Rule,number>,depth:number):unknown=>{
  if(depth>MAX_DEPTH)return null; // deeper than any module answer: drop rather than pass it on unchecked
  if(Array.isArray(v))return v.map(x=>walk(x,at,depth+1));
  if(!v||typeof v!=='object')return v;
  const out:Record<string,unknown>={};
  for(const [k,x] of Object.entries(v as Record<string,unknown>)){
   const next=new Map<Rule,number>();let drop=false;
   for(const r of rules){
    const starts=r.any?[0,...(at.has(r)?[at.get(r)!]:[])]:at.has(r)?[at.get(r)!]:[];
    for(const i of starts)if(r.path[i]===k){if(i===r.path.length-1)drop=true;else next.set(r,Math.max(next.get(r)??0,i+1));}
   }
   if(!drop)out[k]=walk(x,next,depth+1);
  }
  return out;
 };
 return walk(data,new Map(rules.filter(r=>!r.any).map(r=>[r,0])),0);
}

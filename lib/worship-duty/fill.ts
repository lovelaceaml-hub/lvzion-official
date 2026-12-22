/* Fill, ported from the duty app (worship-duty-app app/lib/fill.js, the rules Anthony's leaders use today)
   for lvz.app (one app plan, thread A1, Slice 2). A member for each empty duty, when a leader asks.
   Nothing is saved here: the leader sees the proposals first, and the database checks every rule
   again when they are saved (worship_batch and the assignment guard).

   A member is a choice when they can take the duty then (active on the department list, trained for
   it, available at that service) and may hold it alongside whatever they already do in that service
   (one duty, or one prayer with one usher duty, a Children's Teachers place with one usher duty, or a
   pair the owner allowed).

   A duty with a default member (Opening Prayer: duty defaults) goes to the default whenever they can
   take it, and to no one else: when they cannot, it stays empty for the leader to fill by hand. The
   default never gets another duty from Fill.

   An usher duty goes first to someone praying in that service (Thanks or Closing Prayer), whatever the
   mode: the prayers lead and the ushers follow. A service's duties are filled in catalog order, so its
   prayers are settled before its ushers. When more than one person praying could take it, the fairest goes.

   Everyone else is chosen the leader's way:
   - 'auto' (the default), fairest first: no other duty that day; fewest duties that month (past services
     and this fill count); least served lately (last 8 weeks plus upcoming); served longest ago; then a
     different order for each service, so no name always wins a tie.
   - 'rotation': whoever has gone longest without a turn goes first, ties by name. A department's duties
     share the turns, except that the Presider and Opening Prayer each take turns of their own. An usher
     duty held by someone praying in that service is not a turn.
   - 'random': anyone who can take it.
   - 'pattern' (Usual): the department's habits over the 60 days before the first service: no other duty
     that day; still under their usual number a month in this department; turns shared in proportion to
     the habit (this duty at this kind of service, this duty, this kind of service in the department);
     then as in Auto.

   Nobody set to Manual only in a duty's department is proposed, except as that duty's default.
   When no one is free for a duty, Fill moves its own picks in that service around to free someone, and
   another free member takes the duty they leave. Duties already saved never move. */

export type FillMode='pattern'|'auto'|'rotation'|'random';
export const FILL_MODES:readonly (readonly [FillMode,string,string])[]=[
 ['pattern','Usual (learns habits)','Who usually does each duty at each service goes first, about as often as they usually serve.'],
 ['auto','Auto (fairest first)','People with the fewest duties this month go first.'],
 ['rotation','Rotation (take turns)','Whoever has waited longest since their last turn goes first.'],
 ['random','Random','Anyone free, picked at random.'],
];
export type UnfilledReason='default'|'nobody'|'away'|'manual'|'serving';
export const UNFILLED_REASONS:Record<UnfilledReason,readonly [string,string]>={
 default:['Default not free','The default for this duty cannot take it then. Choose someone by hand.'],
 nobody:['No one takes it','No one on the list takes this duty.'],
 away:['No one free then','No one who takes this duty is available then.'],
 manual:['Only manual picks','Everyone free for it is set to Manual only. Choose someone by hand.'],
 serving:['Everyone free is serving','Everyone available already serves in this service.'],
};

/** One service: its id, Las Vegas date, kind (worship and period), start (ms) and duty -> member key. */
export type FillService={id:string;date:string;kind:string;startsAt:number;assignments:Readonly<Record<string,string>>;heldDutyIds?:readonly string[]};
/** A department list entry. `key` identifies the member (their id); `name` only breaks Rotation ties. */
export type FillProfile={key:string;name:string;active:boolean;duties:readonly string[];manualOnly:boolean;available:(service:FillService)=>boolean};
/** The catalog's rules: duty order, departments, prayers, ushers and which duties one person may hold together. */
export type FillRules={order:readonly string[];department:(duty:string)=>string;isPrayer:(duty:string)=>boolean;isUsher:(duty:string)=>boolean;allowedTogether:(duties:readonly string[])=>boolean;turnOf?:(duty:string)=>string};
export type Stats=Readonly<Record<string,{past8?:number;upcoming?:number;last?:string}>>;
export type Proposal={serviceId:string;duty:string;key:string;name:string};
export type Unfilled={serviceId:string;duty:string;reason:UnfilledReason};
export type FillOptions={mode?:FillMode;history?:readonly FillService[];random?:()=>number;defaults?:Readonly<Record<string,string>>};

const HABIT_DAYS=60;
const addDays=(d:string,n:number)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const byStart=(a:FillService,b:FillService)=>a.startsAt-b.startsAt||a.id.localeCompare(b.id);

/** A small stable number for a member at a service, to break ties fairly. */
function spread(key:string,id:string){let h=2166136261;for(const c of key+'|'+id)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;}

/** The duties a member holds in a service, apart from `duty`. */
export function otherDuties(assignments:Readonly<Record<string,string>>,key:string,duty:string){return key?Object.keys(assignments).filter(d=>d!==duty&&assignments[d]===key):[];}
export function canAdd(rules:FillRules,held:readonly string[],duty:string){return rules.allowedTogether(held.filter(d=>d!==duty).concat(duty));}
export function canAlsoServe(rules:FillRules,assignments:Readonly<Record<string,string>>,key:string,duty:string){return canAdd(rules,otherDuties(assignments,key,duty),duty);}
export function prayerOf(rules:FillRules,assignments:Readonly<Record<string,string>>,key:string){return otherDuties(assignments,key,'').find(rules.isPrayer)??'';}
/** Whether a profile takes the duty at all, and whether they can take it at this service. */
export const takesDuty=(p:FillProfile|undefined,duty:string)=>!!p&&p.active&&p.duties.includes(duty);
export const canTake=(p:FillProfile|undefined,service:FillService,duty:string)=>takesDuty(p,duty)&&p!.available(service);

/** Load for Fill, suggestions and Checks: duties in the last 8 weeks plus upcoming, and the last date served. */
export function workload(services:readonly FillService[],today:string){
 const eight=addDays(today,-56),stats:Record<string,{past4:number;past8:number;upcoming:number;total:number;last:string;next:string}>={};
 const four=addDays(today,-28);
 for(const s of services)for(const key of Object.values(s.assignments)){
  if(!key)continue;
  const e=stats[key]??(stats[key]={past4:0,past8:0,upcoming:0,total:0,last:'',next:''});
  e.total++;
  if(s.date<today){if(s.date>=eight)e.past8++;if(s.date>=four)e.past4++;if(s.date>e.last)e.last=s.date;}
  else{e.upcoming++;if(!e.next||s.date<e.next)e.next=s.date;}
 }
 return stats;
}
export const recentLoad=(stats:Stats,key:string)=>(stats[key]?.past8??0)+(stats[key]?.upcoming??0);

type Key=(string|number)[];
function sortBy<T extends FillProfile>(list:readonly T[],keyOf:(key:string)=>Key){
 const compare=(a:Key,b:Key)=>{for(let i=0;i<a.length;i++){const x=a[i],y=b[i];const d=typeof x==='string'?x.localeCompare(y as string):(x as number)-(y as number);if(d)return d;}return 0;};
 return list.map(p=>[keyOf(p.key),p] as const).sort((a,b)=>compare(a[0],b[0])).map(([,p])=>p);
}

function tally(rules:FillRules,ordered:FillService[],history:readonly FillService[],mode:FillMode){
 const kindOf=(s:FillService)=>s.kind;
 const turnOf=rules.turnOf??((duty:string)=>duty==='presider'||duty==='opening_prayer'?duty:rules.department(duty));
 const ids=new Set(ordered.map(s=>s.id)),months=new Set(ordered.map(s=>s.date.slice(0,7))),days=new Set(ordered.map(s=>s.date));
 const end=ordered[ordered.length-1].startsAt;
 const monthCount:Record<string,Record<string,number>>={},dayNames:Record<string,Set<string>>={},lastTurn:Record<string,Record<string,number>>={};
 const departmentMonth:Record<string,Record<string,number>>={},habitMonth:Record<string,Record<string,number>>={};
 const isTurn=(assignments:Readonly<Record<string,string>>,duty:string,key:string)=>!(rules.isUsher(duty)&&prayerOf(rules,assignments,key));
 const note=(service:FillService,duty:string,key:string,assignments:Readonly<Record<string,string>>)=>{
  const m=service.date.slice(0,7);
  if(months.has(m)){
   (monthCount[m]??={})[key]=(monthCount[m][key]??0)+1;
   const dk=m+'|'+rules.department(duty);(departmentMonth[dk]??={})[key]=(departmentMonth[dk][key]??0)+1;
   for(const hk of ['duty|'+duty+'|'+kindOf(service),'duty|'+duty,'kind|'+rules.department(duty)+'|'+kindOf(service)]){const row=habitMonth[m+'|'+hk]??={};row[key]=(row[key]??0)+1;}
  }
  if(days.has(service.date))(dayNames[service.date]??=new Set()).add(key);
  if(service.startsAt<=end&&isTurn(assignments,duty,key)){const line=lastTurn[turnOf(duty)]??={};if(!(line[key]>=service.startsAt))line[key]=service.startsAt;}
 };
 const noteAll=(s:FillService)=>{for(const [duty,key] of Object.entries(s.assignments))if(key)note(s,duty,key,s.assignments);};
 for(const s of history)if(s&&/^\d{4}-\d{2}-\d{2}$/.test(s.date)&&!ids.has(s.id))noteAll(s);
 ordered.forEach(noteAll);
 const habitTo=ordered[0].date,habitFrom=addDays(habitTo,-HABIT_DAYS),habits:Record<string,Record<string,number>>={};
 const count=(k:string,key:string)=>{const row=habits[k]??={};row[key]=(row[key]??0)+1;};
 if(mode==='pattern')for(const s of history){
  if(!s||!(s.date>=habitFrom&&s.date<habitTo)||ids.has(s.id))continue;
  for(const [duty,key] of Object.entries(s.assignments)){
   if(!key||!rules.order.includes(duty))continue;
   const dept=rules.department(duty);
   count('duty|'+duty+'|'+kindOf(s),key);count('duty|'+duty,key);count('kind|'+dept+'|'+kindOf(s),key);count('department|'+dept,key);
  }
 }
 const habit=(k:string,key:string)=>habits[k]?.[key]??0;
 const usualPerMonth=(dept:string,key:string)=>Math.max(1,Math.round(habit('department|'+dept,key)*30.4/HABIT_DAYS));
 return{note,habit,usualPerMonth,monthCount,dayNames,lastTurn,departmentMonth,habitMonth,turnOf,isTurn};
}
type Known=ReturnType<typeof tally>;

function orderKeys(rules:FillRules,known:Known,stats:Stats,names:Map<string,string>){
 const {habit,usualPerMonth,monthCount,dayNames,lastTurn,departmentMonth,habitMonth}=known;
 const remember=(keyOf:(key:string)=>Key)=>{const seen=new Map<string,Key>();return(key:string)=>{if(!seen.has(key))seen.set(key,keyOf(key));return seen.get(key)!;};};
 const fairKey=(service:FillService,id:string)=>{
  const day=dayNames[service.date]??new Set(),month=monthCount[service.date.slice(0,7)]??{};
  return remember(key=>[day.has(key)?1:0,month[key]??0,recentLoad(stats,key),stats[key]?.last??'',spread(key,id)]);
 };
 const patternKey=(service:FillService,id:string,duty:string)=>{
  const fairOf=fairKey(service,id),dept=rules.department(duty),day=dayNames[service.date]??new Set();
  const m=service.date.slice(0,7),month=departmentMonth[m+'|'+dept]??{},kind=service.kind;
  const share=(k:string,key:string)=>habit(k,key)/((habitMonth[m+'|'+k]?.[key]??0)+1);
  return remember(key=>[day.has(key)?1:0,(month[key]??0)>=usualPerMonth(dept,key)?1:0,-share('duty|'+duty+'|'+kind,key),-share('duty|'+duty,key),-share('kind|'+dept+'|'+kind,key),...fairOf(key)]);
 };
 const turnKey=(line:string)=>{const turns=lastTurn[line]??{};return remember(key=>[turns[key]==null?-Infinity:turns[key],names.get(key)??key]);};
 return{fairKey,patternKey,turnKey};
}

function fillService(rules:FillRules,service:FillService,ctx:{wanted:readonly string[];rosterFor:(duty:string)=>readonly FillProfile[];mode:FillMode;random:()=>number;defaults:Readonly<Record<string,string>>;allowedFor:(duty:string)=>(p:FillProfile)=>boolean;known:Known;keys:ReturnType<typeof orderKeys>}){
 const {wanted,rosterFor,mode,random,defaults,allowedFor,known,keys}=ctx;
 const {note,habit,turnOf}=known,{fairKey,patternKey,turnKey}=keys;
 const proposals:Proposal[]=[],unfilled:Unfilled[]=[],id=service.id;
 const state:Record<string,string>={},held=new Map<string,string[]>(),picks:Record<string,FillProfile>={},log:[string,FillProfile|undefined][]=[];
 const holding=(key:string)=>held.get(key)??[];
 const put=(duty:string,key:string)=>{state[duty]=key;held.set(key,holding(key).concat(duty));};
 const clear=(duty:string)=>{const key=state[duty];delete state[duty];held.set(key,holding(key).filter(d=>d!==duty));};
 for(const [duty,key] of Object.entries(service.assignments))if(key)put(duty,key);
 const give=(duty:string,p:FillProfile)=>{log.push([duty,picks[duty]]);if(state[duty])clear(duty);put(duty,p.key);picks[duty]=p;};
 const take=(duty:string)=>{log.push([duty,picks[duty]]);clear(duty);delete picks[duty];};
 const undo=(mark:number)=>{while(log.length>mark){const [duty,before]=log.pop()!;if(state[duty])clear(duty);delete picks[duty];if(before){put(duty,before.key);picks[duty]=before;}}};
 const praying=(key:string)=>holding(key).some(rules.isPrayer);
 const fair=fairKey(service,id);
 const usual:Record<string,(key:string)=>Key>={},turns:Record<string,(key:string)=>Key>={};
 const inPattern=(duty:string)=>usual[duty]??=patternKey(service,id,duty);
 const inTurn=(duty:string)=>turns[turnOf(duty)]??=turnKey(turnOf(duty));
 const able:Record<string,FillProfile[]>={},manualOnly=new Set<string>();
 const free=(duty:string)=>able[duty].filter(p=>canAdd(rules,holding(p.key),duty));
 const rank=(duty:string,list:FillProfile[])=>{
  const first=rules.isUsher(duty)?sortBy(list.filter(p=>praying(p.key)),fair):[];
  const firsts=new Set(first);let rest=list.filter(p=>!firsts.has(p));
  if(mode==='rotation')rest=sortBy(rest,inTurn(duty));
  else if(mode==='pattern')rest=sortBy(rest,inPattern(duty));
  else if(mode!=='random')rest=sortBy(rest,fair);
  else if(rest.length)rest.unshift(rest.splice(Math.min(rest.length-1,Math.floor(random()*rest.length)),1)[0]);
  return first.concat(rest);
 };
 const moveFor=(duty:string,movable:(d:string)=>boolean,refill:(d:string)=>boolean)=>{
  for(const p of rank(duty,able[duty])){
   const mine=holding(p.key).filter(o=>picks[o]&&movable(o));
   for(const leave of mine.map(o=>[o]).concat(mine.length===2?[mine]:[])){
    const mark=log.length;leave.forEach(take);
    if(canAdd(rules,holding(p.key),duty)){give(duty,p);if(leave.every(refill))return true;}
    undo(mark);
   }
  }
  return false;
 };
 const place=(duty:string,tried:Set<string>):boolean=>{
  tried.add(duty);
  const direct=rank(duty,free(duty))[0];
  if(direct){give(duty,direct);return true;}
  return moveFor(duty,o=>!tried.has(o),o=>place(o,tried));
 };
 const fillDuty=(duty:string)=>place(duty,new Set())||moveFor(duty,()=>true,o=>{const next=rank(o,free(o))[0];if(next)give(o,next);return !!next;});
 const matchUshers=()=>rules.order.filter(duty=>rules.isUsher(duty)&&picks[duty]&&!praying(picks[duty].key)).filter(duty=>{
  const options=able[duty].filter(p=>praying(p.key)&&canAdd(rules,holding(p.key),duty));
  if(options.length)give(duty,sortBy(options,fair)[0]);
  return options.length>0;
 }).length>0;
 let empty=rules.order.filter(duty=>wanted.includes(duty)&&!state[duty]&&!service.heldDutyIds?.includes(duty));
 for(const duty of empty){
  const open=rosterFor(duty).filter(p=>allowedFor(duty)(p)&&canTake(p,service,duty));
  able[duty]=defaults[duty]?open:open.filter(p=>!p.manualOnly);
  if(open.length&&!able[duty].length)manualOnly.add(duty);
 }
 if(mode==='pattern'){
  const start=(duty:string)=>rules.order.findIndex(o=>rules.department(o)===rules.department(duty));
  const strongest=(duty:string)=>Math.max(0,...able[duty].map(p=>habit('duty|'+duty+'|'+service.kind,p.key)));
  empty=empty.map((duty,i)=>[duty,start(duty),-strongest(duty),i] as const).sort((a,b)=>a[1]-b[1]||a[2]-b[2]||a[3]-b[3]).map(([duty])=>duty);
 }
 empty=empty.filter(duty=>!fillDuty(duty));
 for(let round=0;round<rules.order.length;round++){
  const matched=matchUshers(),before=empty.length;
  empty=empty.filter(duty=>!fillDuty(duty));
  if(!matched&&empty.length===before)break;
 }
 for(const duty of empty){
  const takers=rosterFor(duty).filter(p=>takesDuty(p,duty));
  const reason:UnfilledReason=defaults[duty]&&!able[duty].length?'default':manualOnly.has(duty)?'manual':able[duty].length?'serving':takers.length?'away':'nobody';
  unfilled.push({serviceId:id,duty,reason});
 }
 for(const duty of rules.order.filter(d=>picks[d])){
  const p=picks[duty];note(service,duty,p.key,state);
  proposals.push({serviceId:id,duty,key:p.key,name:p.name});
 }
 return{proposals,unfilled};
}

/** Proposals for every empty duty `duties` names in these services. Same input, same answer (except Random). */
export function fill(rules:FillRules,services:readonly FillService[],duties:readonly string[]|((s:FillService)=>readonly string[]),rosterFor:(duty:string)=>readonly FillProfile[],stats:Stats,{mode='auto',history=[],random=Math.random,defaults={}}:FillOptions={}){
 const ordered=services.slice().sort(byStart);
 if(!ordered.length)return{proposals:[] as Proposal[],unfilled:[] as Unfilled[]};
 const defaultKeys=new Set(Object.values(defaults).filter(Boolean));
 const allowedFor=(duty:string)=>defaults[duty]?(p:FillProfile)=>p.key===defaults[duty]:(p:FillProfile)=>!defaultKeys.has(p.key);
 const names=new Map<string,string>();for(const duty of rules.order)for(const p of rosterFor(duty))names.set(p.key,p.name);
 const known=tally(rules,ordered,history,mode),keys=orderKeys(rules,known,stats,names);
 const proposals:Proposal[]=[],unfilled:Unfilled[]=[];
 for(const s of ordered){
  const r=fillService(rules,s,{wanted:typeof duties==='function'?duties(s):duties,rosterFor,mode,random,defaults,allowedFor,known,keys});
  proposals.push(...r.proposals);unfilled.push(...r.unfilled);
 }
 return{proposals,unfilled};
}

/** The duties Fill looks at for a service: every duty this kind of service has had filled in the past year,
 *  or every duty it has when there is no history yet. `has` says which duties apply to it at all. */
export function fillDuties(rules:FillRules,services:readonly FillService[],today:string,has:(s:FillService,duty:string)=>boolean,known:Readonly<Record<string,readonly string[]>>={}){
 const yearAgo=addDays(today,-365),used:Record<string,Set<string>>={};
 // `known` is the server's own year of history per kind, for kinds whose last service is older than the services sent.
 for(const [kind,duties] of Object.entries(known))for(const d of duties)(used[kind]??=new Set()).add(d);
 for(const s of services){if(s.date>=today||s.date<yearAgo)continue;for(const [duty,key] of Object.entries(s.assignments))if(key)(used[s.kind]??=new Set()).add(duty);}
 return(s:FillService)=>{const seen=used[s.kind];return rules.order.filter(d=>has(s,d)&&(!seen||seen.has(d)));};
}

/** Double duties in a service: everyone holding duties together that the rules do not allow. */
export function doubleDuties(rules:FillRules,assignments:Readonly<Record<string,string>>){
 const by:Record<string,string[]>={};
 for(const [duty,key] of Object.entries(assignments))if(key)(by[key]??=[]).push(duty);
 return Object.entries(by).filter(([,d])=>!rules.allowedTogether(d)).map(([key,d])=>({key,duties:[...new Set(d)].sort((a,b)=>rules.order.indexOf(a)-rules.order.indexOf(b))}));
}

/** Up to `limit` profiles who can take the duty at the service, best first: an usher duty to someone
 *  praying there, then the lightest recent load, then whoever served longest ago. Manual only last, or
 *  left out of a short list. Used by "ask the next best" and the free people list. */
export function suggestReplacements(rules:FillRules,service:FillService,duty:string,roster:readonly FillProfile[],stats:Stats,{exclude='',limit=3}:{exclude?:string;limit?:number}={}){
 const a=service.assignments,people=Number.isFinite(limit)?roster.filter(p=>!p.manualOnly):roster;
 const praying=(key:string)=>rules.isUsher(duty)&&prayerOf(rules,a,key)?0:1;
 const last=(key:string)=>stats[key]?.last??'';
 return people.filter(p=>p.key!==exclude&&canTake(p,service,duty)&&canAlsoServe(rules,a,p.key,duty))
  .sort((x,y)=>Number(x.manualOnly)-Number(y.manualOnly)||praying(x.key)-praying(y.key)||recentLoad(stats,x.key)-recentLoad(stats,y.key)||(last(x.key)===last(y.key)?0:last(x.key)<last(y.key)?-1:1))
  .slice(0,limit);
}

/** The rules from the catalog the board carries, matching app_private.worship_allowed_together:
 *  one duty each; a prayer or a Children's Teachers place with one usher duty; a pair the owner allowed;
 *  Opening Prayer never pairs; three duties never. `pairs` are "a|b" keys in sorted order. */
export function rulesFromCatalog(catalog:{departments:readonly {key:string;active:boolean;duties:readonly {id:string;kind:string;active:boolean}[]}[]},pairs:readonly string[]=[]):FillRules{
 const kind=new Map<string,string>(),dept=new Map<string,string>(),order:string[]=[];
 for(const d of catalog.departments)for(const u of d.duties){kind.set(u.id,u.kind);dept.set(u.id,d.key);if(d.active&&u.active)order.push(u.id);}
 const allowed=new Set(pairs);
 return{order,department:d=>dept.get(d)??d,isPrayer:d=>kind.get(d)==='prayer',isUsher:d=>kind.get(d)==='usher',
  allowedTogether:duties=>{
   if(duties.length>2||new Set(duties).size!==duties.length||duties.some(d=>!kind.has(d)))return false;
   if(duties.length<2)return true;
   const [a,b]=duties,ka=kind.get(a)!,kb=kind.get(b)!;
   if(a==='opening_prayer'||b==='opening_prayer'||ka==='opening'||kb==='opening')return false;
   return (['prayer','teacher'].includes(ka)&&kb==='usher')||(ka==='usher'&&['prayer','teacher'].includes(kb))||allowed.has([a,b].sort().join('|'));
  }};
}

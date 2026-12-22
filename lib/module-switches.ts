/**
 * Owner module switches (one app plan hm-p03, Anthony's hm-d03 answer a): the owner opens, pauses or retires a
 * module in the app, with a logged reason. A paused module is closed to everyone like a draft and keeps its records;
 * opening it again restores the same access. Database: supabase/migrations/20261219084500_module_switches.sql.
 */
export type ModuleStatus='draft'|'approved'|'paused'|'retired';
export type SwitchTarget=Exclude<ModuleStatus,'draft'>;
export type SwitchModule={id:string;key:string;name:string;status:ModuleStatus;route:string;updatedAt:string};
export type SwitchLog={id:number;at:string;module:string;from:ModuleStatus;to:ModuleStatus;reason:string};
export type Switches={modules:SwitchModule[];log:SwitchLog[]};
export type SwitchCommand={requestId:string;moduleId:string;status:SwitchTarget;expectedStatus:ModuleStatus;reason:string};

const STATUSES:readonly ModuleStatus[]=['draft','approved','paused','retired'];
const TARGETS:readonly SwitchTarget[]=['approved','paused','retired'];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isStatus=(v:unknown):v is ModuleStatus=>typeof v==='string'&&(STATUSES as readonly string[]).includes(v);
const str=(v:unknown,max=300)=>typeof v==='string'&&v.length<=max?v:null;

/** Plain words for each status, as the owner sees them. */
export const STATUS_WORDS:Record<ModuleStatus,{label:string;detail:string}>={
 approved:{label:'Open',detail:'Every signed-in member can use it.'},
 paused:{label:'Paused',detail:'Closed to members for now. Its records stay as they are.'},
 retired:{label:'Retired',detail:'Closed to members for good. Its records stay as they are.'},
 draft:{label:'Not opened yet',detail:'Still being built or checked.'},
};
/** The button word for each change. */
export const ACTION_WORDS:Record<SwitchTarget,string>={approved:'Open',paused:'Pause',retired:'Retire'};
/** Order on the page: open first, then paused, not opened yet, retired. */
export const STATUS_ORDER:readonly ModuleStatus[]=['approved','paused','draft','retired'];

export function parseSwitches(raw:unknown):Switches{
 const v=raw as {modules?:unknown;log?:unknown}|null;
 if(!v||!Array.isArray(v.modules)||!Array.isArray(v.log))throw new Error('Invalid module list.');
 const modules=v.modules.flatMap((m:Record<string,unknown>):SwitchModule[]=>{
  const id=str(m?.id,40),key=str(m?.key,60),name=str(m?.name,80),route=str(m?.route,80),updatedAt=str(m?.updatedAt,40);
  return id&&UUID.test(id)&&key&&name&&route&&updatedAt&&isStatus(m.status)?[{id,key,name,status:m.status,route,updatedAt}]:[];
 });
 const log=v.log.flatMap((e:Record<string,unknown>):SwitchLog[]=>{
  const at=str(e?.at,40),module=str(e?.module,80),reason=str(e?.reason,300);
  return typeof e?.id==='number'&&at&&module&&reason&&isStatus(e.from)&&isStatus(e.to)?[{id:e.id,at,module,from:e.from,to:e.to,reason}]:[];
 });
 return {modules:modules.filter(m=>m.key!=='guidance-teachers'),log};
}

/** The changes offered for a module: every status it does not have now (a draft can only be opened). */
export function targetsFor(status:ModuleStatus):SwitchTarget[]{
 return status==='draft'?['approved']:TARGETS.filter(t=>t!==status);
}

export function parseSwitchCommand(raw:unknown):SwitchCommand{
 const v=raw as Record<string,unknown>|null;
 if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('Invalid request.');
 for(const k of Object.keys(v))if(!['requestId','moduleId','status','expectedStatus','reason'].includes(k))throw new Error('Invalid request.');
 const requestId=str(v.requestId,40),moduleId=str(v.moduleId,40);
 if(!requestId||!UUID.test(requestId)||!moduleId||!UUID.test(moduleId))throw new Error('Invalid request.');
 if(typeof v.status!=='string'||!(TARGETS as readonly string[]).includes(v.status))throw new Error('Choose open, pause or retire.');
 if(!isStatus(v.expectedStatus))throw new Error('Invalid request.');
 const reason=typeof v.reason==='string'?v.reason.replace(/\s+/g,' ').trim():'';
 if(reason.length<5||reason.length>300)throw new Error('Give a reason of 5 to 300 characters.');
 if(v.status===v.expectedStatus)throw new Error('The module already has that status.');
 return {requestId,moduleId,status:v.status as SwitchTarget,expectedStatus:v.expectedStatus,reason};
}

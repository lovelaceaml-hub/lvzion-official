// HTTP for the rebuilt Worship Duty (one app plan, thread A1). Each read and write goes to one named,
// whitelisted database function; PostgreSQL checks identity, access and every field again, so this
// layer only bounds sizes, rejects unknown reads and operations, and never accepts an actor.
import {WorshipError} from './validate.ts';
import type {RpcClient,HandlerDependencies} from './http-handler.ts';
export type {RpcClient,HandlerDependencies};

const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
const day=/^\d{4}-\d{2}-\d{2}$/;
const songKey=/^[a-z0-9][a-z0-9-]{0,119}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads: name -> database function and how to build its arguments from the query string. */
export const READS:Record<string,{rpc:string;params:string[];args:(q:Record<string,string>)=>Record<string,unknown>}>={
 catalog:{rpc:'worship_catalog',params:[],args:()=>({})},
 services:{rpc:'church_services_list',params:['from','to'],args:q=>{
  if(!day.test(q.from??'')||!day.test(q.to??''))throw new WorshipError('Choose a date range.');
  return{p_from:q.from,p_to:q.to};
 }},
 board:{rpc:'worship_board',params:['from','to'],args:q=>{
  if(!day.test(q.from??'')||!day.test(q.to??''))throw new WorshipError('Choose a date range.');
  return{p_from:q.from,p_to:q.to};
 }},
 plan:{rpc:'worship_plan_data',params:['department','from','to'],args:q=>{
  if(!day.test(q.from??'')||!day.test(q.to??'')||!/^[A-Za-z0-9 '&.,()#-]{2,60}$/.test(q.department??''))throw new WorshipError('Choose a department and a date range.');
  return{p_department:q.department,p_from:q.from,p_to:q.to};
 }},
 coverAsks:{rpc:'worship_cover_asks_read',params:[],args:()=>({})},
 feedback:{rpc:'worship_feedback_read',params:[],args:()=>({})},
 coverCandidates:{rpc:'worship_cover_candidates',params:['serviceId','dutyId'],args:q=>{
  if(!uuid.test(q.serviceId??'')||!/^[a-z][a-z0-9_]{2,40}$/.test(q.dutyId??''))throw new WorshipError('Choose a duty.');
  return{p_service:q.serviceId,p_duty:q.dutyId};
 }},
 songBook:{rpc:'worship_song_book',params:[],args:()=>({})},
 songHistory:{rpc:'worship_song_history',params:['key'],args:q=>{
  if(!songKey.test(q.key??''))throw new WorshipError('Choose a song.');
  return{p_key:q.key};
 }},
 setlists:{rpc:'worship_setlist_history',params:['from','to'],args:q=>{
  if(!day.test(q.from??'')||!day.test(q.to??''))throw new WorshipError('Choose a date range.');
  return{p_from:q.from,p_to:q.to};
 }},
 lyricsSearch:{rpc:'worship_lyrics_search',params:['q'],args:q=>{
  const text=(q.q??'').trim();
  if(text.length<3||text.length>80)throw new WorshipError('Type 3 to 80 letters.');
  return{p_query:text};
 }},
 lyrics:{rpc:'worship_lyrics',params:['key'],args:q=>{
  if(!songKey.test(q.key??''))throw new WorshipError('Choose a song.');
  return{p_key:q.key};
 }},
 swapOptions:{rpc:'worship_swap_options',params:['serviceId','dutyId'],args:q=>{
  if(!uuid.test(q.serviceId??'')||!/^[a-z][a-z0-9_]{2,40}$/.test(q.dutyId??''))throw new WorshipError('Choose one of your duties.');
  return{p_service:q.serviceId,p_duty:q.dutyId};
 }},
};
/** Writes: group -> database function and the operations it accepts. */
export const WRITES:Record<string,{rpc:string;ops:string[]}>={
 catalog:{rpc:'worship_catalog_command',ops:['department_add','department_update','department_order','duty_add','duty_update','duty_order','name_add']},
 services:{rpc:'church_services_command',ops:['add','update','cancel']},
 duty:{rpc:'worship_command',ops:['request','withdraw','availability']},
 cover:{rpc:'worship_cover_command',ops:['ask','offer','take_back']},
 board:{rpc:'worship_board_command',ops:['swap_ask','swap_answer','swap_withdraw','swap_decide','settings']},
 manage:{rpc:'worship_manage_command',ops:['qualify','manual','default','pair']},
 batch:{rpc:'worship_batch',ops:['batch']},
 songs:{rpc:'worship_song_command',ops:['record','remove']},
 coverAsk:{rpc:'worship_cover_ask_command',ops:['ask','stop','answer']},
 feedback:{rpc:'worship_feedback_command',ops:['send','mark']},
};

// Messages written in our own SQL are plain sentences meant for people; anything else gets a general line.
const friendly=(m:unknown)=>typeof m==='string'&&/^[A-Z][A-Za-z0-9 ,'().#-]{5,120}$/.test(m)&&!/syntax|relation|column|function|violates|permission denied/i.test(m)?m:null;
export function boardError(e:{code?:string;message?:string}|null|undefined):WorshipError{
 const code=e?.code??'',said=friendly(e?.message);
 if(code==='42501')return new WorshipError('Your access is no longer available. Sign in again or ask your department leader.',403,'access');
 if(code==='40001')return new WorshipError('Someone else changed this a moment ago. Reload and try again.',409,'stale');
 if(code==='23505')return new WorshipError(said??'That already exists.',409,'duplicate');
 if(['23514','23503','22023','22P02','22007','22008','23502'].includes(code))return new WorshipError(said??'That change is not allowed.',422,'rule');
 return new WorshipError('Worship Duty is unavailable right now. Nothing was confirmed.',503,'unavailable');
}

export async function handleBoardRequest(request:Request,deps:HandlerDependencies):Promise<Response>{
 try{
  if(request.method!=='GET'&&request.method!=='POST')return json({error:'Method not allowed.',code:'method'},405);
  const client=await deps.authorize();
  const url=new URL(request.url);
  const entries=[...url.searchParams.entries()];
  if(new Set(entries.map(([k])=>k)).size!==entries.length)throw new WorshipError('Duplicate query parameters.');
  const q=Object.fromEntries(entries);
  if(request.method==='GET'){
   const read=READS[q.read??''];
   if(!read||Object.keys(q).some(k=>k!=='read'&&!read.params.includes(k)))throw new WorshipError('Unknown read.');
   const {data,error}=await client.rpc(read.rpc,read.args(q));
   if(error)throw boardError(error);
   return json(data);
  }
  if(url.search)throw new WorshipError('Unexpected query parameters.');
  let input:Record<string,unknown>;
  try{input=await deps.readBody(request);}catch{throw new WorshipError('A same-origin JSON request within the size limit is required.',400,'invalid');}
  const group=typeof input.group==='string'?WRITES[input.group]:undefined,command=input.command;
  if(!group||Object.keys(input).some(k=>k!=='group'&&k!=='command')||!command||typeof command!=='object'||Array.isArray(command))throw new WorshipError('Unknown change.');
  const op=(command as Record<string,unknown>).op;
  if(typeof op!=='string'||!group.ops.includes(op))throw new WorshipError('Unknown change.');
  const {data,error}=await client.rpc(group.rpc,{p_command:command});
  if(error)throw boardError(error);
  return json({ok:true,result:data??null});
 }catch(e){
  const error=e instanceof WorshipError?e:new WorshipError('Worship Duty is unavailable right now. Nothing was confirmed.',503,'unavailable');
  return json({error:error.message,code:error.code},error.status||503);
 }
}

import {WorshipError,sqlError} from './api-contract.ts';
import {parseCoverCommand,parseCoverWeek,parseLeaderCover,parseWeekStart} from './cover-contract.ts';
import {reply} from './http-handler.ts';
import type {HandlerDependencies} from './http-handler.ts';
function coverError(code:string|undefined):WorshipError{
 // The code can be live before its migration is applied. Say so plainly; My Week then hides the section.
 if(code==='PGRST202')return new WorshipError('Covering duties is not set up yet.',404,'missing');
 if(code==='40001'||code==='23505')return new WorshipError('This duty just changed. Your week has been reloaded.',409,'stale');
 if(code==='23514')return new WorshipError('This duty cannot be changed here. Please ask your leader.',422,'rule');
 return sqlError(code);
}
/** GET ?from=YYYY-MM-DD: the member's own week. GET with no query: what a leader needs to answer. POST: one command. */
export async function handleCoverRequest(request:Request,deps:HandlerDependencies):Promise<Response>{
 try{
  if(request.method!=='GET'&&request.method!=='POST')return reply({error:'Method not allowed.',code:'method'},405);
  const client=await deps.authorize(),query=[...new URL(request.url).searchParams.entries()];
  if(request.method==='POST'){
   if(query.length)throw new WorshipError('Unexpected query parameters.');
   let input:Record<string,unknown>;try{input=await deps.readBody(request);}catch{throw new WorshipError('A same-origin JSON request within the size limit is required.');}
   const {error}=await client.rpc('worship_cover_command',{p_command:parseCoverCommand(input)});
   if(error)throw coverError(error.code);
   return reply({ok:true});
  }
  if(query.length>1||(query.length===1&&query[0][0]!=='from'))throw new WorshipError('Unexpected query parameters.');
  let name='worship_cover_leader',args:Record<string,unknown>|undefined;
  if(query.length){
   const from=parseWeekStart(query[0][1]);
   name='worship_cover_week';args={p_from:from,p_to:new Date(Date.parse(from+'T12:00:00Z')+6*86400000).toISOString().slice(0,10)};
  }
  const {data,error}=await client.rpc(name,args);
  if(error)throw coverError(error.code);
  try{return reply(args?parseCoverWeek(data):parseLeaderCover(data));}catch{throw new WorshipError('Open duties could not be verified.',503,'unavailable');}
 }catch(e){const v=e instanceof WorshipError?e:new WorshipError('Open duties are unavailable. Nothing was confirmed.',503,'unavailable');return reply({error:v.message,code:v.code},v.status||503);}
}

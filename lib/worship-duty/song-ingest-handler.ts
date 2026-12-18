// The Signal song tool's way into lvz.app (wd-d07 a, thread A1 Slice 3). The tool is an unattended program, not a
// member, so it presents its own token (WORSHIP_SONG_INGEST_TOKEN, 32 or more characters), never a session.
//  POST  one sung service in the payload the tool already sends: setlistId, date, serviceLabel, worshipType, songs,
//        sender, markedAt, messageId. Union only, once per service per song; a replay answers success.
//  GET   counts for the tool's parity line, or ?catalog=1 for the song book in the duty app's song-seed shape.
// With no token configured the endpoint answers 503, so the tool holds its message and tries again later.
// Error answers carry a short code and never echo the songs or the sender's name.
import {timingSafeEqual} from 'node:crypto';

export type IngestRpc=(fn:string,args?:Record<string,unknown>)=>Promise<{data:unknown;error:{code?:string;message?:string}|null}>;
export type IngestDependencies={token:()=>string|undefined;rpc:()=>IngestRpc};
export const MAX_INGEST_BYTES=64*1024;
const CODES=new Set(['invalid_payload','invalid_date','date_out_of_range','invalid_label','invalid_worship_type','setlist_id_mismatch','invalid_songs','empty_setlist','too_many_songs','invalid_song','invalid_sender','invalid_message_id','invalid_marked_at']);

const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(code:string,message:string,status:number)=>json({error:{code,message}},status);

/** "denied" before the configuration is read, so a caller with no token cannot learn whether one is set. */
export function ingestAuthorized(header:string|null,configured:string|undefined):'ok'|'denied'|'unconfigured'{
 const supplied=(header??'').replace(/^Bearer\s+/i,'');
 if(!supplied)return 'denied';
 if(!configured||configured.length<32)return 'unconfigured';
 const a=Buffer.from(supplied),b=Buffer.from(configured);
 return a.length===b.length&&timingSafeEqual(a,b)?'ok':'denied';
}

function databaseFailure(error:{code?:string;message?:string}){
 const said=error.message??'';
 if(error.code==='22023'&&CODES.has(said))return fail(said,'That setlist was not accepted.',422);
 // A database without this slice's migration: hold and retry, never drop the message.
 if(error.code==='PGRST202'||error.code==='42883')return fail('song_ingest_unavailable','Songs are not installed on this site yet.',503);
 return fail('song_ingest_failed','The service could not be recorded.',500);
}

export async function handleSongIngest(request:Request,deps:IngestDependencies):Promise<Response>{
 const auth=ingestAuthorized(request.headers.get('authorization'),deps.token());
 if(auth==='denied')return fail('unauthorized','Unauthorized.',401);
 if(auth==='unconfigured')return fail('song_ingest_not_configured','This site does not accept Signal song ingests yet.',503);
 try{
  const url=new URL(request.url);
  if(request.method==='GET'){
   const keys=[...url.searchParams.keys()];
   if(keys.some(k=>k!=='catalog')||(keys.length&&url.searchParams.get('catalog')!=='1'))return fail('invalid_query','Unknown read.',400);
   const {data,error}=await deps.rpc()(keys.length?'worship_song_catalog':'worship_song_ingest_counts');
   return error?databaseFailure(error):json(data);
  }
  if(request.method!=='POST')return fail('method','Method not allowed.',405);
  if(url.search)return fail('invalid_query','Unexpected query parameters.',400);
  const declared=Number(request.headers.get('content-length')??0);
  if(Number.isFinite(declared)&&declared>MAX_INGEST_BYTES)return fail('payload_too_large','That request is too large.',413);
  const text=await request.text();
  if(Buffer.byteLength(text)>MAX_INGEST_BYTES)return fail('payload_too_large','That request is too large.',413);
  let payload:unknown;
  try{payload=JSON.parse(text);}catch{return fail('invalid_json','That request is not valid JSON.',400);}
  if(!payload||typeof payload!=='object'||Array.isArray(payload))return fail('invalid_payload','That request is not a setlist.',400);
  const {data,error}=await deps.rpc()('worship_song_ingest',{p:payload});
  return error?databaseFailure(error):json(data);
 }catch{
  return fail('song_ingest_failed','The service could not be recorded.',500);
 }
}

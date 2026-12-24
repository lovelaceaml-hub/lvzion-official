// The one-way copy of the schedule for the church's Google Sheet (plan choice wd-d01 a). The Sheet's own script asks
// with its own token (WORSHIP_SHEET_EXPORT_TOKEN, 32 or more characters), never a session. Off until a token is set.
// It answers this month and the year after it, one row per service, and never accepts a change.
import {vegasToday} from '../las-vegas-time.ts';
import {addDays} from './board-contract.ts';
import {ingestAuthorized,type IngestDependencies} from './song-ingest-handler.ts';

const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function handleSheetExport(request:Request,deps:IngestDependencies,today=vegasToday()):Promise<Response>{
 const auth=ingestAuthorized(request.headers.get('authorization'),deps.token());
 if(auth==='denied')return json({error:{code:'unauthorized'}},401);
 if(auth==='unconfigured')return json({error:{code:'sheet_export_not_configured'}},503);
 if(new URL(request.url).search)return json({error:{code:'invalid_query'}},400);
 try{
  const from=today.slice(0,8)+'01';
  const {data,error}=await deps.rpc()('worship_sheet_export',{p_from:from,p_to:addDays(from,366)});
  return error?json({error:{code:'sheet_export_failed'}},500):json(data);
 }catch{return json({error:{code:'sheet_export_failed'}},500);}
}

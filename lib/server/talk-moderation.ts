import 'server-only';
import {body,reply} from './http';
import {memberClient,signInRequired} from './member-route';
import {isUuid} from '../talk/contract';
import {parseReportSubmission,parseReportResolution,reportCount,reportDetail,reportQueue,reportReceipt,
 reportResolutionReceipt} from '../talk/moderation';

type RequestKind='submit'|'count'|'queue'|'detail'|'resolve';
const error=(status:number,code:string,message:string)=>reply({code,error:message},status);
const invalid=()=>error(400,'INVALID','Check the report details and try again.');
const unavailable=()=>error(503,'UNAVAILABLE','Talk reports are unavailable right now.');
const denied=()=>error(403,'REPORT_DENIED','This report is not available to your account.');
const bodyLimit=8192;

function reportFailure(code?:string){
 if(code==='42501'||code==='PGRST116'||code==='P0002')return denied();
 if(code==='22023'||code==='23514')return invalid();
 if(code==='23505'||code==='40001')return error(409,'REPORT_CHANGED','This report changed. Reload it before trying again.');
 if(code==='54000')return error(429,'REPORT_LIMIT','Too many reports. Try again later.');
 return unavailable();
}

/** Each request uses the caller's current member session. Only the report RPC may grant case-scoped authority. */
export async function handleTalkModeration(request:Request,kind:RequestKind,reportId?:string){
 if(process.env.LVZ_TALK_MODERATION_ENABLED!=='true')return error(404,'NOT_FOUND','Talk reports are not available.');
 if(new URL(request.url).search)return invalid();
 const client=await memberClient();
 if(!client)return signInRequired();
 const id=(reportId??'').toLowerCase();
 if((kind==='detail'||kind==='resolve')&&!isUuid(id))return invalid();

 try{
  if(kind==='count'||kind==='queue'){
   const result=await client.rpc('talk_report_queue');
   if(result.error)return reportFailure(result.error.code);
   const view=kind==='count'?reportCount(result.data):reportQueue(result.data);
   return view?reply(view):unavailable();
  }

  if(kind==='detail'){
   const result=await client.rpc('talk_report_get',{p_report_id:id});
   if(result.error)return reportFailure(result.error.code);
   const view=reportDetail(result.data,id);
   return view?reply(view):unavailable();
  }

  const input=await body(request,bodyLimit).catch(()=>null);
  if(kind==='submit'){
   const report=parseReportSubmission(input);
   if(!report)return invalid();
   const result=await client.rpc('talk_report_submit',{p_message_id:report.messageId,p_reason:report.reason});
   if(result.error)return reportFailure(result.error.code);
   const saved=reportReceipt(result.data);
   return saved?reply(saved):unavailable();
  }

  const resolution=parseReportResolution(input);
  if(!resolution)return invalid();
  const result=await client.rpc('talk_report_resolve',{p_report_id:id,p_outcome:resolution.outcome,p_confirm:resolution.confirmed});
  if(result.error)return reportFailure(result.error.code);
  const saved=reportResolutionReceipt(result.data,id,resolution.outcome);
  return saved?reply(saved):unavailable();
 }catch{return unavailable();}
}

import {NextResponse} from 'next/server';
import {authAdminClient} from '../../../../lib/server/supabase';
import {cronAuthorized,removeTalkObjects} from '../../../../lib/server/talk';
import {cronOutcomeStatus,talkCronOutcome} from '../../../../lib/cron-outcomes';
import {recordCronReceipt} from '../../../../lib/server/cron-receipt';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});

/**
 * Nightly (vercel.json): removes Talk messages older than 90 days (Anthony's choice tk-d15, 2026-12-18), uploads
 * never sent, and the stored pictures and files of removed messages. Answers with counts only, never content.
 */
export async function GET(request:Request){
 if(!cronAuthorized(request.headers.get('authorization')))return json({error:'Unauthorized.'},401);
 const startedAt=new Date().toISOString();
 try{
  const admin=authAdminClient();
  const run=await admin.rpc('talk_maintenance');
  if(run.error)throw new Error('Talk clean up failed.');
  const result=run.data as {removedMessages:number;abandonedUploads:number;trash:string[]};
  if(!Array.isArray(result.trash)||!result.trash.every(t=>typeof t==='string'))throw new Error('Invalid Talk cleanup response.');
  const trash=result.trash;
  let filesRemoved=0;
  for(let i=0;i<trash.length;i+=100){
   const batch=trash.slice(i,i+100);
   if(!await removeTalkObjects(batch))break;
   const cleared=await admin.rpc('talk_trash_cleared',{p_objects:batch});
   if(cleared.error)break;
   filesRemoved+=batch.length;
  }
  const filesWaiting=trash.length-filesRemoved;
  // The existing RPC returns at most 500 queued names; a full page is not proof the queue is clear.
  const mayHaveMore=trash.length>=500;
  const outcome=talkCronOutcome(filesWaiting,mayHaveMore);
  const receiptRecorded=await recordCronReceipt('talk-maintenance',startedAt,outcome,{completed:filesRemoved,waiting:mayHaveMore?null:filesWaiting});
  return json({removedMessages:result.removedMessages,abandonedUploads:result.abandonedUploads,filesRemoved,filesWaiting,mayHaveMore,outcome,receiptRecorded},
   receiptRecorded?cronOutcomeStatus(outcome):503);
 }catch{
  const receiptRecorded=await recordCronReceipt('talk-maintenance',startedAt,'failed',{completed:null});
  return json({error:'Talk clean up failed.',receiptRecorded},503);
 }
}

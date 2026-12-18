import 'server-only';
import type {CronOutcome} from '../cron-outcomes';
import {authAdminClient} from './supabase';

type Counts={completed:number|null;failed?:number;waiting?:number|null};

/** Persist fixed labels and numeric counts only. A failed receipt must never replay an operation. */
export async function recordCronReceipt(job:'concert-outreach'|'talk-maintenance',startedAt:string,outcome:CronOutcome,counts:Counts){
 try{
  const result=await authAdminClient().rpc('lvz_cron_receipt_record',{
   p_job:job,p_started_at:startedAt,p_outcome:outcome,
   p_completed:counts.completed,p_failed:counts.failed??null,p_waiting:counts.waiting??null,
  }).abortSignal(AbortSignal.timeout(2_000));
  if(!result.error)return true;
 }catch{/* Diagnostics below never include request or database contents. */}
 console.warn('lvz-cron-receipt-write-failed',{job,outcome});
 return false;
}

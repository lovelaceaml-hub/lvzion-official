import {timingSafeEqual} from 'node:crypto';
import {runConcertOutreach} from '../../../../lib/concert/outreach';
import {json} from '../../../../lib/concert/routes';

import {concertCronOutcome,cronOutcomeStatus} from '../../../../lib/cron-outcomes';
import {recordCronReceipt} from '../../../../lib/server/cron-receipt';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorized(header: string | null) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32 || !header) return false;
  const a = Buffer.from(header), b = Buffer.from('Bearer ' + secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Vercel Cron calls this once a day. It sends only what the concert schedule says is due.
export async function GET(request: Request) {
  if (!authorized(request.headers.get('authorization'))) return json({error: 'Unauthorized.'}, 401);
  const startedAt=new Date().toISOString();
  try {
    const result=await runConcertOutreach();
    const counts=Object.values(result.results).reduce((total,item)=>({
      sent:total.sent+item.sent,failed:total.failed+item.failed
    }),{sent:0,failed:0});
    const outcome=concertCronOutcome(result.event,result.claimingExhausted,counts.failed);
    const receiptRecorded=await recordCronReceipt('concert-outreach',startedAt,outcome,{completed:counts.sent,failed:counts.failed});
    return json({...result,outcome,receiptRecorded},receiptRecorded?cronOutcomeStatus(outcome):503);
  } catch {
    const receiptRecorded=await recordCronReceipt('concert-outreach',startedAt,'failed',{completed:null});
    return json({error:'Outreach run failed.',receiptRecorded},503);
  }
}

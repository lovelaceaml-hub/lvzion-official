import {timingSafeEqual} from 'node:crypto';
import {runConcertOutreach} from '../../../../lib/concert/outreach';
import {concertCronOutcome} from '../../../../lib/cron-outcomes';
import {recordCronReceipt} from '../../../../lib/server/cron-receipt';
import {json} from '../../../../lib/concert/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorized(header: string | null) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32 || !header) return false;
  const a = Buffer.from(header), b = Buffer.from('Bearer ' + secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Vercel Cron calls this once a day, and the database every 5 minutes while someone is waiting (concert_outreach_wake).
export async function GET(request: Request) {
  if (!authorized(request.headers.get('authorization'))) return json({error: 'Unauthorized.'}, 401);
  const startedAt = new Date().toISOString();
  try {
    const {claimingExhausted, waiting, ...result} = await runConcertOutreach();
    const counts = Object.values(result.results).reduce((total, item) => ({
      sent: total.sent + item.sent, failed: total.failed + item.failed
    }), {sent: 0, failed: result.missed ?? 0});
    const outcome = concertCronOutcome(result.event, claimingExhausted, counts.failed);
    await recordCronReceipt('concert-outreach', startedAt, outcome, {
      completed: result.event === 'unavailable' ? null : counts.sent,
      failed: result.event === 'unavailable' ? undefined : counts.failed,
      waiting
    });
    return json(result);
  } catch {
    await recordCronReceipt('concert-outreach', startedAt, 'failed', {completed: null});
    return json({error: 'Outreach run failed.'}, 503);
  }
}

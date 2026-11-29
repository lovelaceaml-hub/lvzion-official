import {timingSafeEqual} from 'node:crypto';
import {runConcertOutreach} from '../../../../lib/concert/outreach';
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

// Vercel Cron calls this once a day. It sends only what the concert schedule says is due.
export async function GET(request: Request) {
  if (!authorized(request.headers.get('authorization'))) return json({error: 'Unauthorized.'}, 401);
  try {
    return json(await runConcertOutreach());
  } catch {
    return json({error: 'Outreach run failed.'}, 503);
  }
}

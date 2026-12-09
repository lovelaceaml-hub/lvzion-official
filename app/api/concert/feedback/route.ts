import {feedbackTicket} from '../../../../lib/concert/feedback-token';
import {ConcertError, object} from '../../../../lib/concert/domain';
import {call, failure, json} from '../../../../lib/concert/routes';
import {scheduleConcertSheetSync} from '../../../../lib/concert/sheet-sync';
import {authAdminClient} from '../../../../lib/server/supabase';
import {FEEDBACK_HIGHLIGHTS} from '../../../../lib/concert/feedback-options';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    let input: Record<string, unknown>;
    try {
      const text = await request.text();
      if (text.length > 4096) throw new Error();
      input = object(JSON.parse(text));
    } catch { throw new ConcertError('Please reload the page and try again.'); }
    const ticketId = feedbackTicket(input.token);
    if (!ticketId) throw new ConcertError('This survey link is not valid.', 404);
    const rating = Number(input.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ConcertError('Choose a rating from 1 to 5.');
    const highlight = input.highlight === '' || input.highlight === undefined ? '' : String(input.highlight);
    if (highlight && !(FEEDBACK_HIGHLIGHTS as readonly string[]).includes(highlight)) throw new ConcertError('Choose one of the listed options.');
    const comment = typeof input.comment === 'string' ? input.comment.trim().slice(0, 1000) : '';
    if (typeof input.futureUpdates !== 'boolean') throw new ConcertError('Tell us whether you would like future event updates.');
    const saved = await call(authAdminClient(), 'concert_feedback_save', {p: {ticketId, rating, highlight, comment, futureUpdates: input.futureUpdates}});
    if (saved !== true) throw new ConcertError('This survey link is not valid.', 404);
    scheduleConcertSheetSync();
    return json({ok: true});
  } catch (error) { return failure(error); }
}

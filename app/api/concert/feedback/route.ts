import {feedbackTicket} from '../../../../lib/concert/feedback-token';
import {ConcertError, object} from '../../../../lib/concert/domain';
import {call, failure, json} from '../../../../lib/concert/routes';
import {scheduleConcertSheetSync} from '../../../../lib/concert/sheet-sync';
import {authAdminClient} from '../../../../lib/server/supabase';
import {FEEDBACK_HIGHLIGHTS, feedbackRating} from '../../../../lib/concert/feedback-options';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    let input: Record<string, unknown>;
    try {
      const text = await request.text();
      // A 1,000-character comment can occupy 6,000 JSON characters when escaped.
      if (text.length > 8192) throw new Error();
      input = object(JSON.parse(text));
    } catch { throw new ConcertError('Please reload the page and try again.'); }
    const ticketId = feedbackTicket(input.token);
    if (!ticketId) throw new ConcertError('This survey link is not valid.', 404);
    const rating = feedbackRating(input.rating);
    if (rating === undefined) throw new ConcertError('Choose a rating from 1 to 5.');
    const highlight = input.highlight === undefined ? '' : input.highlight;
    if (highlight !== '' && !FEEDBACK_HIGHLIGHTS.some(option => option === highlight)) throw new ConcertError('Choose one of the listed options.');
    const comment = typeof input.comment === 'string' ? input.comment.trim().slice(0, 1000) : '';
    if (typeof input.futureUpdates !== 'boolean') throw new ConcertError('Tell us whether you would like future event updates.');
    const saved = await call(authAdminClient(), 'concert_feedback_save', {p: {ticketId, rating, highlight, comment, futureUpdates: input.futureUpdates}});
    if (saved !== true) throw new ConcertError('This survey link is not valid.', 404);
    scheduleConcertSheetSync();
    return json({ok: true});
  } catch (error) { return failure(error); }
}

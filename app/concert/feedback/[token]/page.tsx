import {feedbackTicket} from '../../../../lib/concert/feedback-token';
import {object} from '../../../../lib/concert/domain';
import {call} from '../../../../lib/concert/routes';
import {authAdminClient} from '../../../../lib/server/supabase';
import FeedbackForm from '../../../../components/concert/feedback-form';
import '../../../../components/concert/feedback-form.css';

export const dynamic = 'force-dynamic';
export const metadata = {title: 'Share your experience · The Words of Mother’s Love', robots: {index: false, follow: false}, referrer: 'no-referrer'};

async function load(token: string) {
  const ticketId = feedbackTicket(token);
  if (!ticketId) return null;
  const value = await call(authAdminClient(), 'concert_feedback_view', {p_ticket_id: ticketId});
  if (!value) return null;
  const row = object(value);
  const response = row.response ? object(row.response) : null;
  return {name: String(row.name), saved: response ? {rating: Number(response.rating),
    highlight: typeof response.highlight === 'string' ? response.highlight : null,
    comment: typeof response.comment === 'string' ? response.comment : null,
    futureUpdates: response.futureUpdates === true} : null};
}

export default async function Page({params, searchParams}: {params: Promise<{token: string}>; searchParams: Promise<{rating?: string}>}) {
  const [{token}, query] = await Promise.all([params, searchParams]);
  const view = await load(token).catch(() => undefined);
  const rating = Number(query.rating);
  return <main className="cc-fb-page">
    <article className="cc-fb-card" aria-labelledby="cc-fb-heading">
      <img className="cc-fb-hero" src="/concert/event-artwork.webp" width="1280" height="720"
        alt="The Words of Mother’s Love That Bring Peace · Sunday, December 6 · 4:30 PM"/>
      <h1 id="cc-fb-heading" className="cc-fb-ribbon">Thank you for joining us</h1>
      <div className="cc-fb-body">
        {view ? <FeedbackForm token={token} name={view.name} saved={view.saved}
          initialRating={Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : undefined}/>
          : <p className="cc-fb-note">{view === null
            ? 'This survey link is not valid. Please open the link in your thank-you email.'
            : 'The survey is temporarily unavailable. Please try again in a moment.'}</p>}
      </div>
    </article>
    <p className="cc-fb-footer">World Mission Society Church of God · Las Vegas</p>
  </main>;
}

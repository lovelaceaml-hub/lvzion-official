import {feedbackTicket} from '../../../../lib/concert/outreach';
import {object} from '../../../../lib/concert/domain';
import {call} from '../../../../lib/concert/routes';
import {authAdminClient} from '../../../../lib/server/supabase';
import ConcertPublicCard from '../../../../components/concert/public-card';
import FeedbackForm from '../../../../components/concert/feedback-form';
import '../../../../components/concert/concert.css';

export const dynamic = 'force-dynamic';
export const metadata = {title: 'Share your experience', robots: {index: false, follow: false}, referrer: 'no-referrer'};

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

export default async function Page({params}: {params: Promise<{token: string}>}) {
  const {token} = await params;
  const view = await load(token).catch(() => undefined);
  return <ConcertPublicCard title="Share your experience">
    {view ? <FeedbackForm token={token} name={view.name} saved={view.saved}/>
      : <p className="cc-receipt-note">{view === null
        ? 'This survey link is not valid. Open the link in your thank-you email.'
        : 'The survey is temporarily unavailable. Please try again.'}</p>}
  </ConcertPublicCard>;
}

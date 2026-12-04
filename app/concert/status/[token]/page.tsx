import {readInvitationStatus} from '../../../../lib/concert/registration-server';
import {concertDisplayTitle, isPeaceConcert} from '../../../../lib/concert/branding';
import {ConcertDateAndVenue, PeaceConcertTitle} from '../../../../components/concert/event-design';
import ConcertPublicCard from '../../../../components/concert/public-card';
import InvitationLinkActions from '../../../../components/concert/invitation-link-actions';
import '../../../../components/concert/concert.css';

export const dynamic = 'force-dynamic';
export const metadata = {title:'Your invitation statuses',robots:{index:false,follow:false},referrer:'no-referrer'};

export default async function Page({params}: {params: Promise<{token: string}>}) {
  const {token} = await params;
  const view = await readInvitationStatus(token).catch(() => undefined);
  return <ConcertPublicCard title="Your invitation statuses">
    {view ? <>
      {view.invitations.some(item => item.url) && <p className="cc-receipt-note">Share each guest’s link so they can register and get their own QR ticket.</p>}
      {view.invitations.length ? <ul className="cc-reg-results cc-status-list" aria-label="Your invitations">
        {view.invitations.map((item, index) => <li key={index}>
          <strong>{item.name}</strong>
          <span className="cc-invite-status">
            <span data-invite-status={item.status.toLowerCase()}>{item.status === 'Invitation link created' ? 'Ready to share · RSVP pending' : item.status}</span>
            {item.partySize > 0 && <span>Party of {item.partySize}</span>}
          </span>
          {item.url && <InvitationLinkActions name={item.name} url={item.url}/>}
        </li>)}
      </ul> : <p className="cc-receipt-note">There are no invitations to show yet.</p>}
      <div className="cc-receipt-event">
        <h2>{isPeaceConcert(view.event) ? <PeaceConcertTitle/> : concertDisplayTitle(view.event)}</h2>
        <ConcertDateAndVenue event={view.event}/>
      </div>
    </> : <p className="cc-receipt-note">{view === null
      ? 'This status link is invalid. Open the link in your invitation confirmation email.'
      : 'Invitation statuses are temporarily unavailable. Please try again.'}</p>}
  </ConcertPublicCard>;
}

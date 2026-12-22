import {concertIsOver} from '../../../../lib/concert/after-event';
import {readInvitationStatus} from '../../../../lib/concert/registration-server';
import {concertDisplayTitle, isPeaceConcert} from '../../../../lib/concert/branding';
import {ConcertDateAndVenue, PeaceConcertTitle} from '../../../../components/concert/event-design';
import ConcertPublicCard from '../../../../components/concert/public-card';
import InvitationLinkActions from '../../../../components/concert/invitation-link-actions';
import '../../../../components/concert/concert.css';

export const dynamic = 'force-dynamic';
export const metadata = {title:'Your invitations',robots:{index:false,follow:false},referrer:'no-referrer'};

export default async function Page({params}: {params: Promise<{token: string}>}) {
  const {token} = await params;
  const view = await readInvitationStatus(token).catch(() => undefined);
  const ended = view ? concertIsOver(view.event.date) : false;
  return <ConcertPublicCard title="Your invitations">
    {view ? <>
      {ended && <p className="cc-receipt-note">This concert has ended. Registration is closed.</p>}
      {view.invitations.length ? <ul className="cc-reg-results cc-status-list" aria-label="Your invitations">
        {view.invitations.map((item, index) => <li key={index}>
          <div className="cc-status-guest">
            <strong>{item.url && !ended ? <a className="cc-invitation-name" href={item.url} aria-label={'Open invitation for '+item.name}>{item.name}</a> : item.name}</strong>
            <span className="cc-invite-status">
              <span data-invite-status={item.status.toLowerCase()}>{item.url && ended ? 'Not registered' : item.status === 'Invitation link created' ? 'RSVP pending' : item.status}</span>
              {item.partySize > 0 && <span>Party of {item.partySize}</span>}
            </span>
          </div>
          {item.url && !ended && <InvitationLinkActions name={item.name} url={item.url}/>}
        </li>)}
      </ul> : <p className="cc-receipt-note">There are no invitations to show yet.</p>}
      <footer className="cc-receipt-event cc-status-event">
        <h2>{isPeaceConcert(view.event) ? <PeaceConcertTitle/> : concertDisplayTitle(view.event)}</h2>
        <ConcertDateAndVenue event={view.event} compact/>
      </footer>
    </> : <p className="cc-receipt-note">{view === null
      ? 'This status link is invalid. Open the link in your invitation confirmation email.'
      : 'Invitation statuses are temporarily unavailable. Please try again.'}</p>}
  </ConcertPublicCard>;
}

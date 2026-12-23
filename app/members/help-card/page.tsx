import QRCode from 'qrcode';
import {redirect} from 'next/navigation';
import {settings} from '../../../lib/server/config';
import {requireMember} from '../../../lib/server/supabase';
import {signInTo} from '../../../lib/sign-in-return';
import './help-card.css';
export const metadata={title:'Lobby help card · LV Zion',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
/**
 * The printed lobby card. Its QR opens First time here, the same start for everyone: a member with a prepared login
 * gets a link to it, and anyone else is offered to a leader as a suggested match (Anthony, 2026-12-23).
 */
export default async function HelpCard(){
 if(!await requireMember().catch(()=>null))redirect(signInTo('members-help-card'));
 const url=settings().origin+'/sign-up';
 const svg=await QRCode.toString(url,{type:'svg',errorCorrectionLevel:'M',margin:2,color:{dark:'#111111',light:'#ffffff'}});
 return <main className="help-card">
  <h1>Access LV Zion</h1>
  <p className="help-card-lede">First time here? Get your sign-in link.</p>
  <div className="help-card-qr" role="img" aria-label="QR code that opens the First time here page" dangerouslySetInnerHTML={{__html:svg}}/>
  <p className="help-card-url"><a className="ui-link" href={url}>{url.replace(/^https:\/\//,'')}</a></p>
  <ol>
   <li>Scan the code. Enter your name and email. If you RSVP’d for the concert, use that email.</li>
   <li>Open the link in the email and choose your password.</li>
   <li>Next time, sign in with your email and that password.</li>
  </ol>
 </main>;
}

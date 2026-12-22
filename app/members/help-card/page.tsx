import QRCode from 'qrcode';
import {redirect} from 'next/navigation';
import {settings} from '../../../lib/server/config';
import {requireMember} from '../../../lib/server/supabase';
import {signInTo} from '../../../lib/sign-in-return';
import './help-card.css';
export const metadata={title:'Lobby help card · LV Zion',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
/**
 * The printed lobby card for the onboarding drive (plan ac-p07, ac-s05). Its QR opens Request access, never a
 * new signup, so a member who already has a record is matched to it and no second record is made (ac-d03).
 */
export default async function HelpCard(){
 if(!await requireMember().catch(()=>null))redirect(signInTo('members-help-card'));
 const url=settings().origin+'/request-access';
 const svg=await QRCode.toString(url,{type:'svg',errorCorrectionLevel:'M',margin:2,color:{dark:'#111111',light:'#ffffff'}});
 return <main className="help-card">
  <h1>Access LV Zion</h1>
  <p className="help-card-lede">Already on the church roster? Request access to your member record.</p>
  <div className="help-card-qr" role="img" aria-label="QR code that opens the Request access page" dangerouslySetInnerHTML={{__html:svg}}/>
  <p className="help-card-url"><a className="ui-link" href={url}>{url.replace(/^https:\/\//,'')}</a></p>
  <ol>
   <li>Scan the code and submit your name and personal email. Tell your group leader you submitted a request, especially if an appointment is waiting for sign-in.</li>
   <li>After a leader verifies your identity and matches your record, use the newest invitation to set up sign-in.</li>
   <li>Already signed in before? Use Reset your password on the sign-in page if needed.</li>
  </ol>
 </main>;
}

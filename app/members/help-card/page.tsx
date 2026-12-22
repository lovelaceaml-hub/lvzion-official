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
  <p className="help-card-lede">Use one account for all your LV Zion apps.</p>
  <div className="help-card-qr" role="img" aria-label="QR code that opens the Request access page" dangerouslySetInnerHTML={{__html:svg}}/>
  <p className="help-card-url">{url.replace(/^https:\/\//,'')}</p>
  <ol>
   <li>Have an invitation? Open the email to set your username and password.</li>
   <li>No invitation? Scan the code and submit your name and personal email.</li>
   <li>A leader will verify your identity and match your record. Ask your leader about activation.</li>
  </ol>
  <p className="help-card-foot">After signing in, add lvz.app to your home screen.</p>
 </main>;
}

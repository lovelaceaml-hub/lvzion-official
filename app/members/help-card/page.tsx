import QRCode from 'qrcode';
import {redirect} from 'next/navigation';
import {settings} from '../../../lib/server/config';
import {requireMember} from '../../../lib/server/supabase';
import './help-card.css';
export const metadata={title:'Lobby help card · LV Zion',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
/**
 * The printed lobby card for the onboarding drive (plan ac-p07, ac-s05). Its QR opens Request access, never a
 * new signup, so a member who already has a record is matched to it and no second record is made (ac-d03).
 */
export default async function HelpCard(){
 if(!await requireMember().catch(()=>null))redirect('/sign-in');
 const url=settings().origin+'/request-access';
 const svg=await QRCode.toString(url,{type:'svg',errorCorrectionLevel:'M',margin:2,color:{dark:'#111111',light:'#ffffff'}});
 return <main className="help-card">
  <h1>Get into lvz.app</h1>
  <p className="help-card-lede">One account for duties, study rooms and everything else at church.</p>
  <div className="help-card-qr" role="img" aria-label="QR code that opens the Request access page" dangerouslySetInnerHTML={{__html:svg}}/>
  <p className="help-card-url">{url.replace(/^https:\/\//,'')}</p>
  <ol>
   <li>Got an invitation email? Open it and choose your username and password.</li>
   <li>No invitation? Scan the code, enter your name and personal email, and send it.</li>
   <li>An authorized leader checks your identity and matches your record. If you need to activate a login, ask your leader when invitations are available.</li>
  </ol>
  <p className="help-card-foot">Need help? Ask your group leader after service. Add lvz.app to your Home Screen once you are in.</p>
 </main>;
}

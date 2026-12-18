import {redirect} from 'next/navigation';
import SignInForm from '../../../components/sign-in-form';
import {settings} from '../../../lib/server/config';
import {requireMember} from '../../../lib/server/supabase';
import {signInCaptchaRequired} from '../../../lib/server/sign-in-page';
import '../../../components/concert/concert.css';
export const metadata={title:'Sign in · Event Invitation and Registration',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
/** Concert's own sign-in: the shared form in the Concert look, with the concert account setup link. */
export default async function ConcertSignIn(){
 if(await requireMember().catch(()=>null))redirect('/modules/concert');
 return <div data-lvz-module="concert" className="cc-auth"><SignInForm concert captchaRequired={signInCaptchaRequired(settings)} siteKey={process.env.NEXT_PUBLIC_LVZ_HCAPTCHA_SITE_KEY??''} next="/modules/concert"/></div>;
}

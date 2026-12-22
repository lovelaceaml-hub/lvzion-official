import {redirect} from 'next/navigation';
import SignInForm from '../../components/sign-in-form';
import {settings} from '../../lib/server/config';
import {requireMember} from '../../lib/server/supabase';
import {returnPath} from '../../lib/sign-in-return';
import {signInCaptchaRequired} from '../../lib/server/sign-in-page';
export const dynamic='force-dynamic';
// The shared sign-in carries no Concert step, links or styles (one app plan, ac-f08 and ac-f09).
// Signing in for the Concert app goes to Concert's own page, which keeps the Concert look.
export default async function SignIn({searchParams}:{searchParams:Promise<{continue?:string|string[]}>}){
 const next=returnPath((await searchParams).continue,process.env.LVZ_WORK_MISSION_TEAMS_ENABLED==='true');
 if(next==='/modules/concert')redirect('/concert/sign-in');
 if(next&&await requireMember().catch(()=>null))redirect(next);
 return <SignInForm captchaRequired={signInCaptchaRequired(settings)} siteKey={process.env.NEXT_PUBLIC_LVZ_HCAPTCHA_SITE_KEY??''} next={next??undefined}/>;
}

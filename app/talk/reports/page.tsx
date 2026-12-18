import {notFound,redirect} from 'next/navigation';
import TalkReports from '../../../components/talk/reports';
import {memberClient} from '../../../lib/server/member-route';
import {signInFrom} from '../../../lib/sign-in-return';

export const dynamic='force-dynamic';
export const metadata={title:'Talk reports · LV Zion',robots:{index:false,follow:false}};

export default async function TalkReportsPage(){
 if(process.env.LVZ_TALK_MODERATION_ENABLED!=='true')notFound();
 if(!await memberClient())redirect(signInFrom('/talk/reports'));
 return <TalkReports/>;
}

import {notFound,redirect} from 'next/navigation';
import TalkActivity from '../../../components/talk/activity';
import {signInTo} from '../../../lib/sign-in-return';
import {memberClient} from '../../../lib/server/member-route';

export const dynamic='force-dynamic';
export const metadata={title:'Activity · LV Zion',robots:{index:false,follow:false}};

export default async function Page(){
 if(process.env.LVZ_TALK_V2_ENABLED!=='true')notFound();
 if(!await memberClient())redirect(signInTo('talk-activity'));
 return <TalkActivity/>;
}

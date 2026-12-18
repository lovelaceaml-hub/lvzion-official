import {notFound,redirect} from 'next/navigation';
import {FrameControls} from '../../../components/app-frame';
import {ChevronLeft} from '../../../components/home-icons';
import TalkSettings from '../../../components/talk/settings';
import {talkV2Enabled} from '../../../lib/server/talk-v2';
import {memberClient} from '../../../lib/server/member-route';
import {signInFrom} from '../../../lib/sign-in-return';

export const dynamic='force-dynamic';
export const metadata={title:'Talk settings · LV Zion',robots:{index:false,follow:false}};

export default async function TalkSettingsPage(){
 if(!talkV2Enabled())notFound();
 if(!await memberClient())redirect(signInFrom('/talk/settings'));
 return <main className="ui-main talk-page talk-settings-page">
  <FrameControls title="Talk" module="talk" left={{label:'My Week',icon:'calendar',href:'/members'}}
   right={{label:'Talk',icon:'chat',href:'/talk',active:true}}/>
  <header className="ui-heading talk-heading">
   <a className="talk-back" href="/talk"><ChevronLeft size={18}/>Talk</a>
   <h1>Talk settings</h1>
  </header>
  <TalkSettings/>
 </main>;
}

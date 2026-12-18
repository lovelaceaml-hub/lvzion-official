import {notFound} from 'next/navigation';
import {FrameControls} from '../../../components/app-frame';
import {ChevronLeft} from '../../../components/home-icons';
import TalkSettings from '../../../components/talk/settings';
import {talkV2Enabled} from '../../../lib/server/talk-v2';

export const dynamic='force-dynamic';

export default function TalkSettingsPage(){
 if(!talkV2Enabled())notFound();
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

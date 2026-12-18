import TalkFrameControls from '../../../components/talk/frame-controls';
import TalkSaved from '../../../components/talk/saved';
import {ChevronLeft} from '../../../components/home-icons';
import {talkV2Enabled} from '../../../lib/server/talk-v2';

export const dynamic='force-dynamic';

/** Saved: the member's own saved messages and reminders. */
export default function TalkSavedPage(){
 const v2=talkV2Enabled();
 return <main className="ui-main ui-narrow talk-page">
  <TalkFrameControls/>
  <header className="ui-heading talk-heading">
   <a className="talk-back" href="/talk"><ChevronLeft size={18}/>Talk</a>
   <h1>Saved</h1>
   <p>Messages you saved for later. Only you can see this list.</p>
   {v2&&<div><a className="ui-text-action" href="/talk/settings">Talk settings</a></div>}
  </header>
  <TalkSaved v2={v2}/>
 </main>;
}

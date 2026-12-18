import TalkFrameControls from '../../../components/talk/frame-controls';
import TalkScheduled from '../../../components/talk/scheduled';
import {ChevronLeft} from '../../../components/home-icons';

/** Scheduled: the member's own posts waiting to go out. */
export default function TalkScheduledPage(){
 return <main className="ui-main ui-narrow talk-page">
  <TalkFrameControls/>
  <header className="ui-heading talk-heading">
   <a className="talk-back" href="/talk"><ChevronLeft size={18}/>Talk</a>
   <h1>Scheduled</h1>
   <p>Your posts waiting to go out. Only you can see them until then.</p>
  </header>
  <TalkScheduled/>
 </main>;
}

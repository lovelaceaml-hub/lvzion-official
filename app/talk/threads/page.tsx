import TalkFrameControls from '../../../components/talk/frame-controls';
import TalkThreads from '../../../components/talk/threads';
import {ChevronLeft} from '../../../components/home-icons';

/** Threads: every thread the member follows, across their spaces. */
export default function TalkThreadsPage(){
 return <main className="ui-main ui-narrow talk-page">
  <TalkFrameControls/>
  <header className="ui-heading talk-heading">
   <a className="talk-back" href="/talk"><ChevronLeft size={18}/>Talk</a>
   <h1>Threads</h1>
   <p>Replies to messages you wrote, answered or were named in.</p>
  </header>
  <TalkThreads/>
 </main>;
}

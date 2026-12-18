'use client';
import {useMemo} from 'react';
import {FrameControls} from '../../../components/app-frame';
import TalkThreads from '../../../components/talk/threads';
import {ChevronLeft} from '../../../components/home-icons';

/** Threads: every thread the member follows, across their spaces. */
export default function TalkThreadsPage(){
 const controls=useMemo(()=>({title:'Talk',module:'talk',
  left:{label:'My Week',icon:'calendar' as const,href:'/members'},
  right:{label:'Talk',icon:'chat' as const,href:'/talk',active:true}}),[]);
 return <main className="ui-main ui-narrow talk-page">
  <FrameControls {...controls}/>
  <header className="ui-heading talk-heading">
   <a className="talk-back" href="/talk"><ChevronLeft size={18}/>Talk</a>
   <h1>Threads</h1>
   <p>Replies to messages you wrote, answered or were named in.</p>
  </header>
  <TalkThreads/>
 </main>;
}

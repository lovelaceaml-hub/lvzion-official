'use client';
import {useMemo} from 'react';
import {FrameControls} from '../../../components/app-frame';
import TalkScheduled from '../../../components/talk/scheduled';
import {ChevronLeft} from '../../../components/home-icons';

/** Scheduled: the member's own posts waiting to go out. */
export default function TalkScheduledPage(){
 const controls=useMemo(()=>({title:'Talk',module:'talk',
  left:{label:'My Week',icon:'calendar' as const,href:'/members'},
  right:{label:'Talk',icon:'chat' as const,href:'/talk',active:true}}),[]);
 return <main className="ui-main ui-narrow talk-page">
  <FrameControls {...controls}/>
  <header className="ui-heading talk-heading">
   <a className="talk-back" href="/talk"><ChevronLeft size={18}/>Talk</a>
   <h1>Scheduled</h1>
   <p>Your posts waiting to go out. Only you can see them until then.</p>
  </header>
  <TalkScheduled/>
 </main>;
}

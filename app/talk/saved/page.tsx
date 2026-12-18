'use client';
import {useMemo} from 'react';
import {FrameControls} from '../../../components/app-frame';
import TalkSaved from '../../../components/talk/saved';
import {ChevronLeft} from '../../../components/home-icons';

/** Saved: the member's own saved messages and reminders. */
export default function TalkSavedPage(){
 const controls=useMemo(()=>({title:'Talk',module:'talk',
  left:{label:'My Week',icon:'calendar' as const,href:'/members'},
  right:{label:'Talk',icon:'chat' as const,href:'/talk',active:true}}),[]);
 return <main className="ui-main ui-narrow talk-page">
  <FrameControls {...controls}/>
  <header className="ui-heading talk-heading">
   <a className="talk-back" href="/talk"><ChevronLeft size={18}/>Talk</a>
   <h1>Saved</h1>
   <p>Messages you saved for later. Only you can see this list.</p>
  </header>
  <TalkSaved/>
 </main>;
}

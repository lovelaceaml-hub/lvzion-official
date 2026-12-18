'use client';
import {useMemo} from 'react';
import {FrameControls} from '../../components/app-frame';
import TalkInbox from '../../components/talk/inbox';
import {PageHeading} from '../../components/ui-kit';

/** Talk: every conversation space the member can read (opened from the header's Talk button). */
export default function TalkPage(){
 const controls=useMemo(()=>({title:'Talk',module:'talk',
  left:{label:'My Week',icon:'calendar' as const,href:'/members'},
  right:{label:'Talk',icon:'chat' as const,href:'/talk',active:true}}),[]);
 return <main className="ui-main ui-narrow talk-page">
  <FrameControls {...controls}/>
  <PageHeading title="Talk" lede="Your group's board and your unit's chat. Only the people in each space and their leaders can read it."/>
  <TalkInbox/>
 </main>;
}

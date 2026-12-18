'use client';
import {FrameControls} from '../../components/app-frame';
import TalkInbox from '../../components/talk/inbox';
import {talkFrameControls,useTalkWorkspace} from '../../components/talk/workspace';
import {PageHeading} from '../../components/ui-kit';

/** Talk: every conversation space the member can read (opened from the header's Talk button). */
export default function TalkPage(){
 const workspace=useTalkWorkspace();
 if(workspace)return null;
 return <main className="ui-main ui-narrow talk-page">
  <FrameControls {...talkFrameControls}/>
  <PageHeading title="Talk" lede="Your group's board and your unit's chat. Only the people in each space and their leaders can read it."/>
  <TalkInbox/>
 </main>;
}

'use client';
import {use} from 'react';
import Link from 'next/link';
import {talkSpaceTitle} from '../../../components/talk/space-kind';
import {FrameControls} from '../../../components/app-frame';
import TalkConversation from '../../../components/talk/conversation';
import {ChevronLeft} from '../../../components/home-icons';
import {isUuid} from '../../../lib/talk/contract';
import {EmptyState} from '../../../components/ui-kit';
import {talkFrameControls,useTalkWorkspace} from '../../../components/talk/workspace';
import {MessageCircle} from '../../../components/home-icons';

/** One Talk space, full screen on the phone. */
export default function TalkSpacePage({params}:{params:Promise<{space:string}>}){
 const {space}=use(params);
 const workspace=useTalkWorkspace();
 const id=space.toLowerCase();
 const back=workspace?<Link className="talk-back" href="/talk" scroll={false}><ChevronLeft size={18}/>Talk</Link>:
  <a className="talk-back" href="/talk"><ChevronLeft size={18}/>Talk</a>;
 const conversation=isUuid(space)?<TalkConversation key={id} spaceId={id} workspace={workspace} back={workspace?back:undefined} header={view=><header className="ui-heading talk-heading">
   {back}
   <h1 tabIndex={workspace?-1:undefined} data-talk-conversation-title={workspace?'':undefined}>{talkSpaceTitle(view.space.kind,view.space.name)}</h1>
   {view.space.kind==='unit'&&<p>{view.space.groupName}</p>}
   {view.space.kind==='department'&&<p>Worship Duty</p>}
  </header>}/>:<div className="ui-glass talk-empty"><EmptyState icon={<MessageCircle/>} title="Conversation not found"><Link href="/talk">Back to Talk</Link></EmptyState></div>;
 if(workspace)return conversation;
 return <main className="ui-main ui-narrow talk-page">
  <FrameControls {...talkFrameControls}/>
  {conversation}
 </main>;
}
